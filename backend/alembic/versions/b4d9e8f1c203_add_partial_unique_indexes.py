"""add_partial_unique_indexes

Revision ID: b4d9e8f1c203
Revises: c36da254b98d
Create Date: 2026-12-08 16:40:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'b4d9e8f1c203'
down_revision: Union[str, Sequence[str], None] = 'c36da254b98d'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Enforce single Co-Admin and single pending invite/join-request invariants at DB level."""
    op.create_index(
        'uq_group_members_single_co_admin',
        'group_members',
        ['group_id'],
        unique=True,
        sqlite_where=sa.text("role = 'co_admin'"),
        postgresql_where=sa.text("role = 'co_admin'"),
    )
    op.create_index(
        'uq_group_invites_pending',
        'group_invites',
        ['group_id', 'invitee_id'],
        unique=True,
        sqlite_where=sa.text("status = 'pending'"),
        postgresql_where=sa.text("status = 'pending'"),
    )
    op.create_index(
        'uq_group_join_requests_pending',
        'group_join_requests',
        ['group_id', 'requester_id'],
        unique=True,
        sqlite_where=sa.text("status = 'pending'"),
        postgresql_where=sa.text("status = 'pending'"),
    )


def downgrade() -> None:
    """Drop partial unique indexes."""
    op.drop_index('uq_group_join_requests_pending', table_name='group_join_requests')
    op.drop_index('uq_group_invites_pending', table_name='group_invites')
    op.drop_index('uq_group_members_single_co_admin', table_name='group_members')
