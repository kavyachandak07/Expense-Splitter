import pytest
from sqlalchemy import func, select

from app.models import Activity
from tests.expense_helpers import AMAN, KARAN, RIYA, add, exact, expense_form


def history(client, headers, **params):
    response = client.get("/groups/1/activity", params=params, headers=headers)
    assert response.status_code == 200
    return response.json()


def lines(client, headers):
    """(kind, who did it) for every line, oldest first."""
    return [(line["kind"], line["actor_id"]) for line in reversed(history(client, headers))]


def pay(client, headers):
    payment = {"from_user_id": RIYA, "to_user_id": AMAN, "amount_paise": 5000}
    return client.post("/groups/1/settlements", json=payment, headers=headers).json()["id"]


GROUP_MADE = [("group_created", AMAN), ("member_added", AMAN), ("member_added", AMAN)]


def test_creating_a_group_and_adding_people(client, people):
    assert lines(client, people["Riya"]) == GROUP_MADE
    assert [line["person_id"] for line in history(client, people["Riya"])] == [KARAN, RIYA, None]


def test_every_change_is_one_line_with_the_person_who_did_it(client, people):
    add(client, people["Riya"])  # Riya writes down what Aman paid
    client.put("/groups/1/expenses/1", json=expense_form(), headers=people["Aman"])
    client.delete("/groups/1/expenses/1", headers=people["Riya"])
    settlement_id = pay(client, people["Riya"])
    client.delete(f"/groups/1/settlements/{settlement_id}", headers=people["Aman"])

    assert lines(client, people["Karan"]) == [
        *GROUP_MADE,
        ("expense_added", RIYA),
        ("expense_edited", AMAN),
        ("expense_deleted", RIYA),
        ("payment_recorded", RIYA),
        ("payment_undone", AMAN),
    ]


def test_an_edit_shows_the_amount_before_and_after(client, people):
    add(client, people["Aman"], amount_paise=30000)
    changed = expense_form(description="Canteen lunch", amount_paise=35000)
    client.put("/groups/1/expenses/1", json=changed, headers=people["Aman"])

    line = history(client, people["Riya"])[0]
    assert line["description"] == "Canteen lunch"
    assert (line["old_amount_paise"], line["amount_paise"]) == (30000, 35000)


def test_a_deleted_expense_can_still_be_read_in_the_history(client, people):
    add(client, people["Aman"], description="Pizza", amount_paise=49900)
    client.delete("/groups/1/expenses/1", headers=people["Aman"])
    line = history(client, people["Riya"])[0]
    assert (line["description"], line["amount_paise"]) == ("Pizza", 49900)
    assert line["payer_id"] == AMAN


def test_a_payment_says_who_paid_whom(client, people):
    pay(client, people["Aman"])
    line = history(client, people["Karan"])[0]
    assert (line["payer_id"], line["person_id"], line["amount_paise"]) == (RIYA, AMAN, 5000)


def test_refused_changes_leave_no_line(client, people):
    add(client, people["Aman"], split=exact(aman=1))  # doesn't add up
    client.post(
        "/groups/1/members", json={"email": "riya@iitr.ac.in"}, headers=people["Aman"]
    )  # already in
    add(client, people["Aman"])
    client.delete("/groups/1/expenses/1", headers=people["Karan"])  # not Karan's to delete
    assert lines(client, people["Aman"]) == [*GROUP_MADE, ("expense_added", AMAN)]


def test_newest_first_and_no_more_than_asked_for(client, people):
    for name in ("one", "two", "three"):
        add(client, people["Aman"], description=name)
    found = [line["description"] for line in history(client, people["Aman"], limit=2)]
    assert found == ["three", "two"]


@pytest.mark.parametrize("limit", [0, -1, 201])
def test_unreasonable_limits_are_refused(client, people, limit):
    url = f"/groups/1/activity?limit={limit}"
    assert client.get(url, headers=people["Aman"]).status_code == 422


def test_only_members_see_it(client, people):
    assert client.get("/groups/1/activity", headers=people["Dev"]).status_code == 404
    assert client.get("/groups/1/activity").status_code == 401


def test_another_group_has_its_own_history(client, people, db):
    client.post("/groups", json={"name": "Trip"}, headers=people["Aman"])
    assert lines(client, people["Aman"]) == GROUP_MADE
    assert db.scalar(select(func.count()).select_from(Activity)) == 4
