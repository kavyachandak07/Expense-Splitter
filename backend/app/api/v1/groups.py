import re
import secrets
from collections import defaultdict
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.rate_limit import rate_limit_dependency
from app.core.validators import CleanEmail
from app.db.models import ActivityLog, Group, GroupMember, Invite, Profile
from app.db.session import get_db
from app.domain.balances import compute_group_balances_map, compute_group_spend_map

router = APIRouter(prefix="/groups", tags=["groups"])
invites_router = APIRouter(prefix="/invites", tags=["invites"])

GroupType = Literal["room", "trip", "mess", "club", "other"]
MemberRole = Literal["admin", "member"]
InviteStatus = Literal["active", "expired", "revoked", "archived"]

INVITE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
INVITE_CODE_REGEX = re.compile(r"^[A-Z0-9-]{4,32}$")


class GroupCreateIn(BaseModel):
    """Payload to create a new expense-splitting group."""

    name: str = Field(min_length=2, max_length=120)
    group_type: GroupType = "trip"
    simplify_debts: bool = True

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Group name must be at least 2 characters.")
        return cleaned


class GroupUpdateIn(BaseModel):
    """Payload to rename, change type/settings, or archive/unarchive a group."""

    name: str | None = Field(default=None, min_length=2, max_length=120)
    group_type: GroupType | None = None
    simplify_debts: bool | None = None
    archived: bool | None = None

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Group name must be at least 2 characters.")
        return cleaned


class GroupAddMemberIn(BaseModel):
    """Payload to add an existing verified user to a group by email."""

    email: CleanEmail
    role: MemberRole = "member"


class GroupMemberRoleUpdateIn(BaseModel):
    """Payload to promote or demote an active group member."""

    role: MemberRole


class InviteCreateIn(BaseModel):
    """Payload to generate a group invite code & link."""

    expires_in_hours: int = Field(default=168, ge=1, le=720)


class MemberPreviewOut(BaseModel):
    """Lightweight member avatar summary rendered on group list cards."""

    user_id: UUID
    full_name: str
    avatar_url: str | None


class GroupMemberOut(BaseModel):
    """Detailed active group member record including role and net balance."""

    user_id: UUID
    email: str
    full_name: str
    upi_id: str | None
    avatar_url: str | None
    role: str
    net_paise: int
    joined_at: datetime


class InviteOut(BaseModel):
    """Group invite link/code metadata with live validity status."""

    id: UUID
    group_id: UUID
    code: str
    invite_path: str
    created_by: UUID
    expires_at: datetime
    revoked_at: datetime | None
    status: InviteStatus
    created_at: datetime


class GroupSummaryOut(BaseModel):
    """Group card payload returned by GET /api/v1/groups."""

    id: UUID
    name: str
    group_type: str
    simplify_debts: bool
    archived_at: datetime | None
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    my_role: str
    my_net_paise: int
    total_spend_paise: int
    member_count: int
    preview_members: list[MemberPreviewOut]


class GroupsOverviewOut(BaseModel):
    """List of groups along with aggregate user balance metrics."""

    groups: list[GroupSummaryOut]
    total_net_paise: int
    you_are_owed_paise: int
    you_owe_paise: int
    active_groups_count: int
    archived_groups_count: int


class GroupDetailOut(BaseModel):
    """Full group detail including members, role permissions, balances, and invites."""

    id: UUID
    name: str
    group_type: str
    simplify_debts: bool
    archived_at: datetime | None
    created_by: UUID
    created_at: datetime
    updated_at: datetime
    my_role: str
    my_net_paise: int
    total_spend_paise: int
    members: list[GroupMemberOut]
    invites: list[InviteOut]


class InvitePreviewOut(BaseModel):
    """Safe preview metadata shown at /join/:code before accepting."""

    code: str
    group_id: UUID
    group_name: str
    group_type: str
    member_count: int
    created_by_name: str
    expires_at: datetime
    status: InviteStatus
    is_already_member: bool


class LeaveGroupOut(BaseModel):
    """Confirmation returned after leaving a group."""

    left: bool
    group_id: UUID


def _as_utc(dt: datetime) -> datetime:
    return dt.replace(tzinfo=UTC) if dt.tzinfo is None else dt.astimezone(UTC)


def _compute_invite_status(invite: Invite, group: Group) -> InviteStatus:
    if group.archived_at is not None or group.deleted_at is not None:
        return "archived"
    if invite.revoked_at is not None:
        return "revoked"
    if _as_utc(invite.expires_at) <= datetime.now(UTC):
        return "expired"
    return "active"


def _to_invite_out(invite: Invite, group: Group) -> InviteOut:
    return InviteOut(
        id=invite.id,
        group_id=invite.group_id,
        code=invite.code,
        invite_path=f"/join/{invite.code}",
        created_by=invite.created_by,
        expires_at=invite.expires_at,
        revoked_at=invite.revoked_at,
        status=_compute_invite_status(invite, group),
        created_at=invite.created_at,
    )


def _normalize_invite_code(raw_code: str) -> str:
    cleaned = raw_code.strip().upper()
    if not INVITE_CODE_REGEX.fullmatch(cleaned):
        raise ApiError(404, "invite_not_found", "Invite code was not found.")
    return cleaned


def _generate_invite_code() -> str:
    part1 = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(4))
    part2 = "".join(secrets.choice(INVITE_ALPHABET) for _ in range(4))
    return f"SPL-{part1}-{part2}"


async def _record_activity(
    db: AsyncSession,
    *,
    group_id: UUID,
    actor_id: UUID,
    action: str,
    entity_type: str,
    entity_id: UUID,
    metadata: dict[str, Any] | None = None,
) -> None:
    db.add(
        ActivityLog(
            group_id=group_id,
            actor_id=actor_id,
            action=action,
            entity_type=entity_type,
            entity_id=entity_id,
            metadata_json=metadata or {},
        )
    )


async def _require_group_membership(
    db: AsyncSession,
    group_id: UUID,
    user_id: UUID,
    *,
    require_admin: bool = False,
    require_unarchived: bool = False,
) -> tuple[Group, GroupMember]:
    row = (
        await db.execute(
            select(Group, GroupMember)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(
                Group.id == group_id,
                Group.deleted_at.is_(None),
                GroupMember.user_id == user_id,
                GroupMember.deleted_at.is_(None),
            )
        )
    ).first()
    if row is None:
        group_exists = await db.scalar(
            select(func.count())
            .select_from(Group)
            .where(Group.id == group_id, Group.deleted_at.is_(None))
        )
        if not group_exists:
            raise ApiError(404, "group_not_found", "Group was not found.")
        raise ApiError(403, "forbidden", "You are not a member of this group.")

    group, membership = row
    if require_admin and membership.role != "admin":
        raise ApiError(
            403,
            "admin_required",
            "Only group admins can perform this action.",
        )
    if require_unarchived and group.archived_at is not None:
        raise ApiError(
            409,
            "group_archived",
            "Unarchive this group before making changes.",
        )
    return group, membership


async def _ensure_another_admin_remains(
    db: AsyncSession,
    *,
    group_id: UUID,
    leaving_or_demoting_user_id: UUID,
) -> None:
    active_members = (
        await db.scalars(
            select(GroupMember).where(
                GroupMember.group_id == group_id,
                GroupMember.deleted_at.is_(None),
            )
        )
    ).all()
    other_members = [
        m for m in active_members if m.user_id != leaving_or_demoting_user_id
    ]
    if not other_members:
        return
    if not any(m.role == "admin" for m in other_members):
        raise ApiError(
            409,
            "last_admin",
            "Promote another member to admin before leaving or stepping down.",
        )


async def _build_group_detail(
    db: AsyncSession,
    group: Group,
    caller_membership: GroupMember,
) -> GroupDetailOut:
    member_rows = (
        await db.execute(
            select(GroupMember, Profile)
            .join(Profile, Profile.id == GroupMember.user_id)
            .where(
                GroupMember.group_id == group.id,
                GroupMember.deleted_at.is_(None),
            )
        )
    ).all()

    balances_map = await compute_group_balances_map(db, [group.id])
    spend_map = await compute_group_spend_map(db, [group.id])
    group_balances = balances_map.get(group.id, {})

    members = [
        GroupMemberOut(
            user_id=profile.id,
            email=profile.email,
            full_name=profile.full_name,
            upi_id=profile.upi_id,
            avatar_url=profile.avatar_url,
            role=membership.role,
            net_paise=group_balances.get(profile.id, 0),
            joined_at=membership.created_at,
        )
        for membership, profile in member_rows
    ]
    members.sort(key=lambda m: (0 if m.role == "admin" else 1, m.full_name.lower()))

    invites = (
        await db.scalars(
            select(Invite)
            .where(Invite.group_id == group.id, Invite.deleted_at.is_(None))
            .order_by(Invite.created_at.desc())
        )
    ).all()

    return GroupDetailOut(
        id=group.id,
        name=group.name,
        group_type=group.group_type,
        simplify_debts=group.simplify_debts,
        archived_at=group.archived_at,
        created_by=group.created_by,
        created_at=group.created_at,
        updated_at=group.updated_at,
        my_role=caller_membership.role,
        my_net_paise=group_balances.get(caller_membership.user_id, 0),
        total_spend_paise=spend_map.get(group.id, 0),
        members=members,
        invites=[_to_invite_out(inv, group) for inv in invites],
    )


@router.get("", response_model=GroupsOverviewOut)
async def list_my_groups(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    include_archived: Annotated[bool, Query()] = False,
) -> GroupsOverviewOut:
    """List groups for the authenticated user with batch-loaded balances and previews."""
    rows = (
        await db.execute(
            select(Group, GroupMember)
            .join(GroupMember, GroupMember.group_id == Group.id)
            .where(
                GroupMember.user_id == current_user.id,
                GroupMember.deleted_at.is_(None),
                Group.deleted_at.is_(None),
            )
            .order_by(Group.updated_at.desc())
        )
    ).all()

    active_count = sum(1 for group, _ in rows if group.archived_at is None)
    archived_count = len(rows) - active_count

    filtered_rows = (
        rows
        if include_archived
        else [
            (group, membership) for group, membership in rows if group.archived_at is None
        ]
    )

    all_group_ids = [group.id for group, _ in rows]
    balances_map = await compute_group_balances_map(db, all_group_ids)

    total_net_paise = 0
    you_are_owed_paise = 0
    you_owe_paise = 0
    for gid in all_group_ids:
        net = balances_map.get(gid, {}).get(current_user.id, 0)
        total_net_paise += net
        if net > 0:
            you_are_owed_paise += net
        elif net < 0:
            you_owe_paise += -net

    visible_ids = [group.id for group, _ in filtered_rows]
    spend_map = await compute_group_spend_map(db, visible_ids)

    previews_by_group: dict[UUID, list[MemberPreviewOut]] = defaultdict(list)
    if visible_ids:
        member_profile_rows = (
            await db.execute(
                select(
                    GroupMember.group_id,
                    Profile.id,
                    Profile.full_name,
                    Profile.avatar_url,
                )
                .join(Profile, Profile.id == GroupMember.user_id)
                .where(
                    GroupMember.group_id.in_(visible_ids),
                    GroupMember.deleted_at.is_(None),
                )
                .order_by(GroupMember.created_at.asc())
            )
        ).all()
        for gid, uid, full_name, avatar_url in member_profile_rows:
            previews_by_group[gid].append(
                MemberPreviewOut(user_id=uid, full_name=full_name, avatar_url=avatar_url)
            )

    summaries = [
        GroupSummaryOut(
            id=group.id,
            name=group.name,
            group_type=group.group_type,
            simplify_debts=group.simplify_debts,
            archived_at=group.archived_at,
            created_by=group.created_by,
            created_at=group.created_at,
            updated_at=group.updated_at,
            my_role=membership.role,
            my_net_paise=balances_map.get(group.id, {}).get(current_user.id, 0),
            total_spend_paise=spend_map.get(group.id, 0),
            member_count=len(previews_by_group.get(group.id, ())),
            preview_members=previews_by_group.get(group.id, [])[:5],
        )
        for group, membership in filtered_rows
    ]

    return GroupsOverviewOut(
        groups=summaries,
        total_net_paise=total_net_paise,
        you_are_owed_paise=you_are_owed_paise,
        you_owe_paise=you_owe_paise,
        active_groups_count=active_count,
        archived_groups_count=archived_count,
    )


@router.post(
    "",
    response_model=GroupDetailOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def create_group(
    payload: GroupCreateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Create a new group and enroll the creator as its initial admin."""
    group = Group(
        name=payload.name,
        group_type=payload.group_type,
        simplify_debts=payload.simplify_debts,
        created_by=current_user.id,
    )
    db.add(group)
    await db.flush()

    membership = GroupMember(
        group_id=group.id,
        user_id=current_user.id,
        role="admin",
    )
    db.add(membership)
    await _record_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        action="group.created",
        entity_type="group",
        entity_id=group.id,
        metadata={"name": group.name, "group_type": group.group_type},
    )
    await db.flush()
    await db.refresh(group)
    await db.refresh(membership)
    return await _build_group_detail(db, group, membership)


@router.get("/{group_id}", response_model=GroupDetailOut)
async def get_group_detail(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Return detailed metadata, members, net balances, and invites for a group member."""
    group, membership = await _require_group_membership(db, group_id, current_user.id)
    return await _build_group_detail(db, group, membership)


@router.patch(
    "/{group_id}",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def update_group(
    group_id: UUID,
    payload: GroupUpdateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Admin-only update of group name, type, simplify_debts toggle, or archive state."""
    group, membership = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True
    )
    fields = payload.model_fields_set

    if group.archived_at is not None and payload.archived is not False:
        raise ApiError(
            409,
            "group_archived",
            "Unarchive this group before editing its details.",
        )

    if "name" in fields and payload.name is not None and payload.name != group.name:
        old_name = group.name
        group.name = payload.name
        await _record_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            action="group.renamed",
            entity_type="group",
            entity_id=group.id,
            metadata={"from": old_name, "to": group.name},
        )
    if "group_type" in fields and payload.group_type is not None:
        group.group_type = payload.group_type
    if "simplify_debts" in fields and payload.simplify_debts is not None:
        group.simplify_debts = payload.simplify_debts
    if "archived" in fields and payload.archived is not None:
        if payload.archived and group.archived_at is None:
            group.archived_at = datetime.now(UTC)
            await _record_activity(
                db,
                group_id=group.id,
                actor_id=current_user.id,
                action="group.archived",
                entity_type="group",
                entity_id=group.id,
            )
        elif not payload.archived and group.archived_at is not None:
            group.archived_at = None
            await _record_activity(
                db,
                group_id=group.id,
                actor_id=current_user.id,
                action="group.unarchived",
                entity_type="group",
                entity_id=group.id,
            )

    await db.flush()
    await db.refresh(group)
    return await _build_group_detail(db, group, membership)


@router.post(
    "/{group_id}/archive",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def archive_group(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Admin-only action to archive a group cleanly."""
    group, membership = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True
    )
    if group.archived_at is None:
        group.archived_at = datetime.now(UTC)
        await _record_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            action="group.archived",
            entity_type="group",
            entity_id=group.id,
        )
        await db.flush()
        await db.refresh(group)
    return await _build_group_detail(db, group, membership)


@router.post(
    "/{group_id}/unarchive",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def unarchive_group(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Admin-only action to restore an archived group to active status."""
    group, membership = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True
    )
    if group.archived_at is not None:
        group.archived_at = None
        await _record_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            action="group.unarchived",
            entity_type="group",
            entity_id=group.id,
        )
        await db.flush()
        await db.refresh(group)
    return await _build_group_detail(db, group, membership)


@router.post(
    "/{group_id}/leave",
    response_model=LeaveGroupOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def leave_group(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> LeaveGroupOut:
    """Allow an active member to leave only when their group balance is zero."""
    group, membership = await _require_group_membership(db, group_id, current_user.id)
    balances_map = await compute_group_balances_map(db, [group.id])
    my_balance = balances_map.get(group.id, {}).get(current_user.id, 0)
    if my_balance != 0:
        raise ApiError(
            409,
            "nonzero_balance",
            "Settle your group balance to ₹0.00 before leaving this group.",
            details={"net_paise": my_balance},
        )

    if membership.role == "admin":
        await _ensure_another_admin_remains(
            db, group_id=group.id, leaving_or_demoting_user_id=current_user.id
        )

    membership.deleted_at = datetime.now(UTC)
    await _record_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        action="member.left",
        entity_type="group_member",
        entity_id=membership.id,
    )
    await db.flush()
    return LeaveGroupOut(left=True, group_id=group.id)


@router.post(
    "/{group_id}/members",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def add_group_member(
    group_id: UUID,
    payload: GroupAddMemberIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Admin-only addition or reactivation of a verified SplitIt user by email."""
    group, caller_membership = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True, require_unarchived=True
    )
    normalized_email = str(payload.email).strip().lower()
    target_profile = await db.scalar(
        select(Profile).where(
            func.lower(Profile.email) == normalized_email,
            Profile.deleted_at.is_(None),
        )
    )
    if target_profile is None:
        raise ApiError(
            404,
            "member_not_found",
            "No verified SplitIt user matches that email. Share an invite link instead.",
        )

    existing = await db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == target_profile.id,
        )
    )
    if existing is not None and existing.deleted_at is None:
        raise ApiError(409, "already_member", "That user is already in this group.")

    if existing is not None:
        existing.deleted_at = None
        existing.role = payload.role
        member_row = existing
    else:
        member_row = GroupMember(
            group_id=group.id,
            user_id=target_profile.id,
            role=payload.role,
        )
        db.add(member_row)
    await db.flush()

    await _record_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        action="member.added",
        entity_type="group_member",
        entity_id=member_row.id,
        metadata={"user_id": str(target_profile.id), "role": payload.role},
    )
    await db.flush()
    return await _build_group_detail(db, group, caller_membership)


@router.patch(
    "/{group_id}/members/{member_user_id}",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def update_group_member_role(
    group_id: UUID,
    member_user_id: UUID,
    payload: GroupMemberRoleUpdateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Admin-only promotion/demotion guarding against leaving a group without admins."""
    group, caller_membership = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True, require_unarchived=True
    )
    target = await db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == member_user_id,
            GroupMember.deleted_at.is_(None),
        )
    )
    if target is None:
        raise ApiError(404, "member_not_found", "Group member was not found.")

    if target.role == "admin" and payload.role == "member":
        await _ensure_another_admin_remains(
            db, group_id=group.id, leaving_or_demoting_user_id=member_user_id
        )

    if target.role != payload.role:
        old_role = target.role
        target.role = payload.role
        await _record_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            action="member.role_changed",
            entity_type="group_member",
            entity_id=target.id,
            metadata={
                "user_id": str(member_user_id),
                "from": old_role,
                "to": payload.role,
            },
        )
        await db.flush()
        await db.refresh(caller_membership)

    return await _build_group_detail(db, group, caller_membership)


@router.delete(
    "/{group_id}/members/{member_user_id}",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("groups_write", 30, 60))],
)
async def remove_group_member(
    group_id: UUID,
    member_user_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Admin-only removal of a member whose net balance is strictly zero."""
    group, caller_membership = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True, require_unarchived=True
    )
    if member_user_id == current_user.id:
        raise ApiError(
            400,
            "use_leave_endpoint",
            "Use Leave group to exit a group yourself.",
        )

    target = await db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == member_user_id,
            GroupMember.deleted_at.is_(None),
        )
    )
    if target is None:
        raise ApiError(404, "member_not_found", "Group member was not found.")

    balances_map = await compute_group_balances_map(db, [group.id])
    target_balance = balances_map.get(group.id, {}).get(member_user_id, 0)
    if target_balance != 0:
        raise ApiError(
            409,
            "nonzero_balance",
            "A member can only be removed once their balance is ₹0.00.",
            details={"net_paise": target_balance},
        )

    if target.role == "admin":
        await _ensure_another_admin_remains(
            db, group_id=group.id, leaving_or_demoting_user_id=member_user_id
        )

    target.deleted_at = datetime.now(UTC)
    await _record_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        action="member.removed",
        entity_type="group_member",
        entity_id=target.id,
        metadata={"user_id": str(member_user_id)},
    )
    await db.flush()
    return await _build_group_detail(db, group, caller_membership)


@router.post(
    "/{group_id}/invites",
    response_model=InviteOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("invites_write", 20, 60))],
)
async def create_group_invite(
    group_id: UUID,
    payload: InviteCreateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InviteOut:
    """Admin-only creation of an expiring invite code & shareable link."""
    group, _ = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True, require_unarchived=True
    )

    code = _generate_invite_code()
    for _ in range(5):
        exists = await db.scalar(
            select(func.count()).select_from(Invite).where(Invite.code == code)
        )
        if not exists:
            break
        code = _generate_invite_code()

    invite = Invite(
        group_id=group.id,
        code=code,
        created_by=current_user.id,
        expires_at=datetime.now(UTC) + timedelta(hours=payload.expires_in_hours),
    )
    db.add(invite)
    await db.flush()

    await _record_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        action="invite.created",
        entity_type="invite",
        entity_id=invite.id,
        metadata={"expires_in_hours": payload.expires_in_hours},
    )
    await db.flush()
    await db.refresh(invite)
    return _to_invite_out(invite, group)


@router.post(
    "/{group_id}/invites/{invite_id}/revoke",
    response_model=InviteOut,
    dependencies=[Depends(rate_limit_dependency("invites_write", 20, 60))],
)
async def revoke_group_invite(
    group_id: UUID,
    invite_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InviteOut:
    """Admin-only revocation of an active invite code."""
    group, _ = await _require_group_membership(
        db, group_id, current_user.id, require_admin=True
    )
    invite = await db.scalar(
        select(Invite).where(
            Invite.id == invite_id,
            Invite.group_id == group.id,
            Invite.deleted_at.is_(None),
        )
    )
    if invite is None:
        raise ApiError(404, "invite_not_found", "Invite was not found.")

    if invite.revoked_at is None:
        invite.revoked_at = datetime.now(UTC)
        await _record_activity(
            db,
            group_id=group.id,
            actor_id=current_user.id,
            action="invite.revoked",
            entity_type="invite",
            entity_id=invite.id,
        )
        await db.flush()
        await db.refresh(invite)

    return _to_invite_out(invite, group)


async def _load_invite_context(db: AsyncSession, code: str) -> tuple[Invite, Group, str]:
    normalized = _normalize_invite_code(code)
    row = (
        await db.execute(
            select(Invite, Group, Profile.full_name)
            .join(Group, Group.id == Invite.group_id)
            .join(Profile, Profile.id == Invite.created_by)
            .where(
                func.upper(Invite.code) == normalized,
                Invite.deleted_at.is_(None),
                Group.deleted_at.is_(None),
            )
        )
    ).first()
    if row is None:
        raise ApiError(404, "invite_not_found", "Invite code or link was not found.")
    return row[0], row[1], row[2]


@invites_router.get("/{code}", response_model=InvitePreviewOut)
async def preview_invite(
    code: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> InvitePreviewOut:
    """Return safe group preview metadata for /join/:code before accepting."""
    normalized = _normalize_invite_code(code)
    member_count_sq = (
        select(func.count())
        .select_from(GroupMember)
        .where(GroupMember.group_id == Group.id, GroupMember.deleted_at.is_(None))
        .correlate(Group)
        .scalar_subquery()
    )
    already_member_sq = (
        select(func.count())
        .select_from(GroupMember)
        .where(
            GroupMember.group_id == Group.id,
            GroupMember.user_id == current_user.id,
            GroupMember.deleted_at.is_(None),
        )
        .correlate(Group)
        .scalar_subquery()
    )
    row = (
        await db.execute(
            select(
                Invite,
                Group,
                Profile.full_name,
                member_count_sq,
                already_member_sq,
            )
            .join(Group, Group.id == Invite.group_id)
            .join(Profile, Profile.id == Invite.created_by)
            .where(
                func.upper(Invite.code) == normalized,
                Invite.deleted_at.is_(None),
                Group.deleted_at.is_(None),
            )
        )
    ).first()
    if row is None:
        raise ApiError(404, "invite_not_found", "Invite code or link was not found.")

    invite, group, inviter_name, member_count, already_member_count = row

    return InvitePreviewOut(
        code=invite.code,
        group_id=group.id,
        group_name=group.name,
        group_type=group.group_type,
        member_count=int(member_count or 0),
        created_by_name=inviter_name,
        expires_at=invite.expires_at,
        status=_compute_invite_status(invite, group),
        is_already_member=bool(already_member_count),
    )


@invites_router.post(
    "/{code}/join",
    response_model=GroupDetailOut,
    dependencies=[Depends(rate_limit_dependency("invites_join", 20, 60))],
)
async def join_via_invite(
    code: str,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> GroupDetailOut:
    """Accept an active group invite code/link and become a group member."""
    invite, group, _ = await _load_invite_context(db, code)

    existing = await db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group.id,
            GroupMember.user_id == current_user.id,
        )
    )
    if existing is not None and existing.deleted_at is None:
        return await _build_group_detail(db, group, existing)

    invite_status = _compute_invite_status(invite, group)
    if invite_status == "archived":
        raise ApiError(409, "group_archived", "This group has been archived.")
    if invite_status == "revoked":
        raise ApiError(410, "invite_revoked", "This invite link has been revoked.")
    if invite_status == "expired":
        raise ApiError(410, "invite_expired", "This invite link has expired.")

    if existing is not None:
        existing.deleted_at = None
        existing.role = "member"
        membership = existing
    else:
        membership = GroupMember(
            group_id=group.id,
            user_id=current_user.id,
            role="member",
        )
        db.add(membership)
    await db.flush()

    await _record_activity(
        db,
        group_id=group.id,
        actor_id=current_user.id,
        action="member.joined",
        entity_type="group_member",
        entity_id=membership.id,
        metadata={"invite_id": str(invite.id)},
    )
    await db.flush()
    await db.refresh(membership)
    return await _build_group_detail(db, group, membership)
