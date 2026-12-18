from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.rate_limit import rate_limit_dependency
from app.db.models import ActivityLog, Notification
from app.db.session import get_db
from app.domain.expenses import as_utc, decode_time_id_cursor, encode_time_id_cursor

router = APIRouter(prefix="/notifications", tags=["notifications"])


class NotificationOut(BaseModel):
    """In-app notification entry hydrated with target entity navigation links."""

    id: UUID
    title: str
    body: str
    read_at: datetime | None
    created_at: datetime
    group_id: UUID | None
    entity_type: str | None
    entity_id: UUID | None
    expense_id: UUID | None


class NotificationsListOut(BaseModel):
    """Cursor-paginated notifications response with unread badge total."""

    notifications: list[NotificationOut]
    unread_count: int
    next_cursor: str | None


class ReadAllOut(BaseModel):
    """Confirmation payload after marking all notifications read."""

    marked_read: int
    unread_count: int


def _to_notification_out(
    notif: Notification,
    activity: ActivityLog | None,
) -> NotificationOut:
    expense_id: UUID | None = None
    if activity is not None:
        if activity.entity_type == "expense":
            expense_id = activity.entity_id
        elif isinstance((activity.metadata_json or {}).get("expense_id"), str):
            try:
                expense_id = UUID(str(activity.metadata_json["expense_id"]))
            except ValueError:
                expense_id = None

    return NotificationOut(
        id=notif.id,
        title=notif.title,
        body=notif.body,
        read_at=as_utc(notif.read_at) if notif.read_at is not None else None,
        created_at=as_utc(notif.created_at),
        group_id=activity.group_id if activity is not None else None,
        entity_type=activity.entity_type if activity is not None else None,
        entity_id=activity.entity_id if activity is not None else None,
        expense_id=expense_id,
    )


@router.get("", response_model=NotificationsListOut)
async def list_notifications(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    unread_only: bool = False,
    cursor: str | None = None,
    limit: int = Query(default=25, ge=1, le=50),
) -> NotificationsListOut:
    """List caller's notifications ordered newest first alongside live unread count."""
    unread_count = int(
        await db.scalar(
            select(func.count(Notification.id)).where(
                Notification.user_id == current_user.id,
                Notification.deleted_at.is_(None),
                Notification.read_at.is_(None),
            )
        )
        or 0
    )

    stmt = select(Notification).where(
        Notification.user_id == current_user.id,
        Notification.deleted_at.is_(None),
    )
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    if cursor is not None and cursor.strip():
        cursor_ts, cursor_id = decode_time_id_cursor(cursor)
        stmt = stmt.where(
            or_(
                Notification.created_at < cursor_ts,
                and_(
                    Notification.created_at == cursor_ts,
                    Notification.id < cursor_id,
                ),
            )
        )

    stmt = stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(
        limit + 1
    )
    rows = list((await db.scalars(stmt)).all())

    next_cursor: str | None = None
    if len(rows) > limit:
        page_rows = rows[:limit]
        tail = page_rows[-1]
        next_cursor = encode_time_id_cursor(tail.created_at, tail.id)
    else:
        page_rows = rows

    activity_ids = {r.activity_id for r in page_rows if r.activity_id is not None}
    activities_by_id: dict[UUID, ActivityLog] = {}
    if activity_ids:
        act_rows = (
            await db.scalars(select(ActivityLog).where(ActivityLog.id.in_(activity_ids)))
        ).all()
        activities_by_id = {a.id: a for a in act_rows}

    items = [
        _to_notification_out(
            row,
            activities_by_id.get(row.activity_id) if row.activity_id else None,
        )
        for row in page_rows
    ]
    return NotificationsListOut(
        notifications=items,
        unread_count=unread_count,
        next_cursor=next_cursor,
    )


@router.post(
    "/{notification_id}/read",
    response_model=NotificationOut,
    dependencies=[Depends(rate_limit_dependency("notifications_write", 60, 60))],
)
async def mark_notification_read(
    notification_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> NotificationOut:
    """Mark one notification owned by the caller as read."""
    notif = await db.scalar(
        select(Notification).where(
            Notification.id == notification_id,
            Notification.deleted_at.is_(None),
        )
    )
    if notif is None:
        raise ApiError(404, "notification_not_found", "Notification not found.")
    if notif.user_id != current_user.id:
        raise ApiError(403, "forbidden", "Cannot modify another user's notification.")

    if notif.read_at is None:
        notif.read_at = datetime.now(UTC)
        await db.flush()
        await db.refresh(notif)

    activity: ActivityLog | None = None
    if notif.activity_id is not None:
        activity = await db.scalar(
            select(ActivityLog).where(ActivityLog.id == notif.activity_id)
        )
    return _to_notification_out(notif, activity)


@router.post(
    "/read-all",
    response_model=ReadAllOut,
    dependencies=[Depends(rate_limit_dependency("notifications_write", 20, 60))],
)
async def mark_all_notifications_read(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ReadAllOut:
    """Mark every unread notification for the caller as read."""
    now = datetime.now(UTC)
    result = await db.execute(
        update(Notification)
        .where(
            Notification.user_id == current_user.id,
            Notification.deleted_at.is_(None),
            Notification.read_at.is_(None),
        )
        .values(read_at=now)
    )
    await db.flush()
    rowcount = getattr(result, "rowcount", 0) or 0
    return ReadAllOut(marked_read=int(rowcount), unread_count=0)
