import random

import pytest
from sqlalchemy import event

from app.balances import Debt, net_balances, who_owes_whom
from app.schemas import MAX_AMOUNT_PAISE
from app.settle_up import settle_up
from tests.expense_helpers import AMAN, KARAN, RIYA, add, exact, expense_form

# --- The maths, without HTTP or a database ------------------------------------------------------


def test_worked_example():
    # Aman paid ₹300 for three people. Riya paid ₹60 for herself and Aman.
    paid_for = {
        (AMAN, AMAN): 10000,
        (AMAN, RIYA): 10000,
        (AMAN, KARAN): 10000,
        (RIYA, RIYA): 3000,
        (RIYA, AMAN): 3000,
    }
    assert net_balances([AMAN, RIYA, KARAN], paid_for) == {AMAN: 17000, RIYA: -7000, KARAN: -10000}
    assert who_owes_whom(paid_for) == [Debt(RIYA, AMAN, 7000), Debt(KARAN, AMAN, 10000)]


def test_no_expenses_means_everyone_is_at_zero():
    assert net_balances([AMAN, RIYA], {}) == {AMAN: 0, RIYA: 0}
    assert who_owes_whom({}) == []


def test_equal_debts_in_both_directions_cancel_out():
    paid_for = {(AMAN, RIYA): 5000, (RIYA, AMAN): 5000}
    assert who_owes_whom(paid_for) == []
    assert net_balances([AMAN, RIYA], paid_for) == {AMAN: 0, RIYA: 0}


def test_a_zero_share_is_not_a_debt():
    assert who_owes_whom({(AMAN, RIYA): 0}) == []


def test_debts_are_not_rerouted_through_other_people():
    # Karan owes Riya and Riya owes Aman. Shortening the chain is the settle-up plan's job.
    paid_for = {(RIYA, KARAN): 100, (AMAN, RIYA): 100}
    assert who_owes_whom(paid_for) == [Debt(RIYA, AMAN, 100), Debt(KARAN, RIYA, 100)]
    assert net_balances([AMAN, RIYA, KARAN], paid_for) == {AMAN: 100, RIYA: 0, KARAN: -100}


def test_a_circle_of_debts_cancels_out():
    # Aman owes Riya 50, Riya owes Karan 80, Karan owes Aman 70. Take 50 off each.
    paid_for = {(RIYA, AMAN): 50, (KARAN, RIYA): 80, (AMAN, KARAN): 70}
    assert who_owes_whom(paid_for) == [Debt(RIYA, KARAN, 30), Debt(KARAN, AMAN, 20)]


def test_two_circles_that_share_a_person_both_cancel_out():
    paid_for = {(2, 1): 10, (3, 2): 10, (1, 3): 10, (4, 2): 5, (5, 4): 5, (2, 5): 5}
    assert who_owes_whom(paid_for) == []


def test_random_groups_that_follow_the_plan_end_without_any_debts():
    rng = random.Random(9)
    for _ in range(1000):
        people = range(1, rng.randint(2, 8) + 1)
        paid_for = {(a, b): rng.randint(0, 20) for a in people for b in people}
        for payment in settle_up(net_balances(people, paid_for)):
            paid_for[payment.from_user_id, payment.to_user_id] += payment.amount_paise
        assert set(net_balances(people, paid_for).values()) == {0}
        assert who_owes_whom(paid_for) == []


def test_random_ledgers_sum_to_zero_and_debts_explain_the_balances():
    rng = random.Random(6)  # a fixed seed, so a failure can be repeated
    for _ in range(1000):
        people = range(1, rng.randint(2, 8) + 1)
        paid_for = {
            (payer, person): rng.randint(0, 5)  # small numbers, so that ties really happen
            for payer in people
            for person in people
            if rng.random() < 0.6
        }
        balances = net_balances(people, paid_for)
        assert sum(balances.values()) == 0

        # If everybody paid the debts listed, everybody would end at exactly zero.
        for debt in who_owes_whom(paid_for):
            assert debt.amount_paise > 0
            balances[debt.from_user_id] += debt.amount_paise
            balances[debt.to_user_id] -= debt.amount_paise
        assert set(balances.values()) == {0}


# --- The endpoint ---------------------------------------------------------------------------------


def read_balances(client, headers, group_id=1):
    response = client.get(f"/groups/{group_id}/balances", headers=headers)
    assert response.status_code == 200
    return response.json()


def nets(body):
    return {member["user_id"]: member["net_paise"] for member in body["members"]}


def test_new_group_is_all_zeros(client, people):
    assert read_balances(client, people["Aman"]) == {
        "members": [
            {"user_id": AMAN, "net_paise": 0},
            {"user_id": RIYA, "net_paise": 0},
            {"user_id": KARAN, "net_paise": 0},
        ],
        "debts": [],
        "settle_up": [],
    }


def test_balances_add_up_every_expense(client, people):
    add(client, people["Aman"])  # ₹300 paid by Aman, split three ways
    add(client, people["Aman"])  # and again, so the sum runs over more than one row
    add(client, people["Riya"], paid_by_id=RIYA, split=exact(aman=5000, karan=25000))

    body = read_balances(client, people["Karan"])
    assert nets(body) == {AMAN: 35000, RIYA: 10000, KARAN: -45000}
    assert body["debts"] == [
        {"from_user_id": RIYA, "to_user_id": AMAN, "amount_paise": 15000},
        {"from_user_id": KARAN, "to_user_id": AMAN, "amount_paise": 20000},
        {"from_user_id": KARAN, "to_user_id": RIYA, "amount_paise": 25000},
    ]


def test_balances_follow_edits_and_deletes(client, people):
    add(client, people["Aman"])
    form = expense_form(amount_paise=9000)
    client.put("/groups/1/expenses/1", json=form, headers=people["Aman"])
    assert nets(read_balances(client, people["Aman"])) == {AMAN: 6000, RIYA: -3000, KARAN: -3000}

    client.delete("/groups/1/expenses/1", headers=people["Aman"])
    assert nets(read_balances(client, people["Aman"])) == {AMAN: 0, RIYA: 0, KARAN: 0}


def test_other_groups_expenses_are_left_out(client, people):
    add(client, people["Aman"])
    client.post("/groups", json={"name": "Goa trip"}, headers=people["Aman"])
    assert nets(read_balances(client, people["Aman"], group_id=2)) == {AMAN: 0}


def test_totals_may_exceed_the_limit_for_one_expense(client, people):
    for _ in range(3):  # ₹3 crore: more than an INTEGER column could hold
        add(
            client,
            people["Aman"],
            amount_paise=MAX_AMOUNT_PAISE,
            split=exact(riya=MAX_AMOUNT_PAISE),
        )
    assert nets(read_balances(client, people["Aman"]))[RIYA] == -3 * MAX_AMOUNT_PAISE


def test_balances_take_the_same_number_of_queries_however_many_expenses(client, engine, people):
    queries = []
    event.listen(engine, "before_cursor_execute", lambda *args: queries.append(args[2]))

    def queries_to_read():
        queries.clear()
        read_balances(client, people["Aman"])
        return len(queries)

    add(client, people["Aman"])
    with_one = queries_to_read()
    for _ in range(5):
        add(client, people["Aman"])
    assert queries_to_read() == with_one


def test_outsider_cannot_see_balances(client, people):
    assert client.get("/groups/1/balances", headers=people["Dev"]).status_code == 404


def test_balances_require_login(client):
    assert client.get("/groups/1/balances").status_code == 401


@pytest.mark.parametrize("bad_id", ["0", "abc", str(2**31)])
def test_impossible_group_id_is_rejected(client, people, bad_id):
    assert client.get(f"/groups/{bad_id}/balances", headers=people["Aman"]).status_code == 422
