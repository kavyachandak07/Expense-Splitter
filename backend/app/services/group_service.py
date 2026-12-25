from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models.expense import Expense
from app.models.group import Group, GroupMember, GroupRole
from app.models.settlement import Settlement
from app.models.user import User
from app.schemas.group import (
    GroupCreate,
    GroupDetailResponse,
    GroupMemberAdd,
    GroupMemberResponse,
    GroupSummaryResponse,
    GroupUpdate,
)
from app.services import auth_service


class GroupServiceError(Exception):
    """Base exception for group management domain errors."""


class GroupNotFoundError(GroupServiceError):
    """Raised when the requested group does not exist."""


class GroupMembershipRequiredError(GroupServiceError):
    """Raised when a non-member attempts to access a group."""


class GroupAdminRequiredError(GroupServiceError):
    """Raised when a non-admin member attempts an admin-only operation."""


class TargetUserNotFoundError(GroupServiceError):
    """Raised when a target user email does not match any registered user."""


class DuplicateGroupMemberError(GroupServiceError):
    """Raised when attempting to add a user who is already a group member."""


class GroupMemberNotFoundError(GroupServiceError):
    """Raised when the target user is not a member of the group."""


class LastAdminRemovalError(GroupServiceError):
    """Raised when attempting to remove the sole remaining admin of a group."""


class GroupHasFinancialRecordsError(GroupServiceError):
    """Raised when deleting a group that has dependent expenses or settlements."""


def _get_group_or_raise(db: Session, group_id: int) -> Group:
    group = db.scalar(select(Group).where(Group.id == group_id))
    if group is None:
        raise GroupNotFoundError("Group not found.")
    return group


def _get_membership(db: Session, group_id: int, user_id: int) -> GroupMember | None:
    return db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )


def _require_member(
    db: Session,
    group_id: int,
    user_id: int,
) -> tuple[Group, GroupMember]:
    group = _get_group_or_raise(db, group_id)
    membership = _get_membership(db, group_id, user_id)
    if membership is None:
        raise GroupMembershipRequiredError("You are not a member of this group.")
    return group, membership


def _require_admin(
    db: Session,
    group_id: int,
    user_id: int,
) -> tuple[Group, GroupMember]:
    group, membership = _require_member(db, group_id, user_id)
    if membership.role != GroupRole.ADMIN:
        raise GroupAdminRequiredError("Only group admins can perform this action.")
    return group, membership


def _to_member_response(membership: GroupMember) -> GroupMemberResponse:
    return GroupMemberResponse(
        user_id=membership.user.id,
        name=membership.user.name,
        email=membership.user.email,
        role=membership.role,
        joined_at=membership.joined_at,
    )


def _build_group_detail(
    db: Session,
    group: Group,
    my_role: GroupRole,
) -> GroupDetailResponse:
    memberships = db.scalars(
        select(GroupMember)
        .options(joinedload(GroupMember.user))
        .where(GroupMember.group_id == group.id)
        .order_by(GroupMember.joined_at.asc(), GroupMember.id.asc())
    ).all()

    return GroupDetailResponse(
        id=group.id,
        name=group.name,
        description=group.description,
        created_by=group.created_by,
        my_role=my_role,
        created_at=group.created_at,
        updated_at=group.updated_at,
        members=[_to_member_response(m) for m in memberships],
    )


def create_group(
    db: Session,
    current_user: User,
    payload: GroupCreate,
) -> GroupDetailResponse:
    """Create a group and add the creator as its initial admin in one transaction."""
    group = Group(
        name=payload.name,
        description=payload.description,
        created_by=current_user.id,
    )
    try:
        db.add(group)
        db.flush()

        membership = GroupMember(
            group_id=group.id,
            user_id=current_user.id,
            role=GroupRole.ADMIN,
        )
        db.add(membership)
        db.commit()
    except Exception:
        db.rollback()
        raise

    db.refresh(group)
    return _build_group_detail(db, group, GroupRole.ADMIN)


def list_user_groups(db: Session, current_user: User) -> list[GroupSummaryResponse]:
    """Return all groups the authenticated user belongs to, including their role."""
    member_counts_subq = (
        select(
            GroupMember.group_id.label("group_id"),
            func.count(GroupMember.id).label("member_count"),
        )
        .group_by(GroupMember.group_id)
        .subquery()
    )

    rows = db.execute(
        select(
            Group,
            GroupMember.role,
            member_counts_subq.c.member_count,
        )
        .join(GroupMember, GroupMember.group_id == Group.id)
        .join(member_counts_subq, member_counts_subq.c.group_id == Group.id)
        .where(GroupMember.user_id == current_user.id)
        .order_by(Group.created_at.desc(), Group.id.desc())
    ).all()

    return [
        GroupSummaryResponse(
            id=group.id,
            name=group.name,
            description=group.description,
            created_by=group.created_by,
            my_role=role,
            member_count=member_count,
            created_at=group.created_at,
            updated_at=group.updated_at,
        )
        for group, role, member_count in rows
    ]


def get_group_details(
    db: Session,
    current_user: User,
    group_id: int,
) -> GroupDetailResponse:
    """Return group details and member list for an authenticated group member."""
    group, membership = _require_member(db, group_id, current_user.id)
    return _build_group_detail(db, group, membership.role)


def add_group_member(
    db: Session,
    current_user: User,
    group_id: int,
    payload: GroupMemberAdd,
) -> GroupMemberResponse:
    """Add an existing registered user to the group with the `member` role."""
    _require_admin(db, group_id, current_user.id)

    target_user = auth_service.get_user_by_email(db, str(payload.email))
    if target_user is None:
        raise TargetUserNotFoundError("User with this email was not found.")

    if _get_membership(db, group_id, target_user.id) is not None:
        raise DuplicateGroupMemberError("User is already a member of this group.")

    membership = GroupMember(
        group_id=group_id,
        user_id=target_user.id,
        role=GroupRole.MEMBER,
    )
    db.add(membership)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise DuplicateGroupMemberError(
            "User is already a member of this group."
        ) from exc

    db.refresh(membership)
    return GroupMemberResponse(
        user_id=target_user.id,
        name=target_user.name,
        email=target_user.email,
        role=membership.role,
        joined_at=membership.joined_at,
    )


def remove_group_member(
    db: Session,
    current_user: User,
    group_id: int,
    target_user_id: int,
) -> None:
    """Remove a member from a group while preventing removal of the last admin."""
    _require_admin(db, group_id, current_user.id)

    target_membership = _get_membership(db, group_id, target_user_id)
    if target_membership is None:
        raise GroupMemberNotFoundError("User is not a member of this group.")

    if target_membership.role == GroupRole.ADMIN:
        admin_count = db.scalar(
            select(func.count(GroupMember.id)).where(
                GroupMember.group_id == group_id,
                GroupMember.role == GroupRole.ADMIN,
            )
        )
        if admin_count is not None and admin_count <= 1:
            raise LastAdminRemovalError(
                "Cannot remove the last admin from the group."
            )

    db.delete(target_membership)
    db.commit()


def update_group(
    db: Session,
    current_user: User,
    group_id: int,
    payload: GroupUpdate,
) -> GroupDetailResponse:
    """Update group name and/or description (admin only)."""
    group, membership = _require_admin(db, group_id, current_user.id)

    if "name" in payload.model_fields_set and payload.name is not None:
        group.name = payload.name
    if "description" in payload.model_fields_set:
        group.description = payload.description

    db.commit()
    db.refresh(group)
    return _build_group_detail(db, group, membership.role)


def delete_group(
    db: Session,
    current_user: User,
    group_id: int,
) -> None:
    """Delete an empty group (admin only), blocking silent deletion of financial data."""
    group, _ = _require_admin(db, group_id, current_user.id)

    has_expenses = db.scalar(
        select(Expense.id).where(Expense.group_id == group_id).limit(1)
    )
    has_settlements = db.scalar(
        select(Settlement.id).where(Settlement.group_id == group_id).limit(1)
    )
    if has_expenses is not None or has_settlements is not None:
        raise GroupHasFinancialRecordsError(
            "Cannot delete a group that has recorded expenses or settlements."
        )

    db.delete(group)
    db.commit()
