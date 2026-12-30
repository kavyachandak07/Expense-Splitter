import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(prefix="/groups/{group_id}/expenses", tags=["expenses"])


class SplitInput(BaseModel):
    user_id: int
    share_paise: int = Field(ge=0)


class CreateExpenseRequest(BaseModel):
    description: str = Field(min_length=1, max_length=200)
    amount_paise: int = Field(gt=0, le=1_000_000_000)
    paid_by: int | None = None
    split_type: Literal["equal", "custom"] = "equal"
    member_ids: list[int] | None = None
    splits: list[SplitInput] | None = None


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


def _compute_splits(
    conn: sqlite3.Connection,
    group_id: int,
    payload: CreateExpenseRequest,
) -> list[tuple[int, int]]:
    group_members = {
        row["user_id"]
        for row in conn.execute(
            "SELECT user_id FROM members WHERE group_id = ?",
            (group_id,),
        ).fetchall()
    }

    if payload.split_type == "equal":
        target_ids = sorted(set(payload.member_ids)) if payload.member_ids is not None else sorted(group_members)
        if not target_ids:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="No members selected for split",
            )
        invalid = [uid for uid in target_ids if uid not in group_members]
        if invalid:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Split includes non-member user",
            )

        count = len(target_ids)
        base, remainder = divmod(payload.amount_paise, count)
        return [
            (uid, base + (1 if idx < remainder else 0))
            for idx, uid in enumerate(target_ids)
        ]

    # Custom split
    if not payload.splits:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Custom split requires splits list",
        )

    seen: set[int] = set()
    total = 0
    result: list[tuple[int, int]] = []
    for item in payload.splits:
        if item.user_id in seen:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Duplicate user in custom split",
            )
        if item.user_id not in group_members:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Split includes non-member user",
            )
        seen.add(item.user_id)
        total += item.share_paise
        result.append((item.user_id, item.share_paise))

    if total != payload.amount_paise:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Custom splits must sum to amount_paise",
        )

    return result


@router.post("", response_model=ExpenseResponse, status_code=status.HTTP_201_CREATED)
def create_expense(
    group_id: int,
    payload: CreateExpenseRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    description = payload.description.strip()
    if not description:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Description cannot be empty",
        )

    paid_by = payload.paid_by if payload.paid_by is not None else current_user["id"]

    with get_conn() as conn:
        _get_group_and_verify_member(conn, group_id, current_user["id"])
        payer_is_member = conn.execute(
            "SELECT 1 FROM members WHERE group_id = ? AND user_id = ?",
            (group_id, paid_by),
        ).fetchone()
        if payer_is_member is None:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="paid_by user is not a member of this group",
            )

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

    return {
        **dict(expense),
        "splits": [dict(s) for s in splits],
    }


@router.get("", response_model=list[ExpenseResponse])
def list_expenses(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    with get_conn() as conn:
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

        result: list[dict] = []
        for exp in expenses:
            splits = conn.execute(
                "SELECT user_id, share_paise FROM splits WHERE expense_id = ? ORDER BY user_id ASC",
                (exp["id"],),
            ).fetchall()
            result.append({**dict(exp), "splits": [dict(s) for s in splits]})

    return result