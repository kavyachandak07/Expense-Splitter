"""Goes through docs/DEMO_SCRIPT.md with the demo data, so that its amounts are the real ones."""

from pathlib import Path

import pytest

from app.seed import DEMO_EMAILS, DEMO_PASSWORD, seed

SCRIPT = (Path(__file__).parents[2] / "docs" / "DEMO_SCRIPT.md").read_text(encoding="utf-8")


def assert_written(*texts):
    one_line = " ".join(SCRIPT.split())  # a line break counts as a space
    for text in texts:
        assert text in one_line


def rupees(paise):
    return f"₹{paise / 100:,.2f}"  # only to compare with the text, never to calculate


@pytest.fixture
def trip(client, db):
    """The Rishikesh trip as Karan sees it: the address of the group, and everybody's id by name."""
    seed(db)
    form = {"username": DEMO_EMAILS["Karan"], "password": DEMO_PASSWORD}
    token = client.post("/auth/login", data=form).json()["access_token"]
    client.headers["Authorization"] = f"Bearer {token}"
    group = next(g for g in client.get("/groups").json() if g["name"] == "Rishikesh trip")
    url = f"/groups/{group['id']}"
    return url, {m["name"]: m["id"] for m in client.get(url).json()["members"]}


def net(balances, person_id):
    return next(m["net_paise"] for m in balances["members"] if m["user_id"] == person_id)


def test_the_whole_demo(client, trip):
    url, ids = trip
    karan = ids["Karan"]

    # 0:12 The balances at the start.
    before = client.get(f"{url}/balances").json()
    assert_written(f"I owe {rupees(-net(before, karan))}")
    assert_written(f"there are {len(before['debts'])} debts")
    assert_written(f"with {len(before['settle_up'])} payments")

    # 0:45 The dinner. billDraft.test.ts checks that the scan form works out these shares.
    shares = {"Aman": 276_50, "Riya": 276_50, "Karan": 276_50, "Neha": 178_50}
    dinner = {
        "description": "Demo Canteen",
        "amount_paise": 1008_00,
        "paid_by_id": karan,
        "split": {
            "type": "exact",
            "shares": [{"user_id": ids[name], "share_paise": p} for name, p in shares.items()],
        },
    }
    assert client.post(f"{url}/expenses", json=dinner).status_code == 201
    assert_written("she pays ₹178.50 and everybody else ₹276.50", "exactly ₹1,008.00")

    # 1:02 Karan paid the dinner, so he owes less, and all of it to Aman.
    after = client.get(f"{url}/balances").json()
    owed = -net(after, karan)
    assert_written(f"I owe less now: {rupees(owed)}")
    payment = next(p for p in after["settle_up"] if p["from_user_id"] == karan)
    assert payment == {"from_user_id": karan, "to_user_id": ids["Aman"], "amount_paise": owed}

    # 1:24 He records the payment and is settled up.
    assert client.post(f"{url}/settlements", json=payment).status_code == 201
    assert net(client.get(f"{url}/balances").json(), karan) == 0


def test_the_list_of_expenses_to_type_in_is_the_demo_data(client, trip):
    url, ids = trip
    names = {id_: name for name, id_ in ids.items()}
    expenses = client.get(f"{url}/expenses").json()
    assert len(expenses) == 3
    for expense in expenses:
        amount, payer = expense["amount_paise"] // 100, names[expense["paid_by_id"]]
        assert_written(f"| {expense['description']} | {amount} | {payer} |")
    percents = {names[s["user_id"]]: s["percent_bp"] for s in expenses[0]["splits"]}
    assert_written(", ".join(f"{name} {bp // 100}" for name, bp in percents.items()))
    [payment] = client.get(f"{url}/settlements").json()
    assert (names[payment["from_user_id"]], names[payment["to_user_id"]]) == ("Karan", "Aman")
    assert_written(f"from Karan to Aman, ₹{payment['amount_paise'] // 100}")
