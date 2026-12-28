from typing import Literal

from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.balance import GroupDebtsResponse, SuggestedDebtResponse
from app.services import balance_service

# Maximum number of remaining non-zero participants (after peeling exact opposite
# pairs) solved with exact bitmask subset dynamic programming.
# Complexity: O(n * 2^n) time, O(2^n) memory.
# For n = 16: 65,536 states (~100 ms in Python, ~2 MB RAM).
# Groups exceeding this limit fall back safely to exact-pair + greedy matching.
EXACT_DP_MAX_PARTICIPANTS = 16

DebtAlgorithm = Literal["settled", "exact_dp", "greedy_fallback"]


def _settle_greedy(balances: dict[int, int]) -> list[tuple[int, int, int]]:
    """Settle a zero-sum balance map greedily (largest debtor -> largest creditor)."""
    creditors: dict[int, int] = {uid: bal for uid, bal in balances.items() if bal > 0}
    debtors: dict[int, int] = {uid: -bal for uid, bal in balances.items() if bal < 0}
    transfers: list[tuple[int, int, int]] = []

    while creditors and debtors:
        c_uid = min(creditors.keys(), key=lambda uid: (-creditors[uid], uid))
        d_uid = min(debtors.keys(), key=lambda uid: (-debtors[uid], uid))
        payment = min(creditors[c_uid], debtors[d_uid])
        if payment <= 0 or d_uid == c_uid:
            raise ValueError("Invalid transfer generated during debt simplification.")
        transfers.append((d_uid, c_uid, payment))
        creditors[c_uid] -= payment
        debtors[d_uid] -= payment
        if creditors[c_uid] == 0:
            del creditors[c_uid]
        if debtors[d_uid] == 0:
            del debtors[d_uid]

    return transfers


def _peel_exact_pairs(
    creditors: dict[int, int],
    debtors: dict[int, int],
) -> list[tuple[int, int, int]]:
    """Match exact offsetting pairs (b_i = +x, b_j = -x) before DP or greedy.

    Proven optimal: pairing two equal-and-opposite balances yields a 2-node
    zero-sum component and can never increase the minimum transaction count.
    """
    matched: list[tuple[int, int, int]] = []
    while True:
        debtor_by_amount: dict[int, list[int]] = {}
        for d_uid, d_amt in debtors.items():
            debtor_by_amount.setdefault(d_amt, []).append(d_uid)

        candidates: list[tuple[int, int, int]] = []
        for c_uid, c_amt in creditors.items():
            if c_amt in debtor_by_amount:
                for d_uid in debtor_by_amount[c_amt]:
                    if d_uid != c_uid:
                        candidates.append((c_amt, d_uid, c_uid))

        if not candidates:
            break

        candidates.sort(key=lambda item: (-item[0], item[1], item[2]))
        amount, d_uid, c_uid = candidates[0]
        matched.append((d_uid, c_uid, amount))
        del debtors[d_uid]
        del creditors[c_uid]

    return matched


def _solve_exact_subset_dp(balances: dict[int, int]) -> list[tuple[int, int, int]]:
    """Partition non-zero balances into the maximum number of zero-sum subsets.

    By graph theory, any zero-sum subset S can be settled in |S| - 1 transfers,
    so maximising the count K of disjoint zero-sum subsets guarantees the exact
    global minimum of n - K transactions.

    Uses O(n * 2^n) bitmask DP with exact integer sums and reconstructs every
    disjoint subset deterministically.
    """
    user_ids = sorted(balances.keys())
    values = [balances[uid] for uid in user_ids]
    n = len(user_ids)
    total_masks = 1 << n

    subset_sum = [0] * total_masks
    dp = [0] * total_masks
    last_zero_mask = [0] * total_masks
    prev_zero_for = [0] * total_masks

    for mask in range(1, total_masks):
        lsb = mask & -mask
        lsb_idx = lsb.bit_length() - 1
        subset_sum[mask] = subset_sum[mask ^ lsb] + values[lsb_idx]

        best_count = -1
        best_prev_zero = 0
        rem = mask
        while rem:
            bit = rem & -rem
            rem ^= bit
            prev = mask ^ bit
            if dp[prev] > best_count:
                best_count = dp[prev]
                best_prev_zero = last_zero_mask[prev]

        if subset_sum[mask] == 0:
            dp[mask] = best_count + 1
            prev_zero_for[mask] = best_prev_zero
            last_zero_mask[mask] = mask
        else:
            dp[mask] = best_count
            prev_zero_for[mask] = best_prev_zero
            last_zero_mask[mask] = best_prev_zero

    # Reconstruct disjoint zero-sum subsets partitioning full_mask.
    transfers: list[tuple[int, int, int]] = []
    cur = total_masks - 1
    while cur:
        prev_zero = prev_zero_for[cur]
        subset_mask = cur ^ prev_zero
        subset_balances: dict[int, int] = {}
        rem = subset_mask
        while rem:
            bit = rem & -rem
            rem ^= bit
            idx = bit.bit_length() - 1
            subset_balances[user_ids[idx]] = values[idx]
        transfers.extend(_settle_greedy(subset_balances))
        cur = prev_zero

    expected_count = n - dp[total_masks - 1]
    if len(transfers) != expected_count:
        raise ValueError(
            f"Exact DP transfer count mismatch: expected {expected_count}, got {len(transfers)}."
        )

    return transfers


def _verify_settlement_result(
    original_balances: dict[int, int],
    transfers: list[tuple[int, int, int]],
) -> None:
    """Assert that transfers cancel every balance exactly with no invalid edges."""
    deltas = {uid: 0 for uid in original_balances}
    for from_uid, to_uid, amount in transfers:
        if from_uid == to_uid:
            raise ValueError("Self-payment generated during debt simplification.")
        if amount <= 0:
            raise ValueError("Non-positive payment generated during debt simplification.")
        deltas[from_uid] += amount
        deltas[to_uid] -= amount

    for uid, orig in original_balances.items():
        if orig + deltas[uid] != 0:
            raise ValueError(
                f"Simplified transfers do not settle user {uid} (residual {orig + deltas[uid]} paise)."
            )


def simplify_balances_with_metadata(
    net_balances: dict[int, int],
) -> tuple[list[tuple[int, int, int]], DebtAlgorithm, bool]:
    """Simplify balances and return ``(transfers, algorithm, exact_optimal)``.

    For up to ``EXACT_DP_MAX_PARTICIPANTS`` remaining non-zero participants
    (after exact opposite-pair elimination), guarantees the global minimum
    transaction count via bitmask subset DP. Larger groups fall back safely to
    exact-pair + greedy matching.
    """
    if not net_balances:
        return [], "settled", True

    total_sum = sum(net_balances.values())
    if total_sum != 0:
        raise ValueError(
            f"Net balances must sum to zero before debt simplification (got {total_sum} paise)."
        )

    creditors: dict[int, int] = {
        uid: bal for uid, bal in net_balances.items() if bal > 0
    }
    debtors: dict[int, int] = {
        uid: -bal for uid, bal in net_balances.items() if bal < 0
    }

    if not creditors and not debtors:
        return [], "settled", True

    # Proven-optimal preprocessing: peel exact opposite pairs (+x, -x).
    transfers = _peel_exact_pairs(creditors, debtors)

    remaining: dict[int, int] = {}
    for uid, amt in creditors.items():
        remaining[uid] = amt
    for uid, amt in debtors.items():
        remaining[uid] = -amt

    if not remaining:
        algorithm: DebtAlgorithm = "exact_dp"
        exact_optimal = True
    elif len(remaining) <= EXACT_DP_MAX_PARTICIPANTS:
        transfers.extend(_solve_exact_subset_dp(remaining))
        algorithm = "exact_dp"
        exact_optimal = True
    else:
        transfers.extend(_settle_greedy(remaining))
        algorithm = "greedy_fallback"
        exact_optimal = False

    transfers.sort(key=lambda item: (-item[2], item[0], item[1]))
    _verify_settlement_result(net_balances, transfers)
    return transfers, algorithm, exact_optimal


def simplify_balances(net_balances: dict[int, int]) -> list[tuple[int, int, int]]:
    """Compute simplified unpaid transfer suggestions from integer-paise net balances.

    Returns a deterministically ordered list of ``(from_user_id, to_user_id, amount_paise)``.
    Guarantees the minimum number of transactions when at most
    ``EXACT_DP_MAX_PARTICIPANTS`` non-zero participants remain after exact-pair peeling.
    """
    transfers, _, _ = simplify_balances_with_metadata(net_balances)
    return transfers


def get_group_simplified_debts(
    db: Session,
    current_user: User,
    group_id: int,
) -> GroupDebtsResponse:
    """Return simplified debt suggestions derived from a group's final balances."""
    balances = balance_service.get_group_balances(db, current_user, group_id)
    members_by_id = {m.user_id: m for m in balances.members}
    net_map = {m.user_id: m.net_balance for m in balances.members}

    raw_transfers, algorithm, exact_optimal = simplify_balances_with_metadata(net_map)
    suggestions = [
        SuggestedDebtResponse(
            from_user_id=from_id,
            from_user_name=members_by_id[from_id].name,
            from_user_email=members_by_id[from_id].email,
            to_user_id=to_id,
            to_user_name=members_by_id[to_id].name,
            to_user_email=members_by_id[to_id].email,
            amount=amount,
        )
        for from_id, to_id, amount in raw_transfers
    ]

    total_outstanding = sum(s.amount for s in suggestions)

    return GroupDebtsResponse(
        group_id=balances.group_id,
        group_name=balances.group_name,
        is_settled=len(suggestions) == 0,
        transaction_count=len(suggestions),
        total_outstanding_amount=total_outstanding,
        algorithm=algorithm,
        exact_optimal=exact_optimal,
        suggestions=suggestions,
    )
