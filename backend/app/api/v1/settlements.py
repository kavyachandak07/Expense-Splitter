from __future__ import annotations

from datetime import UTC, datetime
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, Query, Response, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.balances import UserRefOut
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.money import build_upi_deep_link, format_inr
from app.core.rate_limit import rate_limit_dependency
from app.db.models import (
    ActivityLog,
    Friendship,
    Group,
    GroupMember,
    Notification,
    Profile,
    Settlement,
)
from app.db.session import get_db
from app.domain.expenses import as_utc, decode_time_id_cursor, encode_time_id_cursor

router = APIRouter(prefix="/settlements", tags=["settlements"])

SettlementMethod = Literal["upi", "cash"]


class SettlementCreateIn(BaseModel):
    """Validated payload to record a cash or UPI settlement record."""

    group_id: UUID | None = None
    from_user_id: UUID
    to_user_id: UUID
    amount_paise: int = Field(gt=0, le=1_000_000_000)
    method: SettlementMethod = "upi"
    note: str = Field(default="", max_length=500)
    settled_at: datetime | None = None
    idempotency_key: str | None = Field(default=None, max_length=128)

    @field_validator("note")
    @classmethod
    def clean_note(cls, value: str) -> str:
        return value.strip()


class SettlementOut(BaseModel):
    """Hydrated settlement payment record returned to clients."""

    id: UUID
    group_id: UUID | None
    group_name: str | None
    group_archived: bool
    from_user: UserRefOut
    to_user: UserRefOut
    amount_paise: int
    method: SettlementMethod
    note: str
    settled_at: datetime
    upi_link: str | None
    can_delete: bool
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None


class SettlementListOut(BaseModel):
    """Cursor-paginated settlement history payload."""

    settlements: list[SettlementOut]
    next_cursor: str | None


async def _authorize_settlement_scope(
    db: AsyncSession,
    *,
    caller_id: UUID,
    group_id: UUID | None,
    from_user_id: UUID,
    to_user_id: UUID,
) -> tuple[Group | None, bool]:
    if from_user_id == to_user_id:
        raise ApiError(
            422,
            "invalid_settlement",
            "Payer and recipient must be different SplitIt members.",
        )

    if group_id is not None:
        group = await db.scalar(
            select(Group).where(Group.id == group_id, Group.deleted_at.is_(None))
        )
        if group is None:
            raise ApiError(404, "group_not_found", "Group was not found.")
        if group.archived_at is not None:
            raise ApiError(
                400,
                "group_archived",
                "This group is archived. Unarchive it before changing settlements.",
            )

        required_users = {caller_id, from_user_id, to_user_id}
        member_rows = (
            await db.scalars(
                select(GroupMember).where(
                    GroupMember.group_id == group_id,
                    GroupMember.deleted_at.is_(None),
                    GroupMember.user_id.in_(required_users),
                )
            )
        ).all()
        role_by_user = {m.user_id: m.role for m in member_rows}
        if caller_id not in role_by_user:
            raise ApiError(
                403,
                "forbidden",
                "Only active group members can record group settlements.",
            )
        if from_user_id not in role_by_user or to_user_id not in role_by_user:
            raise ApiError(
                400,
                "invalid_group_participant",
                "Both settlement participants must be active members of this group.",
            )
        return group, role_by_user[caller_id] == "admin"

    if caller_id not in {from_user_id, to_user_id}:
        raise ApiError(
            403,
            "forbidden",
            "You can only record direct 1:1 settlements you participate in.",
        )

    friendship = await db.scalar(
        select(Friendship).where(
            Friendship.deleted_at.is_(None),
            Friendship.status == "accepted",
            or_(
                and_(
                    Friendship.requester_id == from_user_id,
                    Friendship.addressee_id == to_user_id,
                ),
                and_(
                    Friendship.requester_id == to_user_id,
                    Friendship.addressee_id == from_user_id,
                ),
            ),
        )
    )
    if friendship is None:
        raise ApiError(
            403,
            "not_friends",
            "Direct 1:1 settlements require an accepted friendship.",
        )
    return None, False


async def _hydrate_settlements(
    db: AsyncSession,
    rows: list[Settlement],
    *,
    caller_id: UUID,
) -> list[SettlementOut]:
    if not rows:
        return []

    profile_ids = {s.from_user_id for s in rows} | {s.to_user_id for s in rows}
    group_ids = {s.group_id for s in rows if s.group_id is not None}

    profiles_by_id: dict[UUID, Profile] = {}
    if profile_ids:
        profiles = (
            await db.scalars(select(Profile).where(Profile.id.in_(profile_ids)))
        ).all()
        profiles_by_id = {p.id: p for p in profiles}

    groups_by_id: dict[UUID, Group] = {}
    admin_group_ids: set[UUID] = set()
    if group_ids:
        groups = (await db.scalars(select(Group).where(Group.id.in_(group_ids)))).all()
        groups_by_id = {g.id: g for g in groups}
        admin_group_ids = set(
            (
                await db.scalars(
                    select(GroupMember.group_id).where(
                        GroupMember.group_id.in_(group_ids),
                        GroupMember.user_id == caller_id,
                        GroupMember.role == "admin",
                        GroupMember.deleted_at.is_(None),
                    )
                )
            ).all()
        )

    items: list[SettlementOut] = []
    for row in rows:
        from_p = profiles_by_id.get(row.from_user_id)
        to_p = profiles_by_id.get(row.to_user_id)
        grp = groups_by_id.get(row.group_id) if row.group_id is not None else None
        group_archived = bool(grp and grp.archived_at is not None)
        can_delete = (
            row.deleted_at is None
            and not group_archived
            and (
                caller_id in {row.from_user_id, row.to_user_id}
                or (row.group_id is not None and row.group_id in admin_group_ids)
            )
        )
        upi_link = (
            build_upi_deep_link(
                payee_vpa=to_p.upi_id,
                payee_name=to_p.full_name,
                amount_paise=int(row.amount_paise),
                note=f"SplitIt {grp.name}" if grp is not None else "SplitIt Settle up",
            )
            if row.method == "upi" and to_p is not None and to_p.upi_id
            else None
        )
        items.append(
            SettlementOut(
                id=row.id,
                group_id=row.group_id,
                group_name=grp.name if grp is not None else None,
                group_archived=group_archived,
                from_user=UserRefOut(
                    user_id=row.from_user_id,
                    full_name=from_p.full_name if from_p else "SplitIt Member",
                    upi_id=from_p.upi_id if from_p else None,
                    avatar_url=from_p.avatar_url if from_p else None,
                ),
                to_user=UserRefOut(
                    user_id=row.to_user_id,
                    full_name=to_p.full_name if to_p else "SplitIt Member",
                    upi_id=to_p.upi_id if to_p else None,
                    avatar_url=to_p.avatar_url if to_p else None,
                ),
                amount_paise=int(row.amount_paise),
                method=row.method,  # type: ignore[arg-type]
                note=row.note,
                settled_at=as_utc(row.settled_at),
                upi_link=upi_link,
                can_delete=can_delete,
                created_at=as_utc(row.created_at),
                updated_at=as_utc(row.updated_at),
                deleted_at=(
                    as_utc(row.deleted_at) if row.deleted_at is not None else None
                ),
            )
        )
    return items


@router.get("", response_model=SettlementListOut)
async def list_settlements(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    group_id: UUID | None = None,
    friend_id: UUID | None = None,
    include_deleted: bool = False,
    cursor: str | None = None,
    limit: int = Query(default=20, ge=1, le=50),
) -> SettlementListOut:
    """List settlements visible to the caller across group or direct 1:1 scope."""
    if group_id is not None and friend_id is not None:
        raise ApiError(
            422,
            "invalid_filter",
            "Filter by either group_id or friend_id at a time.",
        )

    stmt = select(Settlement)
    if not include_deleted:
        stmt = stmt.where(Settlement.deleted_at.is_(None))

    if group_id is not None:
        member = await db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group_id,
                GroupMember.user_id == current_user.id,
                GroupMember.deleted_at.is_(None),
            )
        )
        if member is None:
            raise ApiError(
                403, "forbidden", "Only active group members can view settlements."
            )
        stmt = stmt.where(Settlement.group_id == group_id)
    elif friend_id is not None:
        if friend_id == current_user.id:
            raise ApiError(422, "invalid_filter", "Select a friend other than yourself.")
        stmt = stmt.where(
            Settlement.group_id.is_(None),
            or_(
                and_(
                    Settlement.from_user_id == current_user.id,
                    Settlement.to_user_id == friend_id,
                ),
                and_(
                    Settlement.from_user_id == friend_id,
                    Settlement.to_user_id == current_user.id,
                ),
            ),
        )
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
        direct_clause = and_(
            Settlement.group_id.is_(None),
            or_(
                Settlement.from_user_id == current_user.id,
                Settlement.to_user_id == current_user.id,
            ),
        )
        if group_ids:
            stmt = stmt.where(or_(Settlement.group_id.in_(group_ids), direct_clause))
        else:
            stmt = stmt.where(direct_clause)

    if cursor is not None and cursor.strip():
        cursor_ts, cursor_id = decode_time_id_cursor(cursor)
        stmt = stmt.where(
            or_(
                Settlement.settled_at < cursor_ts,
                and_(Settlement.settled_at == cursor_ts, Settlement.id < cursor_id),
            )
        )

    stmt = stmt.order_by(Settlement.settled_at.desc(), Settlement.id.desc()).limit(
        limit + 1
    )
    rows = list((await db.scalars(stmt)).all())

    next_cursor: str | None = None
    if len(rows) > limit:
        page_rows = rows[:limit]
        tail = page_rows[-1]
        next_cursor = encode_time_id_cursor(tail.settled_at, tail.id)
    else:
        page_rows = rows

    hydrated = await _hydrate_settlements(db, page_rows, caller_id=current_user.id)
    return SettlementListOut(settlements=hydrated, next_cursor=next_cursor)


@router.post(
    "",
    response_model=SettlementOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("settlements_write", 45, 60))],
)
async def create_settlement(
    payload: SettlementCreateIn,
    response: Response,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    idempotency_key_header: Annotated[
        str | None, Header(alias="Idempotency-Key", max_length=128)
    ] = None,
) -> SettlementOut:
    """Record a standalone UPI or cash settlement without altering expense records."""
    effective_key = (
        idempotency_key_header or payload.idempotency_key or ""
    ).strip() or None
    if effective_key is not None:
        existing = await db.scalar(
            select(Settlement).where(Settlement.idempotency_key == effective_key)
        )
        if existing is not None:
            can_replay = current_user.id in {
                existing.from_user_id,
                existing.to_user_id,
            }
            if not can_replay and existing.group_id is not None:
                membership = await db.scalar(
                    select(GroupMember).where(
                        GroupMember.group_id == existing.group_id,
                        GroupMember.user_id == current_user.id,
                        GroupMember.deleted_at.is_(None),
                    )
                )
                can_replay = membership is not None
            if not can_replay:
                raise ApiError(
                    409,
                    "idempotency_conflict",
                    "This Idempotency-Key belongs to another settlement.",
                )
            response.status_code = status.HTTP_200_OK
            return (
                await _hydrate_settlements(db, [existing], caller_id=current_user.id)
            )[0]

    group, _is_admin = await _authorize_settlement_scope(
        db,
        caller_id=current_user.id,
        group_id=payload.group_id,
        from_user_id=payload.from_user_id,
        to_user_id=payload.to_user_id,
    )

    parties = (
        await db.scalars(
            select(Profile).where(
                Profile.id.in_([payload.from_user_id, payload.to_user_id])
            )
        )
    ).all()
    party_map = {p.id: p for p in parties}
    from_profile = party_map.get(payload.from_user_id)
    to_profile = party_map.get(payload.to_user_id)
    if from_profile is None or to_profile is None:
        raise ApiError(404, "profile_not_found", "Settlement participant not found.")

    settlement = Settlement(
        group_id=payload.group_id,
        from_user_id=payload.from_user_id,
        to_user_id=payload.to_user_id,
        amount_paise=payload.amount_paise,
        method=payload.method,
        note=payload.note,
        settled_at=(
            as_utc(payload.settled_at)
            if payload.settled_at is not None
            else datetime.now(UTC)
        ),
        idempotency_key=effective_key,
    )
    db.add(settlement)
    await db.flush()

    activity = ActivityLog(
        group_id=payload.group_id,
        actor_id=current_user.id,
        action="settlement_recorded",
        entity_type="settlement",
        entity_id=settlement.id,
        metadata_json={
            "settlement_id": str(settlement.id),
            "from_user_id": str(payload.from_user_id),
            "to_user_id": str(payload.to_user_id),
            "from_name": from_profile.full_name,
            "to_name": to_profile.full_name,
            "amount_paise": int(payload.amount_paise),
            "method": payload.method,
            "group_name": group.name if group is not None else None,
        },
    )
    db.add(activity)
    await db.flush()

    recipients = {payload.from_user_id, payload.to_user_id} - {current_user.id}
    amount_label = format_inr(payload.amount_paise)
    for recipient_id in recipients:
        db.add(
            Notification(
                user_id=recipient_id,
                activity_id=activity.id,
                title=f"Settlement recorded ({payload.method.upper()})",
                body=(
                    f"{from_profile.full_name} paid {to_profile.full_name} "
                    f"{amount_label}."
                ),
            )
        )

    await db.flush()
    await db.refresh(settlement)
    return (await _hydrate_settlements(db, [settlement], caller_id=current_user.id))[0]


async def _load_settlement_for_mutation(
    db: AsyncSession,
    *,
    settlement_id: UUID,
    caller_id: UUID,
    include_deleted: bool,
) -> tuple[Settlement, Group | None]:
    settlement = await db.scalar(select(Settlement).where(Settlement.id == settlement_id))
    if settlement is None or (settlement.deleted_at is not None and not include_deleted):
        raise ApiError(404, "settlement_not_found", "Settlement record not found.")

    group: Group | None = None
    is_admin = False
    if settlement.group_id is not None:
        group = await db.scalar(
            select(Group).where(
                Group.id == settlement.group_id, Group.deleted_at.is_(None)
            )
        )
        if group is None:
            raise ApiError(404, "group_not_found", "Parent group not found.")
        if group.archived_at is not None:
            raise ApiError(
                400,
                "group_archived",
                "This group is archived. Unarchive it before changing settlements.",
            )
        membership = await db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group.id,
                GroupMember.user_id == caller_id,
                GroupMember.deleted_at.is_(None),
            )
        )
        if membership is None:
            raise ApiError(403, "forbidden", "Only active group members can act here.")
        is_admin = membership.role == "admin"

    if caller_id not in {settlement.from_user_id, settlement.to_user_id} and not is_admin:
        raise ApiError(
            403,
            "forbidden",
            "Only settlement participants or group admins can modify this record.",
        )
    return settlement, group


@router.delete(
    "/{settlement_id}",
    response_model=SettlementOut,
    dependencies=[Depends(rate_limit_dependency("settlements_write", 45, 60))],
)
async def soft_delete_settlement(
    settlement_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SettlementOut:
    """Soft-delete a settlement record, supporting immediate Undo restore."""
    settlement, group = await _load_settlement_for_mutation(
        db, settlement_id=settlement_id, caller_id=current_user.id, include_deleted=False
    )
    settlement.deleted_at = datetime.now(UTC)
    db.add(
        ActivityLog(
            group_id=settlement.group_id,
            actor_id=current_user.id,
            action="settlement_deleted",
            entity_type="settlement",
            entity_id=settlement.id,
            metadata_json={
                "settlement_id": str(settlement.id),
                "amount_paise": int(settlement.amount_paise),
                "group_name": group.name if group is not None else None,
            },
        )
    )
    await db.flush()
    await db.refresh(settlement)
    return (await _hydrate_settlements(db, [settlement], caller_id=current_user.id))[0]


@router.post(
    "/{settlement_id}/restore",
    response_model=SettlementOut,
    dependencies=[Depends(rate_limit_dependency("settlements_write", 30, 60))],
)
async def restore_settlement(
    settlement_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> SettlementOut:
    """Restore a previously soft-deleted settlement record."""
    settlement, group = await _load_settlement_for_mutation(
        db, settlement_id=settlement_id, caller_id=current_user.id, include_deleted=True
    )
    if settlement.deleted_at is None:
        return (await _hydrate_settlements(db, [settlement], caller_id=current_user.id))[
            0
        ]

    await _authorize_settlement_scope(
        db,
        caller_id=current_user.id,
        group_id=settlement.group_id,
        from_user_id=settlement.from_user_id,
        to_user_id=settlement.to_user_id,
    )

    settlement.deleted_at = None
    db.add(
        ActivityLog(
            group_id=settlement.group_id,
            actor_id=current_user.id,
            action="settlement_restored",
            entity_type="settlement",
            entity_id=settlement.id,
            metadata_json={
                "settlement_id": str(settlement.id),
                "amount_paise": int(settlement.amount_paise),
                "group_name": group.name if group is not None else None,
            },
        )
    )
    await db.flush()
    await db.refresh(settlement)
    return (await _hydrate_settlements(db, [settlement], caller_id=current_user.id))[0]
