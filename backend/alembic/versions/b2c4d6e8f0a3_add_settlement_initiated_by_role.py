"""add initiated_by_role to settlements table

Revision ID: b2c4d6e8f0a3
Revises: a1b3c5d7e9f2
Create Date: 2026-12-27 16:35:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "b2c4d6e8f0a3"
down_revision: Union[str, Sequence[str], None] = "a1b3c5d7e9f2"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add initiated_by_role column defaulting existing rows to 'payer'."""
    op.add_column(
        "settlements",
        sa.Column(
            "initiated_by_role",
            sa.Enum(
                "payer",
                "receiver",
                name="settlementinitiatedby",
                native_enum=False,
                length=20,
            ),
            nullable=False,
            server_default="payer",
        ),
    )


def downgrade() -> None:
    """Remove initiated_by_role column from settlements."""
    op.drop_column("settlements", "initiated_by_role")
