"""Works out each person's share of an expense.

Rupees are turned into whole paise before any maths, so there are no rounding
errors and the shares always add up to exactly the total.
"""

from decimal import Decimal


def to_paise(rupees: Decimal) -> int:
    return int(rupees * 100)


def to_rupees(paise: int) -> Decimal:
    return (Decimal(paise) / 100).quantize(Decimal("0.01"))


def split_expense(total: int, split_type: str, values: dict[int, Decimal | None]) -> dict[int, int]:
    """Return {user_id: paise owed}. Raises ValueError with a message for the user.

    `values` holds one entry per person sharing the expense:
      equal       the value is ignored
      exact       the value is rupees
      percentage  the value is a percentage
    """
    if not values:
        raise ValueError("Choose at least one person to share this expense")

    if split_type == "equal":
        return _by_weight(total, {user: 1 for user in values})

    if any(v is None or v < 0 for v in values.values()):
        raise ValueError("Enter a value of 0 or more for everyone sharing this expense")

    if split_type == "exact":
        shares = {user: to_paise(v) for user, v in values.items()}
        if sum(shares.values()) != total:
            raise ValueError(
                f"The amounts add up to ₹{to_rupees(sum(shares.values()))}, but the total is ₹{to_rupees(total)}"
            )
        return shares

    if split_type == "percentage":
        if sum(values.values()) != 100:
            raise ValueError(f"The percentages add up to {sum(values.values())}%, not 100%")
        return _by_weight(total, {user: int(v * 100) for user, v in values.items()})

    raise ValueError("Unknown split type")


def _by_weight(total: int, weights: dict[int, int]) -> dict[int, int]:
    """Split by weight. Leftover paise go to whoever lost the most to rounding down."""
    weight_sum = sum(weights.values())
    shares = {user: total * w // weight_sum for user, w in weights.items()}
    leftover = total - sum(shares.values())
    by_loss = sorted(weights, key=lambda user: (-(total * weights[user] % weight_sum), user))
    for user in by_loss[:leftover]:
        shares[user] += 1
    return shares
