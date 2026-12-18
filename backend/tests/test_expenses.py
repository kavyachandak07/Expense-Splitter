from datetime import datetime, timedelta

import pytest
from sqlalchemy import event, func, select

from app.models import Expense, ExpenseSplit
from app.schemas import MAX_AMOUNT_PAISE

# Accounts are created in this order, so these are their ids.
AMAN, RIYA, KARAN = 1, 2, 3
OUTSIDER = 4

EVERYONE = {"type": "equal", "user_ids": [AMAN, RIYA, KARAN]}


@pytest.fixture()
def people(client, sign_up):
    """Aman, Riya and Karan share group 1. Dev has an account but is not in the group."""
    headers = {name: sign_up(name) for name in ("Aman", "Riya", "Karan", "Dev")}
    client.post("/groups", json={"name": "Room 214"}, headers=headers["Aman"])
    for email in ("riya@iitr.ac.in", "karan@iitr.ac.in"):
        client.post("/groups/1/members", json={"email": email}, headers=headers["Aman"])
    return headers


def expense_form(**changes):
    """A valid form: Aman paid ₹300 for dinner, split equally. Change any field by name."""
    form = {
        "description": "Canteen dinner",
        "amount_paise": 30000,
        "paid_by_id": AMAN,
        "split": EVERYONE,
    }
    return form | changes


def exact(**shares):
    return {"type": "exact", "shares": [share(n, share_paise=v) for n, v in shares.items()]}


def percent(**shares):
    return {"type": "percent", "shares": [share(n, percent_bp=v) for n, v in shares.items()]}


def share(name, **value):
    return {"user_id": {"aman": AMAN, "riya": RIYA, "karan": KARAN}[name], **value}


def add(client, headers, **changes):
    return client.post("/groups/1/expenses", json=expense_form(**changes), headers=headers)


def edit(client, headers, expense_id=1, **changes):
    url = f"/groups/1/expenses/{expense_id}"
    return client.put(url, json=expense_form(**changes), headers=headers)


def shares_in(expense):
    return {split["user_id"]: split["share_paise"] for split in expense["splits"]}


def count_rows(db, model):
    return db.scalar(select(func.count()).select_from(model))


# --- Adding ---------------------------------------------------------------------------------


def test_add_expense_returns_what_was_saved(client, people):
    response = add(client, people["Aman"])
    assert response.status_code == 201
    body = response.json()
    assert body.pop("created_at") and body.pop("updated_at")
    assert body == {
        "id": 1,
        "description": "Canteen dinner",
        "amount_paise": 30000,
        "paid_by_id": AMAN,
        "split_type": "equal",
        "created_by_id": AMAN,
        "splits": [
            {"user_id": AMAN, "share_paise": 10000, "percent_bp": None},
            {"user_id": RIYA, "share_paise": 10000, "percent_bp": None},
            {"user_id": KARAN, "share_paise": 10000, "percent_bp": None},
        ],
    }


def test_exact_split_saves_the_typed_shares(client, people):
    response = add(client, people["Aman"], split=exact(aman=0, riya=12000, karan=18000))
    assert response.json()["split_type"] == "exact"
    assert shares_in(response.json()) == {AMAN: 0, RIYA: 12000, KARAN: 18000}


def test_percent_split_saves_both_the_shares_and_the_percentages(client, people):
    split = percent(aman=3333, riya=6667)
    body = add(client, people["Aman"], amount_paise=1000, split=split).json()
    assert shares_in(body) == {AMAN: 333, RIYA: 667}
    assert [s["percent_bp"] for s in body["splits"]] == [3333, 6667]


def test_uneven_amount_still_adds_up(client, people):
    body = add(client, people["Aman"], amount_paise=10000).json()
    assert shares_in(body) == {AMAN: 3334, RIYA: 3333, KARAN: 3333}


def test_someone_can_pay_without_sharing_and_another_member_can_write_it_down(client, people):
    split = {"type": "equal", "user_ids": [RIYA, KARAN]}
    body = add(client, people["Riya"], paid_by_id=AMAN, split=split).json()
    assert body["created_by_id"] == RIYA
    assert body["paid_by_id"] == AMAN
    assert shares_in(body) == {RIYA: 15000, KARAN: 15000}


def test_largest_allowed_amount_is_accepted(client, people):
    assert add(client, people["Aman"], amount_paise=MAX_AMOUNT_PAISE).status_code == 201


@pytest.mark.parametrize(
    "changes",
    [
        {"amount_paise": 0},
        {"amount_paise": -100},
        {"amount_paise": MAX_AMOUNT_PAISE + 1},
        {"amount_paise": 100.5},
        {"amount_paise": 100.0},
        {"amount_paise": "30000"},
        {"amount_paise": True},
        {"description": "   "},
        {"description": "x" * 201},
        {"description": "Din\x00ner"},
        {"split": None},
        {"split": {"type": "random", "user_ids": [AMAN]}},
        {"split": {"type": "exact", "user_ids": [AMAN]}},  # the fields of a different type
        {"split": {"type": "equal", "user_ids": []}},
        {"split": {"type": "equal", "user_ids": [AMAN, AMAN]}},
        {"split": exact(aman=15000, riya=14999)},
        {"split": exact(aman=30001, riya=-1)},
        {"split": {"type": "exact", "shares": [share("aman", share_paise=30000)] * 2}},
        {"split": percent(aman=5000, riya=4999)},
        {"split": percent(aman=10001, riya=-1)},
        {"split": {"type": "percent", "shares": [share("aman", percent_bp=10000)] * 2}},
    ],
)
def test_bad_form_is_rejected_and_nothing_is_saved(client, db, people, changes):
    assert add(client, people["Aman"], **changes).status_code == 422
    assert count_rows(db, Expense) == 0


def test_split_error_message_reaches_the_user(client, people):
    response = add(client, people["Aman"], split=exact(aman=10000, riya=9999))
    assert response.json()["detail"] == "The shares add up to ₹199.99, but the expense is ₹300.00"


@pytest.mark.parametrize(
    "changes",
    [
        {"paid_by_id": OUTSIDER},
        {"split": {"type": "equal", "user_ids": [AMAN, OUTSIDER]}},
        {"split": {"type": "equal", "user_ids": [AMAN, 999]}},
        {"paid_by_id": 2**70},
    ],
)
def test_everyone_involved_must_be_in_the_group(client, db, people, changes):
    response = add(client, people["Aman"], **changes)
    assert response.status_code == 422
    assert "must be in this group" in response.json()["detail"]
    assert count_rows(db, Expense) == 0


# --- Listing --------------------------------------------------------------------------------


def test_list_is_newest_first_with_splits(client, people):
    add(client, people["Aman"], description="Chai")
    add(client, people["Riya"], description="Auto", split=exact(riya=30000))
    listed = client.get("/groups/1/expenses", headers=people["Karan"]).json()
    assert [e["description"] for e in listed] == ["Auto", "Chai"]
    assert shares_in(listed[0]) == {RIYA: 30000}


def test_list_shows_only_this_groups_expenses(client, people):
    add(client, people["Aman"])
    client.post("/groups", json={"name": "Goa trip"}, headers=people["Aman"])
    assert client.get("/groups/2/expenses", headers=people["Aman"]).json() == []


def test_list_takes_the_same_number_of_queries_however_long_it_is(client, engine, people):
    queries = []
    event.listen(engine, "before_cursor_execute", lambda *args: queries.append(args[2]))

    def queries_to_list():
        queries.clear()
        assert client.get("/groups/1/expenses", headers=people["Aman"]).status_code == 200
        return len(queries)

    add(client, people["Aman"])
    with_one = queries_to_list()
    for _ in range(5):
        add(client, people["Aman"])
    assert queries_to_list() == with_one


def test_times_say_they_are_utc(client, people):
    add(client, people["Aman"])
    listed = client.get("/groups/1/expenses", headers=people["Aman"]).json()
    assert datetime.fromisoformat(listed[0]["created_at"]).utcoffset() == timedelta(0)


# --- Editing --------------------------------------------------------------------------------


def test_edit_replaces_everything_and_recalculates_shares(client, db, people):
    add(client, people["Aman"])
    response = edit(
        client,
        people["Aman"],
        description="Canteen lunch",
        amount_paise=10000,
        paid_by_id=RIYA,
        split=percent(riya=2500, karan=7500),
    )
    assert response.status_code == 200

    # Read it back, so this checks what was saved and not only what was answered.
    saved = client.get("/groups/1/expenses", headers=people["Aman"]).json()
    assert saved == [response.json()]
    assert saved[0]["description"] == "Canteen lunch"
    assert saved[0]["amount_paise"] == 10000
    assert saved[0]["paid_by_id"] == RIYA
    assert saved[0]["created_by_id"] == AMAN  # who added it never changes
    assert saved[0]["split_type"] == "percent"
    assert shares_in(saved[0]) == {RIYA: 2500, KARAN: 7500}
    assert count_rows(db, ExpenseSplit) == 2  # the three old rows are gone


def test_edit_that_changes_only_the_splits_still_moves_updated_at(client, people):
    before = add(client, people["Aman"], split=exact(aman=10000, riya=20000)).json()
    after = edit(client, people["Aman"], split=exact(aman=20000, riya=10000)).json()
    assert after["updated_at"] > before["updated_at"]
    listed = client.get("/groups/1/expenses", headers=people["Aman"]).json()
    assert listed[0]["created_at"] == before["created_at"]


@pytest.mark.parametrize(
    "changes",
    [{"split": exact(aman=1)}, {"paid_by_id": OUTSIDER}, {"amount_paise": 0}],
)
def test_bad_edit_leaves_the_expense_as_it_was(client, people, changes):
    add(client, people["Aman"])
    before = client.get("/groups/1/expenses", headers=people["Aman"]).json()
    assert edit(client, people["Aman"], description="Oops", **changes).status_code == 422
    assert client.get("/groups/1/expenses", headers=people["Aman"]).json() == before


# --- Deleting -------------------------------------------------------------------------------


def test_delete_removes_the_expense_and_its_splits(client, db, people):
    add(client, people["Aman"])
    response = client.delete("/groups/1/expenses/1", headers=people["Aman"])
    assert response.status_code == 204
    assert count_rows(db, Expense) == count_rows(db, ExpenseSplit) == 0
    assert client.delete("/groups/1/expenses/1", headers=people["Aman"]).status_code == 404


# --- Who may do what ------------------------------------------------------------------------


def test_only_the_adder_and_the_payer_can_change_an_expense(client, people):
    add(client, people["Riya"], paid_by_id=AMAN)  # Riya wrote it down, Aman paid

    assert edit(client, people["Karan"], paid_by_id=AMAN).status_code == 403
    assert client.delete("/groups/1/expenses/1", headers=people["Karan"]).status_code == 403

    assert edit(client, people["Riya"], paid_by_id=AMAN).status_code == 200
    assert client.delete("/groups/1/expenses/1", headers=people["Aman"]).status_code == 204


def test_outsider_cannot_see_add_edit_or_delete(client, db, people):
    add(client, people["Aman"])
    dev = people["Dev"]
    assert client.get("/groups/1/expenses", headers=dev).status_code == 404
    assert add(client, dev).status_code == 404
    assert edit(client, dev).status_code == 404
    assert client.delete("/groups/1/expenses/1", headers=dev).status_code == 404
    assert count_rows(db, Expense) == 1


def test_expense_cannot_be_reached_through_another_group(client, db, people):
    add(client, people["Aman"])
    client.post("/groups", json={"name": "Goa trip"}, headers=people["Aman"])
    url = "/groups/2/expenses/1"  # a real expense, but it belongs to group 1
    assert client.put(url, json=expense_form(), headers=people["Aman"]).status_code == 404
    assert client.delete(url, headers=people["Aman"]).status_code == 404
    assert count_rows(db, Expense) == 1


@pytest.mark.parametrize("bad_id", ["0", "abc", str(2**31)])
def test_impossible_expense_id_is_rejected_not_a_crash(client, people, bad_id):
    url = f"/groups/1/expenses/{bad_id}"
    assert client.delete(url, headers=people["Aman"]).status_code == 422


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("POST", "/groups/1/expenses"),
        ("GET", "/groups/1/expenses"),
        ("PUT", "/groups/1/expenses/1"),
        ("DELETE", "/groups/1/expenses/1"),
    ],
)
def test_every_expense_endpoint_requires_login(client, method, path):
    assert client.request(method, path, json={}).status_code == 401
