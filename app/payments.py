import heapq
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(prefix="/groups/{group_id}", tags=["payments"])


class CreatePaymentRequest(BaseModel):
    from_user: int
    to_user: int
    amount_paise: int = Field(gt=0, le=1_000_000_000)


class PaymentResponse(BaseModel):
    id: int
    group_id: int
    from_user: int
    to_user: int
    amount_paise: int
    created_at: str


class BalanceResponse(BaseModel):
    user_id: int
    paid_paise: int
    owed_paise: int
    settled_out_paise: int
    settled_in_paise: int
    net_paise: int


class SettlementResponse(BaseModel):
    from_user: int
    to_user: int
    amount_paise: int


def _verify_group_and_member(conn: sqlite3.Connection, group_id: int, user_id: int) -> None:
    group = conn.execute(
        "SELECT id FROM expense_groups WHERE id = ?",
        (group_id,),
    ).fetchone()
    if group is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Group not found",
        )

    member = conn.execute(
        "SELECT 1 FROM members WHERE group_id = ? AND user_id = ?",
        (group_id, user_id),
    ).fetchone()
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not a member of this group",
        )


@router.post("/payments", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
def record_payment(
    group_id: int,
    payload: CreatePaymentRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    if payload.from_user == payload.to_user:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="from_user and to_user must be different",
        )

    with get_conn() as conn:
        _verify_group_and_member(conn, group_id, current_user["id"])
        _verify_group_and_member(conn, group_id, payload.from_user)
        _verify_group_and_member(conn, group_id, payload.to_user)

        cur = conn.execute(
            """
            INSERT INTO payments (group_id, from_user, to_user, amount_paise)
            VALUES (?, ?, ?, ?)
            """,
            (group_id, payload.from_user, payload.to_user, payload.amount_paise),
        )
        payment_id = cur.lastrowid

        row = conn.execute(
            """
            SELECT id, group_id, from_user, to_user, amount_paise, created_at
            FROM payments
            WHERE id = ?
            """,
            (payment_id,),
        ).fetchone()

    return dict(row)


@router.get("/payments", response_model=list[PaymentResponse])
def list_payments(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    with get_conn() as conn:
        _verify_group_and_member(conn, group_id, current_user["id"])

        rows = conn.execute(
            """
            SELECT id, group_id, from_user, to_user, amount_paise, created_at
            FROM payments
            WHERE group_id = ?
            ORDER BY id DESC
            """,
            (group_id,),
        ).fetchall()

    return [dict(r) for r in rows]


def _calculate_balances(conn: sqlite3.Connection, group_id: int) -> list[dict]:
    member_rows = conn.execute(
        "SELECT user_id FROM members WHERE group_id = ? ORDER BY user_id ASC",
        (group_id,),
    ).fetchall()
    member_ids = [r["user_id"] for r in member_rows]

    paid_map = {uid: 0 for uid in member_ids}
    for row in conn.execute(
        "SELECT paid_by, COALESCE(SUM(amount_paise), 0) AS total FROM expenses WHERE group_id = ? GROUP BY paid_by",
        (group_id,),
    ).fetchall():
        if row["paid_by"] in paid_map:
            paid_map[row["paid_by"]] = row["total"]

    owed_map = {uid: 0 for uid in member_ids}
    for row in conn.execute(
        """
        SELECT s.user_id, COALESCE(SUM(s.share_paise), 0) AS total
        FROM splits s
        JOIN expenses e ON e.id = s.expense_id
        WHERE e.group_id = ?
        GROUP BY s.user_id
        """,
        (group_id,),
    ).fetchall():
        if row["user_id"] in owed_map:
            owed_map[row["user_id"]] = row["total"]

    settled_out_map = {uid: 0 for uid in member_ids}
    settled_in_map = {uid: 0 for uid in member_ids}
    for row in conn.execute(
        """
        SELECT from_user, to_user, COALESCE(SUM(amount_paise), 0) AS total
        FROM payments
        WHERE group_id = ?
        GROUP BY from_user, to_user
        """,
        (group_id,),
    ).fetchall():
        if row["from_user"] in settled_out_map:
            settled_out_map[row["from_user"]] += row["total"]
        if row["to_user"] in settled_in_map:
            settled_in_map[row["to_user"]] += row["total"]

    result: list[dict] = []
    for uid in member_ids:
        paid = paid_map[uid]
        owed = owed_map[uid]
        settled_out = settled_out_map[uid]
        settled_in = settled_in_map[uid]
        net = (paid - owed) + (settled_out - settled_in)
        result.append(
            {
                "user_id": uid,
                "paid_paise": paid,
                "owed_paise": owed,
                "settled_out_paise": settled_out,
                "settled_in_paise": settled_in,
                "net_paise": net,
            }
        )

    return result


def compute_settlement_plan(balances: list[dict]) -> list[dict]:
    # Max-heaps implemented with negated integer paise amounts (largest first).
    creditors: list[tuple[int, int]] = []
    debtors: list[tuple[int, int]] = []

    for row in balances:
        net = int(row["net_paise"])
        uid = int(row["user_id"])
        if net > 0:
            heapq.heappush(creditors, (-net, uid))
        elif net < 0:
            heapq.heappush(debtors, (net, uid))

    transfers: list[dict] = []
    while creditors and debtors:
        neg_credit, creditor_id = heapq.heappop(creditors)
        neg_debt, debtor_id = heapq.heappop(debtors)
        credit = -neg_credit
        debt = -neg_debt

        pay = min(credit, debt)
        transfers.append(
            {
                "from_user": debtor_id,
                "to_user": creditor_id,
                "amount_paise": pay,
            }
        )

        credit_left = credit - pay
        debt_left = debt - pay
        if credit_left > 0:
            heapq.heappush(creditors, (-credit_left, creditor_id))
        if debt_left > 0:
            heapq.heappush(debtors, (-debt_left, debtor_id))

    return transfers


@router.get("/balances", response_model=list[BalanceResponse])
def get_balances(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    with get_conn() as conn:
        _verify_group_and_member(conn, group_id, current_user["id"])
        return _calculate_balances(conn, group_id)


@router.get("/settle-up", response_model=list[SettlementResponse])
def get_settle_up(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    with get_conn() as conn:
        _verify_group_and_member(conn, group_id, current_user["id"])
        balances = _calculate_balances(conn, group_id)
        return compute_settlement_plan(balances)