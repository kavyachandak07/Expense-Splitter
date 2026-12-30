from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field

from app.auth import get_current_user
from app.db import get_conn

router = APIRouter(tags=["invites"])


class CreateInviteRequest(BaseModel):
    username: str = Field(min_length=1, max_length=32)


class InviteResponse(BaseModel):
    id: int
    group_id: int
    group_name: str
    invited_by_username: str
    status: str


def _is_group_leader(conn, group_id: int, user_id: int) -> bool:
    row = conn.execute(
        "SELECT created_by FROM expense_groups WHERE id = ?",
        (group_id,),
    ).fetchone()
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    if row["created_by"] is not None:
        return int(row["created_by"]) == int(user_id)
    first_member = conn.execute(
        "SELECT user_id FROM members WHERE group_id = ? ORDER BY user_id ASC LIMIT 1",
        (group_id,),
    ).fetchone()
    return first_member is not None and int(first_member["user_id"]) == int(user_id)


@router.post("/groups/{group_id}/invites", status_code=status.HTTP_201_CREATED)
def send_group_invite(
    group_id: int,
    payload: CreateInviteRequest,
    current_user: dict = Depends(get_current_user),
):
    target_username = payload.username.strip().lower()
    with get_conn() as conn:
        if not _is_group_leader(conn, group_id, current_user["id"]):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only the group leader can send invites",
            )

        target_user = conn.execute(
            "SELECT id, username FROM users WHERE lower(username) = ?",
            (target_username,),
        ).fetchone()
        if target_user is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="User does not exist",
            )

        already_member = conn.execute(
            "SELECT 1 FROM members WHERE group_id = ? AND user_id = ?",
            (group_id, target_user["id"]),
        ).fetchone()
        if already_member:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="User is already a member of this group",
            )

        existing_pending = conn.execute(
            """
            SELECT id FROM group_invites
            WHERE group_id = ? AND invited_user_id = ? AND status = 'pending'
            """,
            (group_id, target_user["id"]),
        ).fetchone()
        if existing_pending:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Invite is already pending",
            )

        cur = conn.execute(
            """
            INSERT INTO group_invites (group_id, invited_by, invited_user_id, status)
            VALUES (?, ?, ?, 'pending')
            """,
            (group_id, current_user["id"], target_user["id"]),
        )
        return {"id": cur.lastrowid, "status": "pending", "username": target_user["username"]}


@router.get("/invites/incoming", response_model=list[InviteResponse])
def list_incoming_invites(current_user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT
                gi.id,
                gi.group_id,
                eg.name AS group_name,
                u.username AS invited_by_username,
                gi.status
            FROM group_invites gi
            JOIN expense_groups eg ON eg.id = gi.group_id
            JOIN users u ON u.id = gi.invited_by
            WHERE gi.invited_user_id = ? AND gi.status = 'pending'
            ORDER BY gi.id DESC
            """,
            (current_user["id"],),
        ).fetchall()
        return [dict(r) for r in rows]


@router.post("/invites/{invite_id}/accept")
def accept_invite(invite_id: int, current_user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        invite = conn.execute(
            "SELECT id, group_id, invited_user_id, status FROM group_invites WHERE id = ?",
            (invite_id,),
        ).fetchone()
        if invite is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found")
        if int(invite["invited_user_id"]) != int(current_user["id"]):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your invite")
        if invite["status"] != "pending":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invite already handled")

        cur = conn.execute(
            """
            UPDATE group_invites
            SET status = 'accepted', responded_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'pending'
            """,
            (invite_id,),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invite already handled")
        conn.execute(
            "INSERT OR IGNORE INTO members (group_id, user_id) VALUES (?, ?)",
            (invite["group_id"], current_user["id"]),
        )
        return {"status": "accepted", "group_id": invite["group_id"]}


@router.post("/invites/{invite_id}/decline")
def decline_invite(invite_id: int, current_user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        invite = conn.execute(
            "SELECT id, invited_user_id, status FROM group_invites WHERE id = ?",
            (invite_id,),
        ).fetchone()
        if invite is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found")
        if int(invite["invited_user_id"]) != int(current_user["id"]):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not your invite")
        if invite["status"] != "pending":
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invite already handled")

        cur = conn.execute(
            """
            UPDATE group_invites
            SET status = 'declined', responded_at = CURRENT_TIMESTAMP
            WHERE id = ? AND status = 'pending'
            """,
            (invite_id,),
        )
        if cur.rowcount == 0:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Invite already handled")
        return {"status": "declined"}