"""Database connection.

Uses DATABASE_URL if it is set (Postgres when deployed),
otherwise a local SQLite file.
"""
import os

from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import DeclarativeBase, Session


def database_url() -> str:
    url = os.getenv("DATABASE_URL", "sqlite:///expenses.db")
    # Hosts give "postgresql://..."; SQLAlchemy needs to be told to use psycopg 3.
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


# pool_pre_ping: check a connection is alive before using it
# (a sleeping Neon database drops old connections).
engine = create_engine(database_url(), pool_pre_ping=True)


if engine.dialect.name == "sqlite":
    # SQLite ignores foreign keys unless asked. Postgres always checks them.
    @event.listens_for(engine, "connect")
    def _enable_foreign_keys(connection, _record):
        connection.execute("PRAGMA foreign_keys=ON")


class Base(DeclarativeBase):
    """All table classes inherit from this."""


def get_session():
    """Give each web request its own database session, then close it."""
    with Session(engine) as session:
        yield session


def check_database() -> str:
    """Run a tiny query and return the database type ("sqlite" or "postgresql")."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return engine.dialect.name
