"""recurring_rules, mess_cycles, and mess_attendance tables

Revision ID: 0004_recurring_and_mess_tables
Revises: 0003_settlements_activity_notifications
Create Date: 2026-12-09 15:40:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0004_recurring_and_mess_tables"
down_revision: str | Sequence[str] | None = "0003_settlements_activity_notifications"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "recurring_rules",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "group_id",
            sa.Uuid(),
            sa.ForeignKey("groups.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "friend_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=True,
        ),
        sa.Column(
            "created_by",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("description", sa.String(length=200), nullable=False),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("split_type", sa.String(length=20), nullable=False),
        sa.Column("amount_paise", sa.BigInteger(), nullable=False),
        sa.Column("cadence", sa.String(length=20), nullable=False),
        sa.Column("interval_count", sa.Integer(), nullable=False),
        sa.Column("next_run_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_run_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False),
        sa.Column(
            "template",
            sa.JSON().with_variant(postgresql.JSONB(), "postgresql"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("amount_paise > 0", name="ck_recurring_amount_positive"),
        sa.CheckConstraint(
            "split_type IN ('equal', 'exact', 'percentage', 'shares')",
            name="ck_recurring_split_type",
        ),
        sa.CheckConstraint(
            "cadence IN ('daily', 'weekly', 'monthly', 'yearly')",
            name="ck_recurring_cadence",
        ),
        sa.CheckConstraint(
            "interval_count >= 1 AND interval_count <= 365",
            name="ck_recurring_interval",
        ),
        sa.CheckConstraint(
            "(group_id IS NOT NULL AND friend_id IS NULL) "
            "OR (group_id IS NULL AND friend_id IS NOT NULL)",
            name="ck_recurring_scope",
        ),
    )
    op.create_index("idx_recurring_rules_group", "recurring_rules", ["group_id"])
    op.create_index("idx_recurring_rules_due", "recurring_rules", ["next_run_at"])

    op.create_table(
        "mess_cycles",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "group_id",
            sa.Uuid(),
            sa.ForeignKey("groups.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("cycle_month", sa.String(length=7), nullable=False),
        sa.Column("days_in_month", sa.Integer(), nullable=False),
        sa.Column("total_bill_paise", sa.BigInteger(), nullable=False),
        sa.Column(
            "paid_by_user_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column(
            "expense_id",
            sa.Uuid(),
            sa.ForeignKey("expenses.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("notes", sa.Text(), nullable=False),
        sa.Column(
            "created_by",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("total_bill_paise > 0", name="ck_mess_cycles_positive"),
        sa.CheckConstraint(
            "days_in_month >= 28 AND days_in_month <= 31",
            name="ck_mess_cycles_days",
        ),
        sa.UniqueConstraint("group_id", "cycle_month", name="uq_mess_cycles_group_month"),
    )

    op.create_table(
        "mess_attendance",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "group_id",
            sa.Uuid(),
            sa.ForeignKey("groups.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("cycle_month", sa.String(length=7), nullable=False),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("days_present", sa.Integer(), nullable=False),
        sa.Column(
            "updated_by",
            sa.Uuid(),
            sa.ForeignKey("profiles.id", ondelete="RESTRICT"),
            nullable=False,
        ),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "days_present >= 0 AND days_present <= 31",
            name="ck_mess_attendance_days",
        ),
        sa.UniqueConstraint(
            "group_id", "cycle_month", "user_id", name="uq_mess_attendance_entry"
        ),
    )


def downgrade() -> None:
    op.drop_table("mess_attendance")
    op.drop_table("mess_cycles")
    op.drop_index("idx_recurring_rules_due", table_name="recurring_rules")
    op.drop_index("idx_recurring_rules_group", table_name="recurring_rules")
    op.drop_table("recurring_rules")
