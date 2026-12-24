"""Groups: create one, list mine, open one, add a member."""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.deps import CurrentUser, DbSession, MemberGroup
from app.models import Activity, ActivityKind, Group, GroupMember, User
from app.schemas import GroupCreate, GroupDetail, GroupSummary, MemberAdd, UserOut

router = APIRouter(prefix="/groups", tags=["groups"])


def build_group_detail(db: Session, group: Group) -> GroupDetail:
    """The group plus everyone in it, in the order they joined."""
    members = db.scalars(
        select(User)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group.id)
        .order_by(GroupMember.joined_at, User.id)
    )
    return GroupDetail(
        id=group.id,
        name=group.name,
        created_by_id=group.created_by_id,
        members=[UserOut.model_validate(user) for user in members],
    )


@router.post("", response_model=GroupDetail, status_code=status.HTTP_201_CREATED)
def create_group(data: GroupCreate, current_user: CurrentUser, db: DbSession) -> GroupDetail:
    group = Group(name=data.name, created_by_id=current_user.id)
    # The creator is the first member. Both rows are saved by the same commit, so a group
    # with nobody in it (which no one could ever open) cannot exist.
    group.members.append(GroupMember(user_id=current_user.id))
    db.add(group)
    db.flush()  # gives the group its id
    db.add(Activity(group_id=group.id, actor_id=current_user.id, kind=ActivityKind.GROUP_CREATED))
    db.commit()
    return build_group_detail(db, group)


@router.get("", response_model=list[GroupSummary])
def list_my_groups(current_user: CurrentUser, db: DbSession) -> list[GroupSummary]:
    """Every group the logged-in user belongs to, newest first."""
    my_group_ids = select(GroupMember.group_id).where(GroupMember.user_id == current_user.id)
    rows = db.execute(
        select(Group.id, Group.name, func.count(GroupMember.user_id).label("member_count"))
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(Group.id.in_(my_group_ids))
        .group_by(Group.id)
        .order_by(Group.id.desc())
    )
    return [GroupSummary(id=r.id, name=r.name, member_count=r.member_count) for r in rows]


@router.get("/{group_id}", response_model=GroupDetail)
def read_group(group: MemberGroup, db: DbSession) -> GroupDetail:
    return build_group_detail(db, group)


@router.post("/{group_id}/members", response_model=GroupDetail, status_code=status.HTTP_201_CREATED)
def add_member(
    data: MemberAdd, group: MemberGroup, current_user: CurrentUser, db: DbSession
) -> GroupDetail:
    """Add someone who already has an account. Any member may do this."""
    user = db.scalar(select(User).where(User.email == data.email))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account with this email. Ask them to sign up first",
        )

    db.add(GroupMember(group_id=group.id, user_id=user.id))
    db.add(
        Activity(
            group_id=group.id,
            actor_id=current_user.id,
            kind=ActivityKind.MEMBER_ADDED,
            person_id=user.id,
        )
    )
    group.balances_changed()  # the new person is in the list of balances, with ₹0
    try:
        db.commit()
    except IntegrityError:
        # The primary key (group_id, user_id) allows each person once, the same way the
        # UNIQUE email decides at signup.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This person is already in the group",
        ) from None
    return build_group_detail(db, group)
