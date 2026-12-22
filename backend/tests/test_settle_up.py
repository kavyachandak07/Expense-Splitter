import random
from itertools import combinations

import pytest

from app.balances import Debt, net_balances, who_owes_whom
from app.settle_up import settle_up
from tests.expense_helpers import AMAN, KARAN, RIYA, add, exact


def after_paying(balances, payments):
    """Everybody's balance once the payments have been made."""
    left = dict(balances)
    for payment in payments:
        left[payment.from_user_id] += payment.amount_paise
        left[payment.to_user_id] -= payment.amount_paise
    return left


def fewest_payments(balances):
    """The true minimum, found by trying everything. Far too slow for real use, fine for a test.

    A circle of k people whose balances add up to zero needs k - 1 payments. So the more separate
    zero-sum circles the group can be cut into, the fewer payments are needed.
    """

    def most_circles(people):
        if not people:
            return 0
        first, *others = people
        return max(
            1 + most_circles([p for p in others if p not in friends])
            for size in range(len(others) + 1)
            for friends in combinations(others, size)
            if balances[first] + sum(balances[p] for p in friends) == 0
        )

    people = [user_id for user_id, net in balances.items() if net != 0]
    return len(people) - most_circles(people)


def random_balances(rng, size, largest=1_000_000):
    """Random numbers that add up to zero. Person 1 takes whatever is left over."""
    balances = {user_id: rng.randint(-largest, largest) for user_id in range(2, size + 1)}
    return {1: -sum(balances.values())} | balances


# --- Examples worked out by hand ------------------------------------------------------------------


def test_largest_debtor_pays_largest_creditor():
    balances = {1: 70000, 2: 20000, 3: -60000, 4: -30000}
    assert settle_up(balances) == [
        Debt(3, 1, 60000),  # 1 still gets 10000, 2 still gets 20000
        Debt(4, 2, 20000),
        Debt(4, 1, 10000),
    ]


def test_a_chain_of_debts_becomes_one_payment():
    # Karan owes Riya and Riya owes Aman the same amount, so Riya can be left out.
    paid_for = {(RIYA, KARAN): 100, (AMAN, RIYA): 100}
    assert len(who_owes_whom(paid_for)) == 2
    assert settle_up(net_balances([AMAN, RIYA, KARAN], paid_for)) == [Debt(KARAN, AMAN, 100)]


def test_six_debts_become_two_payments():
    # Four friends, and a debt between every two of them.
    paid_for = {(1, 2): 900, (1, 3): 400, (4, 1): 500, (2, 3): 300, (4, 2): 200, (4, 3): 700}
    assert len(who_owes_whom(paid_for)) == 6
    balances = net_balances([1, 2, 3, 4], paid_for)
    assert balances == {1: 800, 2: -800, 3: -1400, 4: 1400}
    assert settle_up(balances) == [Debt(3, 4, 1400), Debt(2, 1, 800)]


@pytest.mark.parametrize("balances", [{}, {1: 0}, {1: 0, 2: 0, 3: 0}])
def test_nothing_to_settle(balances):
    assert settle_up(balances) == []


def test_equal_amounts_go_by_user_id_whatever_the_order():
    plan = [Debt(1, 3, 100), Debt(2, 4, 100)]
    assert settle_up({1: -100, 2: -100, 3: 100, 4: 100}) == plan
    assert settle_up({4: 100, 3: 100, 2: -100, 1: -100}) == plan


def test_balances_that_do_not_add_up_are_refused():
    with pytest.raises(ValueError, match="add up to zero"):
        settle_up({1: 100, 2: -99})


def test_the_callers_balances_are_not_changed():
    balances = {1: 100, 2: -100}
    settle_up(balances)
    assert balances == {1: 100, 2: -100}


# --- Properties that must hold for any group ------------------------------------------------------


def test_random_groups_always_settle_to_zero_in_at_most_n_minus_1_payments():
    rng = random.Random(8)  # a fixed seed, so a failure can be repeated
    for _ in range(2000):
        # Small amounts make equal balances and early zeros common, large ones test the arithmetic.
        balances = random_balances(rng, rng.randint(1, 30), rng.choice([3, 1_000_000]))
        payments = settle_up(balances)

        assert set(after_paying(balances, payments).values()) == {0}
        assert len(payments) <= max(0, sum(net != 0 for net in balances.values()) - 1)
        for payment in payments:
            assert payment.amount_paise > 0
            # Nobody passes money along: debtors only pay, creditors only receive.
            assert balances[payment.from_user_id] < 0 < balances[payment.to_user_id]


def test_greedy_is_not_always_the_true_minimum():
    # 1 and 3 match 4 (20 + 30 = 50), and 2 matches 5 (40), which takes 3 payments.
    balances = {1: -20, 2: -40, 3: -30, 4: 50, 5: 40}
    assert fewest_payments(balances) == 3
    assert len(settle_up(balances)) == 4
    assert set(after_paying(balances, settle_up(balances)).values()) == {0}


def test_greedy_is_close_to_the_true_minimum():
    rng = random.Random(8)
    for _ in range(300):
        balances = random_balances(rng, rng.randint(2, 6), largest=10)
        assert 0 <= len(settle_up(balances)) - fewest_payments(balances) <= 1


# --- In the balances endpoint ---------------------------------------------------------------------


def test_balances_include_the_plan(client, people):
    add(client, people["Riya"], paid_by_id=RIYA, amount_paise=100, split=exact(karan=100))
    add(client, people["Aman"], amount_paise=100, split=exact(riya=100))
    body = client.get("/groups/1/balances", headers=people["Karan"]).json()
    assert len(body["debts"]) == 2
    assert body["settle_up"] == [{"from_user_id": KARAN, "to_user_id": AMAN, "amount_paise": 100}]
