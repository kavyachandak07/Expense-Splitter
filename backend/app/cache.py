"""Keeps the finished balances of a group in Redis, so opening the group doesn't add them up again.

The key contains the group's balance_version:

    hostelsplit:development:balances:5:12      group 5, after 12 changes

Every change adds one to that version, in the same database transaction (see
Group.balances_changed). The next reader therefore asks for a key that doesn't exist yet and works
the balances out again. Nobody asks for the old key any more, and Redis removes it after an hour.

Redis is only ever a shortcut. Without REDIS_URL, or when Redis doesn't answer, everything still
works: the balances are then worked out from the database each time.
"""

import logging
from functools import lru_cache

from pydantic import ValidationError
from redis import Redis, RedisError
from redis.backoff import NoBackoff
from redis.retry import Retry

from app.config import get_settings
from app.models import Group
from app.schemas import BalancesOut

logger = logging.getLogger(__name__)

KEEP_SECONDS = 60 * 60


class BalanceCache:
    def __init__(self, redis: Redis | None, environment: str) -> None:
        self._redis = redis  # None: no REDIS_URL was given, so nothing is ever found or saved
        self._environment = environment

    def _key(self, group: Group) -> str:
        # The environment is in the key so that group 5 on a laptop is never mistaken for group 5
        # in production, even if both use the same Redis.
        return f"hostelsplit:{self._environment}:balances:{group.id}:{group.balance_version}"

    def get(self, group: Group) -> BalancesOut | None:
        """The saved balances, or None if they have to be worked out."""
        if self._redis is None:
            return None
        try:
            saved = self._redis.get(self._key(group))
            return None if saved is None else BalancesOut.model_validate_json(saved)
        except RedisError as error:
            logger.warning("Redis did not answer, reading the database instead: %s", error)
        except ValidationError:
            # Saved by an older version of the app whose BalancesOut looked different.
            logger.warning("Ignoring saved balances with an unknown shape")
        return None

    def save(self, group: Group, balances: BalancesOut) -> None:
        if self._redis is None:
            return
        try:
            self._redis.set(self._key(group), balances.model_dump_json(), ex=KEEP_SECONDS)
        except RedisError as error:
            logger.warning("Could not save balances in Redis: %s", error)


@lru_cache
def get_redis() -> Redis | None:
    """One pool of connections for the whole app, or None without REDIS_URL."""
    redis_url = get_settings().redis_url
    if redis_url is None:
        return None
    return Redis.from_url(
        redis_url,
        # A cache that makes people wait is worse than none, so give up quickly. One retry, because
        # hosted Redis closes idle connections and the first command after a break then fails.
        socket_connect_timeout=1,
        socket_timeout=1,
        retry=Retry(NoBackoff(), 1),
    )


def describe_redis(redis: Redis | None) -> str:
    """One line for the log at startup. Without Redis everything still works, only slower, so
    nobody would notice from the outside that it is missing."""
    if redis is None:
        return "Redis: not set up"
    try:
        redis.ping()
    except RedisError as error:
        return f"Redis: NOT WORKING, using the database instead: {error}"
    return "Redis: connected"


@lru_cache
def get_balance_cache() -> BalanceCache:
    """FastAPI dependency."""
    return BalanceCache(get_redis(), get_settings().environment)
