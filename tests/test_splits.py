
import random

import pytest

from app.splits import (
    SplitError,
    compute_shares,
    equal_split,
    exact_split,
    percent_split,
)


def test_equal_split_sums_exactly():
    shares = equal_split(10000, [1, 2, 3])
    assert shares == {1: 3334, 2: 3333, 3: 3333}
    assert sum(shares.values()) == 10000


def test_equal_split_ignores_duplicate_people():
    assert equal_split(1000, [1, 1, 2]) == {1: 500, 2: 500}


def test_equal_split_needs_someone():
    with pytest.raises(SplitError):
        equal_split(1000, [])


def test_one_paise_among_many():
    shares = equal_split(1, [1, 2, 3])
    assert sum(shares.values()) == 1


def test_exact_split_must_match_total():
    assert exact_split(1000, {1: 400, 2: 600}) == {1: 400, 2: 600}

    with pytest.raises(SplitError):
        exact_split(1000, {1: 400, 2: 500})


def test_percent_split_rounding():
    shares = percent_split(1001, {1: 3333, 2: 3333, 3: 3334})
    assert sum(shares.values()) == 1001


def test_percent_must_total_100():
    with pytest.raises(SplitError):
        percent_split(1000, {1: 5000, 2: 4000})


def test_percent_split_always_sums_to_total():
    random.seed(1)

    for _ in range(500):
        amount = random.randint(1, 1_000_000)
        cuts = sorted(random.randint(0, 10000) for _ in range(2))
        values = {
            1: cuts[0],
            2: cuts[1] - cuts[0],
            3: 10000 - cuts[1],
        }

        shares = percent_split(amount, values)
        assert sum(shares.values()) == amount


def test_amount_must_be_positive():
    with pytest.raises(SplitError):
        compute_shares("equal", 0, [1, 2], None)


def test_unknown_split_type():
    with pytest.raises(SplitError):
        compute_shares("weird", 1000, [1, 2], None)
