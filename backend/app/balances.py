"""Balance maths: turn "who paid for whom" into "who owes whom".

Like the split engine, these are pure functions: no HTTP and no database, only whole paise.

Both start from the same small table, `paid_for`:

    {(payer_id, person_id): paise}    "payer has paid this much of person's share, in total"

A settlement fits in the same table. When Riya gives Aman ₹70, she has paid ₹70 for him.
"""

from collections import defaultdict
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
    """One number per person. Positive: the group owes them. Negative: they owe the group.

    People who have left still appear in paid_for, so they get a number too. It is always 0.

    The balances always sum to zero, because each amount is added once and subtracted once.
    """
    balances = {member_id: 0 for member_id in member_ids}
    for (payer_id, person_id), paise in paid_for.items():
        balances.setdefault(payer_id, 0)
        balances.setdefault(person_id, 0)
        balances[payer_id] += paise
        balances[person_id] -= paise  # the payer's own share lands here too, and cancels out
    return balances


def who_owes_whom(paid_for: PaidFor) -> list[Debt]:
    """At most one debt per pair of people, after cancelling what they owe each other."""
    owes: dict[int, dict[int, int]] = defaultdict(dict)  # owes[debtor][creditor] = paise
    for (payer_id, person_id), paise in paid_for.items():
        # For the payer's own share this looks up the same entry, so it cancels itself out.
        paid_back = paid_for.get((person_id, payer_id), 0)
        if paise > paid_back:
            owes[person_id][payer_id] = paise - paid_back
    _cancel_circles(owes)
    return [
        Debt(debtor_id, creditor_id, paise)
        for debtor_id, creditors in sorted(owes.items())
        for creditor_id, paise in sorted(creditors.items())
    ]


def _cancel_circles(owes: dict[int, dict[int, int]]) -> None:
    """If A owes B, B owes C and C owes A, take the smallest of the three off all of them.

    Nobody's net balance changes. Circles appear when people follow the Settle-Up plan: Karan pays
    Aman directly, skipping Riya in the middle. Without this step, all three would be at zero and
    still be told that they owe each other money.
    """
    finished: set[int] = set()  # people who can't be part of a circle any more
    for start in sorted(owes):
        path = [start]  # walk from debtor to creditor, remembering the way
        while path:
            creditors = sorted(owes.get(path[-1], {}))
            following = next((id_ for id_ in creditors if id_ not in finished), None)
            if following is None:  # a dead end: take one step back
                finished.add(path.pop())
            elif following not in path:
                path.append(following)
            else:  # back at someone we passed, so everyone since then is a circle
                circle = path[path.index(following) :]
                arrows = list(zip(circle, circle[1:] + circle[:1], strict=True))
                smallest = min(owes[debtor][creditor] for debtor, creditor in arrows)
                for debtor, creditor in arrows:
                    owes[debtor][creditor] -= smallest
                    if owes[debtor][creditor] == 0:
                        del owes[debtor][creditor]
                path = [start]  # that arrow is gone, so walk again
