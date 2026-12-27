"""add expense notes, split percentage, custom split_type, and seed categories

Revision ID: e3a8f1b2c4d5
Revises: c7b91e2f4a10
Create Date: 2026-12-27 11:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "e3a8f1b2c4d5"
down_revision: Union[str, Sequence[str], None] = "c7b91e2f4a10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

DEFAULT_CATEGORIES: tuple[str, ...] = (
    "Food & Dining",
    "Travel",
    "Accommodation",
    "Groceries",
    "Utilities",
    "Entertainment",
    "Shopping",
    "Health",
    "Other",
)


def upgrade() -> None:
    """Add expense notes, split percentage, migrate exact->custom, and seed categories."""
    op.add_column("expenses", sa.Column("notes", sa.Text(), nullable=True))
    op.add_column(
        "expense_splits",
        sa.Column("percentage", sa.Numeric(precision=5, scale=2), nullable=True),
    )
    op.create_check_constraint(
        op.f("ck_expense_splits_valid_percentage_range"),
        "expense_splits",
        "percentage IS NULL OR (percentage >= 0 AND percentage <= 100)",
    )

    # Align legacy 'exact' split_type rows with the 'custom' enum value.
    op.execute(
        sa.text(
            "UPDATE expense_splits SET split_type = 'custom' WHERE split_type = 'exact'"
        )
    )

    # Seed default expense categories idempotently.
    bind = op.get_bind()
    categories_table = sa.table(
        "expense_categories",
        sa.column("name", sa.String(length=80)),
    )
    if op.get_context().as_sql:
        for name in DEFAULT_CATEGORIES:
            escaped = name.replace("'", "''")
            op.execute(
                sa.text(
                    f"INSERT IGNORE INTO expense_categories (name) VALUES ('{escaped}')"
                )
            )
    else:
        existing_names = {
            row[0]
            for row in bind.execute(sa.select(categories_table.c.name)).fetchall()
        }
        rows_to_insert = [
            {"name": name}
            for name in DEFAULT_CATEGORIES
            if name not in existing_names
        ]
        if rows_to_insert:
            op.bulk_insert(categories_table, rows_to_insert)


def downgrade() -> None:
    """Revert notes, percentage, and custom->exact split_type.

    Seeded expense categories are intentionally retained on downgrade so any
    expenses referencing them do not lose their category association.
    """
    op.execute(
        sa.text(
            "UPDATE expense_splits SET split_type = 'exact' WHERE split_type = 'custom'"
        )
    )
    op.drop_constraint(
        op.f("ck_expense_splits_valid_percentage_range"),
        "expense_splits",
        type_="check",
    )
    op.drop_column("expense_splits", "percentage")
    op.drop_column("expenses", "notes")
