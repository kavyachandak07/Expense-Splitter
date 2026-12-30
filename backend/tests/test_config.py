import pytest
from pydantic import ValidationError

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


@pytest.mark.parametrize(
    "url", ["redis://localhost:6379/0", "rediss://default:pw@x.upstash.io:6379"]
)
def test_redis_url_is_accepted(url):
    assert Settings(redis_url=url).redis_url == url


def test_upstash_is_always_asked_with_encryption():
    settings = Settings(redis_url="redis://default:pw@x.upstash.io:6379")
    assert settings.redis_url == "rediss://default:pw@x.upstash.io:6379"


def test_only_the_host_decides_about_encryption():
    url = "redis://default:x.upstash.io@localhost:6379"  # here it is the password
    assert Settings(redis_url=url).redis_url == url


def test_empty_redis_url_means_no_redis():
    assert Settings(redis_url="").redis_url is None


def test_the_wrong_upstash_address_is_refused_at_startup():
    with pytest.raises(ValidationError, match="rediss://"):
        Settings(redis_url="https://x.upstash.io")
