import csv
import io
from collections import Counter
from datetime import UTC, datetime

import pytest

from app.models import Expense
from tests.expense_helpers import AMAN, KARAN, RIYA, add, exact, percent


def download(client, headers):
    response = client.get("/groups/1/export.csv", headers=headers)
    assert response.status_code == 200
    return response


def table(client, headers):
    """The rows as dictionaries, read the way a spreadsheet would."""
    text = download(client, headers).content.decode("utf-8-sig")
    return list(csv.DictReader(io.StringIO(text)))


def pay(client, headers, from_user_id, to_user_id, amount_paise):
    payment = {
        "from_user_id": from_user_id,
        "to_user_id": to_user_id,
        "amount_paise": amount_paise,
    }
    assert client.post("/groups/1/settlements", json=payment, headers=headers).is_success


def test_one_row_per_expense_and_payment_with_everyones_share(client, people):
    add(client, people["Aman"], amount_paise=10000)
    pay(client, people["Riya"], RIYA, AMAN, 3333)
    dinner, payment = table(client, people["Karan"])

    dinner.pop("Date")
    assert dinner == {
        "Type": "Expense",
        "Description": "Canteen dinner",
        "Paid by": "Aman",
        "Amount": "100.00",
        "Share of Aman": "33.34",
        "Share of Riya": "33.33",
        "Share of Karan": "33.33",
    }
    assert payment["Type"] == "Payment"
    assert payment["Description"] == "Riya paid Aman"
    assert (payment["Paid by"], payment["Amount"]) == ("Riya", "33.33")
    assert (payment["Share of Aman"], payment["Share of Riya"]) == ("33.33", "0.00")


def test_the_balances_can_be_worked_out_from_the_file(client, people):
    add(client, people["Aman"], amount_paise=10001)
    add(client, people["Riya"], paid_by_id=RIYA, amount_paise=7777, split=exact(karan=7777))
    halves = percent(aman=5000, karan=5000)
    add(client, people["Karan"], paid_by_id=KARAN, amount_paise=999, split=halves)
    pay(client, people["Karan"], KARAN, AMAN, 1234)

    net = Counter()
    for row in table(client, people["Aman"]):
        net[row["Paid by"]] += round(float(row["Amount"]) * 100)
        for name in ("Aman", "Riya", "Karan"):
            net[name] -= round(float(row[f"Share of {name}"]) * 100)

    body = client.get("/groups/1/balances", headers=people["Aman"]).json()
    names = {AMAN: "Aman", RIYA: "Riya", KARAN: "Karan"}
    assert {names[m["user_id"]]: m["net_paise"] for m in body["members"]} == dict(net)


def test_dates_are_indian_dates_and_oldest_comes_first(client, people, db):
    add(client, people["Aman"], description="later")
    add(client, people["Aman"], description="earlier")
    later, earlier = db.query(Expense).order_by(Expense.id)
    # 20:00 on the 19th in UTC is 01:30 on the 20th in India.
    later.created_at = datetime(2026, 12, 19, 20, 0, tzinfo=UTC)
    earlier.created_at = datetime(2026, 12, 19, 10, 0, tzinfo=UTC)
    db.commit()
    rows = [(row["Date"], row["Description"]) for row in table(client, people["Aman"])]
    assert rows == [("2026-12-19", "earlier"), ("2026-12-20", "later")]


@pytest.mark.parametrize("name", ['Chai, samosa and "special" tea', "हॉस्टल का खाना", "two\nlines"])
def test_any_text_survives(client, people, name):
    add(client, people["Aman"], description=name)
    assert table(client, people["Aman"])[0]["Description"] == name


@pytest.mark.parametrize("name", ['=HYPERLINK("http://bad")', "+1", "-1", "@SUM(A1)"])
def test_text_can_never_run_as_a_formula(client, people, name):
    add(client, people["Aman"], description=name)
    assert table(client, people["Aman"])[0]["Description"] == "'" + name


def test_two_people_with_the_same_name_get_different_columns(client, people):
    twin = {"name": "Riya", "email": "riya2@iitr.ac.in", "password": "mess-food-42"}
    client.post("/auth/signup", json=twin)
    client.post("/groups/1/members", json={"email": twin["email"]}, headers=people["Aman"])
    add(client, people["Aman"])
    row = table(client, people["Aman"])[0]
    assert "Share of Riya (riya@iitr.ac.in)" in row
    assert row["Share of Riya (riya2@iitr.ac.in)"] == "0.00"


def test_empty_group_gives_only_the_header(client, people):
    text = download(client, people["Aman"]).content.decode("utf-8-sig")
    assert text.count("\n") == 1
    assert text.startswith("Date,Type,Description,Paid by,Amount,Share of Aman,")


def test_browsers_save_it_as_a_file(client, people):
    headers = download(client, people["Aman"]).headers
    assert headers["content-type"] == "text/csv; charset=utf-8"
    assert "hostelsplit-group-1.csv" in headers["content-disposition"]


def test_only_members_can_download(client, people):
    assert client.get("/groups/1/export.csv", headers=people["Dev"]).status_code == 404
    assert client.get("/groups/1/export.csv").status_code == 401
