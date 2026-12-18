from __future__ import annotations

from datetime import datetime
from typing import Annotated, Any
from uuid import UUID

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.money import format_inr
from app.db.models import (
    ActivityLog,
    Expense,
    ExpensePayer,
    ExpenseSplit,
    Group,
    GroupMember,
    Profile,
    Settlement,
)
from app.db.session import get_db
from app.domain.expenses import as_utc, decode_time_id_cursor, encode_time_id_cursor

router = APIRouter(prefix="/activity", tags=["activity"])


class ActivityItemOut(BaseModel):
    """Readable activity feed event hydrated with actor, group, and target entity."""

    id: UUID
    group_id: UUID | None
    group_name: str | None
    actor_id: UUID
    actor_name: str
    actor_avatar_url: str | None
    action: str
    entity_type: str
    entity_id: UUID
    expense_id: UUID | None
    summary: str
    metadata: dict[str, Any]
    created_at: datetime


class ActivityFeedOut(BaseModel):
    """Cursor-paginated activity feed response."""

    items: list[ActivityItemOut]
    next_cursor: str | None


def _build_activity_summary(
    *,
    actor_name: str,
    action: str,
    metadata: dict[str, Any],
    group_name: str | None,
) -> str:
    description = str(metadata.get("description") or "").strip()
    amount_raw = metadata.get("amount_paise")
    amount_str = (
        f" ({format_inr(int(amount_raw))})"
        if isinstance(amount_raw, int) and amount_raw > 0
        else ""
    )

    if action == "expense_created":
        return f"{actor_name} added “{description or 'Expense'}”{amount_str}"
    if action == "expense_updated":
        return f"{actor_name} updated “{description or 'Expense'}”{amount_str}"
    if action == "expense_deleted":
        return f"{actor_name} deleted “{description or 'Expense'}”"
    if action == "expense_restored":
        return f"{actor_name} restored “{description or 'Expense'}”"
    if action == "receipt_updated":
        return f"{actor_name} attached a receipt to “{description or 'Expense'}”"
    if action == "comment_added":
        preview = str(metadata.get("comment_preview") or "").strip()
        suffix = f": {preview}" if preview else ""
        return f"{actor_name} commented on “{description or 'Expense'}”{suffix}"
    if action == "group_created":
        target = str(metadata.get("group_name") or group_name or "a group")
        return f"{actor_name} created {target}"
    if action == "group_renamed":
        return f"{actor_name} renamed {group_name or 'group'}"
    if action == "group_archived":
        return f"{actor_name} archived {group_name or 'group'}"
    if action == "group_unarchived":
        return f"{actor_name} unarchived {group_name or 'group'}"
    if action == "member_joined":
        return f"{actor_name} joined {group_name or 'group'} via invite"
    if action == "member_added":
        return f"{actor_name} added a member to {group_name or 'group'}"
    if action == "member_left":
        return f"{actor_name} left {group_name or 'group'}"
    if action == "settlement_recorded":
        from_name = str(metadata.get("from_name") or actor_name)
        to_name = str(metadata.get("to_name") or "member")
        method = str(metadata.get("method") or "upi").upper()
        return f"{from_name} paid {to_name}{amount_str} via {method}"
    if action == "settlement_deleted":
        return f"{actor_name} removed a settlement record{amount_str}"
    if action == "settlement_restored":
        return f"{actor_name} restored a settlement record{amount_str}"
    if action == "recurring_triggered":
        label = description or "Expense"
        return f"{actor_name} logged recurring expense “{label}”{amount_str}"
    if action == "mess_bill_finalized":
        month = str(metadata.get("cycle_month") or "").strip()
        prefix = f" ({month})" if month else ""
        return f"{actor_name} finalized mess bill{prefix}{amount_str}"
    if action == "reminder_sent":
        to_name = str(metadata.get("recipient_name") or "member")
        return f"{actor_name} sent a payment reminder to {to_name}{amount_str}"
    return f"{actor_name} updated {group_name or 'SplitIt'}"


@router.get("", response_model=ActivityFeedOut)
async def list_activity_feed(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    group_id: UUID | None = None,
    cursor: str | None = None,
    limit: int = Query(default=25, ge=1, le=50),
) -> ActivityFeedOut:
    """Return cursor-paginated activity items across groups and 1:1 expenses."""
    stmt = select(ActivityLog).where(ActivityLog.deleted_at.is_(None))

    if group_id is not None:
        membership = await db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group_id,
                GroupMember.user_id == current_user.id,
                GroupMember.deleted_at.is_(None),
            )
        )
        if membership is None:
            raise ApiError(
                403, "forbidden", "Only active group members can view group activity."
            )
        stmt = stmt.where(ActivityLog.group_id == group_id)
    else:
        group_ids = list(
            (
                await db.scalars(
                    select(GroupMember.group_id).where(
                        GroupMember.user_id == current_user.id,
                        GroupMember.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        direct_expense_ids = list(
            (
                await db.scalars(
                    select(Expense.id).where(
                        Expense.group_id.is_(None),
                        or_(
                            Expense.created_by == current_user.id,
                            Expense.id.in_(
                                select(ExpensePayer.expense_id).where(
                                    ExpensePayer.user_id == current_user.id,
                                    ExpensePayer.deleted_at.is_(None),
                                )
                            ),
                            Expense.id.in_(
                                select(ExpenseSplit.expense_id).where(
                                    ExpenseSplit.user_id == current_user.id,
                                    ExpenseSplit.deleted_at.is_(None),
                                )
                            ),
                        ),
                    )
                )
            ).all()
        )

        direct_settlement_ids = list(
            (
                await db.scalars(
                    select(Settlement.id).where(
                        Settlement.group_id.is_(None),
                        or_(
                            Settlement.from_user_id == current_user.id,
                            Settlement.to_user_id == current_user.id,
                        ),
                    )
                )
            ).all()
        )

        direct_clauses = [ActivityLog.actor_id == current_user.id]
        if direct_expense_ids:
            direct_clauses.append(
                and_(
                    ActivityLog.entity_type == "expense",
                    ActivityLog.entity_id.in_(direct_expense_ids),
                )
            )
        if direct_settlement_ids:
            direct_clauses.append(
                and_(
                    ActivityLog.entity_type == "settlement",
                    ActivityLog.entity_id.in_(direct_settlement_ids),
                )
            )
        direct_filter = and_(ActivityLog.group_id.is_(None), or_(*direct_clauses))

        if group_ids:
            stmt = stmt.where(or_(ActivityLog.group_id.in_(group_ids), direct_filter))
        else:
            stmt = stmt.where(direct_filter)

    if cursor is not None and cursor.strip():
        cursor_ts, cursor_id = decode_time_id_cursor(cursor)
        stmt = stmt.where(
            or_(
                ActivityLog.created_at < cursor_ts,
                and_(ActivityLog.created_at == cursor_ts, ActivityLog.id < cursor_id),
            )
        )

    stmt = stmt.order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(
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

    actor_ids = {r.actor_id for r in page_rows}
    gids = {r.group_id for r in page_rows if r.group_id is not None}

    profiles_by_id: dict[UUID, Profile] = {}
    if actor_ids:
        profiles = (
            await db.scalars(select(Profile).where(Profile.id.in_(actor_ids)))
        ).all()
        profiles_by_id = {p.id: p for p in profiles}

    groups_by_id: dict[UUID, Group] = {}
    if gids:
        groups = (await db.scalars(select(Group).where(Group.id.in_(gids)))).all()
        groups_by_id = {g.id: g for g in groups}

    items: list[ActivityItemOut] = []
    for row in page_rows:
        actor = profiles_by_id.get(row.actor_id)
        actor_name = actor.full_name if actor is not None else "SplitIt Member"
        grp = groups_by_id.get(row.group_id) if row.group_id is not None else None
        group_name = grp.name if grp is not None else None
        meta = dict(row.metadata_json or {})

        expense_id: UUID | None = None
        if row.entity_type == "expense":
            expense_id = row.entity_id
        elif isinstance(meta.get("expense_id"), str):
            try:
                expense_id = UUID(str(meta["expense_id"]))
            except ValueError:
                expense_id = None

        items.append(
            ActivityItemOut(
                id=row.id,
                group_id=row.group_id,
                group_name=group_name,
                actor_id=row.actor_id,
                actor_name=actor_name,
                actor_avatar_url=actor.avatar_url if actor is not None else None,
                action=row.action,
                entity_type=row.entity_type,
                entity_id=row.entity_id,
                expense_id=expense_id,
                summary=_build_activity_summary(
                    actor_name=actor_name,
                    action=row.action,
                    metadata=meta,
                    group_name=group_name,
                ),
                metadata=meta,
                created_at=as_utc(row.created_at),
            )
        )

    return ActivityFeedOut(items=items, next_cursor=next_cursor)
