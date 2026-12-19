import secrets
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(prefix="/groups", tags=["groups"])


class CreateGroupRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)


class JoinGroupRequest(BaseModel):
    invite_code: str = Field(min_length=4, max_length=32)


class GroupResponse(BaseModel):
    id: int
    name: str
    invite_code: str
    created_by: int


class MemberResponse(BaseModel):
    id: int
    name: str
    email: str


def _generate_invite_code() -> str:
    return secrets.token_urlsafe(6).replace("-", "").replace("_", "")[:8].upper()


def _require_member(conn: sqlite3.Connection, group_id: int, user_id: int) -> None:
    row = conn.execute(
        "SELECT 1 FROM members WHERE group_id = ? AND user_id = ?",
        (group_id, user_id),
    ).fetchone()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )


@router.post("", response_model=GroupResponse, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: CreateGroupRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    name = payload.name.strip()
    if not name:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Group name cannot be empty",
        )

    conn = get_conn()
    try:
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
                conn.commit()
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
    finally:
        conn.close()

    return dict(row)


@router.post("/join", response_model=GroupResponse)
def join_group(
    payload: JoinGroupRequest,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    code = payload.invite_code.strip().upper()

    conn = get_conn()
    try:
        group = conn.execute(
            "SELECT id, name, invite_code, created_by FROM expense_groups WHERE invite_code = ?",
            (code,),
        ).fetchone()
        if group is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Invalid invite code",
            )

        try:
            conn.execute(
                "INSERT INTO members (group_id, user_id) VALUES (?, ?)",
                (group["id"], current_user["id"]),
            )
            conn.commit()
        except sqlite3.IntegrityError:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Already a member of this group",
            )
    finally:
        conn.close()

    return dict(group)


@router.get("", response_model=list[GroupResponse])
def list_groups(current_user: Annotated[dict, Depends(get_current_user)]):
    conn = get_conn()
    try:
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
    finally:
        conn.close()

    return [dict(r) for r in rows]


@router.get("/{group_id}/members", response_model=list[MemberResponse])
def list_group_members(
    group_id: int,
    current_user: Annotated[dict, Depends(get_current_user)],
):
    conn = get_conn()
    try:
        group = conn.execute(
            "SELECT id FROM expense_groups WHERE id = ?",
            (group_id,),
        ).fetchone()
        if group is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Group not found",
            )

        _require_member(conn, group_id, current_user["id"])

        rows = conn.execute(
            """
            SELECT u.id, u.name, u.email
            FROM users u
            JOIN members m ON m.user_id = u.id
            WHERE m.group_id = ?
            ORDER BY u.id ASC
            """,
            (group_id,),
        ).fetchall()
    finally:
        conn.close()

    return [dict(r) for r in rows]