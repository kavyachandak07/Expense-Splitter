import uuid

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import get_current_user
from app.auth.security import create_access_token, hash_password, verify_password
from app.database import get_db
from app.models.group import GroupInvite, GroupJoinRequest, GroupMember
from app.models.user import User
from app.schemas.auth import (
    TokenResponse,
    UserLoginRequest,
    UserRegisterRequest,
    UserResponse,
    UserSearchResult,
    UserUpdateRequest,
)

router = APIRouter(prefix="/api/auth", tags=["auth"])
users_router = APIRouter(prefix="/api/users", tags=["users"])


def _normalize_email(email: str) -> str:
    return email.strip().lower()


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegisterRequest, db: Session = Depends(get_db)) -> User:
    """Register a new user account with an Argon2-hashed password."""
    normalized_email = _normalize_email(payload.email)
    existing = db.scalar(select(User).where(User.email == normalized_email))
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    user = User(
        name=payload.name,
        email=normalized_email,
        password_hash=hash_password(payload.password),
        upi_id=payload.upi_id,
        is_discoverable=payload.is_discoverable,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        ) from exc
    db.refresh(user)
    return user


@router.post("/login", response_model=TokenResponse)
def login(payload: UserLoginRequest, db: Session = Depends(get_db)) -> TokenResponse:
    """Authenticate credentials and return a signed JWT Bearer token."""
    normalized_email = _normalize_email(payload.email)
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(subject=str(user.id))
    return TokenResponse(access_token=token, user=UserResponse.model_validate(user))


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    """Return the currently authenticated user's profile."""
    return current_user


@router.patch("/me", response_model=UserResponse)
def update_me(
    payload: UserUpdateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> User:
    """Update the authenticated user's display name, UPI ID, or search visibility."""
    if "name" in payload.model_fields_set and payload.name is not None:
        current_user.name = payload.name
    if "upi_id" in payload.model_fields_set:
        current_user.upi_id = payload.upi_id
    if "is_discoverable" in payload.model_fields_set and payload.is_discoverable is not None:
        current_user.is_discoverable = payload.is_discoverable

    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@users_router.get("/search", response_model=list[UserSearchResult])
def search_discoverable_users(
    q: str = Query(default="", max_length=100),
    group_id: uuid.UUID | None = Query(default=None),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[User]:
    """Search opt-in discoverable users (minimum 3 characters, capped at 5 results)."""
    term = q.strip().lower()
    non_wildcard = term.replace("%", "").replace("_", "").replace("\\", "")
    if len(term) < 3 or len(non_wildcard) < 3:
        return []

    excluded_ids: set[uuid.UUID] = {current_user.id}
    if group_id is not None:
        is_member = db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group_id,
                GroupMember.user_id == current_user.id,
            )
        )
        if is_member is not None:
            existing_members = db.scalars(
                select(GroupMember.user_id).where(GroupMember.group_id == group_id)
            ).all()
            pending_invitees = db.scalars(
                select(GroupInvite.invitee_id).where(
                    GroupInvite.group_id == group_id,
                    GroupInvite.status == "pending",
                )
            ).all()
            pending_requesters = db.scalars(
                select(GroupJoinRequest.requester_id).where(
                    GroupJoinRequest.group_id == group_id,
                    GroupJoinRequest.status == "pending",
                )
            ).all()
            excluded_ids.update(existing_members)
            excluded_ids.update(pending_invitees)
            excluded_ids.update(pending_requesters)

    matches = db.scalars(
        select(User)
        .where(
            User.is_discoverable.is_(True),
            User.id.notin_(excluded_ids),
            or_(
                func.lower(User.email).contains(term, autoescape=True),
                func.lower(User.name).contains(term, autoescape=True),
            ),
        )
        .order_by(User.email.asc())
        .limit(5)
    ).all()
    return list(matches)
