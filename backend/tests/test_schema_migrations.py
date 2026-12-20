import asyncio
from datetime import UTC, datetime
from pathlib import Path
from uuid import uuid4

import pytest
from alembic.config import Config
from sqlalchemy import inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from alembic import command
from app.db.models import Expense, Group, GroupMember, Profile
from app.db.session import build_engine


def _run_alembic_upgrade(db_url: str) -> None:
    backend_dir = Path(__file__).resolve().parent.parent
    cfg = Config(str(backend_dir / "alembic.ini"))
    cfg.set_main_option("script_location", str(backend_dir / "alembic"))
    cfg.set_main_option("sqlalchemy.url", db_url)
    command.upgrade(cfg, "head")


@pytest.mark.asyncio
async def test_alembic_creates_tables_and_enforces_constraints(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "migration_test.db"
    db_url = f"sqlite+aiosqlite:///{db_file}"
    await asyncio.to_thread(_run_alembic_upgrade, db_url)

    engine = build_engine(db_url)
    try:
        async with engine.connect() as conn:
            table_names = await conn.run_sync(
                lambda sync_conn: set(inspect(sync_conn).get_table_names())
            )

        expected = {
            "profiles",
            "groups",
            "group_members",
            "invites",
            "friendships",
            "expenses",
            "expense_payers",
            "expense_splits",
            "settlements",
            "comments",
            "activity_log",
            "notifications",
            "payment_reminders",
            "recurring_rules",
            "mess_cycles",
            "mess_attendance",
        }
        assert expected.issubset(table_names)

        session_maker = async_sessionmaker(
            bind=engine, class_=AsyncSession, expire_on_commit=False
        )
        async with session_maker() as session:
            user_id = uuid4()
            group_id = uuid4()
            user = Profile(
                id=user_id,
                email="aarav@example.com",
                full_name="Aarav Mehta",
            )
            session.add(user)
            await session.flush()

            group = Group(
                id=group_id,
                name="Room 304",
                group_type="room",
                simplify_debts=True,
                created_by=user_id,
            )
            session.add(group)
            await session.flush()

            membership = GroupMember(
                group_id=group_id,
                user_id=user_id,
                role="admin",
            )
            session.add(membership)
            await session.commit()

            # Non-existent foreign key must violate FK constraint
            orphan_group = Group(
                id=uuid4(),
                name="Orphan",
                group_type="room",
                simplify_debts=True,
                created_by=uuid4(),
            )
            session.add(orphan_group)
            with pytest.raises(IntegrityError):
                await session.commit()
            await session.rollback()

            # Non-positive amount_paise must violate CHECK constraint
            bad_expense = Expense(
                id=uuid4(),
                group_id=group_id,
                created_by=user_id,
                description="Invalid",
                category="food",
                split_type="equal",
                amount_paise=0,
                occurred_at=datetime.now(UTC),
                notes="",
            )
            session.add(bad_expense)
            with pytest.raises(IntegrityError):
                await session.commit()
            await session.rollback()
    finally:
        await engine.dispose()
