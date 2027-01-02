import uuid

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.security import decode_access_token
from app.database import get_db
from app.models.group import Group, GroupMember
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str = "Could not validate credentials") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Resolve and authenticate the current user from the Authorization Bearer JWT."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Missing bearer token")

    try:
        payload = decode_access_token(credentials.credentials)
        sub = payload.get("sub")
        if not sub:
            raise _unauthorized()
        user_id = uuid.UUID(str(sub))
    except (jwt.PyJWTError, ValueError) as exc:
        raise _unauthorized() from exc

    user = db.get(User, user_id)
    if user is None:
        raise _unauthorized("User not found")
    return user


def _resolve_group_and_membership(
    db: Session,
    group_id: uuid.UUID,
    user_id: uuid.UUID,
) -> tuple[Group, GroupMember]:
    group = db.get(Group, group_id)
    if group is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Group not found")

    membership = db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
        )
    )
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You are not a member of this group",
        )
    return group, membership


def require_group_member(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Group:
    """Verify the group exists and the authenticated user is a member (IDOR protection)."""
    group, _ = _resolve_group_and_membership(db, group_id, current_user.id)
    return group


def require_group_admin(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Group:
    """Verify the authenticated user is the group owner or co-admin."""
    group, membership = _resolve_group_and_membership(db, group_id, current_user.id)
    if membership.role not in ("owner", "co_admin"):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the group owner or co-admin can perform this action",
        )
    return group


def require_group_owner(
    group_id: uuid.UUID,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Group:
    """Verify the authenticated user is strictly the group creator (co-admins are rejected)."""
    group, membership = _resolve_group_and_membership(db, group_id, current_user.id)
    if membership.role != "owner":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only the group creator can manage co-admin roles",
        )
    return group
