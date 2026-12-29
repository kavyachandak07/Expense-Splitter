import random

import pytest

from app.logic import (balances, greedy_transfers, settle_up, split_equal,
                       split_exact, split_percent)


def after(net, transfers):
    """Balances left once all the payments are made."""
    left = dict(net)
    for sender, receiver, amount in transfers:
        assert amount > 0
        left[sender] += amount
        left[receiver] -= amount
    return left


def test_equal_split_keeps_every_paisa():
    assert split_equal(10000, [1, 2, 3]) == {1: 3334, 2: 3333, 3: 3333}


def test_exact_split_must_match_total():
    assert split_exact(500, {1: 200, 2: 300}) == {1: 200, 2: 300}
    with pytest.raises(ValueError):
        split_exact(500, {1: 200, 2: 200})


def test_percent_split_keeps_every_paisa():
    shares = split_percent(100, {1: 3333, 2: 3333, 3: 3334})
    assert sum(shares.values()) == 100


def test_percent_must_be_100():
    with pytest.raises(ValueError):
        split_percent(100, {1: 5000, 2: 4000})


def test_bad_input_is_rejected():
    with pytest.raises(ValueError):
        split_equal(0, [1])
    with pytest.raises(ValueError):
        split_equal(100, [])


def test_balances_with_a_settlement():
    expenses = [(1, {1: 100, 2: 100, 3: 100})]
    assert balances([1, 2, 3], expenses, []) == {1: 200, 2: -100, 3: -100}
    assert balances([1, 2, 3], expenses, [(2, 1, 100)]) == {1: 100, 2: 0, 3: -100}


def test_finds_fewer_payments_than_greedy():
    # {1, 4, 5} and {2, 3} each add up to zero, so 3 payments are enough.
    net = {1: 700, 2: 600, 3: -600, 4: -400, 5: -300}
    assert len(settle_up(net)) == 3
    assert all(v == 0 for v in after(net, settle_up(net)).values())


def test_random_groups_always_settle():
    rng = random.Random(1)
    for _ in range(300):
        values = [rng.randint(-5, 5) * 100 for _ in range(rng.randint(1, 9))]
        net = dict(enumerate(values + [-sum(values)]))
        result = settle_up(net)
        assert all(v == 0 for v in after(net, result).values())
        assert len(result) <= len(greedy_transfers(net))


def test_large_group_uses_greedy_and_settles():
    net = {m: 100 for m in range(10)} | {m: -100 for m in range(10, 20)}
    assert all(v == 0 for v in after(net, settle_up(net)).values())
