"""Database connection.

Uses DATABASE_URL if it is set (Postgres when deployed),
otherwise a local SQLite file.
"""
import os

from sqlalchemy import create_engine, text


def database_url() -> str:
    url = os.getenv("DATABASE_URL", "sqlite:///expenses.db")
    # Hosts give "postgresql://..."; SQLAlchemy needs to be told to use psycopg 3.
    if url.startswith("postgresql://"):
        url = url.replace("postgresql://", "postgresql+psycopg://", 1)
    return url


# pool_pre_ping: check a connection is alive before using it
# (a sleeping Neon database drops old connections).
engine = create_engine(database_url(), pool_pre_ping=True)


def check_database() -> str:
    """Run a tiny query and return the database type ("sqlite" or "postgresql")."""
    with engine.connect() as connection:
        connection.execute(text("SELECT 1"))
    return engine.dialect.name
