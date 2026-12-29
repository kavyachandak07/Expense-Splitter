"""Money rules: splitting, balances and settle-up.

All amounts are whole paise (integers). Rs 100 = 10000 paise.
Nothing here touches the database or the web server, so it is easy to test.
Members are identified by a number (their user id).
"""

# Percentages are stored in hundredths of a percent: 100% = 10000.
FULL_PERCENT = 10000

# Above this many unsettled people, finding the true minimum gets slow.
EXACT_LIMIT = 12


def split_equal(total: int, members: list[int]) -> dict[int, int]:
    """Share total equally. Leftover paise go one each to the first members."""
    _check_total(total)
    if not members or len(set(members)) != len(members):
        raise ValueError("Choose at least one member, each only once")
    share, leftover = divmod(total, len(members))
    return {m: share + (1 if i < leftover else 0) for i, m in enumerate(members)}


def split_exact(total: int, amounts: dict[int, int]) -> dict[int, int]:
    """Each member owes the amount typed in; the amounts must add up to total."""
    _check_total(total)
    if not amounts or any(a < 0 for a in amounts.values()):
        raise ValueError("Amounts cannot be empty or negative")
    if sum(amounts.values()) != total:
        raise ValueError("Amounts must add up to the total")
    return dict(amounts)


def split_percent(total: int, percents: dict[int, int]) -> dict[int, int]:
    """Share total by percentage (in hundredths of a percent)."""
    _check_total(total)
    if not percents or any(p < 0 for p in percents.values()):
        raise ValueError("Percentages cannot be empty or negative")
    if sum(percents.values()) != FULL_PERCENT:
        raise ValueError("Percentages must add up to 100")
    shares = {m: total * p // FULL_PERCENT for m, p in percents.items()}
    # Rounding down loses a few paise. Give them to whoever lost the most.
    leftover = total - sum(shares.values())
    by_loss = sorted(percents, key=lambda m: total * percents[m] % FULL_PERCENT, reverse=True)
    for m in by_loss[:leftover]:
        shares[m] += 1
    return shares


def balances(members, expenses, settlements) -> dict[int, int]:
    """Net position of each member. Positive: is owed money. Negative: owes.

    expenses:    list of (payer, {member: share})
    settlements: list of (from_member, to_member, amount)
    """
    net = {m: 0 for m in members}
    for payer, shares in expenses:
        net[payer] += sum(shares.values())
        for member, share in shares.items():
            net[member] -= share
    for sender, receiver, amount in settlements:
        net[sender] += amount
        net[receiver] -= amount
    return net


def greedy_transfers(net: dict[int, int]) -> list[tuple[int, int, int]]:
    """Repeatedly let the biggest debtor pay the biggest creditor."""
    left = {m: b for m, b in net.items() if b != 0}
    transfers = []
    while left:
        debtor = min(left, key=left.get)
        creditor = max(left, key=left.get)
        amount = min(-left[debtor], left[creditor])
        transfers.append((debtor, creditor, amount))
        left[debtor] += amount
        left[creditor] -= amount
        left = {m: b for m, b in left.items() if b != 0}
    return transfers


def settle_up(net: dict[int, int]) -> list[tuple[int, int, int]]:
    """Return payments as (from, to, amount) that bring every balance to zero.

    A set of people whose balances add to zero can settle among themselves
    with one payment fewer than its size. So the more such sets we can make,
    the fewer payments are needed.
    """
    if sum(net.values()) != 0:
        raise ValueError("Balances must add up to zero")
    people = [m for m, b in net.items() if b != 0]
    if len(people) > EXACT_LIMIT:
        return greedy_transfers(net)

    transfers = []
    for group in _zero_sum_groups(people, net):
        transfers += greedy_transfers({m: net[m] for m in group})
    return transfers


def _zero_sum_groups(people, net):
    """Split people into as many zero-sum groups as possible.

    Each subset of people is written as a bit mask (bit i = person i).
    """
    size = 1 << len(people)
    total = [0] * size  # sum of balances in each subset
    best = [0] * size   # most zero-sum groups that fit inside each subset
    for mask in range(1, size):
        low = mask & -mask
        total[mask] = total[mask ^ low] + net[people[low.bit_length() - 1]]
        best[mask] = max(best[mask ^ (1 << i)] for i in range(len(people)) if mask >> i & 1)
        if total[mask] == 0:
            best[mask] += 1

    # Walk back from "everyone", cutting a group at each zero-sum point.
    groups, mask, current = [], size - 1, []
    while mask:
        wanted = best[mask] - (total[mask] == 0)
        for i in range(len(people)):
            if mask >> i & 1 and best[mask ^ (1 << i)] == wanted:
                break
        current.append(people[i])
        mask ^= 1 << i
        if total[mask] == 0:
            groups.append(current)
            current = []
    return groups


def _check_total(total: int) -> None:
    if total <= 0:
        raise ValueError("Total must be more than zero")
