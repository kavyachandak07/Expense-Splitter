from collections.abc import Generator

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import BigInteger, create_engine, event
from sqlalchemy.ext.compiler import compiles
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # noqa: F401  Ensure all ORM models register with Base.metadata
from app.api.dependencies import get_db
from app.core.config import settings
from app.db.base import Base
from app.main import app


@compiles(BigInteger, "sqlite")
def _compile_bigint_for_sqlite(element, compiler, **kw) -> str:
    """Map BigInteger PKs to INTEGER in SQLite so autoincrement works in tests."""
    return "INTEGER"


@pytest.fixture(autouse=True)
def test_jwt_settings(monkeypatch: pytest.MonkeyPatch) -> None:
    """Ensure a deterministic test-only JWT secret is active during tests."""
    monkeypatch.setattr(
        settings,
        "JWT_SECRET_KEY",
        "test-only-jwt-secret-key-with-at-least-32-chars",
    )
    monkeypatch.setattr(settings, "JWT_ALGORITHM", "HS256")
    monkeypatch.setattr(settings, "ACCESS_TOKEN_EXPIRE_MINUTES", 30)


@pytest.fixture()
def db_session() -> Generator[Session, None, None]:
    """Create an isolated in-memory SQLite database session per test."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _enable_sqlite_fks(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(
        bind=engine,
        class_=Session,
        autoflush=False,
        autocommit=False,
        expire_on_commit=False,
    )

    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    """Provide an HTTPX-backed FastAPI TestClient wired to the test DB session."""

    def _override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = _override_get_db
    try:
        with TestClient(app) as test_client:
            yield test_client
    finally:
        app.dependency_overrides.clear()
