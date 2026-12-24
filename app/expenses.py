import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(prefix="/groups/{group_id}/expenses", tags=["expenses"])


class CustomSplitInput(BaseModel):
    user_id: int
    share_paise: int = Field(ge=0)


class CreateExpenseRequest(BaseModel):
    description: str = Field(min_length=1, max_length=200)
    amount_paise: int = Field(gt=0)
    split_type: Literal["equal", "custom"] = "equal"
    paid_by: int | None = None
    member_ids: list[int] | None = None
    splits: list[CustomSplitInput] | None = None


class SplitResponse(BaseModel):
    user_id: int
    share_paise: int


class ExpenseResponse(BaseModel):
    id: int
    group_id: int
    paid_by: int
    amount_paise: int
    description: str
    split_type: str
    created_at: str
    splits: list[SplitResponse]


def _get_group_and_verify_member(conn: sqlite3.Connection, group_id: int, user_id: int) -> None:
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


def _compute_splits(
    conn: sqlite3.Connection,
    group_id: int,
    payload: CreateExpenseRequest,
) -> list[tuple[int, int]]:
    member_rows = conn.execute(
        "SELECT user_id FROM members WHERE group_id = ? ORDER BY user_id ASC",
        (group_id,),
    ).fetchall()
    group_member_ids = {r["user_id"] for r in member_rows}

    if payload.split_type == "equal":
        target_ids = (
            sorted(set(payload.member_ids))
            if payload.member_ids is not None
            else sorted(group_member_ids)
        )
        if not target_ids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="At least one member is required for equal split",
            )
        if not set(target_ids).issubset(group_member_ids):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail="All split members must belong to the group",
            )

        n = len(target_ids)
        base_share, remainder = divmod(payload.amount_paise, n)
        return [
            (uid, base_share + (1 if idx < remainder else 0))
            for idx, uid in enumerate(target_ids)
        ]

    if not payload.splits:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Custom splits are required when split_type is 'custom'",
        )

    seen: set[int] = set()
    computed: list[tuple[int, int]] = []
    total = 0
    for item in payload.splits:
        if item.user_id in seen:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"Duplicate split entry for user {item.user_id}",
            )
        if item.user_id not in group_member_ids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"User {item.user_id} is not a member of this group",
            )
        seen.add(item.user_id)
        total += item.share_paise
        computed.append((item.user_id, item.share_paise))

    if total != payload.amount_paise:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Splits sum ({total}) must equal amount_paise ({payload.amount_paise})",
        )

    return computed


@router.post("", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
def create_expense(
    group_id: int,
    payload: CreateExpenseRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    description = payload.description.strip()
    if not description:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Description cannot be empty",
        )

    paid_by = payload.paid_by if payload.paid_by is not None else current_user["id"]

    conn = get_conn()
    try:
        _get_group_and_verify_member(conn, group_id, current_user["id"])
        _get_group_and_verify_member(conn, group_id, paid_by)

        split_rows = _compute_splits(conn, group_id, payload)

        cur = conn.execute(
            """
            INSERT INTO expenses (group_id, paid_by, amount_paise, description, split_type)
            VALUES (?, ?, ?, ?, ?)
            """,
            (group_id, paid_by, payload.amount_paise, description, payload.split_type),
        )
        expense_id = cur.lastrowid

        for uid, share in split_rows:
            conn.execute(
                "INSERT INTO splits (expense_id, user_id, share_paise) VALUES (?, ?, ?)",
                (expense_id, uid, share),
            )
        conn.commit()

        expense = conn.execute(
            """
            SELECT id, group_id, paid_by, amount_paise, description, split_type, created_at
            FROM expenses
            WHERE id = ?
            """,
            (expense_id,),
        ).fetchone()
        splits = conn.execute(
            "SELECT user_id, share_paise FROM splits WHERE expense_id = ? ORDER BY user_id ASC",
            (expense_id,),
        ).fetchall()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()

    return {
        **dict(expense),
        "splits": [dict(s) for s in splits],
    }


@router.get("", response_model=list[ExpenseResponse])
def list_expenses(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    conn = get_conn()
    try:
        _get_group_and_verify_member(conn, group_id, current_user["id"])

        expenses = conn.execute(
            """
            SELECT id, group_id, paid_by, amount_paise, description, split_type, created_at
            FROM expenses
            WHERE group_id = ?
            ORDER BY id DESC
            """,
            (group_id,),
        ).fetchall()

        result = []
        for exp in expenses:
            splits = conn.execute(
                "SELECT user_id, share_paise FROM splits WHERE expense_id = ? ORDER BY user_id ASC",
                (exp["id"],),
            ).fetchall()
            result.append({**dict(exp), "splits": [dict(s) for s in splits]})
    finally:
        conn.close()

    return result