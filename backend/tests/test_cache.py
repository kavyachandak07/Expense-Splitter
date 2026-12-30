"""The balance cache, tested through the API with fakeredis: a pretend Redis inside the test."""

import fakeredis
import pytest
from redis import ConnectionError as RedisConnectionError

from app.cache import KEEP_SECONDS, BalanceCache, describe_redis, get_balance_cache
from app.main import app
from app.models import Group
from app.routers.balances import work_out_balances
from tests.expense_helpers import AMAN, KARAN, RIYA, add, expense_form

URL = "/groups/1/balances"


def use_redis(redis, environment="test"):
    # conftest's `client` clears every override after the test.
    app.dependency_overrides[get_balance_cache] = lambda: BalanceCache(redis, environment)


@pytest.fixture()
def redis(client):
    fake = fakeredis.FakeRedis()
    use_redis(fake)
    return fake


def read(client, headers):
    """The balances, and whether they came from the cache ("hit") or not ("miss")."""
    response = client.get(URL, headers=headers)
    assert response.status_code == 200
    return response.json(), response.headers["X-Cache"]


def pay_aman_10_rupees(client, headers):
    payment = {"from_user_id": RIYA, "to_user_id": AMAN, "amount_paise": 1000}
    return client.post("/groups/1/settlements", json=payment, headers=headers)


# --- Hits -----------------------------------------------------------------------------------------


def test_second_visit_gets_the_same_answer_from_the_cache(client, people, redis):
    add(client, people["Aman"])
    first, first_source = read(client, people["Aman"])
    second, second_source = read(client, people["Riya"])  # shared by everyone in the group
    assert (first_source, second_source) == ("miss", "hit")
    assert first == second
    assert first["debts"] != []


def test_each_group_has_its_own_entry(client, people, redis):
    client.post("/groups", json={"name": "Trip"}, headers=people["Aman"])
    add(client, people["Aman"])
    read(client, people["Aman"])
    trip = client.get("/groups/2/balances", headers=people["Aman"])
    assert trip.headers["X-Cache"] == "miss"
    assert trip.json()["members"] == [{"user_id": AMAN, "net_paise": 0}]


def test_saved_balances_expire(client, people, redis):
    read(client, people["Aman"])
    (key,) = redis.keys()
    assert 0 < redis.ttl(key) <= KEEP_SECONDS


def test_cache_does_not_let_outsiders_in(client, people, redis):
    read(client, people["Aman"])
    assert client.get(URL, headers=people["Dev"]).status_code == 404
    assert client.get(URL).status_code == 401


# --- Every change makes the saved balances useless ------------------------------------------------

CHANGES = {
    "add expense": lambda client, people: add(client, people["Riya"], paid_by_id=RIYA),
    "edit expense": lambda client, people: client.put(
        "/groups/1/expenses/1", json=expense_form(amount_paise=60000), headers=people["Aman"]
    ),
    "delete expense": lambda client, people: client.delete(
        "/groups/1/expenses/1", headers=people["Aman"]
    ),
    "record payment": lambda client, people: pay_aman_10_rupees(client, people["Riya"]),
    "undo payment": lambda client, people: client.delete(
        "/groups/1/settlements/1", headers=people["Riya"]
    ),
    "add member": lambda client, people: client.post(
        "/groups/1/members", json={"email": "dev@iitr.ac.in"}, headers=people["Aman"]
    ),
}


@pytest.mark.parametrize("change", CHANGES.values(), ids=CHANGES.keys())
def test_every_change_shows_up_at_once(client, people, redis, change):
    add(client, people["Aman"])
    pay_aman_10_rupees(client, people["Riya"])
    before, _ = read(client, people["Aman"])

    assert change(client, people).is_success

    after, source = read(client, people["Aman"])
    assert source == "miss"
    assert after != before


def test_a_refused_change_keeps_the_saved_balances(client, people, redis):
    read(client, people["Aman"])
    assert add(client, people["Aman"], paid_by_id=999).status_code == 422
    already_in = {"email": "riya@iitr.ac.in"}
    response = client.post("/groups/1/members", json=already_in, headers=people["Aman"])
    assert response.status_code == 409
    assert read(client, people["Aman"])[1] == "hit"


def test_a_slow_reader_cannot_save_old_balances_over_new_ones(client, people, redis, db):
    """The race that "delete the key after every change" loses.

    A reader works out the balances. Before it saves them, someone adds an expense.
    """
    slow_reader = db.get(Group, 1)
    old_balances = work_out_balances(db, slow_reader)
    db.close()  # ends the read; slow_reader keeps the version it was loaded with
    add(client, people["Aman"])
    BalanceCache(redis, "test").save(slow_reader, old_balances)

    balances, source = read(client, people["Aman"])
    assert source == "miss"
    assert {m["user_id"]: m["net_paise"] for m in balances["members"]} == {
        AMAN: 20000,
        RIYA: -10000,
        KARAN: -10000,
    }


# --- When Redis is missing, broken or shared ------------------------------------------------------


class BrokenRedis:
    def get(self, *_args, **_options):
        raise RedisConnectionError("connection refused")

    set = get


@pytest.mark.parametrize("redis", [None, BrokenRedis()], ids=["not set up", "down"])
def test_balances_work_without_redis(client, people, redis):
    use_redis(redis)
    add(client, people["Aman"])
    for _ in range(2):
        balances, source = read(client, people["Aman"])
        assert source == "miss"
        assert balances["debts"] != []


def test_entry_from_an_older_app_version_is_replaced(client, people, redis):
    right, _ = read(client, people["Aman"])
    (key,) = redis.keys()
    redis.set(key, '{"a": "shape we no longer use"}')
    assert read(client, people["Aman"]) == (right, "miss")
    assert read(client, people["Aman"]) == (right, "hit")


def test_two_environments_can_share_one_redis(client, people, redis):
    read(client, people["Aman"])
    use_redis(redis, environment="production")
    assert read(client, people["Aman"])[1] == "miss"


# --- The line in the log at startup ---------------------------------------------------------------


def test_startup_says_whether_redis_works():
    server = fakeredis.FakeServer()
    redis = fakeredis.FakeRedis(server=server)
    assert describe_redis(None) == "Redis: not set up"
    assert describe_redis(redis) == "Redis: connected"
    server.connected = False
    assert "NOT WORKING" in describe_redis(redis)
