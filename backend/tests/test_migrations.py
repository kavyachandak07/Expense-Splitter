"""The app's tests build their tables from the models. Real databases are built by the migrations.

These tests make sure that both give the same tables.
"""

from pathlib import Path

import pytest
from alembic import command
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from sqlalchemy import inspect

from app.db import Base, make_engine

ALEMBIC_INI = Path(__file__).parent.parent / "alembic.ini"


@pytest.fixture()
def connection(empty_engine):
    with empty_engine.connect() as conn:
        yield conn


def alembic(connection, run, revision):
    """alembic(connection, command.upgrade, "head") is `alembic upgrade head` on that database."""
    config = Config(ALEMBIC_INI)
    config.attributes["connection"] = connection
    run(config, revision)


def check_rules(connection):
    """The name and text of every CHECK constraint, which compare_metadata does not look at."""
    inspector = inspect(connection)
    return {
        table: sorted((c["name"], c["sqltext"]) for c in inspector.get_check_constraints(table))
        for table in Base.metadata.tables
    }


def test_migrations_build_exactly_what_the_models_describe(connection):
    alembic(connection, command.upgrade, "head")
    differences = compare_metadata(MigrationContext.configure(connection), Base.metadata)
    assert differences == [], "models.py changed? Run: alembic revision --autogenerate -m '...'"


def test_migrations_build_the_same_check_constraints(connection):
    alembic(connection, command.upgrade, "head")
    from_migrations = check_rules(connection)
    alembic(connection, command.downgrade, "base")
    Base.metadata.create_all(connection)
    assert from_migrations == check_rules(connection)
    assert from_migrations["expenses"] != []  # so that two empty answers can't pass


def test_migrations_can_be_undone_and_run_again(connection):
    alembic(connection, command.upgrade, "head")
    alembic(connection, command.downgrade, "base")
    assert inspect(connection).get_table_names() == ["alembic_version"]
    alembic(connection, command.upgrade, "head")


def test_migrations_are_saved_so_running_them_twice_is_harmless(tmp_path):
    # In a file and not in memory: each `alembic` command is a new connection, which sees only what
    # the one before it committed.
    engine = make_engine(f"sqlite:///{tmp_path}/hostel.db")
    for _ in range(2):
        with engine.connect() as conn:
            alembic(conn, command.upgrade, "head")
    with engine.connect() as conn:
        assert MigrationContext.configure(conn).get_current_revision() is not None
