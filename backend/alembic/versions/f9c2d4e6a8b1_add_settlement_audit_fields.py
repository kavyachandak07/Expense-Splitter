"""add notes, created_by, and updated_at to settlements table

Revision ID: f9c2d4e6a8b1
Revises: e3a8f1b2c4d5
Create Date: 2026-12-27 14:10:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "f9c2d4e6a8b1"
down_revision: Union[str, Sequence[str], None] = "e3a8f1b2c4d5"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add audit and note fields to settlements without affecting existing rows."""
    op.add_column("settlements", sa.Column("notes", sa.Text(), nullable=True))
    op.add_column(
        "settlements",
        sa.Column("created_by", sa.BigInteger(), nullable=True),
    )
    op.add_column(
        "settlements",
        sa.Column(
            "updated_at",
            sa.DateTime(),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )
    op.create_index(
        op.f("ix_settlements_created_by"),
        "settlements",
        ["created_by"],
        unique=False,
    )
    op.create_foreign_key(
        op.f("fk_settlements_created_by_users"),
        "settlements",
        "users",
        ["created_by"],
        ["id"],
        ondelete="RESTRICT",
    )


def downgrade() -> None:
    """Remove notes, created_by, and updated_at from settlements."""
    op.drop_constraint(
        op.f("fk_settlements_created_by_users"),
        "settlements",
        type_="foreignkey",
    )
    op.drop_index(
        op.f("ix_settlements_created_by"),
        table_name="settlements",
    )
    op.drop_column("settlements", "updated_at")
    op.drop_column("settlements", "created_by")
    op.drop_column("settlements", "notes")
