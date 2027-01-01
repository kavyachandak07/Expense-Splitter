import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine, text
from sqlalchemy.orm import DeclarativeBase, sessionmaker

load_dotenv()

DATABASE_URL = os.getenv("DATABASE_URL", "")
if not DATABASE_URL:
    raise RuntimeError("DATABASE_URL is not set. Copy .env.example to .env and fill it in.")

# Neon gives "postgresql://..." — tell SQLAlchemy to use the psycopg (v3) driver
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg://", 1)

# pool_pre_ping reconnects if Neon closed an idle connection
engine = create_engine(DATABASE_URL, pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

SCHEMA_FILE = Path(__file__).resolve().parent.parent / "schema.sql"


class Base(DeclarativeBase):
    pass


def create_tables():
    """Run schema.sql. It only adds what is missing, so existing data is kept."""
    with engine.begin() as conn:
        # one server at a time, in case several start together
        conn.execute(text("SELECT pg_advisory_xact_lock(727001)"))
        conn.connection.cursor().execute(SCHEMA_FILE.read_text(encoding="utf-8"))


def get_db():
    """One database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
