"""Add users.upi_id, where a person's UPI payments should go. Empty until they fill it in.

Revision ID: 0004
Revises: 0003
"""

import sqlalchemy as sa
from alembic import op

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("upi_id", sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "upi_id")
