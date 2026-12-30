import secrets

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models import Group, GroupMember, User
from app.schemas import (
    AddMemberRequest,
    GroupCreate,
    GroupDetailOut,
    GroupMemberOut,
    GroupSummaryOut,
    JoinGroupRequest,
)
from app.security import get_current_user
from app.services.balances import format_inr, get_user_group_summaries

router = APIRouter(prefix="/groups", tags=["Groups"])

# Exclude visually ambiguous characters (0, O, 1, I, L) so students do not
# misread invite codes when typed from a message or whiteboard.
INVITE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
INVITE_CODE_LENGTH = 6


def generate_invite_code(db: Session) -> str:
    """Generate a unique 6-character invite code, retrying on DB collision."""
    while True:
        code = "".join(
            secrets.choice(INVITE_CODE_ALPHABET) for _ in range(INVITE_CODE_LENGTH)
        )
        exists = db.query(Group.id).filter(Group.invite_code == code).first()
        if exists is None:
            return code


def _load_group_with_members(db: Session, group_id: int) -> Group | None:
    return (
        db.query(Group)
        .options(joinedload(Group.memberships).joinedload(GroupMember.user))
        .filter(Group.id == group_id)
        .first()
    )


def get_group_for_member(db: Session, group_id: int, user_id: int) -> Group:
    group = _load_group_with_members(db, group_id)
    if group is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Group not found",
        )
    if not any(m.user_id == user_id for m in group.memberships):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    return group


def _serialize_group_detail(group: Group) -> GroupDetailOut:
    members = [
        GroupMemberOut(
            id=membership.user.id,
            name=membership.user.name,
            email=membership.user.email,
            upi_id=membership.user.upi_id,
            joined_at=membership.joined_at,
        )
        for membership in sorted(group.memberships, key=lambda m: m.joined_at)
    ]
    return GroupDetailOut(
        id=group.id,
        name=group.name,
        description=group.description,
        category=group.category,
        invite_code=group.invite_code,
        created_by=group.created_by,
        created_at=group.created_at,
        members=members,
    )


def _add_member_and_return(db: Session, group: Group, user_id: int) -> GroupDetailOut:
    if any(m.user_id == user_id for m in group.memberships):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this group",
        )

    db.add(GroupMember(group_id=group.id, user_id=user_id))
    db.commit()

    # Expire cached memberships so the reloaded group includes the new member.
    db.expire(group, ["memberships"])
    updated_group = _load_group_with_members(db, group.id)
    return _serialize_group_detail(updated_group)


@router.post("", response_model=GroupDetailOut, status_code=status.HTTP_201_CREATED)
def create_group(
    payload: GroupCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = Group(
        name=payload.name,
        description=payload.description,
        category=payload.category,
        invite_code=generate_invite_code(db),
        created_by=current_user.id,
    )
    db.add(group)
    # flush() assigns group.id inside the open transaction so Group and the
    # creator's GroupMember row commit atomically together.
    db.flush()

    db.add(GroupMember(group_id=group.id, user_id=current_user.id))
    db.commit()

    created = _load_group_with_members(db, group.id)
    return _serialize_group_detail(created)


@router.get("", response_model=list[GroupSummaryOut])
def list_groups(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    # Filter via memberships.any(...) rather than joining GroupMember directly so
    # joinedload loads all members of each group for an accurate member_count.
    groups = (
        db.query(Group)
        .options(joinedload(Group.memberships))
        .filter(Group.memberships.any(GroupMember.user_id == current_user.id))
        .order_by(Group.created_at.desc())
        .all()
    )
    summaries = get_user_group_summaries(
        db, current_user.id, [group.id for group in groups]
    )
    return [
        GroupSummaryOut(
            id=group.id,
            name=group.name,
            description=group.description,
            category=group.category,
            invite_code=group.invite_code,
            created_by=group.created_by,
            created_at=group.created_at,
            member_count=len(group.memberships),
            my_balance_paise=summaries[group.id]["my_balance_paise"],
            total_spend_paise=summaries[group.id]["total_spend_paise"],
            expense_count=summaries[group.id]["expense_count"],
        )
        for group in groups
    ]


@router.post("/join", response_model=GroupDetailOut)
def join_group_by_code(
    payload: JoinGroupRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = (
        db.query(Group)
        .options(joinedload(Group.memberships).joinedload(GroupMember.user))
        .filter(Group.invite_code == payload.invite_code)
        .first()
    )
    if group is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Invalid invite code",
        )
    return _add_member_and_return(db, group, current_user.id)


@router.get("/{group_id}", response_model=GroupDetailOut)
def get_group(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)
    return _serialize_group_detail(group)


@router.post(
    "/{group_id}/members",
    response_model=GroupDetailOut,
    status_code=status.HTTP_201_CREATED,
)
def add_member_by_email(
    group_id: int,
    payload: AddMemberRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)

    target_user = db.query(User).filter(User.email == payload.email).first()
    if target_user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No user found with that email",
        )

    return _add_member_and_return(db, group, target_user.id)


@router.post("/{group_id}/regenerate-code", response_model=GroupDetailOut)
def regenerate_invite_code(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)
    if group.created_by != current_user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the group creator can reset the invite code",
        )

    group.invite_code = generate_invite_code(db)
    db.commit()
    db.expire(group, ["memberships"])
    updated = _load_group_with_members(db, group.id)
    return _serialize_group_detail(updated)


@router.delete("/{group_id}/leave")
def leave_group(
    group_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    group = get_group_for_member(db, group_id, current_user.id)
    summary = get_user_group_summaries(db, current_user.id, [group_id])[group_id]
    net_paise = summary["my_balance_paise"]

    if net_paise < 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot leave group while you owe {format_inr(abs(net_paise))}.",
        )
    if net_paise > 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot leave group while you are owed {format_inr(net_paise)}.",
        )

    member_count = len(group.memberships)

    if group.created_by == current_user.id and member_count > 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot leave while other members are in the group.",
        )

    if member_count == 1:
        # Deleting the group cascades to the remaining GroupMember row.
        db.delete(group)
        db.commit()
        return {"detail": "Group deleted"}

    membership = next(m for m in group.memberships if m.user_id == current_user.id)
    db.delete(membership)
    db.commit()
    return {"detail": "Left group"}
