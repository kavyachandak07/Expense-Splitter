"""Add the settlements table: payments between members that clear their debts.

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "settlements",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("from_user_id", sa.Integer(), nullable=False),
        sa.Column("to_user_id", sa.Integer(), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_settlements"),
        sa.ForeignKeyConstraint(
            ["group_id"], ["groups.id"], name="fk_settlements_group_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["from_user_id"], ["users.id"], name="fk_settlements_from_user_id"),
        sa.ForeignKeyConstraint(["to_user_id"], ["users.id"], name="fk_settlements_to_user_id"),
        sa.ForeignKeyConstraint(
            ["created_by_id"], ["users.id"], name="fk_settlements_created_by_id"
        ),
        sa.CheckConstraint("amount_paise > 0", name="ck_settlement_amount_positive"),
        sa.CheckConstraint("from_user_id <> to_user_id", name="ck_settlement_two_people"),
    )
    op.create_index("ix_settlements_group_id", "settlements", ["group_id"])


def downgrade() -> None:
    op.drop_table("settlements")
