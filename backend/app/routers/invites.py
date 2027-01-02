import uuid

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.database import get_db
from app.models.group import Group, GroupInvite, GroupJoinRequest, GroupMember, utcnow
from app.models.user import User
from app.routers.groups import build_group_detail
from app.services.ledger import lock_group_for_update, record_group_activity
from app.schemas.group import (
    GroupDetailResponse,
    IncomingGroupInviteResponse,
    OutgoingJoinRequestResponse,
)

router = APIRouter(prefix="/api/invites", tags=["invites"])
join_requests_router = APIRouter(prefix="/api/join-requests", tags=["join-requests"])


@router.get("", response_model=list[IncomingGroupInviteResponse])
def list_my_pending_invites(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[IncomingGroupInviteResponse]:
    """List pending group invitations for the user without exposing internal group finances."""
    rows = db.execute(
        select(GroupInvite, Group, User)
        .join(Group, GroupInvite.group_id == Group.id)
        .join(User, GroupInvite.invited_by == User.id)
        .where(
            GroupInvite.invitee_id == current_user.id,
            GroupInvite.status == "pending",
        )
        .order_by(GroupInvite.created_at.desc())
    ).all()

    if not rows:
        return []

    group_ids = list({group.id for _, group, _ in rows})

    member_counts = {
        gid: int(cnt)
        for gid, cnt in db.execute(
            select(GroupMember.group_id, func.count(GroupMember.user_id))
            .where(GroupMember.group_id.in_(group_ids))
            .group_by(GroupMember.group_id)
        ).all()
    }

    return [
        IncomingGroupInviteResponse(
            id=invite.id,
            group_id=group.id,
            group_name=group.name,
            group_description=group.description,
            invited_by=inviter.id,
            inviter_name=inviter.name,
            inviter_email=inviter.email,
            member_count=member_counts.get(group.id, 0),
            message=invite.message,
            created_at=invite.created_at,
        )
        for invite, group, inviter in rows
    ]


def _get_locked_owned_pending_invite(
    db: Session,
    invite_id: uuid.UUID,
    user_id: uuid.UUID,
) -> GroupInvite:
    invite = db.get(GroupInvite, invite_id)
    if invite is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found")
    if invite.invitee_id != user_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to respond to this invite",
        )
    lock_group_for_update(db, invite.group_id)
    db.refresh(invite)
    if invite.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Invite has already been {invite.status}",
        )
    return invite


@router.post("/{invite_id}/accept", response_model=GroupDetailResponse)
def accept_group_invite(
    invite_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Accept a pending group invite and atomically join the group as a member."""
    invite = _get_locked_owned_pending_invite(db, invite_id, current_user.id)
    group = db.get(Group, invite.group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    now = utcnow()
    invite.status = "accepted"
    invite.responded_at = now
    db.add(invite)

    existing_membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == current_user.id,
        )
    )
    if existing_membership is None:
        inviter = db.get(User, invite.invited_by)
        inviter_label = inviter.name if inviter else "a member"
        db.add(
            GroupMember(
                group_id=group.id,
                user_id=current_user.id,
                role="member",
                last_activity_seen_at=now,
            )
        )
        record_group_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            event_type="member_joined",
            message=f"{current_user.name} joined the group (accepted invite from {inviter_label})",
        )

    db.commit()
    return build_group_detail(db, group, current_user.id)


@router.post("/{invite_id}/decline")
def decline_group_invite(
    invite_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Decline a pending group invite without joining the group."""
    invite = _get_locked_owned_pending_invite(db, invite_id, current_user.id)
    invite.status = "declined"
    invite.responded_at = utcnow()
    db.add(invite)
    db.commit()
    return {"status": "declined"}


@join_requests_router.get("", response_model=list[OutgoingJoinRequestResponse])
def list_my_join_requests(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[OutgoingJoinRequestResponse]:
    """List pending join requests sent by the current user."""
    rows = db.execute(
        select(GroupJoinRequest, Group)
        .join(Group, GroupJoinRequest.group_id == Group.id)
        .where(
            GroupJoinRequest.requester_id == current_user.id,
            GroupJoinRequest.status == "pending",
        )
        .order_by(GroupJoinRequest.created_at.desc())
    ).all()

    if not rows:
        return []

    group_ids = list({group.id for _, group in rows})
    member_counts = {
        gid: int(cnt)
        for gid, cnt in db.execute(
            select(GroupMember.group_id, func.count(GroupMember.user_id))
            .where(GroupMember.group_id.in_(group_ids))
            .group_by(GroupMember.group_id)
        ).all()
    }

    return [
        OutgoingJoinRequestResponse(
            id=req.id,
            group_id=group.id,
            group_name=group.name,
            group_description=group.description,
            member_count=member_counts.get(group.id, 0),
            message=req.message,
            status=req.status,
            created_at=req.created_at,
        )
        for req, group in rows
    ]


@join_requests_router.delete("/{request_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_my_join_request(
    request_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Cancel a pending join request created by the current user."""
    join_req = db.get(GroupJoinRequest, request_id)
    if join_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Join request not found")
    if join_req.requester_id != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not authorized to cancel this join request",
        )
    lock_group_for_update(db, join_req.group_id)
    db.refresh(join_req)
    if join_req.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel a join request that is already {join_req.status}",
        )

    join_req.status = "cancelled"
    join_req.responded_at = utcnow()
    db.add(join_req)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)
