"""Create the first tables: users, groups, group_members, expenses, expense_splits.

Revision ID: 0001
Revises: nothing, this is the first one
"""

import sqlalchemy as sa
from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Parents before children: a foreign key can only point at a table that already exists.
    op.create_table(
        "users",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(80), nullable=False),
        sa.Column("email", sa.String(254), nullable=False),
        sa.Column("password_hash", sa.String(255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
    )
    op.create_index("ix_users_email", "users", ["email"], unique=True)

    op.create_table(
        "groups",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("name", sa.String(100), nullable=False),
        sa.Column("created_by_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_groups"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], name="fk_groups_created_by_id"),
    )

    op.create_table(
        "group_members",
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("joined_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("group_id", "user_id", name="pk_group_members"),
        sa.ForeignKeyConstraint(
            ["group_id"], ["groups.id"], name="fk_group_members_group_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_group_members_user_id"),
    )
    op.create_index("ix_group_members_user_id", "group_members", ["user_id"])

    op.create_table(
        "expenses",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("paid_by_id", sa.Integer(), nullable=False),
        sa.Column("description", sa.String(200), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column(
            "split_type", sa.Enum("equal", "exact", "percent", name="split_type"), nullable=False
        ),
        sa.Column("created_by_id", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_expenses"),
        sa.ForeignKeyConstraint(
            ["group_id"], ["groups.id"], name="fk_expenses_group_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["paid_by_id"], ["users.id"], name="fk_expenses_paid_by_id"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], name="fk_expenses_created_by_id"),
        sa.CheckConstraint("amount_paise > 0", name="ck_expense_amount_positive"),
    )
    op.create_index("ix_expenses_group_id", "expenses", ["group_id"])

    op.create_table(
        "expense_splits",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("expense_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=False),
        sa.Column("share_paise", sa.Integer(), nullable=False),
        sa.Column("percent_bp", sa.Integer(), nullable=True),
        sa.PrimaryKeyConstraint("id", name="pk_expense_splits"),
        sa.ForeignKeyConstraint(
            ["expense_id"], ["expenses.id"], name="fk_expense_splits_expense_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], name="fk_expense_splits_user_id"),
        sa.UniqueConstraint("expense_id", "user_id", name="uq_split_expense_user"),
        sa.CheckConstraint("share_paise >= 0", name="ck_split_share_non_negative"),
        sa.CheckConstraint("percent_bp BETWEEN 0 AND 10000", name="ck_split_percent_range"),
    )
    op.create_index("ix_expense_splits_expense_id", "expense_splits", ["expense_id"])


def downgrade() -> None:
    # Children before parents, the reverse of upgrade(). Indexes go with their tables.
    op.drop_table("expense_splits")
    op.drop_table("expenses")
    op.drop_table("group_members")
    op.drop_table("groups")
    op.drop_table("users")
    # In PostgreSQL the list of split types is an object of its own, which outlives the table.
    sa.Enum(name="split_type").drop(op.get_bind(), checkfirst=True)
