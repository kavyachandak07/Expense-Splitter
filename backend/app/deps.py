"""Dependencies shared by the routers: database session, logged-in user, membership check."""

from typing import Annotated

from fastapi import Depends, HTTPException, Path, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy import select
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


def get_group_for_member(group_id: IdInUrl, current_user: CurrentUser, db: DbSession) -> Group:
    """Load the group named in the URL, but only if the logged-in user belongs to it."""
    group = db.scalar(
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(Group.id == group_id, GroupMember.user_id == current_user.id)
    )
    if group is None:
        # "Does not exist" and "exists, but you are not in it" get the same answer, so nobody
        # can find out which group ids are real by trying them one by one.
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")
    return group


MemberGroup = Annotated[Group, Depends(get_group_for_member)]


def load_member_ids(db: Session, group: Group) -> list[int]:
    """The id of everyone in the group, lowest first."""
    return list(
        db.scalars(
            select(GroupMember.user_id)
            .where(GroupMember.group_id == group.id)
            .order_by(GroupMember.user_id)
        )
    )
