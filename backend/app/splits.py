"""Split engine: turn one expense into each person's share.

Every function takes plain numbers and returns {user_id: share_paise}. Nothing here knows about
HTTP or the database. The promise all three keep: the shares add up to exactly the expense amount.

Percentages are whole numbers too, counted in basis points: 1% = 100, so 33.33% = 3333.
"""

from collections.abc import Mapping, Sequence

FULL_PERCENT = 10_000  # 100% in basis points


class SplitError(ValueError):
    """The split makes no sense. The message is written for the person filling in the form."""


def split_equally(amount_paise: int, user_ids: Sequence[int]) -> dict[int, int]:
    """Everyone pays the same, give or take one paisa."""
    if len(set(user_ids)) != len(user_ids):
        raise SplitError("The same person is listed twice")
    # An equal split is a weighted split where every weight is 1.
    weights = {user_id: 1 for user_id in user_ids}
    _check_input(amount_paise, weights)
    return _share_out(amount_paise, weights)


def split_exactly(amount_paise: int, shares: Mapping[int, int]) -> dict[int, int]:
    """Each share was typed in by hand, so there is nothing to round, only to check."""
    _check_input(amount_paise, shares)
    total = sum(shares.values())
    if total != amount_paise:
        raise SplitError(
            f"The shares add up to {_rupees(total)}, but the expense is {_rupees(amount_paise)}"
        )
    return dict(shares)


def split_by_percent(amount_paise: int, percents: Mapping[int, int]) -> dict[int, int]:
    """Each person pays a percentage, given in basis points (25% is 2500)."""
    _check_input(amount_paise, percents)
    total = sum(percents.values())
    if total != FULL_PERCENT:
        raise SplitError(f"The percentages add up to {_two_decimals(total)}%, not 100%")
    return _share_out(amount_paise, percents)


def _check_input(amount_paise: int, values: Mapping[int, int]) -> None:
    """The rules that all three kinds of split have in common."""
    if amount_paise <= 0:
        raise SplitError("The amount must be more than zero")
    if not values:
        raise SplitError("Choose at least one person to split between")
    if min(values.values()) < 0:
        raise SplitError("A share can't be negative")


def _share_out(amount_paise: int, weights: Mapping[int, int]) -> dict[int, int]:
    """Divide the amount in proportion to the weights, without losing a paisa.

    This is the "largest remainder" method. First round everyone down, which leaves a few paise
    over. Then give those out one each, starting with whoever lost the most to rounding.
    """
    total_weight = sum(weights.values())
    shares: dict[int, int] = {}
    remainders: dict[int, int] = {}
    for user_id, weight in weights.items():
        shares[user_id], remainders[user_id] = divmod(amount_paise * weight, total_weight)

    leftover = amount_paise - sum(shares.values())
    # Largest remainder first. Ties go to the lower user id, so the same expense always splits
    # the same way, whatever order the people were listed in.
    by_remainder = sorted(weights, key=lambda user_id: (-remainders[user_id], user_id))
    for user_id in by_remainder[:leftover]:
        shares[user_id] += 1
    return shares


def _two_decimals(hundredths: int) -> str:
    """12345 -> "123.45", using whole numbers only. Works for paise and for basis points."""
    return f"{hundredths // 100}.{hundredths % 100:02d}"


def _rupees(paise: int) -> str:
    return f"₹{_two_decimals(paise)}"
