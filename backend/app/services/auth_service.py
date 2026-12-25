from datetime import UTC, datetime, timedelta
import logging

from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import (
    create_access_token,
    generate_password_reset_token,
    hash_password,
    hash_reset_token,
    needs_password_rehash,
    verify_password,
)
from app.models.password_reset import PasswordResetToken
from app.models.user import User
from app.schemas.auth import TokenResponse, UserCreate, UserLogin
from app.services.email_service import send_password_reset_email

logger = logging.getLogger(__name__)


class EmailAlreadyRegisteredError(Exception):
    """Raised when attempting to register an email that already exists."""


class InvalidCredentialsError(Exception):
    """Raised when login credentials do not match an existing user."""


class InvalidResetTokenError(Exception):
    """Raised when a password reset token is invalid, expired, or already used."""


def _utc_now_naive() -> datetime:
    """Return current UTC time as a naive datetime for MySQL/SQLite consistency."""
    return datetime.now(UTC).replace(tzinfo=None)


def get_user_by_email(db: Session, email: str) -> User | None:
    """Return a user matching the given normalized email, or None."""
    normalized_email = email.strip().lower()
    return db.scalar(select(User).where(User.email == normalized_email))


def get_user_by_id(db: Session, user_id: int) -> User | None:
    """Return a user by primary key, or None."""
    return db.scalar(select(User).where(User.id == user_id))


def register_user(db: Session, payload: UserCreate) -> User:
    """Create a new user account with an Argon2-hashed password."""
    normalized_email = str(payload.email).strip().lower()
    if get_user_by_email(db, normalized_email) is not None:
        raise EmailAlreadyRegisteredError("A user with this email already exists.")

    user = User(
        name=payload.name,
        email=normalized_email,
        password_hash=hash_password(payload.password),
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise EmailAlreadyRegisteredError(
            "A user with this email already exists."
        ) from exc

    db.refresh(user)
    return user


def authenticate_user(db: Session, payload: UserLogin) -> User:
    """Verify user credentials and return the authenticated User."""
    user = get_user_by_email(db, str(payload.email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise InvalidCredentialsError("Invalid email or password.")

    if needs_password_rehash(user.password_hash):
        user.password_hash = hash_password(payload.password)
        db.commit()
        db.refresh(user)

    return user


def create_user_token(user: User) -> TokenResponse:
    """Issue a JWT bearer access token for the authenticated user."""
    access_token = create_access_token(
        subject=user.id,
        token_version=user.token_version,
    )
    return TokenResponse(access_token=access_token, token_type="bearer")


def request_password_reset(db: Session, email: str) -> None:
    """Generate and email a single-use password reset token if the user exists.

    Silently returns when the email is not registered to prevent user enumeration.
    """
    user = get_user_by_email(db, email)
    if user is None:
        return

    now = _utc_now_naive()
    expires_at = now + timedelta(minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES)

    # Invalidate any previously issued unused tokens for this user.
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )

    raw_token = generate_password_reset_token()
    reset_record = PasswordResetToken(
        user_id=user.id,
        token_hash=hash_reset_token(raw_token),
        expires_at=expires_at,
    )
    db.add(reset_record)
    db.commit()

    reset_url = (
        f"{settings.FRONTEND_BASE_URL.rstrip('/')}/reset-password?token={raw_token}"
    )
    try:
        send_password_reset_email(
            to_email=user.email,
            reset_url=reset_url,
            expires_minutes=settings.PASSWORD_RESET_EXPIRE_MINUTES,
        )
    except Exception:
        logger.exception("Failed to send password reset email.")


def reset_password(db: Session, token: str, new_password: str) -> None:
    """Validate a password reset token, update the password, and invalidate tokens."""
    token_hash = hash_reset_token(token.strip())
    reset_record = db.scalar(
        select(PasswordResetToken).where(PasswordResetToken.token_hash == token_hash)
    )
    now = _utc_now_naive()

    if (
        reset_record is None
        or reset_record.used_at is not None
        or reset_record.expires_at <= now
    ):
        raise InvalidResetTokenError(
            "This password reset link is invalid or has expired."
        )

    user = get_user_by_id(db, reset_record.user_id)
    if user is None:
        raise InvalidResetTokenError(
            "This password reset link is invalid or has expired."
        )

    user.password_hash = hash_password(new_password)
    user.token_version = (user.token_version or 0) + 1
    reset_record.used_at = now

    # Invalidate all other outstanding unused reset tokens for this user.
    db.execute(
        update(PasswordResetToken)
        .where(
            PasswordResetToken.user_id == user.id,
            PasswordResetToken.used_at.is_(None),
        )
        .values(used_at=now)
    )
    db.commit()
