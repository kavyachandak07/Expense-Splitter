from __future__ import annotations

import calendar
import re
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Query, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.expenses import PayerIn, SplitIn, create_validated_expense
from app.core.auth import AuthenticatedUser, get_current_user
from app.core.errors import ApiError
from app.core.money import distribute_by_weights
from app.core.rate_limit import rate_limit_dependency
from app.db.models import Group, GroupMember, MessAttendance, MessCycle, Profile
from app.db.session import get_db
from app.domain.expenses import IST_TZ, as_utc

router = APIRouter(prefix="/groups", tags=["mess"])

_MONTH_RE = re.compile(r"^([0-9]{4})-(0[1-9]|1[0-2])$")


def parse_cycle_month(raw: str) -> tuple[int, int, int]:
    """Validate YYYY-MM cycle string and return (year, month, days_in_month)."""
    match = _MONTH_RE.match(raw.strip())
    if not match:
        raise ApiError(
            422, "invalid_month", "Month must use YYYY-MM format (e.g. 2026-12)."
        )
    year = int(match.group(1))
    month = int(match.group(2))
    return year, month, calendar.monthrange(year, month)[1]


class MessAttendanceEntryIn(BaseModel):
    """Per-member days present inside a monthly mess billing cycle."""

    user_id: UUID
    days_present: int = Field(ge=0, le=31)


class MessDraftIn(BaseModel):
    """Save attendance counts and optional draft bill amount for a month."""

    total_bill_paise: int = Field(default=100, gt=0, le=1_000_000_000)
    paid_by_user_id: UUID | None = None
    notes: str = Field(default="", max_length=1000)
    attendance: list[MessAttendanceEntryIn] = Field(min_length=1, max_length=100)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str) -> str:
        return value.strip()


class MessFinalizeIn(BaseModel):
    """Finalize monthly mess attendance and record an exact shares expense."""

    description: str = Field(default="", max_length=200)
    total_bill_paise: int = Field(gt=0, le=1_000_000_000)
    paid_by_user_id: UUID
    notes: str = Field(default="", max_length=1000)
    attendance: list[MessAttendanceEntryIn] = Field(min_length=1, max_length=100)


class MessMemberBreakdownOut(BaseModel):
    """Computed attendance & integer-paise share breakdown for one member."""

    user_id: UUID
    full_name: str
    avatar_url: str | None
    days_present: int
    leave_days: int
    share_paise: int


class MessCycleSummaryOut(BaseModel):
    """Compact summary of one stored monthly mess billing cycle."""

    cycle_month: str
    days_in_month: int
    total_bill_paise: int
    paid_by_user_id: UUID
    expense_id: UUID | None
    finalized: bool
    updated_at: datetime


class MessWorkspaceOut(BaseModel):
    """Full mess workspace payload for one month plus prior saved months."""

    group_id: UUID
    group_name: str
    group_type: str
    group_archived: bool
    cycle_month: str
    days_in_month: int
    total_days_present: int
    total_bill_paise: int
    paid_by_user_id: UUID
    expense_id: UUID | None
    finalized: bool
    notes: str
    members: list[MessMemberBreakdownOut]
    past_cycles: list[MessCycleSummaryOut]


async def _authorize_group_member(
    db: AsyncSession,
    *,
    group_id: UUID,
    caller_id: UUID,
    require_unarchived: bool = False,
) -> tuple[Group, list[tuple[GroupMember, Profile]]]:
    group = await db.scalar(
        select(Group).where(Group.id == group_id, Group.deleted_at.is_(None))
    )
    if group is None:
        raise ApiError(404, "group_not_found", "Group was not found.")
    rows = list(
        (
            await db.execute(
                select(GroupMember, Profile)
                .join(Profile, Profile.id == GroupMember.user_id)
                .where(
                    GroupMember.group_id == group_id,
                    GroupMember.deleted_at.is_(None),
                )
                .order_by(Profile.full_name.asc())
            )
        ).all()
    )
    if not any(gm.user_id == caller_id for gm, _ in rows):
        raise ApiError(
            403, "forbidden", "Only active group members can access Mess Mode."
        )
    if require_unarchived and group.archived_at is not None:
        raise ApiError(
            400, "group_archived", "Unarchive this group before updating Mess attendance."
        )
    return group, [(gm, prof) for gm, prof in rows]


async def _build_mess_workspace(
    db: AsyncSession,
    *,
    group: Group,
    members: list[tuple[GroupMember, Profile]],
    cycle_month: str,
    days_in_month: int,
    caller_id: UUID,
) -> MessWorkspaceOut:
    active_cycle = await db.scalar(
        select(MessCycle).where(
            MessCycle.group_id == group.id,
            MessCycle.cycle_month == cycle_month,
            MessCycle.deleted_at.is_(None),
        )
    )
    att_rows = list(
        (
            await db.scalars(
                select(MessAttendance).where(
                    MessAttendance.group_id == group.id,
                    MessAttendance.cycle_month == cycle_month,
                    MessAttendance.deleted_at.is_(None),
                )
            )
        ).all()
    )
    days_by_uid = {row.user_id: int(row.days_present) for row in att_rows}

    total_bill = int(active_cycle.total_bill_paise) if active_cycle else 0
    payer_id = active_cycle.paid_by_user_id if active_cycle else caller_id

    weights: list[tuple[str, int]] = []
    member_days: dict[UUID, int] = {}
    for _gm, prof in members:
        days = days_by_uid.get(prof.id, days_in_month)
        member_days[prof.id] = days
        if days > 0:
            weights.append((str(prof.id), days))

    allocated: dict[str, int] = {}
    if total_bill > 0 and weights:
        allocated = distribute_by_weights(total_bill, weights)

    breakdown = [
        MessMemberBreakdownOut(
            user_id=prof.id,
            full_name=prof.full_name,
            avatar_url=prof.avatar_url,
            days_present=member_days[prof.id],
            leave_days=max(0, days_in_month - member_days[prof.id]),
            share_paise=allocated.get(str(prof.id), 0),
        )
        for _gm, prof in members
    ]

    all_cycles = list(
        (
            await db.scalars(
                select(MessCycle)
                .where(MessCycle.group_id == group.id, MessCycle.deleted_at.is_(None))
                .order_by(MessCycle.cycle_month.desc())
            )
        ).all()
    )

    return MessWorkspaceOut(
        group_id=group.id,
        group_name=group.name,
        group_type=group.group_type,
        group_archived=group.archived_at is not None,
        cycle_month=cycle_month,
        days_in_month=days_in_month,
        total_days_present=sum(member_days.values()),
        total_bill_paise=total_bill,
        paid_by_user_id=payer_id,
        expense_id=active_cycle.expense_id if active_cycle else None,
        finalized=bool(active_cycle and active_cycle.expense_id is not None),
        notes=active_cycle.notes if active_cycle else "",
        members=breakdown,
        past_cycles=[
            MessCycleSummaryOut(
                cycle_month=c.cycle_month,
                days_in_month=int(c.days_in_month),
                total_bill_paise=int(c.total_bill_paise),
                paid_by_user_id=c.paid_by_user_id,
                expense_id=c.expense_id,
                finalized=c.expense_id is not None,
                updated_at=as_utc(c.updated_at),
            )
            for c in all_cycles
        ],
    )


@router.get("/{group_id}/mess", response_model=MessWorkspaceOut)
async def get_mess_workspace(
    group_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    month: str | None = Query(default=None),
) -> MessWorkspaceOut:
    """Return monthly mess attendance breakdown & bill allocation preview."""
    target_month = (month or datetime.now(IST_TZ).strftime("%Y-%m")).strip()
    _, _, days_in_month = parse_cycle_month(target_month)
    group, members = await _authorize_group_member(
        db, group_id=group_id, caller_id=current_user.id
    )
    return await _build_mess_workspace(
        db,
        group=group,
        members=members,
        cycle_month=target_month,
        days_in_month=days_in_month,
        caller_id=current_user.id,
    )


async def _upsert_attendance_and_cycle(
    db: AsyncSession,
    *,
    group_id: UUID,
    cycle_month: str,
    days_in_month: int,
    valid_member_ids: set[UUID],
    attendance: list[MessAttendanceEntryIn],
    total_bill_paise: int,
    paid_by_user_id: UUID,
    notes: str,
    caller_id: UUID,
) -> MessCycle:
    if paid_by_user_id not in valid_member_ids:
        raise ApiError(
            422, "invalid_payer", "Payer must be an active member of this group."
        )

    existing_rows = {
        row.user_id: row
        for row in (
            await db.scalars(
                select(MessAttendance).where(
                    MessAttendance.group_id == group_id,
                    MessAttendance.cycle_month == cycle_month,
                )
            )
        ).all()
    }

    for entry in attendance:
        if entry.user_id not in valid_member_ids:
            raise ApiError(
                422,
                "invalid_member",
                "Attendance entries must belong to active group members.",
            )
        if entry.days_present > days_in_month:
            raise ApiError(
                422,
                "invalid_days_present",
                f"{cycle_month} only has {days_in_month} days.",
            )
        if entry.user_id in existing_rows:
            row = existing_rows[entry.user_id]
            row.days_present = entry.days_present
            row.updated_by = caller_id
            row.deleted_at = None
        else:
            db.add(
                MessAttendance(
                    group_id=group_id,
                    cycle_month=cycle_month,
                    user_id=entry.user_id,
                    days_present=entry.days_present,
                    updated_by=caller_id,
                )
            )

    cycle = await db.scalar(
        select(MessCycle).where(
            MessCycle.group_id == group_id,
            MessCycle.cycle_month == cycle_month,
        )
    )
    if cycle is None:
        cycle = MessCycle(
            group_id=group_id,
            cycle_month=cycle_month,
            days_in_month=days_in_month,
            total_bill_paise=total_bill_paise,
            paid_by_user_id=paid_by_user_id,
            notes=notes,
            created_by=caller_id,
        )
        db.add(cycle)
    else:
        if cycle.deleted_at is None and cycle.expense_id is not None:
            raise ApiError(
                409,
                "mess_cycle_finalized",
                "This monthly mess bill was already finalized as an expense.",
            )
        cycle.days_in_month = days_in_month
        cycle.total_bill_paise = total_bill_paise
        cycle.paid_by_user_id = paid_by_user_id
        cycle.notes = notes
        cycle.deleted_at = None
    await db.flush()
    return cycle


@router.put(
    "/{group_id}/mess/{cycle_month}",
    response_model=MessWorkspaceOut,
    dependencies=[Depends(rate_limit_dependency("mess_write", 30, 60))],
)
async def save_mess_attendance(
    group_id: UUID,
    cycle_month: str,
    payload: MessDraftIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessWorkspaceOut:
    """Save attendance days present and preview largest-remainder mess shares."""
    _, _, days_in_month = parse_cycle_month(cycle_month)
    group, members = await _authorize_group_member(
        db, group_id=group_id, caller_id=current_user.id, require_unarchived=True
    )
    valid_ids = {gm.user_id for gm, _ in members}
    payer_id = payload.paid_by_user_id or current_user.id

    await _upsert_attendance_and_cycle(
        db,
        group_id=group.id,
        cycle_month=cycle_month,
        days_in_month=days_in_month,
        valid_member_ids=valid_ids,
        attendance=payload.attendance,
        total_bill_paise=payload.total_bill_paise,
        paid_by_user_id=payer_id,
        notes=payload.notes,
        caller_id=current_user.id,
    )
    return await _build_mess_workspace(
        db,
        group=group,
        members=members,
        cycle_month=cycle_month,
        days_in_month=days_in_month,
        caller_id=current_user.id,
    )


@router.post(
    "/{group_id}/mess/{cycle_month}/finalize",
    response_model=MessWorkspaceOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("mess_write", 20, 60))],
)
async def finalize_mess_bill(
    group_id: UUID,
    cycle_month: str,
    payload: MessFinalizeIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MessWorkspaceOut:
    """Save attendance and generate a shares expense split by days present."""
    year, month, days_in_month = parse_cycle_month(cycle_month)
    group, members = await _authorize_group_member(
        db, group_id=group_id, caller_id=current_user.id, require_unarchived=True
    )
    valid_ids = {gm.user_id for gm, _ in members}

    positive_attendance = [e for e in payload.attendance if e.days_present > 0]
    if not positive_attendance:
        raise ApiError(
            422,
            "zero_total_days",
            "At least one member must have days present greater than 0.",
        )

    allocated = distribute_by_weights(
        payload.total_bill_paise,
        [(str(e.user_id), e.days_present) for e in positive_attendance],
    )
    if any(val <= 0 for val in allocated.values()):
        raise ApiError(
            422,
            "bill_too_small_for_attendance",
            "Total mess bill must allocate at least 1 paisa to each present member.",
        )

    cycle = await _upsert_attendance_and_cycle(
        db,
        group_id=group.id,
        cycle_month=cycle_month,
        days_in_month=days_in_month,
        valid_member_ids=valid_ids,
        attendance=payload.attendance,
        total_bill_paise=payload.total_bill_paise,
        paid_by_user_id=payload.paid_by_user_id,
        notes=payload.notes.strip(),
        caller_id=current_user.id,
    )

    month_label = f"{calendar.month_name[month]} {year}"
    desc = payload.description.strip() or f"Mess Bill - {month_label}"
    occurred_ist = datetime(year, month, days_in_month, 20, 0, tzinfo=IST_TZ)

    expense, _ = await create_validated_expense(
        db,
        creator_profile=current_user.profile,
        group_id=group.id,
        description=desc,
        category="mess",
        split_type="shares",
        amount_paise=payload.total_bill_paise,
        occurred_at=occurred_ist.astimezone(UTC),
        notes=payload.notes.strip() or f"Split by days present ({month_label})",
        payers=[
            PayerIn(
                user_id=payload.paid_by_user_id, amount_paise=payload.total_bill_paise
            )
        ],
        splits=[
            SplitIn(user_id=e.user_id, shares=e.days_present) for e in positive_attendance
        ],
        effective_key=f"mess:{group.id}:{cycle_month}",
        activity_action="mess_bill_finalized",
        extra_metadata={"cycle_month": cycle_month},
    )
    cycle.expense_id = expense.id
    await db.flush()

    return await _build_mess_workspace(
        db,
        group=group,
        members=members,
        cycle_month=cycle_month,
        days_in_month=days_in_month,
        caller_id=current_user.id,
    )
