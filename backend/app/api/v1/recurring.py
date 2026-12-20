from __future__ import annotations

import calendar
from datetime import UTC, datetime, timedelta
from typing import Annotated, Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Header, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.expenses import (
    ExpenseDetailOut,
    PayerIn,
    SplitIn,
    _build_expense_detail,
    create_validated_expense,
)
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.config import Settings, get_settings
from app.core.errors import ApiError
from app.core.rate_limit import rate_limit_dependency
from app.db.models import Group, GroupMember, Profile, RecurringRule
from app.db.session import get_db
from app.domain.expenses import (
    IST_TZ,
    ExpenseCategory,
    SplitInputItem,
    SplitType,
    as_utc,
    authorize_expense_scope,
    resolve_payers,
    resolve_splits,
)

router = APIRouter(prefix="/recurring", tags=["recurring"])

RecurringCadence = Literal["daily", "weekly", "monthly", "yearly"]


def compute_next_occurrence(
    current_utc: datetime,
    cadence: RecurringCadence,
    interval_count: int = 1,
) -> datetime:
    """Advance next_run_at along IST calendar boundaries with month-end clamping."""
    current_ist = as_utc(current_utc).astimezone(IST_TZ)
    if cadence == "daily":
        return (current_ist + timedelta(days=interval_count)).astimezone(UTC)
    if cadence == "weekly":
        return (current_ist + timedelta(weeks=interval_count)).astimezone(UTC)
    if cadence == "monthly":
        total_months = (current_ist.year * 12 + (current_ist.month - 1)) + interval_count
        new_year, month_zero = divmod(total_months, 12)
        new_month = month_zero + 1
        max_day = calendar.monthrange(new_year, new_month)[1]
        clamped = current_ist.replace(
            year=new_year,
            month=new_month,
            day=min(current_ist.day, max_day),
        )
        return clamped.astimezone(UTC)
    new_year = current_ist.year + interval_count
    max_day = calendar.monthrange(new_year, current_ist.month)[1]
    clamped = current_ist.replace(year=new_year, day=min(current_ist.day, max_day))
    return clamped.astimezone(UTC)


class RecurringRuleCreateIn(BaseModel):
    """Payload to schedule a recurring group or 1:1 expense rule."""

    group_id: UUID | None = None
    friend_id: UUID | None = None
    description: str = Field(min_length=2, max_length=200)
    category: ExpenseCategory = "utilities"
    split_type: SplitType = "equal"
    amount_paise: int = Field(gt=0, le=1_000_000_000)
    cadence: RecurringCadence = "monthly"
    interval_count: int = Field(default=1, ge=1, le=365)
    next_run_at: datetime
    notes: str = Field(default="", max_length=2000)
    payers: list[PayerIn] = Field(min_length=1, max_length=50)
    splits: list[SplitIn] = Field(min_length=1, max_length=50)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Description must be at least 2 characters.")
        return cleaned


class RecurringRuleUpdateIn(BaseModel):
    """Partial update payload to pause/resume or adjust a recurring rule."""

    is_active: bool | None = None
    description: str | None = Field(default=None, min_length=2, max_length=200)
    amount_paise: int | None = Field(default=None, gt=0, le=1_000_000_000)
    cadence: RecurringCadence | None = None
    interval_count: int | None = Field(default=None, ge=1, le=365)
    next_run_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)


class RecurringRuleOut(BaseModel):
    """Serialized recurring expense schedule rule."""

    id: UUID
    group_id: UUID | None
    group_name: str | None
    friend_id: UUID | None
    created_by: UUID
    creator_name: str
    description: str
    category: ExpenseCategory
    split_type: SplitType
    amount_paise: int
    cadence: RecurringCadence
    interval_count: int
    next_run_at: datetime
    last_run_at: datetime | None
    is_active: bool
    notes: str
    can_manage: bool
    created_at: datetime


class RecurringRunOut(BaseModel):
    """Result after triggering one recurring occurrence."""

    rule: RecurringRuleOut
    expense: ExpenseDetailOut


def _serialize_rule(
    rule: RecurringRule,
    *,
    group_name: str | None,
    creator_name: str,
    can_manage: bool,
) -> RecurringRuleOut:
    template = rule.template_json or {}
    return RecurringRuleOut(
        id=rule.id,
        group_id=rule.group_id,
        group_name=group_name,
        friend_id=rule.friend_id,
        created_by=rule.created_by,
        creator_name=creator_name,
        description=rule.description,
        category=rule.category,  # type: ignore[arg-type]
        split_type=rule.split_type,  # type: ignore[arg-type]
        amount_paise=int(rule.amount_paise),
        cadence=rule.cadence,  # type: ignore[arg-type]
        interval_count=int(rule.interval_count),
        next_run_at=as_utc(rule.next_run_at),
        last_run_at=as_utc(rule.last_run_at) if rule.last_run_at else None,
        is_active=bool(rule.is_active),
        notes=str(template.get("notes") or ""),
        can_manage=can_manage,
        created_at=as_utc(rule.created_at),
    )


async def _hydrate_rules(
    db: AsyncSession,
    rules: list[RecurringRule],
    *,
    caller_id: UUID,
) -> list[RecurringRuleOut]:
    if not rules:
        return []
    group_ids = {r.group_id for r in rules if r.group_id is not None}
    creator_ids = {r.created_by for r in rules}

    groups_by_id: dict[UUID, Group] = {}
    admin_group_ids: set[UUID] = set()
    if group_ids:
        groups = (
            await db.scalars(
                select(Group).where(Group.id.in_(group_ids), Group.deleted_at.is_(None))
            )
        ).all()
        groups_by_id = {g.id: g for g in groups}
        admin_rows = (
            await db.scalars(
                select(GroupMember.group_id).where(
                    GroupMember.group_id.in_(group_ids),
                    GroupMember.user_id == caller_id,
                    GroupMember.role == "admin",
                    GroupMember.deleted_at.is_(None),
                )
            )
        ).all()
        admin_group_ids = set(admin_rows)

    profiles_by_id: dict[UUID, Profile] = {
        p.id: p
        for p in (
            await db.scalars(select(Profile).where(Profile.id.in_(creator_ids)))
        ).all()
    }

    return [
        _serialize_rule(
            r,
            group_name=groups_by_id[r.group_id].name
            if r.group_id in groups_by_id
            else None,
            creator_name=profiles_by_id[r.created_by].full_name
            if r.created_by in profiles_by_id
            else "Member",
            can_manage=r.created_by == caller_id
            or (r.group_id is not None and r.group_id in admin_group_ids),
        )
        for r in rules
    ]


async def _materialize_rule_occurrence(
    db: AsyncSession,
    *,
    rule: RecurringRule,
    creator_profile: Profile,
    trigger_time: datetime,
) -> tuple[RecurringRule, ExpenseDetailOut]:
    template: dict[str, Any] = rule.template_json or {}
    payers = [
        PayerIn(user_id=UUID(p["user_id"]), amount_paise=int(p["amount_paise"]))
        for p in template.get("payers", [])
    ]
    splits = [
        SplitIn(
            user_id=UUID(s["user_id"]),
            amount_paise=s.get("amount_paise"),
            percentage_bp=s.get("percentage_bp"),
            shares=s.get("shares"),
        )
        for s in template.get("splits", [])
    ]

    slot_ts = as_utc(rule.next_run_at)
    idemp_key = f"recurring:{rule.id}:{slot_ts.isoformat()}"

    expense, is_admin = await create_validated_expense(
        db,
        creator_profile=creator_profile,
        group_id=rule.group_id,
        description=rule.description,
        category=rule.category,  # type: ignore[arg-type]
        split_type=rule.split_type,  # type: ignore[arg-type]
        amount_paise=int(rule.amount_paise),
        occurred_at=slot_ts if slot_ts <= trigger_time else trigger_time,
        notes=str(template.get("notes") or ""),
        payers=payers,
        splits=splits,
        effective_key=idemp_key,
        activity_action="recurring_triggered",
        extra_metadata={
            "recurring_rule_id": str(rule.id),
            "cadence": rule.cadence,
        },
    )

    anchor = slot_ts if slot_ts <= trigger_time else trigger_time
    rule.last_run_at = trigger_time
    rule.next_run_at = compute_next_occurrence(
        anchor,
        rule.cadence,  # type: ignore[arg-type]
        int(rule.interval_count),
    )
    await db.flush()
    detail = await _build_expense_detail(
        db,
        expense=expense,
        caller_id=creator_profile.id,
        is_group_admin=is_admin,
        admin_client=None,
    )
    return rule, detail


@router.get("", response_model=list[RecurringRuleOut])
async def list_recurring_rules(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    group_id: UUID | None = None,
    friend_id: UUID | None = None,
) -> list[RecurringRuleOut]:
    """List active or paused recurring rules accessible to the caller."""
    if group_id is not None and friend_id is not None:
        raise ApiError(422, "invalid_filter", "Specify group_id or friend_id, not both.")

    stmt = select(RecurringRule).where(RecurringRule.deleted_at.is_(None))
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
                403, "forbidden", "Only active group members can view recurring rules."
            )
        stmt = stmt.where(RecurringRule.group_id == group_id)
    elif friend_id is not None:
        stmt = stmt.where(
            RecurringRule.group_id.is_(None),
            or_(
                and_(
                    RecurringRule.created_by == current_user.id,
                    RecurringRule.friend_id == friend_id,
                ),
                and_(
                    RecurringRule.created_by == friend_id,
                    RecurringRule.friend_id == current_user.id,
                ),
            ),
        )
    else:
        my_group_ids = list(
            (
                await db.scalars(
                    select(GroupMember.group_id).where(
                        GroupMember.user_id == current_user.id,
                        GroupMember.deleted_at.is_(None),
                    )
                )
            ).all()
        )
        direct_scope = and_(
            RecurringRule.group_id.is_(None),
            or_(
                RecurringRule.created_by == current_user.id,
                RecurringRule.friend_id == current_user.id,
            ),
        )
        stmt = stmt.where(
            or_(RecurringRule.group_id.in_(my_group_ids), direct_scope)
            if my_group_ids
            else direct_scope
        )

    rows = list((await db.scalars(stmt.order_by(RecurringRule.next_run_at.asc()))).all())
    return await _hydrate_rules(db, rows, caller_id=current_user.id)


@router.post(
    "",
    response_model=RecurringRuleOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("recurring_write", 30, 60))],
)
async def create_recurring_rule(
    payload: RecurringRuleCreateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RecurringRuleOut:
    """Create a validated recurring group or 1:1 expense template."""
    if payload.group_id is not None and payload.friend_id is not None:
        raise ApiError(422, "invalid_scope", "Specify either group_id or friend_id.")
    if payload.group_id is None and payload.friend_id is None:
        raise ApiError(422, "invalid_scope", "Provide group_id or friend_id.")

    payers = resolve_payers(
        payload.amount_paise, [(p.user_id, p.amount_paise) for p in payload.payers]
    )
    splits = resolve_splits(
        payload.amount_paise,
        payload.split_type,
        [
            SplitInputItem(
                user_id=s.user_id,
                amount_paise=s.amount_paise,
                percentage_bp=s.percentage_bp,
                shares=s.shares,
            )
            for s in payload.splits
        ],
    )
    participants = {p.user_id for p in payers} | {s.user_id for s in splits}
    if payload.friend_id is not None and participants != {
        current_user.id,
        payload.friend_id,
    }:
        raise ApiError(
            422,
            "invalid_1to1_participants",
            "1:1 recurring rules must only involve you and the chosen friend.",
        )

    await authorize_expense_scope(
        db,
        caller_id=current_user.id,
        group_id=payload.group_id,
        participant_ids=participants,
    )

    rule = RecurringRule(
        group_id=payload.group_id,
        friend_id=payload.friend_id,
        created_by=current_user.id,
        description=payload.description,
        category=payload.category,
        split_type=payload.split_type,
        amount_paise=payload.amount_paise,
        cadence=payload.cadence,
        interval_count=payload.interval_count,
        next_run_at=as_utc(payload.next_run_at),
        is_active=True,
        template_json={
            "notes": payload.notes.strip(),
            "payers": [
                {"user_id": str(p.user_id), "amount_paise": p.amount_paise}
                for p in payload.payers
            ],
            "splits": [
                {
                    "user_id": str(s.user_id),
                    "amount_paise": s.amount_paise,
                    "percentage_bp": s.percentage_bp,
                    "shares": s.shares,
                }
                for s in payload.splits
            ],
        },
    )
    db.add(rule)
    await db.flush()
    await db.refresh(rule)
    return (await _hydrate_rules(db, [rule], caller_id=current_user.id))[0]


async def _load_manageable_rule(
    db: AsyncSession,
    *,
    rule_id: UUID,
    caller_id: UUID,
) -> RecurringRule:
    rule = await db.scalar(
        select(RecurringRule).where(
            RecurringRule.id == rule_id, RecurringRule.deleted_at.is_(None)
        )
    )
    if rule is None:
        raise ApiError(404, "recurring_not_found", "Recurring rule not found.")

    if rule.group_id is not None:
        member = await db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == rule.group_id,
                GroupMember.user_id == caller_id,
                GroupMember.deleted_at.is_(None),
            )
        )
        if member is None:
            raise ApiError(403, "forbidden", "Only active members can manage this rule.")
        if rule.created_by != caller_id and member.role != "admin":
            raise ApiError(
                403, "forbidden", "Only the creator or a group admin can edit this rule."
            )
    elif rule.created_by != caller_id:
        raise ApiError(403, "forbidden", "Only the rule creator can modify it.")
    return rule


@router.patch("/{rule_id}", response_model=RecurringRuleOut)
async def update_recurring_rule(
    rule_id: UUID,
    payload: RecurringRuleUpdateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RecurringRuleOut:
    """Pause/resume or adjust amount, cadence, or next occurrence of a rule."""
    rule = await _load_manageable_rule(db, rule_id=rule_id, caller_id=current_user.id)

    if payload.description is not None:
        rule.description = payload.description.strip()
    if payload.is_active is not None:
        rule.is_active = payload.is_active
    if payload.cadence is not None:
        rule.cadence = payload.cadence
    if payload.interval_count is not None:
        rule.interval_count = payload.interval_count
    if payload.next_run_at is not None:
        rule.next_run_at = as_utc(payload.next_run_at)
    if payload.notes is not None:
        tpl = dict(rule.template_json or {})
        tpl["notes"] = payload.notes.strip()
        rule.template_json = tpl
    if payload.amount_paise is not None and payload.amount_paise != int(
        rule.amount_paise
    ):
        if rule.split_type != "equal":
            raise ApiError(
                422,
                "cannot_rescale_non_equal_rule",
                "Recreate exact/percentage/shares rules when changing the total amount.",
            )
        tpl = dict(rule.template_json or {})
        payers = tpl.get("payers", [])
        if len(payers) != 1:
            raise ApiError(
                422,
                "cannot_rescale_multipayer",
                "Recreate multi-payer rules to change total amount.",
            )
        payers[0]["amount_paise"] = payload.amount_paise
        tpl["payers"] = payers
        rule.amount_paise = payload.amount_paise
        rule.template_json = tpl

    await db.flush()
    await db.refresh(rule)
    return (await _hydrate_rules(db, [rule], caller_id=current_user.id))[0]


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_recurring_rule(
    rule_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """Soft-delete a recurring rule without altering previously generated expenses."""
    rule = await _load_manageable_rule(db, rule_id=rule_id, caller_id=current_user.id)
    rule.deleted_at = datetime.now(UTC)
    rule.is_active = False
    await db.flush()


@router.post(
    "/{rule_id}/run",
    response_model=RecurringRunOut,
    dependencies=[Depends(rate_limit_dependency("recurring_write", 30, 60))],
)
async def trigger_recurring_rule_now(
    rule_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> RecurringRunOut:
    """Materialize the next expense occurrence for a rule immediately."""
    rule = await _load_manageable_rule(db, rule_id=rule_id, caller_id=current_user.id)
    if not rule.is_active:
        raise ApiError(
            400, "rule_paused", "Resume this recurring rule before running it."
        )
    creator = await db.scalar(select(Profile).where(Profile.id == rule.created_by))
    if creator is None:
        raise ApiError(404, "profile_not_found", "Rule creator profile not found.")

    updated_rule, expense = await _materialize_rule_occurrence(
        db,
        rule=rule,
        creator_profile=creator,
        trigger_time=datetime.now(UTC),
    )
    hydrated = (await _hydrate_rules(db, [updated_rule], caller_id=current_user.id))[0]
    return RecurringRunOut(rule=hydrated, expense=expense)


@router.post("/process-due")
async def process_due_recurring_rules(
    db: Annotated[AsyncSession, Depends(get_db)],
    settings: Annotated[Settings, Depends(get_settings)],
    cron_secret: Annotated[str | None, Header(alias="X-Cron-Secret")] = None,
    group_id: UUID | None = None,
) -> dict[str, int]:
    """Scheduled worker endpoint gated by X-Cron-Secret to materialize all due rules."""
    expected = settings.CRON_SECRET.strip()
    if not expected or cron_secret != expected:
        raise ApiError(403, "forbidden", "Valid X-Cron-Secret header required.")

    now = datetime.now(UTC)
    stmt = select(RecurringRule).where(
        RecurringRule.deleted_at.is_(None),
        RecurringRule.is_active.is_(True),
        RecurringRule.next_run_at <= now,
    )
    if group_id is not None:
        stmt = stmt.where(RecurringRule.group_id == group_id)

    due_rules = list((await db.scalars(stmt.limit(100))).all())
    processed = 0
    for rule in due_rules:
        creator = await db.scalar(select(Profile).where(Profile.id == rule.created_by))
        if creator is None:
            continue
        if rule.group_id is not None:
            grp = await db.scalar(
                select(Group).where(
                    Group.id == rule.group_id,
                    Group.deleted_at.is_(None),
                    Group.archived_at.is_(None),
                )
            )
            if grp is None:
                continue
        await _materialize_rule_occurrence(
            db,
            rule=rule,
            creator_profile=creator,
            trigger_time=now,
        )
        processed += 1

    return {"processed": processed}
