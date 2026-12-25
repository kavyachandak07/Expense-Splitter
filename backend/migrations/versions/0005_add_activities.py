"""Add the activities table: the history of each group.

It starts empty. What happened in a group before this migration is not in its history.

Revision ID: 0005
Revises: 0004
"""

import sqlalchemy as sa
from alembic import op

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "activities",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("group_id", sa.Integer(), nullable=False),
        sa.Column("actor_id", sa.Integer(), nullable=False),
        sa.Column("kind", sa.String(length=30), nullable=False),
        sa.Column("description", sa.String(length=200), nullable=True),
        sa.Column("amount_paise", sa.Integer(), nullable=True),
        sa.Column("old_amount_paise", sa.Integer(), nullable=True),
        sa.Column("payer_id", sa.Integer(), nullable=True),
        sa.Column("person_id", sa.Integer(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_activities"),
        sa.ForeignKeyConstraint(
            ["group_id"], ["groups.id"], name="fk_activities_group_id", ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(["actor_id"], ["users.id"], name="fk_activities_actor_id"),
        sa.ForeignKeyConstraint(["payer_id"], ["users.id"], name="fk_activities_payer_id"),
        sa.ForeignKeyConstraint(["person_id"], ["users.id"], name="fk_activities_person_id"),
    )
    op.create_index("ix_activities_group_id", "activities", ["group_id"])


def downgrade() -> None:
    op.drop_table("activities")
