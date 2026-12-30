import secrets
import sqlite3
import string
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(prefix="/groups", tags=["groups"])


class CreateGroupRequest(BaseModel):
    name: str


class JoinGroupRequest(BaseModel):
    invite_code: str


class GroupResponse(BaseModel):
    id: int
    name: str
    invite_code: str
    created_by: int


class GroupMemberResponse(BaseModel):
    user_id: int
    name: str
    username: str | None = None
    role: str | None = None


def _generate_invite_code(length: int = 8) -> str:
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(length))


def _ensure_member(conn, group_id: int, user_id: int) -> None:
    row = conn.execute(
        "SELECT 1 FROM members WHERE group_id = ? AND user_id = ?",
        (group_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Not a member of this group",
        )


@router.post("", response_model=GroupResponse, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: CreateGroupRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Group name cannot be empty",
        )

    with get_conn() as conn:
        for _ in range(5):
            invite_code = _generate_invite_code()
            try:
                cur = conn.execute(
                    "INSERT INTO expense_groups (name, invite_code, created_by) VALUES (?, ?, ?)",
                    (name, invite_code, current_user["id"]),
                )
                group_id = cur.lastrowid
                conn.execute(
                    "INSERT INTO members (group_id, user_id) VALUES (?, ?)",
                    (group_id, current_user["id"]),
                )
                break
            except sqlite3.IntegrityError:
                conn.rollback()
        else:
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Could not generate unique invite code",
            )

        row = conn.execute(
            "SELECT id, name, invite_code, created_by FROM expense_groups WHERE id = ?",
            (group_id,),
        ).fetchone()

    return dict(row)


@router.get("", response_model=list[GroupResponse])
def list_groups(current_user: Annotated[dict, Depends(get_current_user)]):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT g.id, g.name, g.invite_code, g.created_by
            FROM expense_groups g
            JOIN members m ON m.group_id = g.id
            WHERE m.user_id = ?
            ORDER BY g.id DESC
            """,
            (current_user["id"],),
        ).fetchall()

    return [dict(r) for r in rows]


@router.post("/join", response_model=GroupResponse)
def join_group(
    payload: JoinGroupRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    code = payload.invite_code.strip().upper()
    if not code:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Invite code cannot be empty",
        )

    with get_conn() as conn:
        group = conn.execute(
            "SELECT id, name, invite_code, created_by FROM expense_groups WHERE invite_code = ?",
            (code,),
        ).fetchone()
        if group is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Group not found",
            )

        conn.execute(
            "INSERT OR IGNORE INTO members (group_id, user_id) VALUES (?, ?)",
            (group["id"], current_user["id"]),
        )

    return dict(group)


@router.get("/{group_id}/members", response_model=list[GroupMemberResponse])
def list_group_members(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    with get_conn() as conn:
        group = conn.execute(
            "SELECT id, created_by FROM expense_groups WHERE id = ?",
            (group_id,),
        ).fetchone()
        if group is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Group not found",
            )

        _ensure_member(conn, group_id, current_user["id"])

        rows = conn.execute(
            """
            SELECT u.id AS user_id, u.name, u.username
            FROM members m
            JOIN users u ON u.id = m.user_id
            WHERE m.group_id = ?
            ORDER BY u.id ASC
            """,
            (group_id,),
        ).fetchall()

    return [
        {
            "user_id": r["user_id"],
            "name": r["name"],
            "username": r["username"],
            "role": "leader" if r["user_id"] == group["created_by"] else "member",
        }
        for r in rows
    ]