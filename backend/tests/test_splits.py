import uuid

import pytest

from app.services.splits import (
    SplitValidationError,
    calculate_equal_splits,
    calculate_percentage_splits,
    validate_exact_splits,
)

U1 = uuid.UUID("00000000-0000-0000-0000-000000000001")
U2 = uuid.UUID("00000000-0000-0000-0000-000000000002")
U3 = uuid.UUID("00000000-0000-0000-0000-000000000003")
U4 = uuid.UUID("00000000-0000-0000-0000-000000000004")


def test_equal_split_divisible() -> None:
    shares = calculate_equal_splits(9000, [U3, U1, U2])
    assert [(s.user_id, s.amount_paise) for s in shares] == [
        (U1, 3000),
        (U2, 3000),
        (U3, 3000),
    ]
    assert all(s.percentage_bps is None for s in shares)
    assert sum(s.amount_paise for s in shares) == 9000


def test_equal_split_indivisible_remainder_is_deterministic() -> None:
    shares_a = calculate_equal_splits(10000, [U3, U1, U2])
    shares_b = calculate_equal_splits(10000, [U2, U3, U1])
    expected = [
        (U1, 3334),
        (U2, 3333),
        (U3, 3333),
    ]
    assert [(s.user_id, s.amount_paise) for s in shares_a] == expected
    assert [(s.user_id, s.amount_paise) for s in shares_b] == expected
    assert sum(s.amount_paise for s in shares_a) == 10000


def test_equal_split_amount_smaller_than_participants() -> None:
    shares = calculate_equal_splits(2, [U4, U2, U1, U3])
    assert [(s.user_id, s.amount_paise) for s in shares] == [
        (U1, 1),
        (U2, 1),
        (U3, 0),
        (U4, 0),
    ]


def test_equal_split_validation_errors() -> None:
    with pytest.raises(SplitValidationError):
        calculate_equal_splits(0, [U1, U2])
    with pytest.raises(SplitValidationError):
        calculate_equal_splits(-500, [U1, U2])
    with pytest.raises(SplitValidationError):
        calculate_equal_splits(True, [U1])  # type: ignore[arg-type]
    with pytest.raises(SplitValidationError):
        calculate_equal_splits(1000, [])
    with pytest.raises(SplitValidationError):
        calculate_equal_splits(1000, [U1, U1])


def test_exact_split_valid_including_zero_share() -> None:
    shares = validate_exact_splits(5000, [(U2, 3500), (U1, 1500), (U3, 0)])
    assert [(s.user_id, s.amount_paise) for s in shares] == [
        (U1, 1500),
        (U2, 3500),
        (U3, 0),
    ]
    assert sum(s.amount_paise for s in shares) == 5000


def test_exact_split_rejects_mismatch_negative_or_duplicates() -> None:
    with pytest.raises(SplitValidationError):
        validate_exact_splits(5000, [(U1, 2500), (U2, 2499)])
    with pytest.raises(SplitValidationError):
        validate_exact_splits(5000, [(U1, 5100), (U2, -100)])
    with pytest.raises(SplitValidationError):
        validate_exact_splits(5000, [(U1, 2500), (U1, 2500)])


def test_percentage_split_largest_remainder_method() -> None:
    # 10000 paise * (33.33%, 33.33%, 33.34%):
    # U1: 3333.0000 -> base 3333, rem 0
    # U2: 3333.0000 -> base 3333, rem 0
    # U3: 3334.0000 -> base 3334, rem 0
    exact_100 = calculate_percentage_splits(
        10000,
        [(U1, 3333), (U2, 3333), (U3, 3334)],
    )
    assert [(s.user_id, s.amount_paise, s.percentage_bps) for s in exact_100] == [
        (U1, 3333, 3333),
        (U2, 3333, 3333),
        (U3, 3334, 3334),
    ]

    # 101 paise * (33.33%, 33.33%, 33.34%):
    # U1: 101 * 3333 = 336633 -> base 33, rem 6633
    # U2: 101 * 3333 = 336633 -> base 33, rem 6633
    # U3: 101 * 3334 = 336734 -> base 33, rem 6734
    # Sum of bases = 99 -> leftover = 2 paise -> top 2 remainders: U3 (6734) and U1 (6633 < U2 tie, UUID asc)
    non_div = calculate_percentage_splits(
        101,
        [(U3, 3334), (U2, 3333), (U1, 3333)],
    )
    assert [(s.user_id, s.amount_paise) for s in non_div] == [
        (U1, 34),
        (U2, 33),
        (U3, 34),
    ]
    assert sum(s.amount_paise for s in non_div) == 101


def test_percentage_split_tie_breaking_and_validation() -> None:
    # 1 paisa split 50%/50% -> both have remainder 5000; U1 wins tiebreak by UUID asc
    shares = calculate_percentage_splits(1, [(U2, 5000), (U1, 5000)])
    assert [(s.user_id, s.amount_paise) for s in shares] == [(U1, 1), (U2, 0)]

    with pytest.raises(SplitValidationError):
        calculate_percentage_splits(1000, [(U1, 5000), (U2, 4999)])
    with pytest.raises(SplitValidationError):
        calculate_percentage_splits(1000, [(U1, 10100), (U2, -100)])
    with pytest.raises(SplitValidationError):
        calculate_percentage_splits(1000, [(U1, 5000), (U1, 5000)])
