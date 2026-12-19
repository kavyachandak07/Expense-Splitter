"""Shared test fixtures: a fresh in-memory SQLite database for every test."""

import os

os.environ.setdefault("DATABASE_URL", "sqlite:///:memory:")
os.environ.setdefault("BCRYPT_ROUNDS", "4")  # the cheapest setting, so tests stay fast

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.db import Base, get_db
from app.main import app
from app.security import create_access_token


@pytest.fixture()
def engine():
    # StaticPool keeps one connection, so the in-memory database survives across sessions.
    eng = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(eng, "connect")
    def _fk_on(dbapi_connection, _record):
        dbapi_connection.execute("PRAGMA foreign_keys=ON")

    Base.metadata.create_all(bind=eng)
    yield eng
    Base.metadata.drop_all(bind=eng)
    eng.dispose()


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
