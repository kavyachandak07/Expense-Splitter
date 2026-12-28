"""add settlement confirmation and cancellation audit columns

Revision ID: a1b3c5d7e9f2
Revises: f9c2d4e6a8b1
Create Date: 2026-12-27 16:15:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "a1b3c5d7e9f2"
down_revision: Union[str, Sequence[str], None] = "f9c2d4e6a8b1"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add confirmation/cancellation audit fields while preserving existing records."""
    op.add_column("settlements", sa.Column("confirmed_by", sa.BigInteger(), nullable=True))
    op.add_column("settlements", sa.Column("confirmed_at", sa.DateTime(), nullable=True))
    op.add_column("settlements", sa.Column("cancelled_by", sa.BigInteger(), nullable=True))
    op.add_column("settlements", sa.Column("cancelled_at", sa.DateTime(), nullable=True))
    op.add_column("settlements", sa.Column("cancellation_reason", sa.Text(), nullable=True))

    op.create_index(
        op.f("ix_settlements_confirmed_by"),
        "settlements",
        ["confirmed_by"],
        unique=False,
    )
    op.create_index(
        op.f("ix_settlements_cancelled_by"),
        "settlements",
        ["cancelled_by"],
        unique=False,
    )
    op.create_foreign_key(
        op.f("fk_settlements_confirmed_by_users"),
        "settlements",
        "users",
        ["confirmed_by"],
        ["id"],
        ondelete="RESTRICT",
    )
    op.create_foreign_key(
        op.f("fk_settlements_cancelled_by_users"),
        "settlements",
        "users",
        ["cancelled_by"],
        ["id"],
        ondelete="RESTRICT",
    )

    # Backfill confirmed_at for any previously completed settlements that have settled_at.
    op.execute(
        sa.text(
            "UPDATE settlements "
            "SET confirmed_at = settled_at "
            "WHERE status = 'completed' AND settled_at IS NOT NULL AND confirmed_at IS NULL"
        )
    )


def downgrade() -> None:
    """Remove confirmation and cancellation audit fields from settlements."""
    op.drop_constraint(
        op.f("fk_settlements_cancelled_by_users"),
        "settlements",
        type_="foreignkey",
    )
    op.drop_constraint(
        op.f("fk_settlements_confirmed_by_users"),
        "settlements",
        type_="foreignkey",
    )
    op.drop_index(op.f("ix_settlements_cancelled_by"), table_name="settlements")
    op.drop_index(op.f("ix_settlements_confirmed_by"), table_name="settlements")
    op.drop_column("settlements", "cancellation_reason")
    op.drop_column("settlements", "cancelled_at")
    op.drop_column("settlements", "cancelled_by")
    op.drop_column("settlements", "confirmed_at")
    op.drop_column("settlements", "confirmed_by")
