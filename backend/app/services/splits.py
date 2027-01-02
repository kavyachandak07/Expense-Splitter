from decimal import Decimal, InvalidOperation
from typing import Any

VALID_SPLIT_TYPES = ("equal", "exact", "percentage")
MAX_EXPENSE_PAISE = 100_000_000


def _get_attr(item: Any, key: str) -> Any:
    if isinstance(item, dict):
        return item.get(key)
    return getattr(item, key, None)


def _is_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _parse_percentage(raw_value: Any) -> Decimal:
    if raw_value is None or isinstance(raw_value, (bool, float)):
        raise ValueError("Percentage must be a Decimal, integer, or numeric string")
    try:
        pct = raw_value if isinstance(raw_value, Decimal) else Decimal(str(raw_value))
    except InvalidOperation as exc:
        raise ValueError("Invalid percentage value") from exc

    if not pct.is_finite():
        raise ValueError("Percentage must be a finite number")
    if pct < 0 or pct > Decimal("100"):
        raise ValueError("Percentages must be between 0 and 100")

    # Normalize trailing zeros (e.g. 25.000 -> 25) before checking decimal precision.
    exp = pct.normalize().as_tuple().exponent
    if isinstance(exp, int) and exp < -2:
        raise ValueError("Percentages support at most 2 decimal places")
    return pct


def compute_splits(
    amount_paise: int,
    split_type: str,
    participants: list[Any],
) -> list[tuple[int, int]]:
    """Compute deterministic (user_id, share_paise) pairs without floating-point math."""
    if not _is_int(amount_paise) or amount_paise <= 0:
        raise ValueError("amount_paise must be a positive integer")
    if amount_paise > MAX_EXPENSE_PAISE:
        raise ValueError("Amount cannot exceed Rs 10,00,000.00")
    if split_type not in VALID_SPLIT_TYPES:
        raise ValueError("split_type must be 'equal', 'exact', or 'percentage'")
    if not participants:
        raise ValueError("At least one participant is required")

    seen_users: set[int] = set()
    normalized: list[tuple[int, Any]] = []
    for item in participants:
        user_id = _get_attr(item, "user_id")
        if not _is_int(user_id) or user_id <= 0:
            raise ValueError("Each participant must have a valid positive user_id")
        if user_id in seen_users:
            raise ValueError("Duplicate participant user_id")
        seen_users.add(user_id)
        normalized.append((user_id, item))

    if split_type == "equal":
        sorted_ids = sorted(user_id for user_id, _ in normalized)
        base, remainder = divmod(amount_paise, len(sorted_ids))
        # Give leftover paise (+1 each) to the lowest user_ids so the result is
        # deterministic regardless of participant input order.
        result = [
            (user_id, base + (1 if idx < remainder else 0))
            for idx, user_id in enumerate(sorted_ids)
            if base + (1 if idx < remainder else 0) > 0
        ]

    elif split_type == "exact":
        shares: dict[int, int] = {}
        for user_id, item in normalized:
            share = _get_attr(item, "amount_paise")
            if not _is_int(share):
                raise ValueError("Exact split requires integer amount_paise per participant")
            if share < 0:
                raise ValueError("Exact split amounts cannot be negative")
            shares[user_id] = share

        total_shares = sum(shares.values())
        if total_shares != amount_paise:
            raise ValueError(
                f"Split amounts ({total_shares} paise) do not equal total ({amount_paise} paise)"
            )
        result = [
            (user_id, shares[user_id])
            for user_id in sorted(shares)
            if shares[user_id] > 0
        ]

    else:  # split_type == "percentage"
        entries: list[tuple[int, Decimal]] = [
            (user_id, _parse_percentage(_get_attr(item, "percentage")))
            for user_id, item in normalized
        ]
        pct_sum = sum((pct for _, pct in entries), Decimal("0"))
        if pct_sum != Decimal("100"):
            raise ValueError(f"Percentages ({pct_sum}%) must sum to 100%")

        # Largest Remainder Method (Hamilton): floor each exact share, then award
        # remaining paise one-by-one to the largest fractional remainders.
        allocations: list[list[Any]] = []
        total_floored = 0
        for user_id, pct in entries:
            exact_share = (Decimal(amount_paise) * pct) / Decimal("100")
            floored = int(exact_share)
            remainder_frac = exact_share - Decimal(floored)
            total_floored += floored
            allocations.append([user_id, floored, remainder_frac])

        leftover = amount_paise - total_floored
        allocations.sort(key=lambda row: (-row[2], row[0]))
        for idx in range(leftover):
            allocations[idx][1] += 1

        result = sorted(
            ((row[0], row[1]) for row in allocations if row[1] > 0),
            key=lambda pair: pair[0],
        )

    assert sum(share for _, share in result) == amount_paise
    return result
