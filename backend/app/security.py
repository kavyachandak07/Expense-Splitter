"""Password hashing (bcrypt) and login tokens (JWT).

Nothing here knows about HTTP or the database, so each function is easy to test on its own.
"""

import secrets
from datetime import UTC, datetime, timedelta
from functools import lru_cache

import bcrypt
import jwt

from app.config import get_settings

JWT_ALGORITHM = "HS256"

# bcrypt only looks at the first 72 bytes of a password, so longer ones are rejected at signup.
MAX_PASSWORD_BYTES = 72


class InvalidTokenError(Exception):
    """The token is malformed, expired, or was not signed by us."""


def hash_password(password: str) -> str:
    salt = bcrypt.gensalt(rounds=get_settings().bcrypt_rounds)
    return bcrypt.hashpw(password.encode("utf-8"), salt).decode("ascii")


def verify_password(password: str, password_hash: str) -> bool:
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > MAX_PASSWORD_BYTES:
        return False  # can't belong to any account, and newer bcrypt versions raise on it
    return bcrypt.checkpw(password_bytes, password_hash.encode("ascii"))


@lru_cache
def _hash_of_no_password() -> str:
    return hash_password(secrets.token_hex(16))


def pretend_to_verify(password: str) -> None:
    """Take as long as a real check. Otherwise a fast "wrong password" would reveal that there is
    no account with this email."""
    verify_password(password, _hash_of_no_password())


def create_access_token(user_id: int) -> str:
    settings = get_settings()
    now = datetime.now(UTC)
    claims = {
        "sub": str(user_id),  # "subject": who the token is about (the JWT spec wants a string)
        "iat": now,
        "exp": now + timedelta(minutes=settings.access_token_expire_minutes),
    }
    return jwt.encode(claims, settings.jwt_secret, algorithm=JWT_ALGORITHM)


def decode_access_token(token: str) -> int:
    """Check the signature and expiry, then return the user id stored in the token."""
    try:
        claims = jwt.decode(
            token,
            get_settings().jwt_secret,
            algorithms=[JWT_ALGORITHM],  # never trust the algorithm named inside the token
            options={"require": ["sub", "exp"]},
        )
        return int(claims["sub"])
    except (jwt.InvalidTokenError, ValueError) as error:
        raise InvalidTokenError from error
