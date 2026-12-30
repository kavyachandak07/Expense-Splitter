import random
from decimal import Decimal as D

import pytest

from app.debts import simplify_debts
from app.splitting import split_expense


def test_equal_split_hands_out_leftover_paise():
    assert split_expense(10000, "equal", {1: None, 2: None, 3: None}) == {1: 3334, 2: 3333, 3: 3333}


def test_percentage_split():
    assert split_expense(9999, "percentage", {1: D(50), 2: D(25), 3: D(25)}) == {1: 4999, 2: 2500, 3: 2500}


@pytest.mark.parametrize(
    "kind, values",
    [("exact", {1: D(40), 2: D(50)}), ("percentage", {1: D(60), 2: D(30)}), ("exact", {1: D(100), 2: None}), ("equal", {})],
)
def test_bad_splits_are_rejected(kind, values):
    with pytest.raises(ValueError):
        split_expense(10000, kind, values)


def test_shares_always_add_up():
    for _ in range(500):
        total, n = random.randint(1, 10**7), random.randint(1, 12)
        cuts = sorted(random.randint(0, 10000) for _ in range(n - 1))
        percents = [D(b - a) / 100 for a, b in zip([0, *cuts], [*cuts, 10000])]
        assert sum(split_expense(total, "equal", dict.fromkeys(range(n))).values()) == total
        assert sum(split_expense(total, "percentage", dict(enumerate(percents))).values()) == total


def test_chain_of_debts_becomes_one_payment():
    # A owes B 100 and B owes C 100, so A simply pays C
    assert simplify_debts({1: -10000, 2: 0, 3: 10000}) == [(1, 3, 10000)]


def test_simplified_payments_clear_every_balance():
    for _ in range(500):
        n = random.randint(2, 15)
        net = {i: random.randint(-5000, 5000) for i in range(n - 1)}
        net[n - 1] = -sum(net.values())
        plan = simplify_debts(net)
        assert len(plan) <= n - 1
        for payer, receiver, amount in plan:
            assert amount > 0
            net[payer] += amount
            net[receiver] -= amount
        assert not any(net.values())
