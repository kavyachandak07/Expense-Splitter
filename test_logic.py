import pytest
from logic import split_equal, split_exact, split_percent


# ---------- Equal split ----------


def test_equal_leftover_goes_to_payer():
    assert split_equal(10000, [1, 2, 3], 1) == {1: 3334, 2: 3333, 3: 3333}


def test_equal_leftover_goes_to_first_when_payer_not_in_split():
    assert split_equal(10000, [2, 3, 4], 1) == {2: 3334, 3: 3333, 4: 3333}


def test_equal_no_leftover():
    assert split_equal(9000, [1, 2, 3], 1) == {1: 3000, 2: 3000, 3: 3000}


def test_equal_single_person_pays_all():
    assert split_equal(500, [7], 7) == {7: 500}


def test_equal_total_smaller_than_people():
    # 2 paise among 3 people: base 0, leftover 2 goes to the payer
    assert split_equal(2, [1, 2, 3], 1) == {1: 2, 2: 0, 3: 0}


def test_equal_always_adds_up():
    for total in [1, 99, 100, 10001, 123457]:
        for n in range(1, 8):
            assert sum(split_equal(total, list(range(1, n + 1)), 1).values()) == total


def test_equal_no_participants():
    with pytest.raises(ValueError):
        split_equal(100, [], 1)


def test_equal_duplicate_participants():
    with pytest.raises(ValueError):
        split_equal(100, [1, 1, 2], 1)


# ---------- Exact split ----------


def test_exact_valid():
    assert split_exact(10000, {1: 5000, 2: 3000, 3: 2000}) == {
        1: 5000,
        2: 3000,
        3: 2000,
    }


def test_exact_someone_pays_zero():
    assert split_exact(10000, {1: 10000, 2: 0}) == {1: 10000, 2: 0}


def test_exact_wrong_sum_too_little():
    with pytest.raises(ValueError):
        split_exact(10000, {1: 5000, 2: 3000})


def test_exact_wrong_sum_too_much():
    with pytest.raises(ValueError):
        split_exact(10000, {1: 6000, 2: 5000})


def test_exact_negative():
    with pytest.raises(ValueError):
        split_exact(0, {1: -5, 2: 5})


# ---------- Percent split ----------


def test_percent_valid():
    assert split_percent(10000, {1: 50, 2: 30, 3: 20}, 1) == {1: 5000, 2: 3000, 3: 2000}


def test_percent_hundred_percent_one_person():
    assert split_percent(10000, {1: 100, 2: 0}, 1) == {1: 10000, 2: 0}


def test_percent_rounding_adds_up():
    result = split_percent(10001, {1: 33, 2: 33, 3: 34}, 1)
    assert sum(result.values()) == 10001


def test_percent_leftover_goes_to_payer():
    # 101 * 33 // 100 = 33, 33, and 101 * 34 // 100 = 34 -> 100, leftover 1 to payer 2
    assert split_percent(101, {1: 33, 2: 33, 3: 34}, 2) == {1: 33, 2: 34, 3: 34}


def test_percent_leftover_goes_to_first_when_payer_not_in_split():
    assert split_percent(101, {1: 33, 2: 33, 3: 34}, 9) == {1: 34, 2: 33, 3: 34}


def test_percent_must_total_100():
    with pytest.raises(ValueError):
        split_percent(10000, {1: 50, 2: 40}, 1)


def test_percent_over_100():
    with pytest.raises(ValueError):
        split_percent(10000, {1: 60, 2: 60}, 1)


def test_percent_negative():
    with pytest.raises(ValueError):
        split_percent(10000, {1: 120, 2: -20}, 1)
