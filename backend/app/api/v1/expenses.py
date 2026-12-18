from __future__ import annotations

from collections import defaultdict
from datetime import UTC, date, datetime
from typing import Annotated, Any
from uuid import UUID, uuid4

from fastapi import APIRouter, Depends, File, Header, Query, Response, UploadFile, status
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import and_, func, or_, select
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
    Group,
    GroupMember,
    Notification,
    Profile,
)
from app.db.session import get_db
from app.domain.expenses import (
    ExpenseCategory,
    SplitInputItem,
    SplitType,
    as_utc,
    authorize_expense_scope,
    decode_time_id_cursor,
    encode_time_id_cursor,
    ist_day_bounds_utc,
    reconcile_expense_payers,
    reconcile_expense_splits,
    resolve_payers,
    resolve_splits,
)

router = APIRouter(prefix="/expenses", tags=["expenses"])


class PayerIn(BaseModel):
    """Single payer contribution inside an expense payload."""

    user_id: UUID
    amount_paise: int = Field(gt=0, le=1_000_000_000)


class SplitIn(BaseModel):
    """Participant split specification matching the chosen split_type."""

    user_id: UUID
    amount_paise: int | None = Field(default=None, gt=0, le=1_000_000_000)
    percentage_bp: int | None = Field(default=None, gt=0, le=10_000)
    shares: int | None = Field(default=None, gt=0, le=10_000)


class ExpenseCreateIn(BaseModel):
    """Validated payload to create an expense across group or 1:1 friend scope."""

    group_id: UUID | None = None
    description: str = Field(min_length=2, max_length=200)
    category: ExpenseCategory = "other"
    split_type: SplitType = "equal"
    amount_paise: int = Field(gt=0, le=1_000_000_000)
    occurred_at: datetime
    notes: str = Field(default="", max_length=2000)
    payers: list[PayerIn] = Field(min_length=1, max_length=50)
    splits: list[SplitIn] = Field(min_length=1, max_length=50)
    idempotency_key: str | None = Field(default=None, max_length=128)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str) -> str:
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Description must be at least 2 characters.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str) -> str:
        return value.strip()


class ExpenseUpdateIn(BaseModel):
    """Validated partial/full replacement payload to edit an active expense."""

    description: str | None = Field(default=None, min_length=2, max_length=200)
    category: ExpenseCategory | None = None
    split_type: SplitType | None = None
    amount_paise: int | None = Field(default=None, gt=0, le=1_000_000_000)
    occurred_at: datetime | None = None
    notes: str | None = Field(default=None, max_length=2000)
    payers: list[PayerIn] | None = Field(default=None, min_length=1, max_length=50)
    splits: list[SplitIn] | None = Field(default=None, min_length=1, max_length=50)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise ValueError("Description must be at least 2 characters.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class CommentCreateIn(BaseModel):
    """Validated expense comment payload."""

    body: str = Field(min_length=1, max_length=1000)

    @field_validator("body")
    @classmethod
    def clean_body(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Comment cannot be empty.")
        return cleaned


class ExpensePayerOut(BaseModel):
    """Hydrated payer line inside an expense response."""

    user_id: UUID
    full_name: str
    avatar_url: str | None
    amount_paise: int


class ExpenseSplitOut(BaseModel):
    """Hydrated split line inside an expense response."""

    user_id: UUID
    full_name: str
    avatar_url: str | None
    amount_paise: int
    percentage_bp: int | None
    shares: int | None


class ExpenseSummaryOut(BaseModel):
    """Cursor-paginated expense card payload."""

    id: UUID
    group_id: UUID | None
    group_name: str | None
    group_archived: bool
    created_by: UUID
    creator_name: str
    description: str
    category: ExpenseCategory
    split_type: SplitType
    amount_paise: int
    occurred_at: datetime
    notes: str
    has_receipt: bool
    your_paid_paise: int
    your_owed_paise: int
    your_net_paise: int
    comment_count: int
    payers: list[ExpensePayerOut]
    splits: list[ExpenseSplitOut]
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None


class CommentOut(BaseModel):
    """Expense discussion comment with author identity and permissions."""

    id: UUID
    expense_id: UUID
    author_id: UUID
    author_name: str
    author_avatar_url: str | None
    body: str
    can_delete: bool
    created_at: datetime
    updated_at: datetime


class ExpenseDetailOut(ExpenseSummaryOut):
    """Detailed expense record with optional short-lived receipt URL and comments."""

    receipt_url: str | None
    comments: list[CommentOut]


class ExpenseListOut(BaseModel):
    """Cursor-paginated expense feed response."""

    expenses: list[ExpenseSummaryOut]
    next_cursor: str | None


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def _load_authorized_expense(
    db: AsyncSession,
    *,
    expense_id: UUID,
    caller_id: UUID,
    include_deleted: bool = False,
    require_unarchived_group: bool = False,
) -> tuple[Expense, Group | None, bool]:
    """Fetch an expense and enforce group-member or 1:1 participant authorization."""
    expense = await db.scalar(select(Expense).where(Expense.id == expense_id))
    if expense is None or (expense.deleted_at is not None and not include_deleted):
        raise ApiError(404, "expense_not_found", "Expense not found.")

    group: Group | None = None
    is_group_admin = False

    if expense.group_id is not None:
        group = await db.scalar(
            select(Group).where(Group.id == expense.group_id, Group.deleted_at.is_(None))
        )
        if group is None:
            raise ApiError(404, "group_not_found", "Parent group not found.")
        membership = await db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == expense.group_id,
                GroupMember.user_id == caller_id,
                GroupMember.deleted_at.is_(None),
            )
        )
        if membership is None:
            raise ApiError(
                403, "forbidden", "Only active group members can access this expense."
            )
        is_group_admin = membership.role == "admin"
        if require_unarchived_group and group.archived_at is not None:
            raise ApiError(
                400,
                "group_archived",
                "This group is archived. Unarchive it before modifying expenses.",
            )
    else:
        payer_hit = await db.scalar(
            select(ExpensePayer.id).where(
                ExpensePayer.expense_id == expense.id,
                ExpensePayer.user_id == caller_id,
                ExpensePayer.deleted_at.is_(None),
            )
        )
        split_hit = await db.scalar(
            select(ExpenseSplit.id).where(
                ExpenseSplit.expense_id == expense.id,
                ExpenseSplit.user_id == caller_id,
                ExpenseSplit.deleted_at.is_(None),
            )
        )
        if expense.created_by != caller_id and payer_hit is None and split_hit is None:
            raise ApiError(
                403,
                "forbidden",
                "You do not have access to this direct expense.",
            )

    return expense, group, is_group_admin


async def _hydrate_expenses(
    db: AsyncSession,
    expenses: list[Expense],
    *,
    caller_id: UUID,
) -> list[ExpenseSummaryOut]:
    """Batch-hydrate payers, splits, creator/group names, and comment counts (no N+1)."""
    if not expenses:
        return []

    exp_ids = [e.id for e in expenses]
    group_ids = list({e.group_id for e in expenses if e.group_id is not None})

    payer_rows = (
        await db.scalars(
            select(ExpensePayer).where(
                ExpensePayer.expense_id.in_(exp_ids),
                ExpensePayer.deleted_at.is_(None),
            )
        )
    ).all()
    split_rows = (
        await db.scalars(
            select(ExpenseSplit).where(
                ExpenseSplit.expense_id.in_(exp_ids),
                ExpenseSplit.deleted_at.is_(None),
            )
        )
    ).all()
    comment_counts_raw = (
        await db.execute(
            select(Comment.expense_id, func.count(Comment.id))
            .where(Comment.expense_id.in_(exp_ids), Comment.deleted_at.is_(None))
            .group_by(Comment.expense_id)
        )
    ).all()
    comment_counts = {eid: int(cnt) for eid, cnt in comment_counts_raw}

    groups_by_id: dict[UUID, Group] = {}
    if group_ids:
        group_rows = (
            await db.scalars(select(Group).where(Group.id.in_(group_ids)))
        ).all()
        groups_by_id = {g.id: g for g in group_rows}

    profile_ids: set[UUID] = {e.created_by for e in expenses}
    for pr in payer_rows:
        profile_ids.add(pr.user_id)
    for sr in split_rows:
        profile_ids.add(sr.user_id)

    profiles_by_id: dict[UUID, Profile] = {}
    if profile_ids:
        profiles = (
            await db.scalars(select(Profile).where(Profile.id.in_(profile_ids)))
        ).all()
        profiles_by_id = {p.id: p for p in profiles}

    payers_by_exp: dict[UUID, list[ExpensePayer]] = defaultdict(list)
    for pr in payer_rows:
        payers_by_exp[pr.expense_id].append(pr)

    splits_by_exp: dict[UUID, list[ExpenseSplit]] = defaultdict(list)
    for sr in split_rows:
        splits_by_exp[sr.expense_id].append(sr)

    summaries: list[ExpenseSummaryOut] = []
    for exp in expenses:
        creator = profiles_by_id.get(exp.created_by)
        grp = groups_by_id.get(exp.group_id) if exp.group_id is not None else None

        exp_payers = [
            ExpensePayerOut(
                user_id=pr.user_id,
                full_name=(
                    profiles_by_id[pr.user_id].full_name
                    if pr.user_id in profiles_by_id
                    else "SplitIt Member"
                ),
                avatar_url=(
                    profiles_by_id[pr.user_id].avatar_url
                    if pr.user_id in profiles_by_id
                    else None
                ),
                amount_paise=int(pr.amount_paise),
            )
            for pr in sorted(
                payers_by_exp[exp.id],
                key=lambda item: (-item.amount_paise, str(item.user_id)),
            )
        ]

        exp_splits = [
            ExpenseSplitOut(
                user_id=sr.user_id,
                full_name=(
                    profiles_by_id[sr.user_id].full_name
                    if sr.user_id in profiles_by_id
                    else "SplitIt Member"
                ),
                avatar_url=(
                    profiles_by_id[sr.user_id].avatar_url
                    if sr.user_id in profiles_by_id
                    else None
                ),
                amount_paise=int(sr.amount_paise),
                percentage_bp=sr.percentage_bp,
                shares=sr.shares,
            )
            for sr in sorted(
                splits_by_exp[exp.id],
                key=lambda item: (-item.amount_paise, str(item.user_id)),
            )
        ]

        your_paid = sum(p.amount_paise for p in exp_payers if p.user_id == caller_id)
        your_owed = sum(s.amount_paise for s in exp_splits if s.user_id == caller_id)

        summaries.append(
            ExpenseSummaryOut(
                id=exp.id,
                group_id=exp.group_id,
                group_name=grp.name if grp is not None else None,
                group_archived=bool(grp.archived_at is not None)
                if grp is not None
                else False,
                created_by=exp.created_by,
                creator_name=creator.full_name
                if creator is not None
                else "SplitIt Member",
                description=exp.description,
                category=exp.category,  # type: ignore[arg-type]
                split_type=exp.split_type,  # type: ignore[arg-type]
                amount_paise=int(exp.amount_paise),
                occurred_at=as_utc(exp.occurred_at),
                notes=exp.notes,
                has_receipt=bool(exp.receipt_path),
                your_paid_paise=your_paid,
                your_owed_paise=your_owed,
                your_net_paise=your_paid - your_owed,
                comment_count=comment_counts.get(exp.id, 0),
                payers=exp_payers,
                splits=exp_splits,
                created_at=as_utc(exp.created_at),
                updated_at=as_utc(exp.updated_at),
                deleted_at=as_utc(exp.deleted_at) if exp.deleted_at is not None else None,
            )
        )

    return summaries


async def _build_expense_detail(
    db: AsyncSession,
    *,
    expense: Expense,
    caller_id: UUID,
    is_group_admin: bool,
    admin_client: SupabaseAdminGateway | None = None,
) -> ExpenseDetailOut:
    summary = (await _hydrate_expenses(db, [expense], caller_id=caller_id))[0]
    comment_rows = (
        await db.scalars(
            select(Comment)
            .where(Comment.expense_id == expense.id, Comment.deleted_at.is_(None))
            .order_by(Comment.created_at.asc(), Comment.id.asc())
        )
    ).all()
    author_ids = {c.author_id for c in comment_rows}
    authors_by_id: dict[UUID, Profile] = {}
    if author_ids:
        profiles = (
            await db.scalars(select(Profile).where(Profile.id.in_(author_ids)))
        ).all()
        authors_by_id = {p.id: p for p in profiles}

    comments = [
        CommentOut(
            id=c.id,
            expense_id=c.expense_id,
            author_id=c.author_id,
            author_name=(
                authors_by_id[c.author_id].full_name
                if c.author_id in authors_by_id
                else "SplitIt Member"
            ),
            author_avatar_url=(
                authors_by_id[c.author_id].avatar_url
                if c.author_id in authors_by_id
                else None
            ),
            body=c.body,
            can_delete=c.author_id == caller_id or is_group_admin,
            created_at=as_utc(c.created_at),
            updated_at=as_utc(c.updated_at),
        )
        for c in comment_rows
    ]

    receipt_url: str | None = None
    if expense.receipt_path and admin_client is not None:
        receipt_url = await admin_client.get_receipt_signed_url(expense.receipt_path)

    return ExpenseDetailOut(
        **summary.model_dump(),
        receipt_url=receipt_url,
        comments=comments,
    )


async def _record_expense_activity_and_notifications(
    db: AsyncSession,
    *,
    expense: Expense,
    group: Group | None,
    actor: Profile,
    action: str,
    participant_ids: set[UUID],
    title: str,
    body: str,
    extra_metadata: dict[str, Any] | None = None,
) -> None:
    metadata: dict[str, Any] = {
        "expense_id": str(expense.id),
        "description": expense.description,
        "amount_paise": int(expense.amount_paise),
        "category": expense.category,
        "group_name": group.name if group is not None else None,
        "participant_ids": sorted(str(uid) for uid in participant_ids),
    }
    if extra_metadata:
        metadata.update(extra_metadata)

    activity = ActivityLog(
        group_id=expense.group_id,
        actor_id=actor.id,
        action=action,
        entity_type="expense",
        entity_id=expense.id,
        metadata_json=metadata,
    )
    db.add(activity)
    await db.flush()

    for recipient_id in participant_ids - {actor.id}:
        db.add(
            Notification(
                user_id=recipient_id,
                activity_id=activity.id,
                title=title,
                body=body,
            )
        )


@router.get("", response_model=ExpenseListOut)
async def list_expenses(
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
    group_id: UUID | None = None,
    friend_id: UUID | None = None,
    q: str | None = Query(default=None, max_length=120),
    category: ExpenseCategory | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    include_deleted: bool = False,
    cursor: str | None = None,
    limit: int = Query(default=20, ge=1, le=50),
) -> ExpenseListOut:
    """List expenses visible to the caller with search, filters & cursor pagination."""
    if group_id is not None and friend_id is not None:
        raise ApiError(
            422,
            "invalid_filter",
            "Filter by either group_id or friend_id at a time.",
        )

    stmt = select(Expense)
    if not include_deleted:
        stmt = stmt.where(Expense.deleted_at.is_(None))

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
                403, "forbidden", "Only active group members can view expenses."
            )
        stmt = stmt.where(Expense.group_id == group_id)
    elif friend_id is not None:
        if friend_id == current_user.id:
            raise ApiError(422, "invalid_filter", "Select a friend other than yourself.")
        caller_rel = or_(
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
        )
        friend_rel = or_(
            Expense.created_by == friend_id,
            Expense.id.in_(
                select(ExpensePayer.expense_id).where(
                    ExpensePayer.user_id == friend_id,
                    ExpensePayer.deleted_at.is_(None),
                )
            ),
            Expense.id.in_(
                select(ExpenseSplit.expense_id).where(
                    ExpenseSplit.user_id == friend_id,
                    ExpenseSplit.deleted_at.is_(None),
                )
            ),
        )
        stmt = stmt.where(Expense.group_id.is_(None), caller_rel, friend_rel)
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
        direct_scope = and_(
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
        if group_ids:
            stmt = stmt.where(or_(Expense.group_id.in_(group_ids), direct_scope))
        else:
            stmt = stmt.where(direct_scope)

    if q is not None and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                Expense.description.ilike(pattern, escape="\\"),
                Expense.notes.ilike(pattern, escape="\\"),
            )
        )

    if category is not None:
        stmt = stmt.where(Expense.category == category)

    start_utc, end_utc = ist_day_bounds_utc(date_from, date_to)
    if start_utc is not None:
        stmt = stmt.where(Expense.occurred_at >= start_utc)
    if end_utc is not None:
        stmt = stmt.where(Expense.occurred_at < end_utc)

    if cursor is not None and cursor.strip():
        cursor_ts, cursor_id = decode_time_id_cursor(cursor)
        stmt = stmt.where(
            or_(
                Expense.occurred_at < cursor_ts,
                and_(Expense.occurred_at == cursor_ts, Expense.id < cursor_id),
            )
        )

    stmt = stmt.order_by(Expense.occurred_at.desc(), Expense.id.desc()).limit(limit + 1)
    rows = list((await db.scalars(stmt)).all())

    next_cursor: str | None = None
    if len(rows) > limit:
        page_rows = rows[:limit]
        tail = page_rows[-1]
        next_cursor = encode_time_id_cursor(tail.occurred_at, tail.id)
    else:
        page_rows = rows

    hydrated = await _hydrate_expenses(db, page_rows, caller_id=current_user.id)
    return ExpenseListOut(expenses=hydrated, next_cursor=next_cursor)


async def create_validated_expense(
    db: AsyncSession,
    *,
    creator_profile: Profile,
    group_id: UUID | None,
    description: str,
    category: ExpenseCategory,
    split_type: SplitType,
    amount_paise: int,
    occurred_at: datetime,
    notes: str,
    payers: list[PayerIn],
    splits: list[SplitIn],
    effective_key: str | None = None,
    activity_action: str = "expense_created",
    extra_metadata: dict[str, Any] | None = None,
) -> tuple[Expense, bool]:
    """Validate payers/splits/scope and persist expense, activity, and notifications."""
    resolved_payers = resolve_payers(
        amount_paise,
        [(item.user_id, item.amount_paise) for item in payers],
    )
    resolved_splits = resolve_splits(
        amount_paise,
        split_type,
        [
            SplitInputItem(
                user_id=item.user_id,
                amount_paise=item.amount_paise,
                percentage_bp=item.percentage_bp,
                shares=item.shares,
            )
            for item in splits
        ],
    )

    participant_ids = {p.user_id for p in resolved_payers} | {
        s.user_id for s in resolved_splits
    }
    group = await authorize_expense_scope(
        db,
        caller_id=creator_profile.id,
        group_id=group_id,
        participant_ids=participant_ids,
    )

    expense = Expense(
        group_id=group_id,
        created_by=creator_profile.id,
        description=description,
        category=category,
        split_type=split_type,
        amount_paise=amount_paise,
        occurred_at=as_utc(occurred_at),
        notes=notes,
        idempotency_key=effective_key,
    )
    db.add(expense)
    await db.flush()

    for payer in resolved_payers:
        db.add(
            ExpensePayer(
                expense_id=expense.id,
                user_id=payer.user_id,
                amount_paise=payer.amount_paise,
            )
        )
    for split in resolved_splits:
        db.add(
            ExpenseSplit(
                expense_id=expense.id,
                user_id=split.user_id,
                amount_paise=split.amount_paise,
                percentage_bp=split.percentage_bp,
                shares=split.shares,
            )
        )

    await _record_expense_activity_and_notifications(
        db,
        expense=expense,
        group=group,
        actor=creator_profile,
        action=activity_action,
        participant_ids=participant_ids | {creator_profile.id},
        title=(
            "Mess bill split added"
            if activity_action == "mess_bill_finalized"
            else "Recurring expense logged"
            if activity_action == "recurring_triggered"
            else "New expense added"
        ),
        body=f"{creator_profile.full_name} added “{expense.description}”.",
        extra_metadata=extra_metadata,
    )

    await db.flush()
    await db.refresh(expense)

    is_admin = False
    if group is not None:
        membership = await db.scalar(
            select(GroupMember).where(
                GroupMember.group_id == group.id,
                GroupMember.user_id == creator_profile.id,
                GroupMember.deleted_at.is_(None),
            )
        )
        is_admin = bool(membership and membership.role == "admin")

    return expense, is_admin


@router.post(
    "",
    response_model=ExpenseDetailOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("expenses_write", 45, 60))],
)
async def create_expense(
    payload: ExpenseCreateIn,
    response: Response,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    idempotency_key_header: Annotated[
        str | None, Header(alias="Idempotency-Key", max_length=128)
    ] = None,
) -> ExpenseDetailOut:
    """Create a group or 1:1 expense atomically with idempotency support."""
    effective_key = (
        idempotency_key_header or payload.idempotency_key or ""
    ).strip() or None
    if effective_key is not None:
        existing = await db.scalar(
            select(Expense).where(Expense.idempotency_key == effective_key)
        )
        if existing is not None:
            if existing.created_by != current_user.id:
                raise ApiError(
                    409,
                    "idempotency_conflict",
                    "This Idempotency-Key was already used by another request.",
                )
            response.status_code = status.HTTP_200_OK
            is_admin = False
            if existing.group_id is not None:
                membership = await db.scalar(
                    select(GroupMember).where(
                        GroupMember.group_id == existing.group_id,
                        GroupMember.user_id == current_user.id,
                        GroupMember.deleted_at.is_(None),
                    )
                )
                is_admin = bool(membership and membership.role == "admin")
            return await _build_expense_detail(
                db,
                expense=existing,
                caller_id=current_user.id,
                is_group_admin=is_admin,
                admin_client=admin_client if existing.receipt_path else None,
            )

    expense, is_admin = await create_validated_expense(
        db,
        creator_profile=current_user.profile,
        group_id=payload.group_id,
        description=payload.description,
        category=payload.category,
        split_type=payload.split_type,
        amount_paise=payload.amount_paise,
        occurred_at=payload.occurred_at,
        notes=payload.notes,
        payers=payload.payers,
        splits=payload.splits,
        effective_key=effective_key,
    )

    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=None,
    )


@router.get("/{expense_id}", response_model=ExpenseDetailOut)
async def get_expense_detail(
    expense_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
    include_deleted: bool = False,
) -> ExpenseDetailOut:
    """Return full expense details, payers, splits, signed receipt URL, and comments."""
    expense, _group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        include_deleted=include_deleted,
    )
    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=admin_client if expense.receipt_path else None,
    )


@router.patch(
    "/{expense_id}",
    response_model=ExpenseDetailOut,
    dependencies=[Depends(rate_limit_dependency("expenses_write", 45, 60))],
)
async def update_expense(
    expense_id: UUID,
    payload: ExpenseUpdateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExpenseDetailOut:
    """Update an active expense, recomputing splits cleanly in a single transaction."""
    expense, group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        require_unarchived_group=True,
    )

    provided = payload.model_fields_set
    target_amount = (
        payload.amount_paise
        if "amount_paise" in provided and payload.amount_paise is not None
        else int(expense.amount_paise)
    )
    target_split_type: SplitType = (
        payload.split_type
        if "split_type" in provided and payload.split_type is not None
        else expense.split_type  # type: ignore[assignment]
    )

    if "description" in provided and payload.description is not None:
        expense.description = payload.description
    if "category" in provided and payload.category is not None:
        expense.category = payload.category
    if "occurred_at" in provided and payload.occurred_at is not None:
        expense.occurred_at = as_utc(payload.occurred_at)
    if "notes" in provided and payload.notes is not None:
        expense.notes = payload.notes

    expense.amount_paise = target_amount
    expense.split_type = target_split_type

    existing_payers = (
        await db.scalars(
            select(ExpensePayer).where(
                ExpensePayer.expense_id == expense.id, ExpensePayer.deleted_at.is_(None)
            )
        )
    ).all()
    existing_splits = (
        await db.scalars(
            select(ExpenseSplit).where(
                ExpenseSplit.expense_id == expense.id, ExpenseSplit.deleted_at.is_(None)
            )
        )
    ).all()

    payer_inputs = (
        [(item.user_id, item.amount_paise) for item in payload.payers]
        if "payers" in provided and payload.payers is not None
        else [(row.user_id, int(row.amount_paise)) for row in existing_payers]
    )
    split_inputs = (
        [
            SplitInputItem(
                user_id=item.user_id,
                amount_paise=item.amount_paise,
                percentage_bp=item.percentage_bp,
                shares=item.shares,
            )
            for item in payload.splits
        ]
        if "splits" in provided and payload.splits is not None
        else [
            SplitInputItem(
                user_id=row.user_id,
                amount_paise=int(row.amount_paise),
                percentage_bp=row.percentage_bp,
                shares=row.shares,
            )
            for row in existing_splits
        ]
    )

    resolved_payers = resolve_payers(target_amount, payer_inputs)
    resolved_splits = resolve_splits(target_amount, target_split_type, split_inputs)
    participant_ids = {p.user_id for p in resolved_payers} | {
        s.user_id for s in resolved_splits
    }

    await authorize_expense_scope(
        db,
        caller_id=current_user.id,
        group_id=expense.group_id,
        participant_ids=participant_ids,
    )

    now = datetime.now(UTC)
    await reconcile_expense_payers(
        db, expense_id=expense.id, payers=resolved_payers, now=now
    )
    await reconcile_expense_splits(
        db, expense_id=expense.id, splits=resolved_splits, now=now
    )

    await _record_expense_activity_and_notifications(
        db,
        expense=expense,
        group=group,
        actor=current_user.profile,
        action="expense_updated",
        participant_ids=participant_ids | {current_user.id},
        title="Expense updated",
        body=f"{current_user.profile.full_name} updated “{expense.description}”.",
    )

    await db.flush()
    await db.refresh(expense)
    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=admin_client if expense.receipt_path else None,
    )


@router.delete(
    "/{expense_id}",
    response_model=ExpenseDetailOut,
    dependencies=[Depends(rate_limit_dependency("expenses_write", 45, 60))],
)
async def soft_delete_expense(
    expense_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExpenseDetailOut:
    """Soft-delete an active expense, returning it so UI can offer immediate Undo."""
    expense, group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        require_unarchived_group=True,
    )

    payers = (
        await db.scalars(
            select(ExpensePayer.user_id).where(
                ExpensePayer.expense_id == expense.id, ExpensePayer.deleted_at.is_(None)
            )
        )
    ).all()
    splits = (
        await db.scalars(
            select(ExpenseSplit.user_id).where(
                ExpenseSplit.expense_id == expense.id, ExpenseSplit.deleted_at.is_(None)
            )
        )
    ).all()
    participant_ids = set(payers) | set(splits) | {expense.created_by, current_user.id}

    expense.deleted_at = datetime.now(UTC)
    await _record_expense_activity_and_notifications(
        db,
        expense=expense,
        group=group,
        actor=current_user.profile,
        action="expense_deleted",
        participant_ids=participant_ids,
        title="Expense deleted",
        body=f"{current_user.profile.full_name} deleted “{expense.description}”.",
    )
    await db.flush()
    await db.refresh(expense)

    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=admin_client if expense.receipt_path else None,
    )


@router.post(
    "/{expense_id}/restore",
    response_model=ExpenseDetailOut,
    dependencies=[Depends(rate_limit_dependency("expenses_write", 30, 60))],
)
async def restore_expense(
    expense_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExpenseDetailOut:
    """Restore a previously soft-deleted expense (Undo support)."""
    expense, group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        include_deleted=True,
        require_unarchived_group=True,
    )
    if expense.deleted_at is None:
        return await _build_expense_detail(
            db,
            expense=expense,
            caller_id=current_user.id,
            is_group_admin=is_admin,
            admin_client=admin_client if expense.receipt_path else None,
        )

    payer_uids = set(
        (
            await db.scalars(
                select(ExpensePayer.user_id).where(
                    ExpensePayer.expense_id == expense.id,
                    ExpensePayer.deleted_at.is_(None),
                )
            )
        ).all()
    )
    split_uids = set(
        (
            await db.scalars(
                select(ExpenseSplit.user_id).where(
                    ExpenseSplit.expense_id == expense.id,
                    ExpenseSplit.deleted_at.is_(None),
                )
            )
        ).all()
    )
    participant_ids = payer_uids | split_uids | {expense.created_by}
    await authorize_expense_scope(
        db,
        caller_id=current_user.id,
        group_id=expense.group_id,
        participant_ids=participant_ids,
    )

    expense.deleted_at = None
    await _record_expense_activity_and_notifications(
        db,
        expense=expense,
        group=group,
        actor=current_user.profile,
        action="expense_restored",
        participant_ids=participant_ids | {current_user.id},
        title="Expense restored",
        body=f"{current_user.profile.full_name} restored “{expense.description}”.",
    )
    await db.flush()
    await db.refresh(expense)

    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=admin_client if expense.receipt_path else None,
    )


@router.post(
    "/{expense_id}/receipt",
    response_model=ExpenseDetailOut,
    dependencies=[Depends(rate_limit_dependency("expense_receipt", 15, 60))],
)
async def upload_expense_receipt(
    expense_id: UUID,
    file: Annotated[UploadFile, File(...)],
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    settings: Annotated[Settings, Depends(get_settings)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExpenseDetailOut:
    """Attach or replace a verified JPEG/PNG/WebP receipt image (<= 5 MB)."""
    expense, group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        require_unarchived_group=True,
    )
    raw_bytes, expected_mime, canonical_ext = await validate_and_read_image_upload(
        file, max_bytes=settings.RECEIPT_MAX_BYTES, label="Receipt"
    )

    previous_path = expense.receipt_path
    object_path = f"{current_user.id}/{expense.id}-{uuid4().hex[:10]}.{canonical_ext}"
    stored_path = await admin_client.upload_receipt(
        object_path=object_path,
        payload=raw_bytes,
        content_type=expected_mime,
    )
    expense.receipt_path = stored_path

    payer_uids = set(
        (
            await db.scalars(
                select(ExpensePayer.user_id).where(
                    ExpensePayer.expense_id == expense.id,
                    ExpensePayer.deleted_at.is_(None),
                )
            )
        ).all()
    )
    split_uids = set(
        (
            await db.scalars(
                select(ExpenseSplit.user_id).where(
                    ExpenseSplit.expense_id == expense.id,
                    ExpenseSplit.deleted_at.is_(None),
                )
            )
        ).all()
    )

    await _record_expense_activity_and_notifications(
        db,
        expense=expense,
        group=group,
        actor=current_user.profile,
        action="receipt_updated",
        participant_ids=payer_uids | split_uids | {current_user.id},
        title="Receipt attached",
        body=(
            f"{current_user.profile.full_name} attached a receipt to "
            f"“{expense.description}”."
        ),
    )

    await db.flush()
    await db.refresh(expense)

    if previous_path and previous_path != stored_path:
        await admin_client.delete_receipt(previous_path)

    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=admin_client,
    )


@router.delete(
    "/{expense_id}/receipt",
    response_model=ExpenseDetailOut,
    dependencies=[Depends(rate_limit_dependency("expense_receipt", 15, 60))],
)
async def remove_expense_receipt(
    expense_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    admin_client: Annotated[SupabaseAdminGateway, Depends(get_supabase_admin)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> ExpenseDetailOut:
    """Remove an expense's private receipt photo from database and storage."""
    expense, _group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        require_unarchived_group=True,
    )
    previous_path = expense.receipt_path
    expense.receipt_path = None
    await db.flush()
    await db.refresh(expense)

    if previous_path:
        await admin_client.delete_receipt(previous_path)

    return await _build_expense_detail(
        db,
        expense=expense,
        caller_id=current_user.id,
        is_group_admin=is_admin,
        admin_client=None,
    )


@router.get("/{expense_id}/comments", response_model=list[CommentOut])
async def list_expense_comments(
    expense_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[CommentOut]:
    """List active comments attached to an accessible expense."""
    expense, _group, is_admin = await _load_authorized_expense(
        db, expense_id=expense_id, caller_id=current_user.id
    )
    rows = (
        await db.scalars(
            select(Comment)
            .where(Comment.expense_id == expense.id, Comment.deleted_at.is_(None))
            .order_by(Comment.created_at.asc(), Comment.id.asc())
        )
    ).all()
    author_ids = {c.author_id for c in rows}
    authors_by_id: dict[UUID, Profile] = {}
    if author_ids:
        profiles = (
            await db.scalars(select(Profile).where(Profile.id.in_(author_ids)))
        ).all()
        authors_by_id = {p.id: p for p in profiles}

    return [
        CommentOut(
            id=c.id,
            expense_id=c.expense_id,
            author_id=c.author_id,
            author_name=(
                authors_by_id[c.author_id].full_name
                if c.author_id in authors_by_id
                else "SplitIt Member"
            ),
            author_avatar_url=(
                authors_by_id[c.author_id].avatar_url
                if c.author_id in authors_by_id
                else None
            ),
            body=c.body,
            can_delete=c.author_id == current_user.id or is_admin,
            created_at=as_utc(c.created_at),
            updated_at=as_utc(c.updated_at),
        )
        for c in rows
    ]


@router.post(
    "/{expense_id}/comments",
    response_model=CommentOut,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(rate_limit_dependency("expense_comments", 40, 60))],
)
async def add_expense_comment(
    expense_id: UUID,
    payload: CommentCreateIn,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> CommentOut:
    """Add a comment on an active expense and log activity."""
    expense, group, _is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        require_unarchived_group=True,
    )
    comment = Comment(
        expense_id=expense.id,
        author_id=current_user.id,
        body=payload.body,
    )
    db.add(comment)
    await db.flush()
    await db.refresh(comment)

    payer_uids = set(
        (
            await db.scalars(
                select(ExpensePayer.user_id).where(
                    ExpensePayer.expense_id == expense.id,
                    ExpensePayer.deleted_at.is_(None),
                )
            )
        ).all()
    )
    split_uids = set(
        (
            await db.scalars(
                select(ExpenseSplit.user_id).where(
                    ExpenseSplit.expense_id == expense.id,
                    ExpenseSplit.deleted_at.is_(None),
                )
            )
        ).all()
    )
    await _record_expense_activity_and_notifications(
        db,
        expense=expense,
        group=group,
        actor=current_user.profile,
        action="comment_added",
        participant_ids=payer_uids | split_uids | {expense.created_by, current_user.id},
        title=f"Comment on “{expense.description}”",
        body=f"{current_user.profile.full_name}: {payload.body[:80]}",
        extra_metadata={"comment_preview": payload.body[:120]},
    )

    return CommentOut(
        id=comment.id,
        expense_id=comment.expense_id,
        author_id=comment.author_id,
        author_name=current_user.profile.full_name,
        author_avatar_url=current_user.profile.avatar_url,
        body=comment.body,
        can_delete=True,
        created_at=as_utc(comment.created_at),
        updated_at=as_utc(comment.updated_at),
    )


@router.delete(
    "/{expense_id}/comments/{comment_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    dependencies=[Depends(rate_limit_dependency("expense_comments", 40, 60))],
)
async def delete_expense_comment(
    expense_id: UUID,
    comment_id: UUID,
    current_user: Annotated[AuthenticatedUser, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> None:
    """Soft-delete a comment (allowed for comment author or group admin)."""
    expense, _group, is_admin = await _load_authorized_expense(
        db,
        expense_id=expense_id,
        caller_id=current_user.id,
        require_unarchived_group=True,
    )
    comment = await db.scalar(
        select(Comment).where(
            Comment.id == comment_id,
            Comment.expense_id == expense.id,
            Comment.deleted_at.is_(None),
        )
    )
    if comment is None:
        raise ApiError(404, "comment_not_found", "Comment not found.")
    if comment.author_id != current_user.id and not is_admin:
        raise ApiError(
            403, "forbidden", "Only the comment author or group admin can delete this."
        )
    comment.deleted_at = datetime.now(UTC)
    await db.flush()
