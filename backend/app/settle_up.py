"""Settle-Up plan: turn everybody's net balance into a short list of payments.

A pure function, like the split engine and the balances: plain numbers in, plain numbers out.
"""

import heapq
from collections.abc import Mapping

from app.balances import Debt


def settle_up(balances: Mapping[int, int]) -> list[Debt]:
    """Payments that bring every balance to exactly zero: at most n - 1 of them for n people.

    The greedy idea: whoever owes the most pays whoever is owed the most, as much as they can.
    That brings at least one of the two to zero. Repeat until nobody is left.
    """
    if sum(balances.values()) != 0:
        raise ValueError("Balances must add up to zero")

    # A heap hands out its smallest item first. With the amounts stored as negative numbers, the
    # smallest item is the largest amount. Equal amounts go by user id, so that the same balances
    # always give the same plan.
    debtors = [(net, user_id) for user_id, net in balances.items() if net < 0]
    creditors = [(-net, user_id) for user_id, net in balances.items() if net > 0]
    heapq.heapify(debtors)
    heapq.heapify(creditors)

    payments = []
    while debtors:  # the total is zero, so the creditors run out at the same moment
        debt, debtor_id = heapq.heappop(debtors)
        credit, creditor_id = heapq.heappop(creditors)
        paid = min(-debt, -credit)
        payments.append(Debt(debtor_id, creditor_id, paid))
        # Whoever is not at zero yet goes back in, with what is left.
        if debt + paid < 0:
            heapq.heappush(debtors, (debt + paid, debtor_id))
        if credit + paid < 0:
            heapq.heappush(creditors, (credit + paid, creditor_id))
    return payments
