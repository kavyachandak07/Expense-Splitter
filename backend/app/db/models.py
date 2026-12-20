from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    Uuid,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base, TimestampSoftDeleteMixin


class Profile(Base, TimestampSoftDeleteMixin):
    """User profile mirroring Supabase auth.users id."""

    __tablename__ = "profiles"

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True)
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    upi_id: Mapped[str | None] = mapped_column(String(120), nullable=True)
    avatar_url: Mapped[str | None] = mapped_column(Text, nullable=True)


class Group(Base, TimestampSoftDeleteMixin):
    """Expense splitting group (room, trip, mess, club, other)."""

    __tablename__ = "groups"
    __table_args__ = (
        CheckConstraint(
            "group_type IN ('room', 'trip', 'mess', 'club', 'other')",
            name="ck_groups_type",
        ),
        Index("idx_groups_created_by", "created_by"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    group_type: Mapped[str] = mapped_column(String(20), nullable=False)
    simplify_debts: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_by: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )


class GroupMember(Base, TimestampSoftDeleteMixin):
    """Membership & role (admin | member) joining profiles and groups."""

    __tablename__ = "group_members"
    __table_args__ = (
        CheckConstraint("role IN ('admin', 'member')", name="ck_group_members_role"),
        UniqueConstraint("group_id", "user_id", name="uq_group_members_pair"),
        Index("idx_group_members_group_id", "group_id"),
        Index("idx_group_members_user_id", "user_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    role: Mapped[str] = mapped_column(String(20), nullable=False)


class Invite(Base, TimestampSoftDeleteMixin):
    """Expiring/revocable group invite code."""

    __tablename__ = "invites"
    __table_args__ = (
        Index("idx_invites_group_id", "group_id"),
        Index("idx_invites_created_by", "created_by"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False
    )
    code: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    created_by: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class Friendship(Base, TimestampSoftDeleteMixin):
    """1:1 friendship relation between two users."""

    __tablename__ = "friendships"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'accepted', 'blocked')",
            name="ck_friendships_status",
        ),
        CheckConstraint("requester_id <> addressee_id", name="ck_friendships_distinct"),
        UniqueConstraint("requester_id", "addressee_id", name="uq_friendships_pair"),
        Index("idx_friendships_requester_id", "requester_id"),
        Index("idx_friendships_addressee_id", "addressee_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    requester_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    addressee_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    status: Mapped[str] = mapped_column(String(20), nullable=False)


class Expense(Base, TimestampSoftDeleteMixin):
    """Shared expense stored strictly in integer paise (BigInteger)."""

    __tablename__ = "expenses"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_expenses_amount_positive"),
        CheckConstraint(
            "split_type IN ('equal', 'exact', 'percentage', 'shares')",
            name="ck_expenses_split_type",
        ),
        Index("idx_expenses_group_date", "group_id", "occurred_at"),
        Index("idx_expenses_created_by", "created_by"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True
    )
    created_by: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    split_type: Mapped[str] = mapped_column(String(20), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    receipt_path: Mapped[str | None] = mapped_column(Text, nullable=True)
    idempotency_key: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )


class ExpensePayer(Base, TimestampSoftDeleteMixin):
    """One or more payers contributing integer paise to an expense."""

    __tablename__ = "expense_payers"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_expense_payers_positive"),
        UniqueConstraint("expense_id", "user_id", name="uq_expense_payers_pair"),
        Index("idx_expense_payers_expense_id", "expense_id"),
        Index("idx_expense_payers_user_id", "user_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    expense_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)


class ExpenseSplit(Base, TimestampSoftDeleteMixin):
    """Per-participant split obligation in integer paise."""

    __tablename__ = "expense_splits"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_expense_splits_positive"),
        CheckConstraint(
            "percentage_bp IS NULL OR percentage_bp > 0",
            name="ck_expense_splits_bp_positive",
        ),
        CheckConstraint(
            "shares IS NULL OR shares > 0",
            name="ck_expense_splits_shares_positive",
        ),
        UniqueConstraint("expense_id", "user_id", name="uq_expense_splits_pair"),
        Index("idx_expense_splits_expense_id", "expense_id"),
        Index("idx_expense_splits_user_id", "user_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    expense_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False
    )
    user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    percentage_bp: Mapped[int | None] = mapped_column(Integer, nullable=True)
    shares: Mapped[int | None] = mapped_column(Integer, nullable=True)


class Settlement(Base, TimestampSoftDeleteMixin):
    """Separate payment record settling debts via cash or UPI."""

    __tablename__ = "settlements"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_settlements_positive"),
        CheckConstraint("method IN ('upi', 'cash')", name="ck_settlements_method"),
        CheckConstraint("from_user_id <> to_user_id", name="ck_settlements_distinct"),
        Index("idx_settlements_group_date", "group_id", "settled_at"),
        Index("idx_settlements_from_user_id", "from_user_id"),
        Index("idx_settlements_to_user_id", "to_user_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True
    )
    from_user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    to_user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    method: Mapped[str] = mapped_column(String(16), nullable=False)
    note: Mapped[str] = mapped_column(Text, nullable=False, default="")
    settled_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(
        String(128), unique=True, nullable=True
    )


class Comment(Base, TimestampSoftDeleteMixin):
    """Discussion comment attached to an expense."""

    __tablename__ = "comments"
    __table_args__ = (
        Index("idx_comments_expense_id", "expense_id"),
        Index("idx_comments_author_id", "author_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    expense_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("expenses.id", ondelete="CASCADE"), nullable=False
    )
    author_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    body: Mapped[str] = mapped_column(Text, nullable=False)


class ActivityLog(Base, TimestampSoftDeleteMixin):
    """Audit trail of expense, settlement, group, and comment events."""

    __tablename__ = "activity_log"
    __table_args__ = (
        Index("idx_activity_log_group_id", "group_id", "created_at"),
        Index("idx_activity_log_actor_id", "actor_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True
    )
    actor_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    action: Mapped[str] = mapped_column(String(64), nullable=False)
    entity_type: Mapped[str] = mapped_column(String(40), nullable=False)
    entity_id: Mapped[UUID] = mapped_column(Uuid, nullable=False)
    metadata_json: Mapped[dict[str, Any]] = mapped_column(
        "metadata",
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
        default=dict,
    )


class Notification(Base, TimestampSoftDeleteMixin):
    """In-app notification entry per recipient user."""

    __tablename__ = "notifications"
    __table_args__ = (
        Index("idx_notifications_user_id", "user_id", "created_at"),
        Index("idx_notifications_activity_id", "activity_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    activity_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("activity_log.id", ondelete="SET NULL"), nullable=True
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    body: Mapped[str] = mapped_column(Text, nullable=False)
    read_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class PaymentReminder(Base, TimestampSoftDeleteMixin):
    """Cooldown-enforced in-app & optional email payment reminder record."""

    __tablename__ = "payment_reminders"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_payment_reminders_positive"),
        CheckConstraint("channel IN ('in_app', 'email')", name="ck_reminders_channel"),
        CheckConstraint(
            "delivery_status IN ('sent', 'in_app_only', 'failed')",
            name="ck_reminders_status",
        ),
        CheckConstraint("sender_id <> recipient_id", name="ck_reminders_distinct"),
        Index("idx_payment_reminders_cooldown", "sender_id", "recipient_id", "group_id"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True
    )
    sender_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    recipient_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    channel: Mapped[str] = mapped_column(String(20), nullable=False)
    delivery_status: Mapped[str] = mapped_column(String(20), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False, default="")
    cooldown_until: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False
    )


class RecurringRule(Base, TimestampSoftDeleteMixin):
    """Scheduled recurring group or 1:1 expense rule."""

    __tablename__ = "recurring_rules"
    __table_args__ = (
        CheckConstraint("amount_paise > 0", name="ck_recurring_amount_positive"),
        CheckConstraint(
            "split_type IN ('equal', 'exact', 'percentage', 'shares')",
            name="ck_recurring_split_type",
        ),
        CheckConstraint(
            "cadence IN ('daily', 'weekly', 'monthly', 'yearly')",
            name="ck_recurring_cadence",
        ),
        CheckConstraint(
            "interval_count >= 1 AND interval_count <= 365",
            name="ck_recurring_interval",
        ),
        CheckConstraint(
            "(group_id IS NOT NULL AND friend_id IS NULL) "
            "OR (group_id IS NULL AND friend_id IS NOT NULL)",
            name="ck_recurring_scope",
        ),
        Index("idx_recurring_rules_group", "group_id"),
        Index("idx_recurring_rules_due", "next_run_at"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=True
    )
    friend_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=True
    )
    created_by: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    description: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    split_type: Mapped[str] = mapped_column(String(20), nullable=False)
    amount_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    cadence: Mapped[str] = mapped_column(String(20), nullable=False)
    interval_count: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    next_run_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    last_run_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)
    template_json: Mapped[dict[str, Any]] = mapped_column(
        "template",
        JSON().with_variant(JSONB(), "postgresql"),
        nullable=False,
        default=dict,
    )


class MessCycle(Base, TimestampSoftDeleteMixin):
    """Monthly hostel/mess bill configuration linked to attendance split expense."""

    __tablename__ = "mess_cycles"
    __table_args__ = (
        CheckConstraint("total_bill_paise > 0", name="ck_mess_cycles_positive"),
        CheckConstraint(
            "days_in_month >= 28 AND days_in_month <= 31",
            name="ck_mess_cycles_days",
        ),
        UniqueConstraint("group_id", "cycle_month", name="uq_mess_cycles_group_month"),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False
    )
    cycle_month: Mapped[str] = mapped_column(String(7), nullable=False)
    days_in_month: Mapped[int] = mapped_column(Integer, nullable=False)
    total_bill_paise: Mapped[int] = mapped_column(BigInteger, nullable=False)
    paid_by_user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
    expense_id: Mapped[UUID | None] = mapped_column(
        Uuid, ForeignKey("expenses.id", ondelete="SET NULL"), nullable=True
    )
    notes: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_by: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )


class MessAttendance(Base, TimestampSoftDeleteMixin):
    """Per-member days present for a mess billing month."""

    __tablename__ = "mess_attendance"
    __table_args__ = (
        CheckConstraint(
            "days_present >= 0 AND days_present <= 31",
            name="ck_mess_attendance_days",
        ),
        UniqueConstraint(
            "group_id", "cycle_month", "user_id", name="uq_mess_attendance_entry"
        ),
    )

    id: Mapped[UUID] = mapped_column(Uuid, primary_key=True, default=uuid4)
    group_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("groups.id", ondelete="CASCADE"), nullable=False
    )
    cycle_month: Mapped[str] = mapped_column(String(7), nullable=False)
    user_id: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="CASCADE"), nullable=False
    )
    days_present: Mapped[int] = mapped_column(Integer, nullable=False)
    updated_by: Mapped[UUID] = mapped_column(
        Uuid, ForeignKey("profiles.id", ondelete="RESTRICT"), nullable=False
    )
