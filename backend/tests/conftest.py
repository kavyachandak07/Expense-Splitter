"""Shared test fixtures: a fresh, empty database for every test.

Normally that is SQLite in memory, which is fast and needs no setup. To run the same tests on a real
PostgreSQL, point TEST_DATABASE_URL at an empty database whose name ends in "_test".
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
os.environ.setdefault("BCRYPT_ROUNDS", "4")  # the cheapest setting, so tests stay fast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import Settings
from app.db import Base, get_db, make_engine
from app.main import app
from app.rate_limit import RateLimiter, get_rate_limiter
from app.security import create_access_token

TEST_DATABASE_URL = os.environ.get("TEST_DATABASE_URL")

# For tests about things SQLite does not have, such as row locks.
needs_postgres = pytest.mark.skipif(not TEST_DATABASE_URL, reason="needs TEST_DATABASE_URL")


def make_sqlite_engine() -> Engine:
    # StaticPool keeps one connection, so the in-memory database survives across sessions.
    eng = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(eng, "connect")
    def _fk_on(dbapi_connection, _record):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")

    return eng


def make_postgres_engine(url: str) -> Engine:
    eng = make_engine(Settings(database_url=url).database_url)
    # The next lines delete everything in the database, so be certain that it is the right one.
    if not eng.url.database.endswith("_test"):
        pytest.exit('TEST_DATABASE_URL must name a database that ends in "_test"', returncode=1)
    with eng.begin() as connection:
        connection.exec_driver_sql("DROP SCHEMA public CASCADE")
        connection.exec_driver_sql("CREATE SCHEMA public")
    return eng


@pytest.fixture()
def empty_engine():
    """A database without any tables."""
    eng = make_postgres_engine(TEST_DATABASE_URL) if TEST_DATABASE_URL else make_sqlite_engine()
    yield eng
    eng.dispose()


@pytest.fixture()
def engine(empty_engine):
    """A database with all the tables and no rows."""
    Base.metadata.create_all(bind=empty_engine)
    return empty_engine


@pytest.fixture()
def db(engine) -> Session:
    session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(engine):
    testing_session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)

    def _override_get_db():
        session = testing_session()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = _override_get_db
    # Fresh counters for every test, or the 51st sign-up of the whole run would be refused.
    limiter = RateLimiter(None, "test")
    app.dependency_overrides[get_rate_limiter] = lambda: limiter
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def sign_up(client):
    """Make an account through the API; returns the headers that log that person in.

    sign_up("Aman") creates aman@iitr.ac.in.
    """

    def _sign_up(name: str) -> dict[str, str]:
        response = client.post(
            "/auth/signup",
            json={"name": name, "email": f"{name.lower()}@iitr.ac.in", "password": "mess-food-42"},
        )
        assert response.status_code == 201
        return {"Authorization": f"Bearer {create_access_token(response.json()['id'])}"}

    return _sign_up


@pytest.fixture()
def people(client, sign_up):
    """Aman, Riya and Karan share group 1. Dev has an account but is not in the group."""
    headers = {name: sign_up(name) for name in ("Aman", "Riya", "Karan", "Dev")}
    client.post("/groups", json={"name": "Room 214"}, headers=headers["Aman"])
    for email in ("riya@iitr.ac.in", "karan@iitr.ac.in"):
        client.post("/groups/1/members", json={"email": email}, headers=headers["Aman"])
    return headers
