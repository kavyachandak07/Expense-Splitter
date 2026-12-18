import re
from datetime import UTC, datetime
from typing import Annotated, Any
from urllib.parse import urlparse
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import (
    AuthenticatedUser,
    SupabaseAdminGateway,
    get_current_user,
    get_supabase_admin,
)
from app.core.config import Settings, get_settings
from app.core.errors import ApiError
from app.core.media import validate_and_read_image_upload
from app.core.rate_limit import rate_limit_dependency
from app.db.models import (
    ActivityLog,
    Comment,
    Expense,
    ExpensePayer,
    ExpenseSplit,
    Friendship,
    Group,
    GroupMember,
    Invite,
    Notification,
    Profile,
    Settlement,
)
from app.db.session import get_db
from app.domain.balances import (
    compute_direct_friend_balances,
    compute_group_balances_map,
)

router = APIRouter(prefix="/me", tags=["me"])

UPI_ID_REGEX = re.compile(r"^[a-zA-Z0-9._-]{2,64}@[a-zA-Z0-9]{2,32}$")


class ProfileOut(BaseModel):
    """Public profile payload returned by /api/v1/me endpoints."""

    id: UUID
    email: str
    full_name: str
    upi_id: str | None
    avatar_url: str | None
    email_verified: bool = True
    created_at: datetime
    updated_at: datetime


class ProfileUpdateIn(BaseModel):
    """Validated payload for updating profile display name, UPI ID, or avatar URL."""

    full_name: str | None = Field(default=None, min_length=2, max_length=120)
    upi_id: str | None = Field(default=None, max_length=120)
    avatar_url: str | None = Field(default=None, max_length=1024)

    @field_validator("full_name")
    @classmethod
    def validate_full_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Display name must be at least 2 characters.")
        return cleaned

    @field_validator("upi_id")
    @classmethod
    def validate_upi_id(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if cleaned == "":
            return None
        if not UPI_ID_REGEX.fullmatch(cleaned):
            raise ValueError("Enter a valid UPI ID such as name@okaxis.")
        return cleaned

    @field_validator("avatar_url")
    @classmethod
    def validate_avatar_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if cleaned == "":
            return None
        parsed = urlparse(cleaned)
        if parsed.scheme != "https" or not parsed.netloc:
            raise ValueError("Avatar URL must use https://.")
        return cleaned


class DataExportOut(BaseModel):
    """User account and financial record snapshot exported as JSON."""

    exported_at: datetime
    currency: str
    profile: ProfileOut
    summary: dict[str, int]
    memberships: list[dict[str, Any]]
    expenses: list[dict[str, Any]]
    settlements: list[dict[str, Any]]


class DeleteAccountOut(BaseModel):
    """Confirmation payload after permanent account deletion."""

    deleted: bool
    anonymized_ledger_history: bool


def _to_profile_out(profile: Profile) -> ProfileOut:
    return ProfileOut(
        id=profile.id,
        email=profile.email,
        full_name=profile.full_name,
        upi_id=profile.upi_id,
        avatar_url=profile.avatar_url,
        email_verified=True,
        created_at=profile.created_at,
        updated_at=profile.updated_at,
    )


def _extract_storage_object_path(avatar_url: str | None, supabase_url: str) -> str | None:
    if not avatar_url or not supabase_url.strip():
        return None
    prefix = f"{supabase_url.strip().rstrip('/')}/storage/v1/object/public/avatars/"
    if avatar_url.startswith(prefix):
        return avatar_url[len(prefix) :]
    return None


@router.get("", response_model=ProfileOut)
async def get_my_profile(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
) -> ProfileOut:
    """Return the verified authenticated user's SplitIt profile."""
    return _to_profile_out(current_user.profile)


@router.patch(
    "",
    response_model=ProfileOut,
    dependencies=[Depends(rate_limit_dependency("me_write", 30, 60))],
)
async def update_my_profile(
    payload: ProfileUpdateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProfileOut:
    """Update the authenticated user's display name, UPI ID, or avatar preference."""
    profile = current_user.profile
    provided_fields = payload.model_fields_set

    if "full_name" in provided_fields and payload.full_name is not None:
        profile.full_name = payload.full_name
    if "upi_id" in provided_fields:
        profile.upi_id = payload.upi_id
    if "avatar_url" in provided_fields:
        profile.avatar_url = payload.avatar_url

    await db.flush()
    await db.refresh(profile)
    return _to_profile_out(profile)


@router.post(
    "/avatar",
    response_model=ProfileOut,
    dependencies=[Depends(rate_limit_dependency("me_avatar", 10, 60))],
)
async def upload_my_avatar(
    file: Annotated[UploadFile, File(...)],
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ProfileOut:
    """Upload a verified JPEG, PNG, or WebP avatar image up to 5 MB."""
    raw_bytes, expected_mime, canonical_ext = await validate_and_read_image_upload(
        file, max_bytes=settings.AVATAR_MAX_BYTES, label="Avatar"
    )

    previous_path = _extract_storage_object_path(
        current_user.profile.avatar_url,
        settings.SUPABASE_URL,
    )
    object_path = f"{current_user.id}/avatar-{uuid4().hex[:12]}.{canonical_ext}"
    public_url = await admin_client.upload_avatar(
        object_path=object_path,
        payload=raw_bytes,
        content_type=expected_mime,
    )

    current_user.profile.avatar_url = public_url
    await db.flush()
    await db.refresh(current_user.profile)

    if previous_path and previous_path != object_path:
        await admin_client.delete_avatar_prefix(previous_path)

    return _to_profile_out(current_user.profile)


@router.get(
    "/export",
    response_model=DataExportOut,
    dependencies=[Depends(rate_limit_dependency("me_export", 10, 60))],
)
async def export_my_data(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DataExportOut:
    """Return a structured JSON export of the user's profile and SplitIt activity."""
    uid = current_user.id

    memberships = (
        await db.scalars(
            select(GroupMember).where(
                GroupMember.user_id == uid, GroupMember.deleted_at.is_(None)
            )
        )
    ).all()
    expenses = (
        await db.scalars(
            select(Expense).where(Expense.created_by == uid, Expense.deleted_at.is_(None))
        )
    ).all()
    settlements = (
        await db.scalars(
            select(Settlement).where(
                or_(Settlement.from_user_id == uid, Settlement.to_user_id == uid),
                Settlement.deleted_at.is_(None),
            )
        )
    ).all()

    return DataExportOut(
        exported_at=datetime.now(UTC),
        currency="INR (paise)",
        profile=_to_profile_out(current_user.profile),
        summary={
            "groups_count": len(memberships),
            "expenses_created_count": len(expenses),
            "settlements_count": len(settlements),
        },
        memberships=[
            {
                "group_id": str(item.group_id),
                "role": item.role,
                "joined_at": item.created_at.isoformat(),
            }
            for item in memberships
        ],
        expenses=[
            {
                "id": str(item.id),
                "description": item.description,
                "amount_paise": item.amount_paise,
                "split_type": item.split_type,
                "occurred_at": item.occurred_at.isoformat(),
            }
            for item in expenses
        ],
        settlements=[
            {
                "id": str(item.id),
                "amount_paise": item.amount_paise,
                "method": item.method,
                "settled_at": item.settled_at.isoformat(),
            }
            for item in settlements
        ],
    )


async def _user_has_ledger_references(db: AsyncSession, user_id: UUID) -> bool:
    checks = (
        select(func.count()).select_from(Group).where(Group.created_by == user_id),
        select(func.count()).select_from(Invite).where(Invite.created_by == user_id),
        select(func.count()).select_from(Expense).where(Expense.created_by == user_id),
        select(func.count())
        .select_from(ExpensePayer)
        .where(ExpensePayer.user_id == user_id),
        select(func.count())
        .select_from(ExpenseSplit)
        .where(ExpenseSplit.user_id == user_id),
        select(func.count())
        .select_from(Settlement)
        .where(or_(Settlement.from_user_id == user_id, Settlement.to_user_id == user_id)),
        select(func.count()).select_from(Comment).where(Comment.author_id == user_id),
        select(func.count())
        .select_from(ActivityLog)
        .where(ActivityLog.actor_id == user_id),
    )
    for stmt in checks:
        count = await db.scalar(stmt)
        if count and count > 0:
            return True
    return False


@router.delete(
    "",
    response_model=DeleteAccountOut,
    dependencies=[Depends(rate_limit_dependency("me_delete", 5, 60))],
)
async def delete_my_account(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> DeleteAccountOut:
    """Permanently delete or anonymize the authenticated account and auth user."""
    uid = current_user.id
    profile = current_user.profile

    # Ensure zero net group balance and zero direct 1:1 balance before account deletion
    active_group_ids = (
        await db.scalars(
            select(GroupMember.group_id).where(
                GroupMember.user_id == uid,
                GroupMember.deleted_at.is_(None),
            )
        )
    ).all()
    group_balances = await compute_group_balances_map(db, active_group_ids)
    for gid in active_group_ids:
        if group_balances.get(gid, {}).get(uid, 0) != 0:
            raise ApiError(
                409,
                "outstanding_balance",
                "Settle all outstanding group balances before deleting your account.",
            )

    friend_rows = (
        await db.scalars(
            select(Friendship).where(
                Friendship.deleted_at.is_(None),
                or_(Friendship.requester_id == uid, Friendship.addressee_id == uid),
            )
        )
    ).all()
    peer_ids = [
        row.addressee_id if row.requester_id == uid else row.requester_id
        for row in friend_rows
    ]
    direct_balances = await compute_direct_friend_balances(db, uid, peer_ids)
    if any(bal != 0 for bal in direct_balances.values()):
        raise ApiError(
            409,
            "outstanding_balance",
            "Settle all outstanding friend balances before deleting your account.",
        )

    avatar_path = _extract_storage_object_path(profile.avatar_url, settings.SUPABASE_URL)
    if avatar_path:
        await admin_client.delete_avatar_prefix(avatar_path)

    # Remove auth record first so access/refresh tokens cannot be renewed
    await admin_client.delete_auth_user(uid)

    has_history = await _user_has_ledger_references(db, uid)
    if has_history:
        profile.email = f"deleted-{uid}@deleted.splitit.invalid"
        profile.full_name = "Deleted User"
        profile.upi_id = None
        profile.avatar_url = None
        profile.deleted_at = datetime.now(UTC)
        await db.execute(delete(Notification).where(Notification.user_id == uid))
        await db.flush()
        return DeleteAccountOut(deleted=True, anonymized_ledger_history=True)

    await db.execute(delete(Notification).where(Notification.user_id == uid))
    await db.execute(
        delete(Friendship).where(
            or_(Friendship.requester_id == uid, Friendship.addressee_id == uid)
        )
    )
    await db.execute(delete(GroupMember).where(GroupMember.user_id == uid))
    await db.delete(profile)
    await db.flush()
    return DeleteAccountOut(deleted=True, anonymized_ledger_history=False)
