"""The limits on guessing passwords, making accounts and scanning bills."""

import fakeredis
import pytest
from redis import ConnectionError as RedisConnectionError

from app import rate_limit
from app.config import Settings
from app.main import app
from app.rate_limit import (
    LOGIN_PER_ADDRESS,
    LOGIN_PER_EMAIL,
    SIGNUP_PER_ADDRESS,
    Limit,
    MemoryCounters,
    RateLimiter,
    TooManyTries,
    get_rate_limiter,
)

PASSWORD = "mess-food-42"  # what conftest's sign_up uses


def log_in(client, email="aman@iitr.ac.in", password=PASSWORD, address=None):
    headers = {"CF-Connecting-IP": address} if address else {}
    form = {"username": email, "password": password}
    return client.post("/auth/login", data=form, headers=headers)


def guess_until_blocked(client, email="aman@iitr.ac.in"):
    for _ in range(LOGIN_PER_EMAIL.tries):
        assert log_in(client, email, "wrong").status_code == 401


# --- Logging in -----------------------------------------------------------------------------------


def test_guessing_is_stopped_even_if_the_next_guess_is_right(client, sign_up):
    sign_up("Aman")
    guess_until_blocked(client)
    response = log_in(client)
    assert response.status_code == 429
    assert response.json()["detail"] == "Too many tries. Please wait 15 minutes and try again"
    assert 0 < int(response.headers["Retry-After"]) <= 15 * 60


def test_other_people_can_still_log_in(client, sign_up):
    sign_up("Aman")
    sign_up("Riya")
    guess_until_blocked(client)
    assert log_in(client, "riya@iitr.ac.in").status_code == 200


def test_writing_the_email_differently_gives_no_extra_guesses(client, sign_up):
    sign_up("Aman")
    guess_until_blocked(client)
    assert log_in(client, " AMAN@iitr.ac.in").status_code == 429


def test_a_block_does_not_reveal_whether_the_account_exists(client):
    guess_until_blocked(client, "nobody@iitr.ac.in")
    assert log_in(client, "nobody@iitr.ac.in").status_code == 429


def test_the_right_password_forgives_earlier_mistakes(client, sign_up):
    sign_up("Aman")
    for _ in range(3):  # far more mistakes than the limit, but never too many in a row
        for _ in range(LOGIN_PER_EMAIL.tries - 1):
            log_in(client, password="wrong")
        assert log_in(client).status_code == 200


def test_somebody_already_logged_in_is_not_affected(client, sign_up):
    headers = sign_up("Aman")
    guess_until_blocked(client)
    assert client.get("/auth/me", headers=headers).status_code == 200


def test_one_address_cannot_try_many_accounts(client, monkeypatch):
    use_address_header(monkeypatch, "CF-Connecting-IP")
    for number in range(LOGIN_PER_ADDRESS.tries):
        assert log_in(client, f"user{number}@x.in", address="203.0.113.5").status_code == 401
    assert log_in(client, "another@x.in", address="203.0.113.5").status_code == 429
    assert log_in(client, "another@x.in", address="203.0.113.6").status_code == 401


def test_a_made_up_address_is_ignored_unless_the_server_expects_the_header(client):
    for number in range(LOGIN_PER_ADDRESS.tries):
        log_in(client, f"user{number}@x.in", address=f"203.0.113.{number}")
    assert log_in(client, "another@x.in", address="198.51.100.1").status_code == 429


def use_address_header(monkeypatch, name):
    settings = Settings(client_address_header=name)
    monkeypatch.setattr(rate_limit, "get_settings", lambda: settings)


# --- Making accounts ------------------------------------------------------------------------------


def test_accounts_cannot_be_made_without_end(client, sign_up):
    for number in range(SIGNUP_PER_ADDRESS.tries):
        sign_up(f"user{number}")
    form = {"name": "One more", "email": "more@iitr.ac.in", "password": PASSWORD}
    assert client.post("/auth/signup", json=form).status_code == 429


# --- The counters ---------------------------------------------------------------------------------


def test_the_counter_starts_again_when_its_time_is_over():
    now = [0.0]
    counters = MemoryCounters(clock=lambda: now[0])
    assert counters.add_one("a", 60) == (1, 60)
    now[0] = 45
    assert counters.add_one("a", 60) == (2, 15)  # the window doesn't move with each try
    now[0] = 60
    assert counters.add_one("a", 60) == (1, 60)


def test_old_counters_are_thrown_away():
    now = [0.0]
    counters = MemoryCounters(clock=lambda: now[0])
    counters.CLEAN_UP_ABOVE = 5
    for number in range(6):
        counters.add_one(str(number), 60)
    now[0] = 61
    counters.add_one("new", 60)
    assert list(counters._counters) == ["new"]


TWICE = Limit(tries=2, minutes=1)


def test_two_servers_with_the_same_redis_count_together():
    redis = fakeredis.FakeRedis()
    first, second = RateLimiter(redis, "test"), RateLimiter(redis, "test")
    first.count("login", "aman", TWICE)
    second.count("login", "aman", TWICE)
    with pytest.raises(TooManyTries) as caught:
        first.count("login", "aman", TWICE)
    assert 0 < caught.value.wait_seconds <= 60
    first.forget("login", "aman")
    second.count("login", "aman", TWICE)


def test_redis_forgets_the_counter_by_itself_and_never_sees_the_email():
    redis = fakeredis.FakeRedis()
    limiter = RateLimiter(redis, "test")
    limiter.count("login", "aman@iitr.ac.in", TWICE)
    limiter.count("login", "aman@iitr.ac.in", TWICE)
    [key] = redis.keys()
    assert 0 < redis.ttl(key) <= 60
    assert b"aman" not in key


def test_the_limit_still_holds_while_redis_is_down(client, sign_up):
    class BrokenRedis(fakeredis.FakeRedis):
        def execute_command(self, *args, **options):
            raise RedisConnectionError("down")

        def pipeline(self, *args, **options):
            raise RedisConnectionError("down")

    limiter = RateLimiter(BrokenRedis(), "test")
    app.dependency_overrides[get_rate_limiter] = lambda: limiter
    sign_up("Aman")
    assert log_in(client).status_code == 200  # forgetting the counter doesn't crash either
    guess_until_blocked(client)
    assert log_in(client).status_code == 429
