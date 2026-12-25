import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker

from app.database import Base
from app.main import app
from app.models import Expense, ExpenseSplit, Group, GroupMember, User


@pytest.fixture()
def db_engine(tmp_path):
    db_file = tmp_path / "test_splitwise.db"
    engine = create_engine(
        f"sqlite:///{db_file}", connect_args={"check_same_thread": False}
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def db(db_engine):
    Session = sessionmaker(autocommit=False, autoflush=False, bind=db_engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()


def test_health_endpoint():
    with TestClient(app) as client:
        res = client.get("/health")
    assert res.status_code == 200
    assert res.json() == {"status": "ok"}


def test_tables_and_integer_paise_columns(db_engine):
    inspector = inspect(db_engine)
    tables = set(inspector.get_table_names())
    assert {"users", "groups", "group_members", "expenses", "expense_splits"}.issubset(tables)

    user_cols = {c["name"]: c for c in inspector.get_columns("users")}
    group_cols = {c["name"]: c for c in inspector.get_columns("groups")}
    expense_cols = {c["name"]: c for c in inspector.get_columns("expenses")}
    split_cols = {c["name"]: c for c in inspector.get_columns("expense_splits")}

    assert "upi_id" in user_cols
    assert "invite_code" in group_cols
    assert "INTEGER" in str(expense_cols["amount_paise"]["type"]).upper()
    assert "INTEGER" in str(split_cols["owed_paise"]["type"]).upper()


def test_constraints_and_cascades(db):
    user = User(
        name="Aarav",
        email="aarav@iitr.ac.in",
        password_hash="hashed",
        upi_id="aarav@okicici",
    )
    db.add(user)
    db.flush()

    group = Group(
        name="Bhawan Mess",
        description="Table 4",
        invite_code="RJB104",
        created_by=user.id,
    )
    db.add(group)
    db.flush()

    # Duplicate (group_id, user_id) must fail UniqueConstraint
    db.add(GroupMember(group_id=group.id, user_id=user.id))
    db.commit()

    db.add(GroupMember(group_id=group.id, user_id=user.id))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()

    # Non-positive expense amount must fail CheckConstraint("amount_paise > 0")
    db.add(
        Expense(
            group_id=group.id,
            paid_by_user_id=user.id,
            created_by=user.id,
            description="Zero bill",
            amount_paise=0,
            split_type="equal",
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()

    # Non-positive split must fail CheckConstraint("owed_paise > 0")
    expense = Expense(
        group_id=group.id,
        paid_by_user_id=user.id,
        created_by=user.id,
        description="Chai",
        amount_paise=5000,
        split_type="equal",
    )
    db.add(expense)
    db.flush()

    db.add(ExpenseSplit(expense_id=expense.id, user_id=user.id, owed_paise=-10))
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
