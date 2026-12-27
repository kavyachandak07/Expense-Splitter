"""Groups: create one, list mine, open one, add a member, leave, delete."""

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.deps import CurrentUser, DbSession, MemberGroup, MemberGroupToChange
from app.models import Activity, ActivityKind, Group, GroupMember, User, utcnow
from app.routers.balances import work_out_balances
from app.schemas import GroupCreate, GroupDetail, GroupSummary, MemberAdd, UserOut

router = APIRouter(prefix="/groups", tags=["groups"])


def build_group_detail(db: Session, group: Group) -> GroupDetail:
    """The group plus everyone in it, in the order they joined."""
    rows = db.execute(
        select(User, GroupMember.left_at)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group.id)
        .order_by(GroupMember.joined_at, User.id)
    ).all()
    return GroupDetail(
        id=group.id,
        name=group.name,
        created_by_id=group.created_by_id,
        members=[UserOut.model_validate(user) for user, left_at in rows if left_at is None],
        former_members=[UserOut.model_validate(user) for user, left_at in rows if left_at],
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
    my_group_ids = select(GroupMember.group_id).where(
        GroupMember.user_id == current_user.id, GroupMember.left_at.is_(None)
    )
    rows = db.execute(
        select(Group.id, Group.name, func.count(GroupMember.user_id).label("member_count"))
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(Group.id.in_(my_group_ids), GroupMember.left_at.is_(None))
        .group_by(Group.id)
        .order_by(Group.id.desc())
    )
    return [GroupSummary(id=r.id, name=r.name, member_count=r.member_count) for r in rows]


@router.get("/{group_id}", response_model=GroupDetail)
def read_group(group: MemberGroup, db: DbSession) -> GroupDetail:
    return build_group_detail(db, group)


@router.post("/{group_id}/members", response_model=GroupDetail, status_code=status.HTTP_201_CREATED)
def add_member(
    data: MemberAdd, group: MemberGroupToChange, current_user: CurrentUser, db: DbSession
) -> GroupDetail:
    """Add someone who already has an account, or who left earlier. Any member may do this."""
    user = db.scalar(select(User).where(User.email == data.email))
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="No account with this email. Ask them to sign up first",
        )

    membership = db.get(GroupMember, (group.id, user.id))
    if membership is None:
        db.add(GroupMember(group_id=group.id, user_id=user.id))
    elif membership.left_at is not None:
        membership.left_at = None  # welcome back
    else:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This person is already in the group",
        )
    db.add(
        Activity(
            group_id=group.id,
            actor_id=current_user.id,
            kind=ActivityKind.MEMBER_ADDED,
            person_id=user.id,
        )
    )
    group.balances_changed()  # the new person is in the list of balances, with ₹0
    db.commit()
    return build_group_detail(db, group)


@router.delete("/{group_id}/members/me", status_code=status.HTTP_204_NO_CONTENT)
def leave_group(group: MemberGroupToChange, current_user: CurrentUser, db: DbSession) -> None:
    """Leave, but only with a balance of ₹0, so that nobody walks away from a debt."""
    if current_user.id == group.created_by_id:
        # Otherwise nobody would be left who may delete the group.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="You created this group, so you can't leave it. You can delete it instead",
        )
    balances = work_out_balances(db, group)
    if any(m.net_paise != 0 for m in balances.members if m.user_id == current_user.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Settle up first. You can leave once your balance is ₹0",
        )
    membership = db.get_one(GroupMember, (group.id, current_user.id))
    membership.left_at = utcnow()
    db.add(Activity(group_id=group.id, actor_id=current_user.id, kind=ActivityKind.MEMBER_LEFT))
    group.balances_changed()  # one person fewer in the list
    db.commit()


@router.delete("/{group_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_group(group: MemberGroupToChange, current_user: CurrentUser, db: DbSession) -> None:
    """Delete the group and everything in it, for everyone. This can't be undone."""
    if current_user.id != group.created_by_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the person who created this group can delete it",
        )
    if any(member.net_paise != 0 for member in work_out_balances(db, group).members):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Somebody still owes money. Settle up first, then you can delete the group",
        )
    # One DELETE. The database removes everything inside by itself (ON DELETE CASCADE).
    db.execute(delete(Group).where(Group.id == group.id))
    db.commit()
