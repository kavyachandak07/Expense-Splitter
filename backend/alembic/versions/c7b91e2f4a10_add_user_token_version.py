"""add token_version to users table

Revision ID: c7b91e2f4a10
Revises: a4f2c8e1b903
Create Date: 2026-12-25 15:17:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c7b91e2f4a10'
down_revision: Union[str, Sequence[str], None] = 'a4f2c8e1b903'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Add token_version column to users for JWT session invalidation."""
    op.add_column(
        'users',
        sa.Column(
            'token_version',
            sa.Integer(),
            nullable=False,
            server_default='0',
        ),
    )


def downgrade() -> None:
    """Remove token_version column from users."""
    op.drop_column('users', 'token_version')
