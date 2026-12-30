"""Dependencies shared by the routers: database session, logged-in user, membership check."""

from typing import Annotated

from fastapi import Depends, HTTPException, Path, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import Select, select
from sqlalchemy.orm import Session

from app.db import get_db
from app.models import Group, GroupMember, User
from app.security import InvalidTokenError, decode_access_token

# Reads the "Authorization: Bearer <token>" header and answers 401 if it is missing.
# tokenUrl tells the /docs page where its "Authorize" button should log in.
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="auth/login")

DbSession = Annotated[Session, Depends(get_db)]


def get_current_user(token: Annotated[str, Depends(oauth2_scheme)], db: DbSession) -> User:
    """Turn the request's token into a User, or stop the request with 401."""
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired login, please log in again",
        headers={"WWW-Authenticate": "Bearer"},
    )
    try:
        user_id = decode_access_token(token)
    except InvalidTokenError:
        raise unauthorized from None

    user = db.get(User, user_id)
    if user is None:  # the account was deleted after the token was issued
        raise unauthorized
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]

# PostgreSQL's INTEGER column stops here. A bigger number in the URL gets a 422 instead of
# reaching the database and crashing the query.
MAX_ID = 2**31 - 1
IdInUrl = Annotated[int, Path(ge=1, le=MAX_ID)]


def _group_of_member(group_id: int, user: User) -> Select[tuple[Group]]:
    return (
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(Group.id == group_id, GroupMember.user_id == user.id, GroupMember.left_at.is_(None))
    )


def _found(group: Group | None) -> Group:
    if group is None:
        # "Does not exist" and "exists, but you are not in it" get the same answer, so nobody
        # can find out which group ids are real by trying them one by one.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    return group


def get_group_for_member(group_id: IdInUrl, current_user: CurrentUser, db: DbSession) -> Group:
    """Load the group named in the URL, but only if the logged-in user belongs to it."""
    return _found(db.scalar(_group_of_member(group_id, current_user)))


def get_group_to_change(group_id: IdInUrl, current_user: CurrentUser, db: DbSession) -> Group:
    """The same, and lock the group until this request commits, so that changes take turns.

    Otherwise Karan could leave with ₹0 in the very moment in which Riya adds a dinner with him.
    Each request would find everything in order, and together they would leave him with a debt in a
    group that he can't open any more.
    """
    return _found(db.scalar(_group_of_member(group_id, current_user).with_for_update()))


MemberGroup = Annotated[Group, Depends(get_group_for_member)]
MemberGroupToChange = Annotated[Group, Depends(get_group_to_change)]


def load_member_ids(db: Session, group: Group) -> list[int]:
    """The id of everyone who is in the group now, lowest first."""
    return list(
        db.scalars(
            select(GroupMember.user_id)
            .where(GroupMember.group_id == group.id, GroupMember.left_at.is_(None))
            .order_by(GroupMember.user_id)
        )
    )


def require_nobody_left(db: Session, group: Group, user_ids: set[int]) -> None:
    """Stop a change to an old expense or payment if someone in it has left the group.

    They left with a balance of exactly ₹0, and the change would give them a new debt.
    """
    names = db.scalars(
        select(User.name)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(
            GroupMember.group_id == group.id,
            GroupMember.user_id.in_(user_ids),
            GroupMember.left_at.is_not(None),
        )
        .order_by(User.id)
    ).all()
    if names:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"{names[0]} has left the group, so this can't be changed any more",
        )
