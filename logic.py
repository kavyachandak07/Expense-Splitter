import heapq


def split_equal(total: int, user_ids: list[int], payer_id: int) -> dict[int, int]:
    if len(set(user_ids)) != len(user_ids):
        raise ValueError("Duplicate participants")
    if not user_ids:
        raise ValueError("No participants")
    base = total // len(user_ids)
    leftover = total % len(user_ids)
    shares = {uid: base for uid in user_ids}
    receiver = payer_id if payer_id in shares else user_ids[0]
    shares[receiver] += leftover
    return shares


def split_exact(total: int, amounts: dict[int, int]) -> dict[int, int]:
    if any(a < 0 for a in amounts.values()):
        raise ValueError("Amounts cannot be negative")
    if sum(amounts.values()) != total:
        raise ValueError("Amounts must add up to the total")
    return amounts


def split_percent(
    total: int, percents: dict[int, int], payer_id: int
) -> dict[int, int]:
    if any(p < 0 for p in percents.values()):
        raise ValueError("Percentages cannot be negative")
    if sum(percents.values()) != 100:
        raise ValueError("Percentages must add up to 100")
    shares = {uid: total * p // 100 for uid, p in percents.items()}
    leftover = total - sum(shares.values())
    receiver = payer_id if payer_id in shares else next(iter(percents))
    shares[receiver] += leftover
    return shares


def settle_up(net):
    h_debt = []
    h_credit = []
    for person, balance in net.items():
        if balance > 0:
            heapq.heappush(h_credit, (-balance, person))
        elif balance < 0:
            heapq.heappush(h_debt, (balance, person))
    payments = []
    while h_debt and h_credit:
        credit_amount, creditor = heapq.heappop(h_credit)
        debt_amount, debtor = heapq.heappop(h_debt)
        credit_amount = -credit_amount
        debt_amount = -debt_amount
        pay = min(debt_amount, credit_amount)
        payments.append((debtor, creditor, pay))
        if credit_amount - pay > 0:
            heapq.heappush(h_credit, (-(credit_amount - pay), creditor))
        if debt_amount - pay > 0:
            heapq.heappush(h_debt, (-(debt_amount - pay), debtor))
    return payments
