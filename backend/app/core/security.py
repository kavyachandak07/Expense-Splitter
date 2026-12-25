from datetime import UTC, datetime, timedelta
import hashlib
import secrets
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError, VerifyMismatchError

from app.core.config import settings

_password_hasher = PasswordHasher()


def _get_jwt_secret() -> str:
    """Validate and return the configured JWT signing secret."""
    secret = settings.JWT_SECRET_KEY.strip()
    if len(secret) < 32:
        raise RuntimeError(
            "JWT_SECRET_KEY must be configured with at least 32 characters."
        )
    return secret


def hash_password(password: str) -> str:
    """Hash a plaintext password using Argon2id."""
    return _password_hasher.hash(password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored Argon2 hash."""
    try:
        return _password_hasher.verify(password_hash, plain_password)
    except (VerifyMismatchError, VerificationError, InvalidHashError):
        return False


def needs_password_rehash(password_hash: str) -> bool:
    """Return True if an existing Argon2 hash should be upgraded."""
    return _password_hasher.check_needs_rehash(password_hash)


def create_access_token(
    subject: str | int,
    expires_delta: timedelta | None = None,
    token_version: int = 0,
) -> str:
    """Create a signed JWT access token for the given user subject."""
    secret = _get_jwt_secret()
    now = datetime.now(UTC)
    expire = now + (
        expires_delta
        if expires_delta is not None
        else timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    )
    payload: dict[str, Any] = {
        "sub": str(subject),
        "type": "access",
        "ver": int(token_version),
        "iat": now,
        "exp": expire,
    }
    return jwt.encode(payload, secret, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict[str, Any]:
    """Decode and validate a JWT access token, raising PyJWTError on failure."""
    secret = _get_jwt_secret()
    payload = jwt.decode(
        token,
        secret,
        algorithms=[settings.JWT_ALGORITHM],
        options={"require": ["exp", "sub"]},
    )
    if payload.get("type") != "access":
        raise jwt.InvalidTokenError("Invalid token type.")
    return payload


def generate_password_reset_token() -> str:
    """Generate a cryptographically secure URL-safe password reset token."""
    return secrets.token_urlsafe(32)


def hash_reset_token(token: str) -> str:
    """Return the SHA-256 hex digest of a plaintext password reset token."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()
