
"""Split calculations. All money is integer paise (100 paise = 1 rupee)."""


class SplitError(ValueError):
    """Raised when a split calculation is invalid."""


def equal_split(amount, participants):
    people = sorted(set(participants))

    if not people:
        raise SplitError("Pick at least one person to split with")

    if amount <= 0:
        raise SplitError("Amount must be greater than zero")

    n = len(people)
    base, extra = divmod(amount, n)

    shares = {}
    for i, uid in enumerate(people):
        shares[uid] = base + (1 if i < extra else 0)

    return shares


def exact_split(amount, values):
    """Values maps user IDs to exact shares in paise."""
    if amount <= 0:
        raise SplitError("Amount must be greater than zero")

    if not values:
        raise SplitError("Enter an amount for at least one person")

    if any(v < 0 for v in values.values()):
        raise SplitError("Amounts cannot be negative")

    if sum(values.values()) != amount:
        raise SplitError("Exact amounts must add up to the total")

    return dict(values)


def percent_split(amount, values):
    """Values maps user IDs to basis points; 10000 basis points = 100%."""
    if amount <= 0:
        raise SplitError("Amount must be greater than zero")

    if not values:
        raise SplitError("Enter a percentage for at least one person")

    if any(v < 0 for v in values.values()):
        raise SplitError("Percentages cannot be negative")

    if sum(values.values()) != 10000:
        raise SplitError("Percentages must add up to 100%")

    shares = {}
    remainders = []

    for uid, bp in values.items():
        quotient, remainder = divmod(amount * bp, 10000)
        shares[uid] = quotient
        remainders.append((-remainder, uid))

    leftover = amount - sum(shares.values())

    for _, uid in sorted(remainders)[:leftover]:
        shares[uid] += 1

    return shares


def compute_shares(split_type, amount, participants, values):
    if amount <= 0:
        raise SplitError("Amount must be greater than zero")

    if split_type == "equal":
        return equal_split(amount, participants)

    if split_type == "exact":
        return exact_split(amount, values or {})

    if split_type == "percent":
        return percent_split(amount, values or {})

    raise SplitError("Unknown split type")
