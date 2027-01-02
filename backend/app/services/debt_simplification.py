from collections.abc import Sequence
from dataclasses import dataclass
import heapq
import uuid


class DebtSimplificationError(ValueError):
    """Raised when input net balances violate zero-sum or uniqueness invariants."""


@dataclass(frozen=True, slots=True)
class SimplifiedTransfer:
    """Single directed settlement transfer minimizing total group payments."""

    payer_id: uuid.UUID
    payee_id: uuid.UUID
    amount_paise: int


def simplify_debts(
    balances: Sequence[tuple[uuid.UUID, int]],
) -> list[SimplifiedTransfer]:
    # Greedy max-heap matching (O(N log N), <= N - 1 transfers); balances must sum to 0.
    if not balances:
        return []

    seen_users: set[uuid.UUID] = set()
    total_balance = 0
    creditors: list[tuple[int, str, uuid.UUID]] = []
    debtors: list[tuple[int, str, uuid.UUID]] = []

    for user_id, balance in balances:
        if user_id in seen_users:
            raise DebtSimplificationError(f"Duplicate user_id in balances: {user_id}")
        if isinstance(balance, bool) or not isinstance(balance, int):
            raise DebtSimplificationError("All balances must be integer paise")
        seen_users.add(user_id)
        total_balance += balance

        if balance > 0:
            creditors.append((-balance, str(user_id), user_id))
        elif balance < 0:
            debtors.append((-abs(balance), str(user_id), user_id))

    if total_balance != 0:
        raise DebtSimplificationError(
            f"Net balances must sum to 0, got {total_balance}"
        )

    heapq.heapify(creditors)
    heapq.heapify(debtors)

    transfers: list[SimplifiedTransfer] = []
    while creditors and debtors:
        neg_credit, _, creditor_id = heapq.heappop(creditors)
        neg_debt, _, debtor_id = heapq.heappop(debtors)

        credit_amount = -neg_credit
        debt_amount = -neg_debt
        transfer_amount = min(credit_amount, debt_amount)

        transfers.append(
            SimplifiedTransfer(
                payer_id=debtor_id,
                payee_id=creditor_id,
                amount_paise=transfer_amount,
            )
        )

        if credit_amount > transfer_amount:
            remaining_credit = credit_amount - transfer_amount
            heapq.heappush(creditors, (-remaining_credit, str(creditor_id), creditor_id))
        if debt_amount > transfer_amount:
            remaining_debt = debt_amount - transfer_amount
            heapq.heappush(debtors, (-remaining_debt, str(debtor_id), debtor_id))

    return transfers
