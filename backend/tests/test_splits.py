import random

import pytest

from app.splits import (
    FULL_PERCENT,
    SplitError,
    split_by_percent,
    split_equally,
    split_exactly,
)

AMAN, RIYA, KARAN = 1, 2, 3


# --- Equal ---


def test_equal_split_that_divides_evenly():
    assert split_equally(30000, [AMAN, RIYA, KARAN]) == {AMAN: 10000, RIYA: 10000, KARAN: 10000}


def test_equal_split_gives_out_the_leftover_paise():
    # ₹100 between three is 33.333..., so one person pays the extra paisa.
    assert split_equally(10000, [AMAN, RIYA, KARAN]) == {AMAN: 3334, RIYA: 3333, KARAN: 3333}
    # Two paise left over: two different people pay one each.
    assert split_equally(20000, [AMAN, RIYA, KARAN]) == {AMAN: 6667, RIYA: 6667, KARAN: 6666}


def test_equal_split_does_not_depend_on_the_order_people_are_listed():
    assert split_equally(10000, [KARAN, AMAN, RIYA]) == split_equally(10000, [AMAN, RIYA, KARAN])


def test_one_person_pays_everything():
    assert split_equally(4999, [AMAN]) == {AMAN: 4999}


def test_fewer_paise_than_people():
    assert split_equally(2, [AMAN, RIYA, KARAN]) == {AMAN: 1, RIYA: 1, KARAN: 0}


def test_every_small_equal_split_is_exact_and_fair():
    for people in range(1, 13):
        for amount in range(1, 301):
            shares = split_equally(amount, range(people)).values()
            assert sum(shares) == amount
            assert max(shares) - min(shares) <= 1


def test_equal_split_rejects_a_repeated_person():
    with pytest.raises(SplitError, match="listed twice"):
        split_equally(10000, [AMAN, RIYA, AMAN])


# --- Exact ---


def test_exact_split_keeps_the_typed_shares():
    shares = {AMAN: 12050, RIYA: 7950, KARAN: 0}
    assert split_exactly(20000, shares) == shares


def test_exact_split_returns_a_copy():
    typed = {AMAN: 100}
    split_exactly(100, typed)[AMAN] = 999
    assert typed == {AMAN: 100}


@pytest.mark.parametrize(
    ("riya", "shown_total"),
    [(9999, "₹199.99"), (10001, "₹200.01"), (5, "₹100.05")],
)
def test_exact_split_must_add_up_to_the_amount(riya, shown_total):
    with pytest.raises(SplitError) as error:
        split_exactly(20000, {AMAN: 10000, RIYA: riya})
    assert str(error.value) == f"The shares add up to {shown_total}, but the expense is ₹200.00"


# --- Percentage ---


def test_percent_split_that_divides_evenly():
    assert split_by_percent(20000, {AMAN: 5000, RIYA: 3000, KARAN: 2000}) == {
        AMAN: 10000,
        RIYA: 6000,
        KARAN: 4000,
    }


def test_leftover_paisa_goes_to_whoever_lost_the_most_to_rounding():
    # Of 101 paise, 25% is 25.25 and 75% is 75.75. Rounding down loses one paisa, and Riya lost
    # more of it (0.75), so she pays it even though Aman has the lower id.
    assert split_by_percent(101, {AMAN: 2500, RIYA: 7500}) == {AMAN: 25, RIYA: 76}


def test_percentages_can_have_two_decimals():
    assert split_by_percent(10000, {AMAN: 3334, RIYA: 3333, KARAN: 3333}) == {
        AMAN: 3334,
        RIYA: 3333,
        KARAN: 3333,
    }


@pytest.mark.parametrize(("karan", "shown_total"), [(3333, "99.99"), (3335, "100.01")])
def test_percentages_must_add_up_to_100(karan, shown_total):
    with pytest.raises(SplitError) as error:
        split_by_percent(10000, {AMAN: 3333, RIYA: 3333, KARAN: karan})
    assert str(error.value) == f"The percentages add up to {shown_total}%, not 100%"


def test_random_percent_splits_are_exact_and_within_one_paisa():
    rng = random.Random(2026)  # fixed seed: a failure can be repeated
    for _ in range(2000):
        amount = rng.randint(1, 10_000_000)
        # Cut 0..10000 at random places. The gaps are percentages that add up to 100%, and some
        # of them are zero.
        cuts = sorted(rng.choices(range(FULL_PERCENT + 1), k=rng.randint(0, 9)))
        edges = [0, *cuts, FULL_PERCENT]
        percents = {i: edges[i + 1] - edges[i] for i in range(len(edges) - 1)}

        shares = split_by_percent(amount, percents)

        assert sum(shares.values()) == amount
        for user_id, percent in percents.items():
            # |share - amount * percent / 10000| < 1, multiplied out so it stays in integers.
            assert abs(shares[user_id] * FULL_PERCENT - amount * percent) < FULL_PERCENT
            if percent == 0:
                assert shares[user_id] == 0


# --- Rules every split shares ---


@pytest.mark.parametrize("amount", [0, -500])
def test_amount_must_be_positive(amount):
    with pytest.raises(SplitError, match="more than zero"):
        split_equally(amount, [AMAN])
    with pytest.raises(SplitError, match="more than zero"):
        split_exactly(amount, {AMAN: amount})
    with pytest.raises(SplitError, match="more than zero"):
        split_by_percent(amount, {AMAN: FULL_PERCENT})


def test_someone_must_be_chosen():
    with pytest.raises(SplitError, match="at least one person"):
        split_equally(100, [])
    with pytest.raises(SplitError, match="at least one person"):
        split_exactly(100, {})
    with pytest.raises(SplitError, match="at least one person"):
        split_by_percent(100, {})


def test_negative_shares_are_rejected_even_if_the_total_is_right():
    with pytest.raises(SplitError, match="negative"):
        split_exactly(100, {AMAN: 150, RIYA: -50})
    with pytest.raises(SplitError, match="negative"):
        split_by_percent(100, {AMAN: 11000, RIYA: -1000})
