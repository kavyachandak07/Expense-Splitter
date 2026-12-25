import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.core.security import decode_access_token
from app.db.session import get_db
from app.models.user import User
from app.services import auth_service

_bearer_scheme = HTTPBearer(auto_error=False)


def _unauthorized(detail: str = "Could not validate credentials.") -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Validate the Bearer JWT and return the authenticated User from MySQL."""
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized("Authentication credentials were not provided.")

    try:
        payload = decode_access_token(credentials.credentials)
        subject = payload.get("sub")
        user_id = int(subject)
        token_version = payload.get("ver")
    except (jwt.PyJWTError, TypeError, ValueError) as exc:
        raise _unauthorized("Invalid or expired authentication token.") from exc

    user = auth_service.get_user_by_id(db, user_id)
    if user is None:
        raise _unauthorized("Authenticated user no longer exists.")

    if (
        not isinstance(token_version, int)
        or isinstance(token_version, bool)
        or token_version != user.token_version
    ):
        raise _unauthorized("Invalid or expired authentication token.")

    return user


__all__ = ["get_current_user", "get_db"]
