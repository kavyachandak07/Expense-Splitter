"""Limits on how often something may be tried, such as guessing a password.

    limiter.count("login-email", "aman@iitr.ac.in", LOGIN_PER_EMAIL)

adds one to a counter, and raises TooManyTries once the counter is above the limit. The counter
starts again at zero when its time window is over.

The counters live in Redis if there is one, so they survive a restart of the server. Without Redis,
or while it doesn't answer, they are kept in memory: the protection must not vanish with Redis.
"""

import logging
import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from functools import lru_cache
from hashlib import sha256
from threading import Lock
from typing import Annotated

from fastapi import Depends, Request
from redis import Redis, RedisError

from app.cache import get_redis
from app.config import get_settings

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class Limit:
    tries: int
    minutes: int


# Guessing one person's password. Generous for typing mistakes, hopeless for guessing.
LOGIN_PER_EMAIL = Limit(tries=10, minutes=15)
# These two count by internet address. A whole hostel can share one address, so they are high.
LOGIN_PER_ADDRESS = Limit(tries=100, minutes=15)
SIGNUP_PER_ADDRESS = Limit(tries=50, minutes=60)
# So that one person can't use up everybody's free Gemini quota.
SCAN_PER_USER = Limit(tries=20, minutes=60)


class TooManyTries(Exception):
    def __init__(self, wait_seconds: int) -> None:
        self.wait_seconds = wait_seconds
        minutes = math.ceil(wait_seconds / 60)
        unit = "minute" if minutes == 1 else "minutes"
        super().__init__(f"Too many tries. Please wait {minutes} {unit} and try again")


class MemoryCounters:
    """Counters in a dictionary: key -> (count, when it ends)."""

    CLEAN_UP_ABOVE = 10_000  # entries; keeps the dictionary from growing forever

    def __init__(self, clock: Callable[[], float] = time.monotonic) -> None:
        self._clock = clock
        self._counters: dict[str, tuple[int, float]] = {}
        self._lock = Lock()  # requests run in several threads, and "read, add 1, write" is 3 steps

    def add_one(self, key: str, seconds: int) -> tuple[int, int]:
        """Returns the new count, and how many seconds are left in the window."""
        now = self._clock()
        with self._lock:
            if len(self._counters) > self.CLEAN_UP_ABOVE:
                self._counters = {k: v for k, v in self._counters.items() if v[1] > now}
            count, ends = self._counters.get(key, (0, 0.0))
            if ends <= now:  # no counter yet, or its window is over
                count, ends = 0, now + seconds
            self._counters[key] = (count + 1, ends)
            return count + 1, math.ceil(ends - now)

    def remove(self, key: str) -> None:
        with self._lock:
            self._counters.pop(key, None)


class RedisCounters:
    def __init__(self, redis: Redis) -> None:
        self._redis = redis

    def add_one(self, key: str, seconds: int) -> tuple[int, int]:
        # One transaction, so a counter can never be left behind without an end.
        with self._redis.pipeline(transaction=True) as steps:
            steps.set(key, 0, ex=seconds, nx=True)  # nx: only if there is no counter yet
            steps.incr(key)
            steps.ttl(key)
            _, count, seconds_left = steps.execute()
        return count, max(seconds_left, 1)

    def remove(self, key: str) -> None:
        self._redis.delete(key)


class RateLimiter:
    def __init__(self, redis: Redis | None, environment: str) -> None:
        self._shared = None if redis is None else RedisCounters(redis)
        self._memory = MemoryCounters()
        self._environment = environment

    def _key(self, what: str, who: str) -> str:
        # Hashed, so that Redis holds no list of email addresses, and a very long "email" still
        # makes a short key.
        return f"hostelsplit:{self._environment}:tries:{what}:{sha256(who.encode()).hexdigest()}"

    def count(self, what: str, who: str, limit: Limit) -> None:
        """Count one try. Counting comes before the work, so that 100 simultaneous guesses can't
        all pass while the counter still says 0."""
        key, seconds = self._key(what, who), limit.minutes * 60
        try:
            tries, seconds_left = (self._shared or self._memory).add_one(key, seconds)
        except RedisError as error:
            logger.warning("Redis did not answer, counting tries in memory: %s", error)
            tries, seconds_left = self._memory.add_one(key, seconds)
        if tries > limit.tries:
            raise TooManyTries(seconds_left)

    def forget(self, what: str, who: str) -> None:
        """Start again at zero, for example after the right password."""
        key = self._key(what, who)
        self._memory.remove(key)
        if self._shared is not None:
            try:
                self._shared.remove(key)
            except RedisError as error:
                logger.warning("Could not reset a counter in Redis: %s", error)


@lru_cache
def get_rate_limiter() -> RateLimiter:
    """FastAPI dependency. One for the whole app, because the memory counters must be shared."""
    return RateLimiter(get_redis(), get_settings().environment)


def get_client_address(request: Request) -> str:
    """The visitor's internet address, as well as we can know it.

    On a hosting service every request arrives from its proxy, which writes the real address into a
    header. CLIENT_ADDRESS_HEADER says which one. It must be one that the proxy always overwrites:
    X-Forwarded-For can be sent along by the visitor, with a new made-up address for every guess.
    """
    header = get_settings().client_address_header
    from_proxy = request.headers.get(header) if header else None
    if from_proxy:
        return from_proxy
    return request.client.host if request.client else "unknown"


Limiter = Annotated[RateLimiter, Depends(get_rate_limiter)]
ClientAddress = Annotated[str, Depends(get_client_address)]
