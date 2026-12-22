import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import Group, Settlement
from app.schemas import MAX_AMOUNT_PAISE
from tests.expense_helpers import AMAN, KARAN, OUTSIDER, RIYA, add, exact


def pay(client, headers, from_user_id, to_user_id, amount_paise):
    payment = {
        "from_user_id": from_user_id,
        "to_user_id": to_user_id,
        "amount_paise": amount_paise,
    }
    return client.post("/groups/1/settlements", json=payment, headers=headers)


def read_balances(client, headers):
    return client.get("/groups/1/balances", headers=headers).json()


def nets(body):
    return {member["user_id"]: member["net_paise"] for member in body["members"]}


# --- What a payment does to the balances ----------------------------------------------------------


def test_paying_a_debt_clears_it(client, people):
    add(client, people["Aman"])  # Aman paid ₹300 for three, so Riya and Karan owe ₹100 each
    response = pay(client, people["Riya"], RIYA, AMAN, 10000)
    assert response.status_code == 201

    body = read_balances(client, people["Aman"])
    assert nets(body) == {AMAN: 10000, RIYA: 0, KARAN: -10000}
    karans_debt = {"from_user_id": KARAN, "to_user_id": AMAN, "amount_paise": 10000}
    assert body["debts"] == body["settle_up"] == [karans_debt]


def test_part_payments_add_up(client, people):
    add(client, people["Aman"])
    pay(client, people["Riya"], RIYA, AMAN, 2500)
    pay(client, people["Riya"], RIYA, AMAN, 3000)
    assert nets(read_balances(client, people["Aman"]))[RIYA] == -4500


def test_a_payment_and_a_shared_expense_to_the_same_person_both_count(client, people):
    add(client, people["Aman"])
    add(client, people["Riya"], paid_by_id=RIYA, amount_paise=3000, split=exact(aman=3000))
    pay(client, people["Riya"], RIYA, AMAN, 2000)
    assert nets(read_balances(client, people["Aman"]))[RIYA] == -10000 + 3000 + 2000


def test_paying_too_much_turns_the_debt_around(client, people):
    add(client, people["Aman"])
    pay(client, people["Riya"], RIYA, AMAN, 12000)
    debts = read_balances(client, people["Aman"])["debts"]
    assert {"from_user_id": AMAN, "to_user_id": RIYA, "amount_paise": 2000} in debts


def test_following_the_plan_leaves_nobody_owing_anything(client, people):
    # Karan owes Riya, Riya owes Aman. The plan skips Riya: Karan pays Aman.
    add(client, people["Riya"], paid_by_id=RIYA, amount_paise=100, split=exact(karan=100))
    add(client, people["Aman"], amount_paise=100, split=exact(riya=100))
    (payment,) = read_balances(client, people["Karan"])["settle_up"]
    pay(client, people["Karan"], **payment)

    body = read_balances(client, people["Karan"])
    assert nets(body) == {AMAN: 0, RIYA: 0, KARAN: 0}
    assert body["debts"] == body["settle_up"] == []


def test_undoing_a_payment_brings_the_debt_back(client, people):
    add(client, people["Aman"])
    before = read_balances(client, people["Aman"])
    settlement_id = pay(client, people["Riya"], RIYA, AMAN, 10000).json()["id"]
    url = f"/groups/1/settlements/{settlement_id}"
    assert client.delete(url, headers=people["Riya"]).status_code == 204
    assert read_balances(client, people["Aman"]) == before
    assert client.delete(url, headers=people["Riya"]).status_code == 404


def test_other_groups_payments_are_left_out(client, people):
    pay(client, people["Riya"], RIYA, AMAN, 500)
    client.post("/groups", json={"name": "Goa trip"}, headers=people["Aman"])
    other = client.get("/groups/2/balances", headers=people["Aman"]).json()
    assert nets(other) == {AMAN: 0}
    assert client.get("/groups/2/settlements", headers=people["Aman"]).json() == []


# --- The list -------------------------------------------------------------------------------------


def test_list_is_newest_first_and_says_who_recorded_it(client, people):
    pay(client, people["Riya"], RIYA, AMAN, 100)
    pay(client, people["Aman"], KARAN, AMAN, 200)  # Aman writes down that Karan paid him
    newest, oldest = client.get("/groups/1/settlements", headers=people["Karan"]).json()
    assert oldest["amount_paise"] == 100 and oldest["created_by_id"] == RIYA
    assert newest["created_at"].endswith("Z")  # labelled as UTC
    del newest["created_at"]
    assert newest == {
        "id": 2,
        "from_user_id": KARAN,
        "to_user_id": AMAN,
        "amount_paise": 200,
        "created_by_id": AMAN,
    }


# --- Who may do what ------------------------------------------------------------------------------


def test_only_the_payer_or_the_receiver_can_record_a_payment(client, people):
    assert pay(client, people["Karan"], RIYA, AMAN, 100).status_code == 403
    assert client.get("/groups/1/settlements", headers=people["Karan"]).json() == []


def test_the_receiver_can_remove_a_payment_that_never_arrived(client, people):
    pay(client, people["Riya"], RIYA, AMAN, 100)
    assert client.delete("/groups/1/settlements/1", headers=people["Karan"]).status_code == 403
    assert client.delete("/groups/1/settlements/1", headers=people["Aman"]).status_code == 204


def test_outsiders_see_nothing(client, people):
    pay(client, people["Riya"], RIYA, AMAN, 100)
    dev = people["Dev"]
    assert client.get("/groups/1/settlements", headers=dev).status_code == 404
    assert pay(client, dev, OUTSIDER, AMAN, 100).status_code == 404
    assert client.delete("/groups/1/settlements/1", headers=dev).status_code == 404


def test_a_payment_cannot_be_reached_through_another_group(client, people):
    pay(client, people["Riya"], RIYA, AMAN, 100)
    client.post("/groups", json={"name": "Goa trip"}, headers=people["Aman"])
    assert client.delete("/groups/2/settlements/1", headers=people["Aman"]).status_code == 404


def test_settlements_require_login(client, people):
    assert client.get("/groups/1/settlements").status_code == 401
    assert pay(client, {}, RIYA, AMAN, 100).status_code == 401
    assert client.delete("/groups/1/settlements/1").status_code == 401


# --- What is refused ------------------------------------------------------------------------------


@pytest.mark.parametrize("amount", [0, -100, 10.5, "100", True, None, MAX_AMOUNT_PAISE + 1])
def test_impossible_amounts_are_rejected(client, people, amount):
    assert pay(client, people["Riya"], RIYA, AMAN, amount).status_code == 422


@pytest.mark.parametrize("receiver", [RIYA, OUTSIDER, 999, 2**40])
def test_the_receiver_must_be_somebody_else_in_the_group(client, people, receiver):
    assert pay(client, people["Riya"], RIYA, receiver, 100).status_code == 422


@pytest.mark.parametrize("wrong", [{"amount_paise": 0}, {"to_user_id": RIYA}])
def test_the_database_refuses_them_too(client, people, db, wrong):
    good = {"from_user_id": RIYA, "to_user_id": AMAN, "amount_paise": 100}
    db.add(Settlement(group_id=1, created_by_id=RIYA, **(good | wrong)))
    with pytest.raises(IntegrityError):
        db.commit()


def test_deleting_a_group_removes_its_settlements(client, people, db):
    pay(client, people["Riya"], RIYA, AMAN, 100)
    db.delete(db.get(Group, 1))
    db.commit()
    assert db.scalars(select(Settlement)).all() == []
