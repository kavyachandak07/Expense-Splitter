
"""Balances and the greedy Settle-Up algorithm.
All money is integer paise.
"""

import heapq


def settle_up(net):
    """Return payments as (from_user, to_user, paise).

    Positive balance means money is owed to the user.
    Negative balance means the user owes money.
    """
    creditors = [
        (-balance, user_id)
        for user_id, balance in net.items()
        if balance > 0
    ]
    debtors = [
        (balance, user_id)
        for user_id, balance in net.items()
        if balance < 0
    ]

    heapq.heapify(creditors)
    heapq.heapify(debtors)

    plan = []

    while creditors and debtors:
        credit_amount, creditor = heapq.heappop(creditors)
        debt_amount, debtor = heapq.heappop(debtors)

        credit_amount = -credit_amount
        debt_amount = -debt_amount

        payment = min(credit_amount, debt_amount)
        plan.append((debtor, creditor, payment))

        if credit_amount > payment:
            heapq.heappush(
                creditors,
                (-(credit_amount - payment), creditor),
            )

        if debt_amount > payment:
            heapq.heappush(
                debtors,
                (-(debt_amount - payment), debtor),
            )

    return plan


def net_balances(member_ids, expenses, splits, settlements):
    """Calculate net balances for group members.

    expenses: [(paid_by, amount_paise)]
    splits: [(user_id, share_paise)]
    settlements: [(from_user, to_user, amount_paise)]
    """
    net = {member_id: 0 for member_id in member_ids}

    for paid_by, amount in expenses:
        net[paid_by] = net.get(paid_by, 0) + amount

    for user_id, share in splits:
        net[user_id] = net.get(user_id, 0) - share

    for from_user, to_user, amount in settlements:
        net[from_user] = net.get(from_user, 0) + amount
        net[to_user] = net.get(to_user, 0) - amount

    return net
