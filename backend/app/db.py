"""Database engine and session handling."""

from collections.abc import Generator

from sqlalchemy import MetaData, create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

# A fixed name for every constraint. Left alone, PostgreSQL makes up its own and SQLite gives none,
# and a later migration can only change or drop a constraint whose name it knows.
NAMING_CONVENTION = {
    "pk": "pk_%(table_name)s",
    "fk": "fk_%(table_name)s_%(column_0_name)s",
    "uq": "uq_%(table_name)s_%(column_0_name)s",
    "ix": "ix_%(table_name)s_%(column_0_name)s",
}


class Base(DeclarativeBase):
    """Base class every ORM model inherits from."""

    metadata = MetaData(naming_convention=NAMING_CONVENTION)


def make_engine(database_url: str) -> Engine:
    is_sqlite = database_url.startswith("sqlite")
    if is_sqlite:
        # FastAPI may open a session in one thread and use it in another; SQLite objects by default.
        connect_args = {"check_same_thread": False}
    else:
        # Supabase's connection pooler can send each transaction to a different server process, and
        # a statement "prepared" on one does not exist on the next. So don't prepare any.
        connect_args = {"prepare_threshold": None}
    # pool_pre_ping checks that a connection is still alive before using it. Hosted databases drop
    # idle ones, and without this the next visitor would get an error.
    engine = create_engine(database_url, connect_args=connect_args, pool_pre_ping=True)

    if is_sqlite:
        # SQLite ignores foreign keys unless this pragma is switched on per connection.
        @event.listens_for(engine, "connect")
        def _enable_sqlite_foreign_keys(dbapi_connection, _record) -> None:
            cursor = dbapi_connection.cursor()
            cursor.execute("PRAGMA foreign_keys=ON")
            cursor.close()

    return engine


engine = make_engine(get_settings().database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency: one database session per request, always closed afterwards."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
