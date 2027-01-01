"""Shared permission checks."""

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Group, GroupMember, User


def get_group(db: Session, group_id: int, user: User, lock: bool = False) -> Group:
    """Return the group if the user is in it.

    lock=True makes other changes to this group's money wait for this one, so two
    people clicking at the same moment cannot settle the same debt twice.
    """
    query = (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(Group.id == group_id, GroupMember.user_id == user.id)
    )
    if lock:
        query = query.with_for_update(of=Group)
    group = db.scalar(query)
    if not group:
        raise HTTPException(404, "Group not found")
    return group


def member_ids(db: Session, group_id: int) -> set[int]:
    return set(db.scalars(select(GroupMember.user_id).where(GroupMember.group_id == group_id)))
