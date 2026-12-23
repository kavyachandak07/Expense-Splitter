"""Add groups.balance_version, which tells the Redis cache when saved balances are out of date.

Revision ID: 0003
Revises: 0002
"""

import sqlalchemy as sa
from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # The server default fills in the groups that already exist. Without it, adding a NOT NULL
    # column to a table with rows in it fails.
    op.add_column(
        "groups", sa.Column("balance_version", sa.Integer(), server_default="0", nullable=False)
    )


def downgrade() -> None:
    op.drop_column("groups", "balance_version")
