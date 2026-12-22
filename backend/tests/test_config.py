import pytest

from app.config import Settings
from app.db import make_engine


@pytest.mark.parametrize(
    "given",
    [
        "postgresql://user:p%40ss@host:5432/postgres",  # what Supabase and Render hand out
        "postgres://user:p%40ss@host:5432/postgres",
        "postgresql+psycopg://user:p%40ss@host:5432/postgres",
    ],
)
def test_any_postgres_url_uses_the_driver_we_install(given):
    url = Settings(database_url=given).database_url
    assert url == "postgresql+psycopg://user:p%40ss@host:5432/postgres"
    assert make_engine(url).dialect.driver == "psycopg"  # making an engine does not connect yet


def test_sqlite_url_is_left_alone():
    assert Settings(database_url="sqlite:///./x.db").database_url == "sqlite:///./x.db"
