from datetime import datetime, timezone
import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, aliased

from app.auth.dependencies import (
    get_current_user,
    require_group_admin,
    require_group_member,
    require_group_owner,
)
from app.database import get_db
from app.models.group import (
    Group,
    GroupActivity,
    GroupInvite,
    GroupJoinRequest,
    GroupMember,
    generate_join_code,
    utcnow,
)
from app.models.user import User
from app.schemas.group import (
    GroupActivityResponse,
    GroupCreateRequest,
    GroupDetailResponse,
    GroupInviteCreateRequest,
    GroupJoinRequestResponse,
    GroupLookupResponse,
    GroupMemberResponse,
    GroupMemberRoleUpdateRequest,
    GroupPendingInviteResponse,
    GroupSummaryResponse,
    JoinRequestCreateRequest,
    TransferOwnershipRequest,
)
from app.services.ledger import (
    compute_group_balances,
    get_user_net_balances_by_group,
    lock_group_for_update,
    record_group_activity,
)

router = APIRouter(prefix="/api/groups", tags=["groups"])

_ROLE_SORT_ORDER = {"owner": 0, "co_admin": 1, "member": 2}


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _is_activity_unread(
    activity: GroupActivity,
    viewer_user_id: uuid.UUID,
    seen_at: datetime,
) -> bool:
    if activity.actor_id == viewer_user_id:
        return False
    return _as_utc(activity.created_at) > _as_utc(seen_at)


def _fetch_unread_activity_counts(
    db: Session,
    viewer_user_id: uuid.UUID,
    group_ids: list[uuid.UUID],
) -> dict[uuid.UUID, int]:
    if not group_ids:
        return {}
    rows = db.execute(
        select(GroupActivity.group_id, func.count(GroupActivity.id))
        .join(
            GroupMember,
            (GroupMember.group_id == GroupActivity.group_id)
            & (GroupMember.user_id == viewer_user_id),
        )
        .where(
            GroupActivity.group_id.in_(group_ids),
            or_(GroupActivity.actor_id.is_(None), GroupActivity.actor_id != viewer_user_id),
            GroupActivity.created_at
            > func.coalesce(GroupMember.last_activity_seen_at, GroupMember.joined_at),
        )
        .group_by(GroupActivity.group_id)
    ).all()
    return {gid: int(cnt) for gid, cnt in rows}


def _require_locked_membership(
    db: Session,
    group_id: uuid.UUID,
    user_id: uuid.UUID,
    allowed_roles: tuple[str, ...] | None = None,
    forbidden_detail: str = "You are not authorized to perform this action",
) -> GroupMember:
    """Lock the group row and re-verify the caller's live membership/role."""
    lock_group_for_update(db, group_id)
    membership = db.scalar(
        select(GroupMember)
        .where(GroupMember.group_id == group_id, GroupMember.user_id == user_id)
        .execution_options(populate_existing=True)
    )
    if membership is None or (allowed_roles is not None and membership.role not in allowed_roles):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=forbidden_detail)
    return membership


def _generate_unique_join_code(db: Session) -> str:
    for _ in range(10):
        candidate = generate_join_code()
        exists = db.scalar(select(Group.id).where(Group.join_code == candidate))
        if exists is None:
            return candidate
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Could not generate a unique group code",
    )


def fetch_group_members(db: Session, group_id: uuid.UUID) -> list[GroupMemberResponse]:
    rows = db.execute(
        select(GroupMember, User)
        .join(User, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group_id)
        .order_by(GroupMember.joined_at.asc(), User.name.asc())
    ).all()

    members = [
        GroupMemberResponse(
            user_id=user.id,
            name=user.name,
            email=user.email,
            upi_id=user.upi_id,
            role=membership.role,  # type: ignore[arg-type]
            joined_at=membership.joined_at,
        )
        for membership, user in rows
    ]
    members.sort(key=lambda m: (_ROLE_SORT_ORDER.get(m.role, 9), m.name.lower()))
    return members


def fetch_pending_group_invites(
    db: Session, group_id: uuid.UUID
) -> list[GroupPendingInviteResponse]:
    invitee_user = aliased(User)
    inviter_user = aliased(User)
    rows = db.execute(
        select(GroupInvite, invitee_user, inviter_user)
        .join(invitee_user, GroupInvite.invitee_id == invitee_user.id)
        .join(inviter_user, GroupInvite.invited_by == inviter_user.id)
        .where(
            GroupInvite.group_id == group_id,
            GroupInvite.status == "pending",
        )
        .order_by(GroupInvite.created_at.desc())
    ).all()

    return [
        GroupPendingInviteResponse(
            id=invite.id,
            group_id=invite.group_id,
            invitee_id=invitee.id,
            invitee_name=invitee.name,
            invitee_email=invitee.email,
            invited_by=inviter.id,
            invited_by_name=inviter.name,
            message=invite.message,
            status=invite.status,
            created_at=invite.created_at,
        )
        for invite, invitee, inviter in rows
    ]


def fetch_pending_join_requests(
    db: Session, group_id: uuid.UUID
) -> list[GroupJoinRequestResponse]:
    rows = db.execute(
        select(GroupJoinRequest, User)
        .join(User, GroupJoinRequest.requester_id == User.id)
        .where(
            GroupJoinRequest.group_id == group_id,
            GroupJoinRequest.status == "pending",
        )
        .order_by(GroupJoinRequest.created_at.desc())
    ).all()

    return [
        GroupJoinRequestResponse(
            id=req.id,
            group_id=req.group_id,
            requester_id=requester.id,
            requester_name=requester.name,
            requester_email=requester.email,
            message=req.message,
            status=req.status,
            created_at=req.created_at,
        )
        for req, requester in rows
    ]


def build_group_detail(
    db: Session,
    group: Group,
    viewer_user_id: uuid.UUID,
) -> GroupDetailResponse:
    members = fetch_group_members(db, group.id)
    viewer_membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == viewer_user_id,
        )
    )
    my_role = viewer_membership.role if viewer_membership else "member"
    is_admin = my_role in ("owner", "co_admin")
    unread_count = _fetch_unread_activity_counts(db, viewer_user_id, [group.id]).get(group.id, 0)

    return GroupDetailResponse(
        id=group.id,
        name=group.name,
        description=group.description,
        join_code=group.join_code,
        my_role=my_role,  # type: ignore[arg-type]
        created_by=group.created_by,
        created_at=group.created_at,
        unread_activity_count=unread_count,
        members=members,
        pending_invites=fetch_pending_group_invites(db, group.id) if is_admin else [],
        pending_join_requests=fetch_pending_join_requests(db, group.id) if is_admin else [],
    )


@router.get("/lookup", response_model=GroupLookupResponse)
def lookup_group_by_code(
    code: str = Query(min_length=4, max_length=16),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupLookupResponse:
    """Look up minimal safe metadata for a group using its exact permanent join code."""
    normalized_code = code.strip().upper()
    group = db.scalar(select(Group).where(Group.join_code == normalized_code))
    if group is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No group found with that code",
        )

    member_count = int(
        db.scalar(
            select(func.count(GroupMember.user_id)).where(GroupMember.group_id == group.id)
        )
        or 0
    )
    already_member = (
        db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group.id,
                GroupMember.user_id == current_user.id,
            )
        )
        is not None
    )
    has_pending_request = (
        db.scalar(
            select(GroupJoinRequest).where(
                GroupJoinRequest.group_id == group.id,
                GroupJoinRequest.requester_id == current_user.id,
                GroupJoinRequest.status == "pending",
            )
        )
        is not None
    )
    has_pending_invite = (
        db.scalar(
            select(GroupInvite).where(
                GroupInvite.group_id == group.id,
                GroupInvite.invitee_id == current_user.id,
                GroupInvite.status == "pending",
            )
        )
        is not None
    )

    return GroupLookupResponse(
        group_id=group.id,
        name=group.name,
        description=group.description,
        member_count=member_count,
        already_member=already_member,
        has_pending_request=has_pending_request,
        has_pending_invite=has_pending_invite,
    )


@router.post(
    "/join-requests",
    response_model=GroupJoinRequestResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_join_request(
    payload: JoinRequestCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupJoinRequestResponse:
    """Send a join request to a group using its permanent code (requires admin approval)."""
    group = db.scalar(select(Group).where(Group.join_code == payload.join_code))
    if group is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No group found with that code",
        )

    lock_group_for_update(db, group.id)

    already_member = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == current_user.id,
        )
    )
    if already_member is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You are already a member of this group",
        )

    existing_request = db.scalar(
        select(GroupJoinRequest).where(
            GroupJoinRequest.group_id == group.id,
            GroupJoinRequest.requester_id == current_user.id,
            GroupJoinRequest.status == "pending",
        )
    )
    if existing_request is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending join request for this group",
        )

    existing_invite = db.scalar(
        select(GroupInvite).where(
            GroupInvite.group_id == group.id,
            GroupInvite.invitee_id == current_user.id,
            GroupInvite.status == "pending",
        )
    )
    if existing_invite is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending invitation to this group—accept it from your dashboard",
        )

    join_req = GroupJoinRequest(
        group_id=group.id,
        requester_id=current_user.id,
        status="pending",
        message=payload.message,
    )
    db.add(join_req)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You already have a pending join request for this group",
        ) from exc
    db.refresh(join_req)

    return GroupJoinRequestResponse(
        id=join_req.id,
        group_id=join_req.group_id,
        requester_id=current_user.id,
        requester_name=current_user.name,
        requester_email=current_user.email,
        message=join_req.message,
        status=join_req.status,
        created_at=join_req.created_at,
    )


@router.post("", response_model=GroupDetailResponse, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: GroupCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Create a new group with a permanent join code and enroll the creator as owner."""
    group: Group | None = None
    for _ in range(10):
        candidate_group = Group(
            name=payload.name,
            description=payload.description,
            join_code=_generate_unique_join_code(db),
            created_by=current_user.id,
        )
        db.add(candidate_group)
        try:
            db.flush()
            now = utcnow()
            db.add(
                GroupMember(
                    group_id=candidate_group.id,
                    user_id=current_user.id,
                    role="owner",
                    last_activity_seen_at=now,
                )
            )
            record_group_activity(
                db,
                group_id=candidate_group.id,
                actor_id=current_user.id,
                event_type="group_created",
                message=f"{current_user.name} created the group",
            )
            db.commit()
            group = candidate_group
            break
        except IntegrityError:
            db.rollback()

    if group is None:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Could not generate a unique group code",
        )

    db.refresh(group)
    return build_group_detail(db, group, current_user.id)


@router.get("", response_model=list[GroupSummaryResponse])
def list_my_groups(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GroupSummaryResponse]:
    """List all groups that the current authenticated user belongs to."""
    member_counts_subquery = (
        select(
            GroupMember.group_id,
            func.count(GroupMember.user_id).label("member_count"),
        )
        .group_by(GroupMember.group_id)
        .subquery()
    )

    rows = db.execute(
        select(Group, GroupMember, member_counts_subquery.c.member_count)
        .join(GroupMember, Group.id == GroupMember.group_id)
        .join(member_counts_subquery, Group.id == member_counts_subquery.c.group_id)
        .where(GroupMember.user_id == current_user.id)
        .order_by(Group.created_at.desc())
    ).all()

    if not rows:
        return []

    group_ids = [group.id for group, _, _ in rows]
    unread_by_group = _fetch_unread_activity_counts(db, current_user.id, group_ids)
    balances_by_group = get_user_net_balances_by_group(db, current_user.id, group_ids)

    result: list[GroupSummaryResponse] = []
    for group, membership, member_count in rows:
        result.append(
            GroupSummaryResponse(
                id=group.id,
                name=group.name,
                description=group.description,
                join_code=group.join_code,
                my_role=membership.role,  # type: ignore[arg-type]
                created_by=group.created_by,
                created_at=group.created_at,
                member_count=member_count,
                unread_activity_count=unread_by_group.get(group.id, 0),
                my_net_balance_paise=balances_by_group.get(group.id, 0),
            )
        )
    return result


@router.get("/{group_id}", response_model=GroupDetailResponse)
def get_group_detail(
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Return group metadata, active members, and admin-only pending requests/invites."""
    return build_group_detail(db, group, current_user.id)


@router.post("/{group_id}/join-code/regenerate")
def regenerate_group_join_code(
    group: Group = Depends(require_group_admin),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Rotate the group's join code (owner or co-admin only)."""
    for _ in range(10):
        group.join_code = _generate_unique_join_code(db)
        db.add(group)
        try:
            db.commit()
            db.refresh(group)
            return {"join_code": group.join_code}
        except IntegrityError:
            db.rollback()
            group = db.get(Group, group.id) or group
    raise HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Could not generate a unique group code",
    )


@router.patch("/{group_id}/members/{target_user_id}/role", response_model=GroupMemberResponse)
def update_member_role(
    target_user_id: uuid.UUID,
    payload: GroupMemberRoleUpdateRequest,
    group: Group = Depends(require_group_owner),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberResponse:
    """Assign or remove the single Co-Admin role (strictly group creator only)."""
    if target_user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Group creator cannot change their own owner role",
        )

    _require_locked_membership(
        db,
        group.id,
        current_user.id,
        allowed_roles=("owner",),
        forbidden_detail="Only the group creator can manage co-admin roles",
    )
    target_membership = db.scalar(
        select(GroupMember)
        .where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == target_user_id,
        )
        .execution_options(populate_existing=True)
    )
    if target_membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User is not a member of this group",
        )

    if payload.role == "co_admin":
        existing_co_admin = db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group.id,
                GroupMember.role == "co_admin",
                GroupMember.user_id != target_user_id,
            )
        )
        if existing_co_admin is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This group already has 1 Co-Admin (maximum 2 admins including creator). Remove the existing Co-Admin first.",
            )

    target_user = db.get(User, target_user_id)
    assert target_user is not None

    if target_membership.role != payload.role:
        role_msg = (
            f"{current_user.name} promoted {target_user.name} to Co-Admin"
            if payload.role == "co_admin"
            else f"{current_user.name} removed Co-Admin role from {target_user.name}"
        )
        record_group_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            event_type="role_changed",
            message=role_msg,
        )

    target_membership.role = payload.role
    db.add(target_membership)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This group already has 1 Co-Admin (maximum 2 admins including creator). Remove the existing Co-Admin first.",
        ) from exc
    db.refresh(target_membership)

    return GroupMemberResponse(
        user_id=target_user.id,
        name=target_user.name,
        email=target_user.email,
        upi_id=target_user.upi_id,
        role=target_membership.role,  # type: ignore[arg-type]
        joined_at=target_membership.joined_at,
    )


@router.post("/{group_id}/transfer-ownership", response_model=GroupDetailResponse)
def transfer_group_ownership(
    payload: TransferOwnershipRequest,
    group: Group = Depends(require_group_owner),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Transfer the Owner role to another current group member (strictly owner only)."""
    if payload.new_owner_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You are already the owner of this group",
        )

    current_membership = _require_locked_membership(
        db,
        group.id,
        current_user.id,
        allowed_roles=("owner",),
        forbidden_detail="Only the group owner can transfer ownership",
    )
    target_membership = db.scalar(
        select(GroupMember)
        .where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == payload.new_owner_id,
        )
        .execution_options(populate_existing=True)
    )
    if target_membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected user is not a member of this group",
        )

    target_user = db.get(User, payload.new_owner_id)
    current_membership.role = "member"
    target_membership.role = "owner"
    db.add(current_membership)
    db.add(target_membership)
    if target_user is not None:
        record_group_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            event_type="ownership_transferred",
            message=f"{current_user.name} transferred ownership to {target_user.name}",
        )
    db.commit()
    return build_group_detail(db, group, current_user.id)


@router.post("/{group_id}/leave")
def leave_group(
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Leave a group after verifying net balance is zero and ownership rules are met."""
    lock_group_for_update(db, group.id)
    summary = compute_group_balances(db, group.id)
    my_balance = next(
        (b.net_balance_paise for b in summary.balances if b.user_id == current_user.id),
        0,
    )
    if my_balance != 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Settle your group balance to ₹0.00 before leaving this group",
        )

    memberships = db.scalars(
        select(GroupMember).where(GroupMember.group_id == group.id)
    ).all()
    my_membership = next((m for m in memberships if m.user_id == current_user.id), None)
    if my_membership is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Membership not found")

    if len(memberships) == 1:
        db.delete(group)
        db.commit()
        return {"status": "group_deleted"}

    if my_membership.role == "owner":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Transfer group ownership to another member before leaving",
        )

    record_group_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        event_type="member_left",
        message=f"{current_user.name} left the group",
    )
    db.delete(my_membership)
    db.commit()
    return {"status": "left"}


@router.post(
    "/{group_id}/invites",
    response_model=GroupPendingInviteResponse,
    status_code=status.HTTP_201_CREATED,
)
def send_group_invite(
    payload: GroupInviteCreateRequest,
    group: Group = Depends(require_group_admin),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupPendingInviteResponse:
    """Send a pending group invitation to a registered user by email (owner or co-admin only)."""
    _require_locked_membership(
        db,
        group.id,
        current_user.id,
        allowed_roles=("owner", "co_admin"),
        forbidden_detail="Only the group owner or co-admin can send invitations",
    )
    normalized_email = payload.email.strip().lower()
    target_user = db.scalar(select(User).where(User.email == normalized_email))
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No registered user found with that email",
        )

    existing_membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == target_user.id,
        )
    )
    if existing_membership is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this group",
        )

    existing_pending = db.scalar(
        select(GroupInvite).where(
            GroupInvite.group_id == group.id,
            GroupInvite.invitee_id == target_user.id,
            GroupInvite.status == "pending",
        )
    )
    if existing_pending is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This user already has a pending invite to this group",
        )

    existing_join_req = db.scalar(
        select(GroupJoinRequest).where(
            GroupJoinRequest.group_id == group.id,
            GroupJoinRequest.requester_id == target_user.id,
            GroupJoinRequest.status == "pending",
        )
    )
    if existing_join_req is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This user already sent a join request—approve it in Join Requests",
        )

    invite = GroupInvite(
        group_id=group.id,
        invited_by=current_user.id,
        invitee_id=target_user.id,
        status="pending",
        message=payload.message,
    )
    db.add(invite)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This user already has a pending invite to this group",
        ) from exc
    db.refresh(invite)

    return GroupPendingInviteResponse(
        id=invite.id,
        group_id=invite.group_id,
        invitee_id=target_user.id,
        invitee_name=target_user.name,
        invitee_email=target_user.email,
        invited_by=current_user.id,
        invited_by_name=current_user.name,
        message=invite.message,
        status=invite.status,
        created_at=invite.created_at,
    )


@router.get("/{group_id}/invites", response_model=list[GroupPendingInviteResponse])
def list_group_pending_invites(
    group: Group = Depends(require_group_admin),
    db: Session = Depends(get_db),
) -> list[GroupPendingInviteResponse]:
    """List pending invitations for the group (owner or co-admin only)."""
    return fetch_pending_group_invites(db, group.id)


@router.delete("/{group_id}/invites/{invite_id}", status_code=status.HTTP_204_NO_CONTENT)
def cancel_group_invite(
    invite_id: uuid.UUID,
    group: Group = Depends(require_group_admin),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Cancel a pending invitation before it is accepted (owner or co-admin only)."""
    _require_locked_membership(
        db,
        group.id,
        current_user.id,
        allowed_roles=("owner", "co_admin"),
        forbidden_detail="Only the group owner or co-admin can cancel invitations",
    )
    invite = db.scalar(
        select(GroupInvite)
        .where(
            GroupInvite.id == invite_id,
            GroupInvite.group_id == group.id,
        )
        .execution_options(populate_existing=True)
    )
    if invite is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found")
    if invite.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot cancel an invite that is already {invite.status}",
        )

    invite.status = "cancelled"
    invite.responded_at = utcnow()
    db.add(invite)
    db.commit()
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{group_id}/join-requests", response_model=list[GroupJoinRequestResponse])
def list_group_join_requests(
    group: Group = Depends(require_group_admin),
    db: Session = Depends(get_db),
) -> list[GroupJoinRequestResponse]:
    """List pending user-initiated join requests for the group (owner or co-admin only)."""
    return fetch_pending_join_requests(db, group.id)


@router.post("/{group_id}/join-requests/{request_id}/approve", response_model=GroupMemberResponse)
def approve_group_join_request(
    request_id: uuid.UUID,
    group: Group = Depends(require_group_admin),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberResponse:
    """Approve a pending join request and enroll the requester as a member (owner or co-admin)."""
    _require_locked_membership(
        db,
        group.id,
        current_user.id,
        allowed_roles=("owner", "co_admin"),
        forbidden_detail="Only the group owner or co-admin can approve join requests",
    )
    join_req = db.scalar(
        select(GroupJoinRequest)
        .where(
            GroupJoinRequest.id == request_id,
            GroupJoinRequest.group_id == group.id,
        )
        .execution_options(populate_existing=True)
    )
    if join_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Join request not found")
    if join_req.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Join request has already been {join_req.status}",
        )

    requester = db.get(User, join_req.requester_id)
    if requester is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Requester not found")

    now = utcnow()
    join_req.status = "approved"
    join_req.reviewed_by = current_user.id
    join_req.responded_at = now
    db.add(join_req)

    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == requester.id,
        )
    )
    if membership is None:
        membership = GroupMember(
            group_id=group.id,
            user_id=requester.id,
            role="member",
            last_activity_seen_at=now,
        )
        db.add(membership)
        record_group_activity(
            db,
            group_id=group.id,
            actor_id=requester.id,
            event_type="member_joined",
            message=f"{requester.name} joined the group (approved by {current_user.name})",
        )

    db.commit()
    db.refresh(membership)

    return GroupMemberResponse(
        user_id=requester.id,
        name=requester.name,
        email=requester.email,
        upi_id=requester.upi_id,
        role=membership.role,  # type: ignore[arg-type]
        joined_at=membership.joined_at,
    )


@router.post("/{group_id}/join-requests/{request_id}/reject")
def reject_group_join_request(
    request_id: uuid.UUID,
    group: Group = Depends(require_group_admin),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Reject a pending join request (owner or co-admin only)."""
    _require_locked_membership(
        db,
        group.id,
        current_user.id,
        allowed_roles=("owner", "co_admin"),
        forbidden_detail="Only the group owner or co-admin can reject join requests",
    )
    join_req = db.scalar(
        select(GroupJoinRequest)
        .where(
            GroupJoinRequest.id == request_id,
            GroupJoinRequest.group_id == group.id,
        )
        .execution_options(populate_existing=True)
    )
    if join_req is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Join request not found")
    if join_req.status != "pending":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Join request has already been {join_req.status}",
        )

    join_req.status = "rejected"
    join_req.reviewed_by = current_user.id
    join_req.responded_at = utcnow()
    db.add(join_req)
    db.commit()
    return {"status": "rejected"}


@router.get("/{group_id}/activities", response_model=list[GroupActivityResponse])
def list_group_activities(
    limit: int = Query(default=200, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GroupActivityResponse]:
    """List chronological join/leave/role activity with per-user unread indicators."""
    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == current_user.id,
        )
    )
    seen_at = (
        membership.last_activity_seen_at or membership.joined_at
        if membership
        else utcnow()
    )
    activities = db.scalars(
        select(GroupActivity)
        .where(GroupActivity.group_id == group.id)
        .order_by(GroupActivity.created_at.desc(), GroupActivity.id.desc())
        .offset(offset)
        .limit(limit)
    ).all()

    return [
        GroupActivityResponse(
            id=item.id,
            group_id=item.group_id,
            event_type=item.event_type,
            message=item.message,
            created_at=item.created_at,
            is_unread=_is_activity_unread(item, current_user.id, seen_at),
        )
        for item in activities
    ]


@router.post("/{group_id}/activities/mark-seen")
def mark_group_activities_seen(
    group: Group = Depends(require_group_member),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> dict[str, int]:
    """Mark all current group activity entries as seen by the authenticated user."""
    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == current_user.id,
        )
    )
    if membership is not None:
        membership.last_activity_seen_at = utcnow()
        db.add(membership)
        db.commit()
    return {"unread_count": 0}
