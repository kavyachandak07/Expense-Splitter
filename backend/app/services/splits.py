from collections.abc import Sequence
from dataclasses import dataclass
import uuid


class SplitValidationError(ValueError):
    """Raised when expense split inputs violate financial invariants."""


@dataclass(frozen=True, slots=True)
class SplitShare:
    """Computed integer-paise share for a single participant."""

    user_id: uuid.UUID
    amount_paise: int
    percentage_bps: int | None = None


def _require_positive_int(value: int, field_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value <= 0:
        raise SplitValidationError(f"{field_name} must be a positive integer")
    return value


def _require_non_negative_int(value: int, field_name: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 0:
        raise SplitValidationError(f"{field_name} must be a non-negative integer")
    return value


def _ensure_unique_participants(user_ids: Sequence[uuid.UUID]) -> None:
    if not user_ids:
        raise SplitValidationError("At least one participant is required")
    if len(set(user_ids)) != len(user_ids):
        raise SplitValidationError("Duplicate participants are not allowed")


def calculate_equal_splits(
    amount_paise: int,
    participant_ids: Sequence[uuid.UUID],
) -> list[SplitShare]:
    # Sort by UUID so extra remainder paise are always assigned deterministically.
    total = _require_positive_int(amount_paise, "amount_paise")
    _ensure_unique_participants(participant_ids)

    sorted_ids = sorted(participant_ids, key=str)
    count = len(sorted_ids)
    base, remainder = divmod(total, count)

    shares = [
        SplitShare(
            user_id=uid,
            amount_paise=base + (1 if idx < remainder else 0),
            percentage_bps=None,
        )
        for idx, uid in enumerate(sorted_ids)
    ]
    return shares


def validate_exact_splits(
    amount_paise: int,
    exact_shares: Sequence[tuple[uuid.UUID, int]],
) -> list[SplitShare]:
    total = _require_positive_int(amount_paise, "amount_paise")
    user_ids = [uid for uid, _ in exact_shares]
    _ensure_unique_participants(user_ids)

    validated: list[SplitShare] = []
    running_sum = 0
    for uid, share_paise in sorted(exact_shares, key=lambda item: str(item[0])):
        share = _require_non_negative_int(share_paise, "split amount_paise")
        running_sum += share
        validated.append(SplitShare(user_id=uid, amount_paise=share, percentage_bps=None))

    if running_sum != total:
        raise SplitValidationError(
            f"Exact splits sum ({running_sum}) must equal expense amount ({total})"
        )
    return validated


def calculate_percentage_splits(
    amount_paise: int,
    percentage_shares_bps: Sequence[tuple[uuid.UUID, int]],
) -> list[SplitShare]:
    # Basis points (10000 = 100.00%) with Largest Remainder Method for leftover paise.
    total = _require_positive_int(amount_paise, "amount_paise")
    user_ids = [uid for uid, _ in percentage_shares_bps]
    _ensure_unique_participants(user_ids)

    total_bps = 0
    preliminary: list[tuple[uuid.UUID, int, int, int]] = []
    for uid, raw_bps in percentage_shares_bps:
        bps = _require_non_negative_int(raw_bps, "percentage_bps")
        total_bps += bps
        numerator = total * bps
        base_paise, remainder = divmod(numerator, 10_000)
        preliminary.append((uid, bps, base_paise, remainder))

    if total_bps != 10_000:
        raise SplitValidationError(
            f"Percentage splits must sum to 10000 basis points (100.00%), got {total_bps}"
        )

    allocated_base = sum(item[2] for item in preliminary)
    leftover_paise = total - allocated_base

    # Sort by largest fractional remainder descending, then UUID string ascending for determinism.
    ranked = sorted(preliminary, key=lambda item: (-item[3], str(item[0])))
    bonus_recipient_ids = {item[0] for item in ranked[:leftover_paise]}

    shares = [
        SplitShare(
            user_id=uid,
            amount_paise=base_paise + (1 if uid in bonus_recipient_ids else 0),
            percentage_bps=bps,
        )
        for uid, bps, base_paise, _ in sorted(preliminary, key=lambda item: str(item[0]))
    ]
    return shares
