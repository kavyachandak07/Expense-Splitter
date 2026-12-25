from decimal import Decimal

def to_paise(text):
    return int(Decimal(text) * 100)

def split_paise(total, mode, values):
    if total <= 0 or not values:
        raise ValueError("Need an amount and at least one person")
    if mode == "equal":
        shares = {u: total // len(values) for u in values}
    elif mode == "exact":
        shares = {u: to_paise(v) for u, v in values.items()}
        if sum(shares.values()) != total or min(shares.values()) < 0:
            raise ValueError("Amounts must add up to the total")
    elif mode == "percent":
        pct = {u: Decimal(v) for u, v in values.items()}
        if sum(pct.values()) != 100 or min(pct.values()) < 0:
            raise ValueError("Percentages must add up to 100")
        shares = {u: int(total * p / 100) for u, p in pct.items()}
    else:
        raise ValueError("Unknown split type")
    leftover = total - sum(shares.values())
    for u in sorted(shares, key=shares.get, reverse=True)[:leftover]:
        shares[u] += 1
    return shares

def min_transfers(balances):
    best = None

    def solve(people, done):
        nonlocal best
        if best is not None and len(done) >= len(best):
            return
        if not people:
            best = done
            return
        (u, b), rest = people[0], people[1:]
        for i, (v, c) in enumerate(rest):
            if b * c < 0:
                left = [(v, b + c)] if b + c else []
                pay = (u, v, -b) if b < 0 else (v, u, b)
                solve(rest[:i] + left + rest[i + 1:], done + [pay])

    solve([(u, b) for u, b in balances.items() if b], [])
    return best or []