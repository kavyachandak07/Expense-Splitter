"""Leaving a group and deleting it. Aman created group 1; Riya and Karan are in it."""

import csv
import io
from concurrent.futures import ThreadPoolExecutor

from sqlalchemy import func, select

from app.models import Activity, Expense, ExpenseSplit, Group, GroupMember, Settlement
from tests.conftest import needs_postgres
from tests.expense_helpers import AMAN, KARAN, RIYA, add, exact

ONLY_AMAN_AND_RIYA = {"type": "equal", "user_ids": [AMAN, RIYA]}


def leave(client, headers):
    return client.delete("/groups/1/members/me", headers=headers)


def pay(client, headers, payer, receiver, paise):
    payment = {"from_user_id": payer, "to_user_id": receiver, "amount_paise": paise}
    return client.post("/groups/1/settlements", json=payment, headers=headers)


def balances(client, headers):
    members = client.get("/groups/1/balances", headers=headers).json()["members"]
    return {m["user_id"]: m["net_paise"] for m in members}


def dinner_that_karan_paid_back(client, people):
    """Aman paid ₹300 for three. Karan gave him his ₹100 and is at ₹0 again."""
    add(client, people["Aman"])
    assert pay(client, people["Karan"], KARAN, AMAN, 10000).status_code == 201


# --- Leaving --------------------------------------------------------------------------------------


def test_leaving_closes_the_group_for_me(client, people):
    assert leave(client, people["Karan"]).status_code == 204
    assert client.get("/groups", headers=people["Karan"]).json() == []
    assert client.get("/groups/1", headers=people["Karan"]).status_code == 404
    assert client.get("/groups/1/expenses", headers=people["Karan"]).status_code == 404
    assert add(client, people["Karan"]).status_code == 404
    assert leave(client, people["Karan"]).status_code == 404


def test_the_others_see_that_i_left(client, people):
    leave(client, people["Karan"])
    group = client.get("/groups/1", headers=people["Aman"]).json()
    assert [m["name"] for m in group["members"]] == ["Aman", "Riya"]
    assert [m["name"] for m in group["former_members"]] == ["Karan"]
    assert client.get("/groups", headers=people["Aman"]).json()[0]["member_count"] == 2
    assert KARAN not in balances(client, people["Aman"])
    newest = client.get("/groups/1/activity", headers=people["Aman"]).json()[0]
    assert (newest["kind"], newest["actor_id"]) == ("member_left", KARAN)


def test_nobody_leaves_with_a_debt_or_with_money_to_get_back(client, people):
    add(client, people["Riya"], paid_by_id=RIYA)
    for name in ("Riya", "Karan"):  # one gets money back, the other owes
        response = leave(client, people[name])
        assert response.status_code == 409
        assert "Settle up first" in response.json()["detail"]


def test_the_creator_cannot_leave(client, people):
    response = leave(client, people["Aman"])
    assert response.status_code == 409
    assert "delete it instead" in response.json()["detail"]


def test_old_expenses_still_count_after_someone_left(client, people):
    dinner_that_karan_paid_back(client, people)
    leave(client, people["Karan"])
    assert balances(client, people["Aman"]) == {AMAN: 10000, RIYA: -10000}
    export = client.get("/groups/1/export.csv", headers=people["Aman"]).text
    rows = list(csv.reader(io.StringIO(export.removeprefix("\ufeff"))))
    assert "Share of Karan" in rows[0]


def test_what_someone_who_left_is_part_of_cannot_be_changed(client, people):
    dinner_that_karan_paid_back(client, people)
    leave(client, people["Karan"])
    smaller = {
        "description": "Dinner",
        "amount_paise": 20000,
        "paid_by_id": AMAN,
        "split": ONLY_AMAN_AND_RIYA,
    }
    for response in (
        client.put("/groups/1/expenses/1", json=smaller, headers=people["Aman"]),
        client.delete("/groups/1/expenses/1", headers=people["Aman"]),
        client.delete("/groups/1/settlements/1", headers=people["Aman"]),
    ):
        assert response.status_code == 409
        assert response.json()["detail"].startswith("Karan has left the group")
    assert balances(client, people["Aman"]) == {AMAN: 10000, RIYA: -10000}


def test_other_expenses_can_still_be_changed(client, people):
    leave(client, people["Karan"])
    add(client, people["Aman"], split=ONLY_AMAN_AND_RIYA)
    assert client.delete("/groups/1/expenses/1", headers=people["Aman"]).status_code == 204


def test_someone_who_left_cannot_be_put_in_a_new_expense_or_payment(client, people):
    leave(client, people["Karan"])
    assert add(client, people["Aman"]).status_code == 422
    assert add(client, people["Aman"], split=exact(karan=30000)).status_code == 422
    assert pay(client, people["Aman"], AMAN, KARAN, 100).status_code == 422


def test_coming_back(client, people, db):
    dinner_that_karan_paid_back(client, people)
    leave(client, people["Karan"])
    email = {"email": "karan@iitr.ac.in"}
    response = client.post("/groups/1/members", json=email, headers=people["Riya"])
    assert response.status_code == 201
    assert response.json()["former_members"] == []
    assert balances(client, people["Karan"]) == {AMAN: 10000, RIYA: -10000, KARAN: 0}
    assert client.post("/groups/1/members", json=email, headers=people["Riya"]).status_code == 409
    assert db.scalar(select(func.count()).select_from(GroupMember)) == 3


@needs_postgres
def test_leaving_while_a_friend_adds_a_dinner_with_me(client, people):
    """Only one of the two may succeed. Without the lock on the group, both sometimes do."""
    for _ in range(15):
        with ThreadPoolExecutor(2) as pool:
            leaving = pool.submit(leave, client, people["Karan"])
            adding = pool.submit(add, client, people["Aman"])
        answers = (leaving.result().status_code, adding.result().status_code)
        assert answers in {(204, 422), (409, 201)}

        # Back to the start: Karan is in the group and nobody owes anything.
        if answers[0] == 204:
            client.post(
                "/groups/1/members", json={"email": "karan@iitr.ac.in"}, headers=people["Aman"]
            )
        else:
            expense_id = adding.result().json()["id"]
            client.delete(f"/groups/1/expenses/{expense_id}", headers=people["Aman"])


# --- Deleting -------------------------------------------------------------------------------------


def test_deleting_removes_everything_inside_but_no_other_group(client, people, db):
    client.post("/groups", json={"name": "Goa trip"}, headers=people["Riya"])
    dinner_that_karan_paid_back(client, people)
    pay(client, people["Riya"], RIYA, AMAN, 10000)
    assert client.delete("/groups/1", headers=people["Aman"]).status_code == 204

    assert client.get("/groups/1", headers=people["Riya"]).status_code == 404
    assert db.scalars(select(Group.name)).all() == ["Goa trip"]
    for table in (Expense, ExpenseSplit, Settlement):
        assert db.scalar(select(func.count()).select_from(table)) == 0
    assert db.scalars(select(Activity.group_id)).all() == [2]


def test_only_the_creator_can_delete(client, people):
    response = client.delete("/groups/1", headers=people["Riya"])
    assert response.status_code == 403
    assert client.delete("/groups/1", headers=people["Dev"]).status_code == 404  # not a member
    assert client.get("/groups/1", headers=people["Aman"]).status_code == 200


def test_a_group_with_open_debts_cannot_be_deleted(client, people):
    # Aman himself is at ₹0. It still isn't his to delete: Karan owes Riya.
    add(client, people["Riya"], paid_by_id=RIYA, split=exact(karan=30000))
    response = client.delete("/groups/1", headers=people["Aman"])
    assert response.status_code == 409
    assert "Somebody still owes money" in response.json()["detail"]
