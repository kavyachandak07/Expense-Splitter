from tests.test_expenses import expense, nets, room  # noqa: F401  (room is a fixture)
from tests.test_groups import logged_in, make_group


def pay(client, url, step, amount=None):
    amount = amount or f"{step['amount'] / 100:.2f}"
    data = {"from_id": step["from_id"], "to_id": step["to_id"], "amount": amount}
    return client.post(url + "/settlements", json=data)


def test_following_the_plan_settles_everyone(room):  # noqa: F811
    a, b, _, url, ids = room
    a.post(url + "/expenses", json=expense(ids, "300"))
    plan = a.get(url + "/settle-plan").json()
    assert len(plan) == 2
    for step in plan:
        assert pay(b, url, step).status_code == 201
    assert nets(a, url) == [0, 0, 0]
    assert a.get(url + "/settle-plan").json() == []


def test_part_payment_and_undo(room):  # noqa: F811
    a, _, _, url, ids = room
    a.post(url + "/expenses", json=expense(ids, "300"))
    step = a.get(url + "/settle-plan").json()[0]
    payment = pay(a, url, step, "40").json()["id"]
    assert sorted(nets(a, url)) == [-10000, -6000, 16000]
    assert a.delete(f"{url}/settlements/{payment}").status_code == 200
    assert sorted(nets(a, url)) == [-10000, -10000, 20000]


def test_bad_payments_and_outsiders_are_refused(room):  # noqa: F811
    a, _, _, url, ids = room
    good = {"from_id": ids[1], "to_id": ids[0], "amount": "10"}
    assert a.post(url + "/settlements", json=good | {"to_id": ids[1]}).status_code == 400
    assert a.post(url + "/settlements", json=good | {"amount": "0"}).status_code == 400
    assert a.post(url + "/settlements", json=good | {"amount": "-5"}).status_code == 400
    outsider = logged_in()
    own = make_group(outsider)
    stranger = own["members"][0]["id"]
    assert a.post(url + "/settlements", json=good | {"from_id": stranger}).status_code == 400
    payment = a.post(url + "/settlements", json=good).json()["id"]
    assert outsider.get(url + "/settle-plan").status_code == 404
    assert outsider.delete(f"/api/groups/{own['id']}/settlements/{payment}").status_code == 404


def test_pages_are_never_used_stale():
    client = logged_in()
    for path in ("/", "/static/app.js"):
        assert client.get(path).headers["cache-control"] == "no-cache"
