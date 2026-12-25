import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(prefix="/groups/{group_id}", tags=["payments"])


class CreatePaymentRequest(BaseModel):
    to_user: int
    amount_paise: int = Field(gt=0)
    from_user: int | None = None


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
    net_balance_paise: int


def _verify_group_and_member(conn: sqlite3.Connection, group_id: int, user_id: int) -> None:
    group = conn.execute(
        "SELECT id FROM expense_groups WHERE id = ?",
        (group_id,),
    ).fetchone()
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    member = conn.execute(
        "SELECT 1 FROM members WHERE group_id = ? AND user_id = ?",
        (group_id, user_id),
    ).fetchone()
    if member is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )


@router.post("/payments", response_model=PaymentResponse, status_code=status.HTTP_201_CREATED)
def record_payment(
    group_id: int,
    payload: CreatePaymentRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    from_user = payload.from_user if payload.from_user is not None else current_user["id"]
    if from_user == payload.to_user:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Cannot record a payment to the same user",
        )

    conn = get_conn()
    try:
        _verify_group_and_member(conn, group_id, current_user["id"])
        _verify_group_and_member(conn, group_id, from_user)
        _verify_group_and_member(conn, group_id, payload.to_user)

        cur = conn.execute(
            """
            INSERT INTO payments (group_id, from_user, to_user, amount_paise)
            VALUES (?, ?, ?, ?)
            """,
            (group_id, from_user, payload.to_user, payload.amount_paise),
        )
        conn.commit()
        payment_id = cur.lastrowid

        row = conn.execute(
            """
            SELECT id, group_id, from_user, to_user, amount_paise, created_at
            FROM payments
            WHERE id = ?
            """,
            (payment_id,),
        ).fetchone()
    finally:
        conn.close()

    return dict(row)


@router.get("/payments", response_model=list[PaymentResponse])
def list_payments(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    conn = get_conn()
    try:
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
    finally:
        conn.close()

    return [dict(r) for r in rows]


@router.get("/balances", response_model=list[BalanceResponse])
def get_balances(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    conn = get_conn()
    try:
        _verify_group_and_member(conn, group_id, current_user["id"])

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
    finally:
        conn.close()

    balances: list[dict] = []
    for uid in member_ids:
        paid = paid_map[uid]
        owed = owed_map[uid]
        out_amt = settled_out_map[uid]
        in_amt = settled_in_map[uid]
        net = (paid - owed) + (out_amt - in_amt)
        balances.append(
            {
                "user_id": uid,
                "paid_paise": paid,
                "owed_paise": owed,
                "settled_out_paise": out_amt,
                "settled_in_paise": in_amt,
                "net_balance_paise": net,
            }
        )

    return balances