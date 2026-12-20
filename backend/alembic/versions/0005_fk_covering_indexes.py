"""covering B-tree indexes for recurring, mess, and reminder foreign keys

Revision ID: 0005_fk_covering_indexes
Revises: 0004_recurring_and_mess_tables
Create Date: 2026-12-09 17:10:00
"""

from collections.abc import Sequence

from alembic import op

revision: str = "0005_fk_covering_indexes"
down_revision: str | Sequence[str] | None = "0004_recurring_and_mess_tables"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

_INDEXES: tuple[tuple[str, str, list[str]], ...] = (
    ("idx_mess_attendance_user_id", "mess_attendance", ["user_id"]),
    ("idx_mess_attendance_updated_by", "mess_attendance", ["updated_by"]),
    ("idx_mess_cycles_paid_by_user_id", "mess_cycles", ["paid_by_user_id"]),
    ("idx_mess_cycles_expense_id", "mess_cycles", ["expense_id"]),
    ("idx_mess_cycles_created_by", "mess_cycles", ["created_by"]),
    ("idx_payment_reminders_group_id", "payment_reminders", ["group_id"]),
    ("idx_payment_reminders_recipient_id", "payment_reminders", ["recipient_id"]),
    ("idx_recurring_rules_friend_id", "recurring_rules", ["friend_id"]),
    ("idx_recurring_rules_created_by", "recurring_rules", ["created_by"]),
)


def upgrade() -> None:
    for idx_name, table_name, cols in _INDEXES:
        op.create_index(idx_name, table_name, cols)


def downgrade() -> None:
    for idx_name, table_name, _cols in reversed(_INDEXES):
        op.drop_index(idx_name, table_name=table_name)
