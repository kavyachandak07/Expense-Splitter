"""MySQL 8 integration tests for row-level locking and settlement concurrency.

These tests run against a dedicated MySQL 8 database when ``MYSQL_TEST_URL`` is
set in the environment, and skip cleanly otherwise so portable SQLite tests
continue passing everywhere.
"""

from collections.abc import Generator
from concurrent.futures import ThreadPoolExecutor
from datetime import date
import os

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session, sessionmaker

import app.models  # noqa: F401
from app.db.base import Base
from app.models.expense import Expense, ExpensePayer, ExpenseSplit, SplitType
from app.models.group import Group, GroupMember, GroupRole
from app.models.settlement import Settlement, SettlementStatus
from app.models.user import User
from app.schemas.settlement import SettlementCreate, SettlementUpdate
from app.services import balance_service, settlement_service
from app.services.settlement_service import (
    SettlementConflictError,
    SettlementValidationError,
)


def _get_mysql_test_url() -> str | None:
    url = os.environ.get("MYSQL_TEST_URL", "").strip()
    return url or None


@pytest.fixture()
def mysql_session_factory() -> Generator[sessionmaker[Session], None, None]:
    """Provide a real MySQL 8 InnoDB session factory when MYSQL_TEST_URL is set."""
    mysql_url = _get_mysql_test_url()
    if not mysql_url:
        pytest.skip(
            "Set MYSQL_TEST_URL (dedicated MySQL 8 test database) to run InnoDB concurrency tests."
        )

    engine = create_engine(
        mysql_url,
        pool_pre_ping=True,
        pool_size=6,
        max_overflow=6,
    )
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        engine.dispose()
        pytest.skip(f"MySQL 8 test database unavailable: {exc}")

    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    factory = sessionmaker(
        bind=engine,
        class_=Session,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )
    try:
        yield factory
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def _seed_group_with_debt(factory: sessionmaker[Session]) -> tuple[int, User, User]:
    with factory() as db:
        alice = User(name="Alice", email="alice_mysql@example.com", password_hash="x")
        bob = User(name="Bob", email="bob_mysql@example.com", password_hash="x")
        db.add_all([alice, bob])
        db.flush()

        group = Group(name="MySQL Lock Test", created_by=alice.id)
        db.add(group)
        db.flush()

        db.add_all(
            [
                GroupMember(group_id=group.id, user_id=alice.id, role=GroupRole.ADMIN),
                GroupMember(group_id=group.id, user_id=bob.id, role=GroupRole.MEMBER),
            ]
        )

        expense = Expense(
            group_id=group.id,
            description="Shared bill",
            total_amount=100000,
            created_by=alice.id,
            expense_date=date(2026, 12, 27),
        )
        db.add(expense)
        db.flush()

        db.add(
            ExpensePayer(expense_id=expense.id, user_id=alice.id, paid_amount=100000)
        )
        db.add_all(
            [
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=alice.id,
                    owed_amount=50000,
                    split_type=SplitType.EQUAL,
                ),
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=bob.id,
                    owed_amount=50000,
                    split_type=SplitType.EQUAL,
                ),
            ]
        )
        db.commit()
        return group.id, alice, bob


def test_mysql_concurrent_pending_creation_prevents_over_settlement(
    mysql_session_factory: sessionmaker[Session],
) -> None:
    """Two simultaneous full pending settlements serialize on Group lock; only one succeeds."""
    group_id, alice, bob = _seed_group_with_debt(mysql_session_factory)

    def _attempt_create(_: int) -> str:
        with mysql_session_factory() as db:
            try:
                settlement_service.create_settlement(
                    db,
                    bob,
                    group_id,
                    SettlementCreate(
                        payer_id=bob.id,
                        receiver_id=alice.id,
                        amount=50000,
                    ),
                )
                return "ok"
            except (SettlementValidationError, SettlementConflictError):
                return "rejected"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_attempt_create, [1, 2]))

    assert results.count("ok") == 1
    assert results.count("rejected") == 1

    with mysql_session_factory() as db:
        bal = balance_service.get_group_balances(db, alice, group_id)
        assert bal.balance_sum_check == 0
        assert bal.pending_settlement_count == 1
        assert bal.completed_settlement_count == 0


def test_mysql_concurrent_receiver_confirmation_applies_exactly_once(
    mysql_session_factory: sessionmaker[Session],
) -> None:
    """Two simultaneous receiver confirmations of the same pending settlement apply once."""
    group_id, alice, bob = _seed_group_with_debt(mysql_session_factory)

    with mysql_session_factory() as db:
        created = settlement_service.create_settlement(
            db,
            bob,
            group_id,
            SettlementCreate(
                payer_id=bob.id,
                receiver_id=alice.id,
                amount=30000,
            ),
        )
        settlement_id = created.id

    def _attempt_confirm(_: int) -> str:
        with mysql_session_factory() as db:
            try:
                settlement_service.update_settlement(
                    db,
                    alice,
                    settlement_id,
                    SettlementUpdate(status=SettlementStatus.COMPLETED),
                )
                return "completed"
            except SettlementConflictError:
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_attempt_confirm, [1, 2]))

    assert results.count("completed") == 1
    assert results.count("conflict") == 1

    with mysql_session_factory() as db:
        bal = balance_service.get_group_balances(db, alice, group_id)
        by_id = {m.user_id: m.net_balance for m in bal.members}
        assert by_id[alice.id] == 20000
        assert by_id[bob.id] == -20000
        assert bal.balance_sum_check == 0


def test_mysql_concurrent_pending_cancellation_runs_exactly_once(
    mysql_session_factory: sessionmaker[Session],
) -> None:
    """Two simultaneous cancellations of a pending settlement transition exactly once."""
    group_id, alice, bob = _seed_group_with_debt(mysql_session_factory)

    with mysql_session_factory() as db:
        created = settlement_service.create_settlement(
            db,
            bob,
            group_id,
            SettlementCreate(
                payer_id=bob.id,
                receiver_id=alice.id,
                amount=30000,
            ),
        )
        settlement_id = created.id

    def _attempt_cancel(actor: User) -> str:
        with mysql_session_factory() as db:
            try:
                settlement_service.update_settlement(
                    db,
                    actor,
                    settlement_id,
                    SettlementUpdate(status=SettlementStatus.CANCELLED),
                )
                return "cancelled"
            except SettlementConflictError:
                return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(_attempt_cancel, [bob, alice]))

    assert results.count("cancelled") == 1
    assert results.count("conflict") == 1

    with mysql_session_factory() as db:
        bal = balance_service.get_group_balances(db, alice, group_id)
        by_id = {m.user_id: m.net_balance for m in bal.members}
        assert by_id[alice.id] == 50000
        assert by_id[bob.id] == -50000
        record = db.get(Settlement, settlement_id)
        assert record is not None and record.status == SettlementStatus.CANCELLED
