"""add settlements, activity_log, notifications, and payment_reminders

Revision ID: 0003_settlements_activity_notifications
Revises: 0002_friends_and_expenses
Create Date: 2026-12-09 06:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision: str = "0003_settlements_activity_notifications"
down_revision: str | Sequence[str] | None = "0002_friends_and_expenses"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "settlements",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "group_id",
            sa.Uuid(),
            sa.ForeignKey("groups.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "from_user_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "to_user_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("method", sa.String(length=16), nullable=False),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("settled_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("idempotency_key", sa.String(length=128), nullable=True, unique=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("amount_paise > 0", name="ck_settlements_positive"),
        sa.CheckConstraint("method IN ('upi', 'cash')", name="ck_settlements_method"),
        sa.CheckConstraint("from_user_id <> to_user_id", name="ck_settlements_distinct"),
    )
    op.create_index(
        "idx_settlements_group_date", "settlements", ["group_id", "settled_at"]
    )
    op.create_index("idx_settlements_from_user_id", "settlements", ["from_user_id"])
    op.create_index("idx_settlements_to_user_id", "settlements", ["to_user_id"])

    op.create_table(
        "activity_log",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "group_id",
            sa.Uuid(),
            sa.ForeignKey("groups.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "actor_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("entity_type", sa.String(length=40), nullable=False),
        sa.Column("entity_id", sa.Uuid(), nullable=False),
        sa.Column(
            "metadata",
            sa.JSON().with_variant(postgresql.JSONB(), "postgresql"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "idx_activity_log_group_id", "activity_log", ["group_id", "created_at"]
    )
    op.create_index("idx_activity_log_actor_id", "activity_log", ["actor_id"])

    op.create_table(
        "notifications",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "activity_id",
            sa.Uuid(),
            sa.ForeignKey("activity_log.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("read_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        "idx_notifications_user_id", "notifications", ["user_id", "created_at"]
    )
    op.create_index("idx_notifications_activity_id", "notifications", ["activity_id"])

    op.create_table(
        "payment_reminders",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "group_id",
            sa.Uuid(),
            sa.ForeignKey("groups.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "sender_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "recipient_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("channel", sa.String(length=20), nullable=False),
        sa.Column("delivery_status", sa.String(length=20), nullable=False),
        sa.Column("message", sa.Text(), nullable=False),
        sa.Column("cooldown_until", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("amount_paise > 0", name="ck_payment_reminders_positive"),
        sa.CheckConstraint("channel IN ('in_app', 'email')", name="ck_reminders_channel"),
        sa.CheckConstraint(
            "delivery_status IN ('sent', 'in_app_only', 'failed')",
            name="ck_reminders_status",
        ),
        sa.CheckConstraint("sender_id <> recipient_id", name="ck_reminders_distinct"),
    )
    op.create_index(
        "idx_payment_reminders_cooldown",
        "payment_reminders",
        ["sender_id", "recipient_id", "group_id"],
    )


def downgrade() -> None:
    op.drop_index("idx_payment_reminders_cooldown", table_name="payment_reminders")
    op.drop_table("payment_reminders")
    op.drop_index("idx_notifications_activity_id", table_name="notifications")
    op.drop_index("idx_notifications_user_id", table_name="notifications")
    op.drop_table("notifications")
    op.drop_index("idx_activity_log_actor_id", table_name="activity_log")
    op.drop_index("idx_activity_log_group_id", table_name="activity_log")
    op.drop_table("activity_log")
    op.drop_index("idx_settlements_to_user_id", table_name="settlements")
    op.drop_index("idx_settlements_from_user_id", table_name="settlements")
    op.drop_index("idx_settlements_group_date", table_name="settlements")
    op.drop_table("settlements")
