"""Debt simplification."""

import heapq


def simplify_debts(net: dict[int, int]) -> list[tuple[int, int, int]]:
    """Turn net balances into a short list of payments: (from_user, to_user, paise).

    net > 0 means the person should get money back, net < 0 means they owe money.

    Greedy algorithm: whoever owes the most pays whoever is owed the most, then
    repeat. Every payment clears at least one person, so n people never need more
    than n - 1 payments. With heaps this takes O(n log n) time.
    """
    if sum(net.values()) != 0:
        raise ValueError("Balances must add up to zero")

    # heapq keeps the smallest item first, so amounts are stored as negatives
    creditors = [(-amount, user) for user, amount in net.items() if amount > 0]
    debtors = [(amount, user) for user, amount in net.items() if amount < 0]
    heapq.heapify(creditors)
    heapq.heapify(debtors)

    payments = []
    while debtors:
        owes, debtor = heapq.heappop(debtors)
        owed, creditor = heapq.heappop(creditors)
        owes, owed = -owes, -owed
        amount = min(owes, owed)
        payments.append((debtor, creditor, amount))
        if owes > amount:
            heapq.heappush(debtors, (-(owes - amount), debtor))
        if owed > amount:
            heapq.heappush(creditors, (-(owed - amount), creditor))
    return payments
