"""Groups: create, join with an invite code, and view.

Rule: only members can see a group. Every route that takes a group id must
go through member_group(), which checks that.
"""
import secrets

from fastapi import APIRouter, Depends, HTTPException, Path
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import current_user, public
from app.db import get_session
from app.models import Group, GroupMember, User

router = APIRouter(prefix="/api/groups")

# No 0/O or 1/I/L, so a code is easy to read out to a friend.
CODE_LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


class NewGroup(BaseModel):
    name: str


class JoinForm(BaseModel):
    code: str


def member_group(
    group_id: int = Path(ge=1, le=2_147_483_647),
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
) -> Group:
    """Return the group only if the logged-in user belongs to it."""
    if session.get(GroupMember, (group_id, user.id)) is None:
        # Same answer for "no such group" and "not yours": reveal nothing.
        raise HTTPException(404, "Group not found")
    return session.get(Group, group_id)


def members_of(group_id: int, session: Session) -> list[User]:
    """The group's members, in the order they joined."""
    query = (
        select(User)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(GroupMember.group_id == group_id)
        .order_by(GroupMember.joined_at, User.id)
    )
    return list(session.scalars(query))


@router.get("")
def my_groups(user: User = Depends(current_user), session: Session = Depends(get_session)):
    query = (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(GroupMember.user_id == user.id)
        .order_by(Group.id)
    )
    return [{"id": g.id, "name": g.name} for g in session.scalars(query)]


@router.post("", status_code=201)
def create_group(
    form: NewGroup,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    name = form.name.strip()
    if not 1 <= len(name) <= 60:
        raise HTTPException(400, "Group name: 1 to 60 characters")
    code = "".join(secrets.choice(CODE_LETTERS) for _ in range(8))
    group = Group(name=name, invite_code=code, created_by=user.id)
    session.add(group)
    session.flush()  # sends the group to the database so it gets an id
    session.add(GroupMember(group_id=group.id, user_id=user.id))
    session.commit()
    return {"id": group.id, "name": group.name}


@router.post("/join")
def join_group(
    form: JoinForm,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    code = form.code.strip().upper()
    group = session.scalar(select(Group).where(Group.invite_code == code))
    if group is None:
        raise HTTPException(404, "No group has that invite code")
    reply = {"id": group.id, "name": group.name}
    if session.get(GroupMember, (group.id, user.id)) is None:
        session.add(GroupMember(group_id=group.id, user_id=user.id))
        try:
            session.commit()
        except IntegrityError:  # joined twice at the same moment
            session.rollback()
    return reply


@router.get("/{group_id}")
def view_group(group: Group = Depends(member_group), session: Session = Depends(get_session)):
    return {
        "id": group.id,
        "name": group.name,
        "invite_code": group.invite_code,
        "members": [public(u) for u in members_of(group.id, session)],
    }
