"""Alembic runs this file for every command, to learn which database and which models to use."""

import logging

from alembic import context
from sqlalchemy import Connection

from app import models  # noqa: F401  (registers the tables on Base.metadata)
from app.db import Base, engine


def run_migrations(connection: Connection) -> None:
    if connection.dialect.name == "sqlite":
        # SQLite cannot alter most things, so Alembic copies the table, drops the old one and
        # renames the copy ("batch" mode). With foreign keys on, that drop would cascade and
        # delete the rows of other tables.
        connection.exec_driver_sql("PRAGMA foreign_keys=OFF")
        # That line quietly opened a transaction. Close it, or Alembic thinks that committing is
        # our job and the record of which migrations have run is lost.
        connection.commit()
    context.configure(
        connection=connection,
        target_metadata=Base.metadata,  # what `alembic revision --autogenerate` compares with
        render_as_batch=True,
    )
    with context.begin_transaction():
        context.run_migrations()


# The tests hand over a connection to their own database. On the command line there is none, so
# connect to the one in DATABASE_URL.
given_connection = context.config.attributes.get("connection")
if given_connection is not None:
    run_migrations(given_connection)
else:
    logging.basicConfig(level=logging.INFO, format="%(message)s")  # shows which migrations ran
    with engine.connect() as new_connection:
        run_migrations(new_connection)
