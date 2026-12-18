from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Annotated, Literal
from urllib.parse import quote, urlencode
from uuid import UUID

from fastapi import APIRouter, Depends, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.balances import build_group_settle_up_plan
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.email import DeliveryStatus, send_payment_reminder_email
from app.core.errors import ApiError
from app.core.money import format_inr
from app.core.rate_limit import rate_limit_dependency
from app.db.models import (
    ActivityLog,
    Friendship,
    Group,
    Notification,
    PaymentReminder,
    Profile,
)
from app.db.session import get_db
from app.domain.balances import compute_direct_friend_balances
from app.domain.expenses import as_utc

router = APIRouter(prefix="/reminders", tags=["reminders"])

REMINDER_COOLDOWN_HOURS = 24


class ReminderCreateIn(BaseModel):
    """Send an in-app + optional email payment reminder to an unsettled debtor."""

    group_id: UUID | None = None
    recipient_id: UUID
    channel: Literal["in_app", "email"] = "email"
    message: str = Field(default="", max_length=400)

    @field_validator("message")
    @classmethod
    def clean_message(cls, value: str) -> str:
        return value.strip()


class ReminderOut(BaseModel):
    """Serialized reminder delivery status with cooldown and mailto fallback."""

    id: UUID
    group_id: UUID | None
    sender_id: UUID
    recipient_id: UUID
    recipient_name: str
    recipient_email: str
    amount_paise: int
    channel: Literal["in_app", "email"]
    delivery_status: DeliveryStatus
    message: str
    cooldown_until: datetime
    mailto_link: str
    created_at: datetime


@router.get("", response_model=list[ReminderOut])
async def list_reminders(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    group_id: UUID | None = None,
) -> list[ReminderOut]:
    """List recent payment reminders sent by or received by the caller."""
    stmt = select(PaymentReminder).where(
        PaymentReminder.deleted_at.is_(None),
        or_(
            PaymentReminder.sender_id == current_user.id,
            PaymentReminder.recipient_id == current_user.id,
        ),
    )
    if group_id is not None:
        stmt = stmt.where(PaymentReminder.group_id == group_id)

    rows = list(
        (
            await db.scalars(stmt.order_by(PaymentReminder.created_at.desc()).limit(30))
        ).all()
    )
    recipient_ids = {r.recipient_id for r in rows}
    profiles = (
        {
            p.id: p
            for p in (
                await db.scalars(select(Profile).where(Profile.id.in_(recipient_ids)))
            ).all()
        }
        if recipient_ids
        else {}
    )

    items: list[ReminderOut] = []
    for r in rows:
        rec = profiles.get(r.recipient_id)
        rec_email = rec.email if rec else ""
        rec_name = rec.full_name if rec else "Member"
        mailto = _build_mailto(
            to_email=rec_email,
            sender_name=current_user.profile.full_name,
            amount_paise=int(r.amount_paise),
            note=r.message,
        )
        items.append(
            ReminderOut(
                id=r.id,
                group_id=r.group_id,
                sender_id=r.sender_id,
                recipient_id=r.recipient_id,
                recipient_name=rec_name,
                recipient_email=rec_email,
                amount_paise=int(r.amount_paise),
                channel=r.channel,  # type: ignore[arg-type]
                delivery_status=r.delivery_status,  # type: ignore[arg-type]
                message=r.message,
                cooldown_until=as_utc(r.cooldown_until),
                mailto_link=mailto,
                created_at=as_utc(r.created_at),
            )
        )
    return items


def _build_mailto(
    *,
    to_email: str,
    sender_name: str,
    amount_paise: int,
    note: str,
) -> str:
    subject = f"SplitIt Payment Reminder: {format_inr(amount_paise)}"
    body = (
        f"Hi,\n\nFriendly reminder for {format_inr(amount_paise)} "
        f"on SplitIt from {sender_name}." + (f"\nNote: {note}" if note else "")
    )
    qs = urlencode({"subject": subject, "body": body}, quote_via=quote)
    return f"mailto:{quote(to_email)}?{qs}"


@router.post(
    "",
    response_model=ReminderOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("reminders_write", 20, 60))],
)
async def send_payment_reminder(
    payload: ReminderCreateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
) -> ReminderOut:
    """Validate owed balance, enforce 24h cooldown, and dispatch payment reminder."""
    if payload.recipient_id == current_user.id:
        raise ApiError(
            422, "invalid_recipient", "You cannot send a reminder to yourself."
        )

    recipient = await db.scalar(
        select(Profile).where(
            Profile.id == payload.recipient_id, Profile.deleted_at.is_(None)
        )
    )
    if recipient is None:
        raise ApiError(404, "recipient_not_found", "Recipient user was not found.")

    owed_paise = 0
    scope_label = "1:1 Direct"
    if payload.group_id is not None:
        plan = await build_group_settle_up_plan(
            db, group_id=payload.group_id, caller_id=current_user.id
        )
        scope_label = plan.group_name
        direct_tx = next(
            (
                tx
                for tx in plan.suggested_payments
                if tx.from_user.user_id == payload.recipient_id
                and tx.to_user.user_id == current_user.id
            ),
            None,
        )
        if direct_tx is not None:
            owed_paise = direct_tx.amount_paise
        else:
            rec_row = next(
                (m for m in plan.member_balances if m.user_id == payload.recipient_id),
                None,
            )
            if rec_row is None:
                raise ApiError(
                    404,
                    "member_not_found",
                    "Recipient is not an active member of this group.",
                )
            if plan.my_net_paise > 0 and rec_row.net_paise < 0:
                owed_paise = min(plan.my_net_paise, -rec_row.net_paise)
    else:
        friendship = await db.scalar(
            select(Friendship).where(
                Friendship.deleted_at.is_(None),
                Friendship.status == "accepted",
                or_(
                    and_(
                        Friendship.requester_id == current_user.id,
                        Friendship.addressee_id == payload.recipient_id,
                    ),
                    and_(
                        Friendship.requester_id == payload.recipient_id,
                        Friendship.addressee_id == current_user.id,
                    ),
                ),
            )
        )
        if friendship is None:
            raise ApiError(
                403,
                "not_friends",
                "1:1 reminders require an accepted friendship.",
            )
        direct_map = await compute_direct_friend_balances(
            db, current_user.id, [payload.recipient_id]
        )
        owed_paise = max(0, direct_map.get(payload.recipient_id, 0))

    if owed_paise <= 0:
        raise ApiError(
            422,
            "nothing_owed",
            f"{recipient.full_name} does not currently owe you in {scope_label}.",
        )

    now = datetime.now(UTC)
    group_filter = (
        PaymentReminder.group_id == payload.group_id
        if payload.group_id is not None
        else PaymentReminder.group_id.is_(None)
    )
    latest = await db.scalar(
        select(PaymentReminder)
        .where(
            PaymentReminder.deleted_at.is_(None),
            PaymentReminder.sender_id == current_user.id,
            PaymentReminder.recipient_id == payload.recipient_id,
            group_filter,
        )
        .order_by(PaymentReminder.created_at.desc())
    )
    if latest is not None and as_utc(latest.cooldown_until) > now:
        raise ApiError(
            429,
            "reminder_cooldown",
            "Reminder sent recently; wait 24 hours between reminders.",
            details={"cooldown_until": as_utc(latest.cooldown_until).isoformat()},
        )

    delivery_status: DeliveryStatus = "in_app_only"
    if payload.channel == "email":
        delivery_status = await send_payment_reminder_email(
            settings,
            to_email=recipient.email,
            to_name=recipient.full_name,
            sender_name=current_user.profile.full_name,
            amount_paise=owed_paise,
            scope_label=scope_label,
            note=payload.message,
            sender_upi_id=current_user.profile.upi_id,
        )

    cooldown_until = now + timedelta(hours=REMINDER_COOLDOWN_HOURS)
    reminder = PaymentReminder(
        group_id=payload.group_id,
        sender_id=current_user.id,
        recipient_id=payload.recipient_id,
        amount_paise=owed_paise,
        channel=payload.channel,
        delivery_status=delivery_status,
        message=payload.message,
        cooldown_until=cooldown_until,
    )
    db.add(reminder)
    await db.flush()

    group_name: str | None = None
    if payload.group_id is not None:
        grp = await db.scalar(select(Group).where(Group.id == payload.group_id))
        group_name = grp.name if grp else None

    activity = ActivityLog(
        group_id=payload.group_id,
        actor_id=current_user.id,
        action="reminder_sent",
        entity_type="reminder",
        entity_id=reminder.id,
        metadata_json={
            "amount_paise": owed_paise,
            "recipient_id": str(recipient.id),
            "recipient_name": recipient.full_name,
            "group_name": group_name,
        },
    )
    db.add(activity)
    await db.flush()

    db.add(
        Notification(
            user_id=recipient.id,
            activity_id=activity.id,
            title=f"Payment reminder: {format_inr(owed_paise)}",
            body=(
                f"{current_user.profile.full_name} sent a reminder for "
                f"{format_inr(owed_paise)} ({scope_label})."
                + (f" Note: {payload.message}" if payload.message else "")
            ),
        )
    )
    await db.flush()
    await db.refresh(reminder)

    return ReminderOut(
        id=reminder.id,
        group_id=reminder.group_id,
        sender_id=reminder.sender_id,
        recipient_id=reminder.recipient_id,
        recipient_name=recipient.full_name,
        recipient_email=recipient.email,
        amount_paise=int(reminder.amount_paise),
        channel=reminder.channel,  # type: ignore[arg-type]
        delivery_status=delivery_status,
        message=reminder.message,
        cooldown_until=cooldown_until,
        mailto_link=_build_mailto(
            to_email=recipient.email,
            sender_name=current_user.profile.full_name,
            amount_paise=owed_paise,
            note=payload.message,
        ),
        created_at=as_utc(reminder.created_at),
    )
