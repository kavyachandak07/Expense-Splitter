import pytest

from tests.test_groups import logged_in, make_group


@pytest.fixture
def room():
    """A group of three, with a client logged in as each member."""
    a, b, c = logged_in(), logged_in(), logged_in()
    group = make_group(a)
    for friend in (b, c):
        friend.post("/api/groups/join", json={"code": group["invite_code"]})
    group = a.get(f"/api/groups/{group['id']}").json()
    ids = [m["id"] for m in group["members"]]
    return a, b, c, f"/api/groups/{group['id']}", ids


def expense(ids, amount="100", split_type="equal", values=("", "", ""), payer=0):
    return {
        "description": "Dinner", "amount": amount, "payer_id": ids[payer],
        "split_type": split_type, "shares": dict(zip(map(str, ids), values)),
    }


def nets(client, url):
    return [b["net"] for b in client.get(url + "/balances").json()]


def test_equal_split_updates_balances(room):
    a, b, _, url, ids = room
    assert a.post(url + "/expenses", json=expense(ids)).status_code == 201
    assert nets(b, url) == [6666, -3333, -3333]


def test_exact_and_percent(room):
    a, _, _, url, ids = room
    a.post(url + "/expenses", json=expense(ids, "100", "exact", ("50", "30", "20")))
    a.post(url + "/expenses", json=expense(ids, "200", "percent", ("50", "25", "25"), payer=1))
    assert nets(a, url) == [-5000, 12000, -7000]


@pytest.mark.parametrize("amount", ["0", "-5", "abc", "1.234", "nan", "1e3", "99999999"])
def test_bad_amounts_are_refused(room, amount):
    a, _, _, url, ids = room
    assert a.post(url + "/expenses", json=expense(ids, amount)).status_code == 400


def test_shares_must_add_up(room):
    a, _, _, url, ids = room
    bad = expense(ids, "100", "exact", ("50", "30", "10"))
    assert a.post(url + "/expenses", json=bad).status_code == 400
    bad = expense(ids, "100", "percent", ("50", "30", "10"))
    assert a.post(url + "/expenses", json=bad).status_code == 400


def test_edit_and_delete(room):
    a, _, _, url, ids = room
    new_id = a.post(url + "/expenses", json=expense(ids)).json()["id"]
    assert a.put(f"{url}/expenses/{new_id}", json=expense(ids, "300")).status_code == 200
    assert nets(a, url) == [20000, -10000, -10000]
    assert a.delete(f"{url}/expenses/{new_id}").status_code == 200
    assert nets(a, url) == [0, 0, 0]


def test_outsiders_and_other_groups_are_blocked(room):
    a, _, _, url, ids = room
    new_id = a.post(url + "/expenses", json=expense(ids)).json()["id"]
    outsider = logged_in()
    assert outsider.get(url + "/expenses").status_code == 404
    assert outsider.post(url + "/expenses", json=expense(ids)).status_code == 404
    # A member of another group cannot reach this expense through their own.
    own = make_group(outsider)
    assert outsider.delete(f"/api/groups/{own['id']}/expenses/{new_id}").status_code == 404
    # Nor can a member put a stranger into an expense.
    stranger = expense(ids)
    stranger["shares"][str(own["members"][0]["id"])] = ""
    assert a.post(url + "/expenses", json=stranger).status_code == 400
