"""Balance maths: turn "who paid for whom" into "who owes whom".

Like the split engine, these are pure functions: no HTTP and no database, only whole paise.

Both start from the same small table, `paid_for`:

    {(payer_id, person_id): paise}    "payer has paid this much of person's share, in total"
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass

PaidFor = Mapping[tuple[int, int], int]


@dataclass(frozen=True)
class Debt:
    """One arrow from a person who owes to a person who is owed. A settle-up payment is one too."""

    from_user_id: int
    to_user_id: int
    amount_paise: int


def net_balances(member_ids: Iterable[int], paid_for: PaidFor) -> dict[int, int]:
    """One number per member. Positive: the group owes them. Negative: they owe the group.

    The balances always sum to zero, because each amount is added once and subtracted once.
    """
    balances = {member_id: 0 for member_id in member_ids}
    for (payer_id, person_id), paise in paid_for.items():
        balances[payer_id] += paise
        balances[person_id] -= paise  # the payer's own share lands here too, and cancels out
    return balances


def who_owes_whom(paid_for: PaidFor) -> list[Debt]:
    """At most one debt per pair of people, after cancelling what they owe each other."""
    debts = []
    for (payer_id, person_id), paise in paid_for.items():
        # For the payer's own share this looks up the same entry, so it cancels itself out.
        paid_back = paid_for.get((person_id, payer_id), 0)
        if paise > paid_back:
            debts.append(Debt(person_id, payer_id, paise - paid_back))
    return sorted(debts, key=lambda debt: (debt.from_user_id, debt.to_user_id))
