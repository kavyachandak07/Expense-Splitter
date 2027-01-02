import heapq


def _require_int(value: object, name: str) -> int:
    # In Python, bool is a subclass of int (isinstance(True, int) is True).
    if isinstance(value, bool) or not isinstance(value, int):
        raise ValueError(f"{name} must be an integer")
    return value


def _validate_user_id(user_id: object) -> int:
    uid = _require_int(user_id, "user_id")
    if uid <= 0:
        raise ValueError("user_id must be greater than 0")
    return uid


def compute_settle_up_plan(net_balances: dict[int, int]) -> list[dict[str, int]]:
    """Return a greedy settlement plan pairing largest debtor with largest creditor.

    Positive balance = creditor (gets money back).
    Negative balance = debtor (owes money).
    Ties break deterministically by smaller user_id.
    Produces at most (k - 1) transfers for k members with non-zero balances.
    """
    if not net_balances:
        return []

    cleaned: dict[int, int] = {}
    for uid, balance in net_balances.items():
        clean_uid = _validate_user_id(uid)
        clean_balance = _require_int(balance, f"balance for user {clean_uid}")
        cleaned[clean_uid] = clean_balance

    net_sum = sum(cleaned.values())
    if net_sum != 0:
        raise ValueError(
            f"net balances must sum to 0 paise, got {net_sum} paise"
        )

    # Min-heaps storing (-magnitude, user_id) so largest magnitude pops first.
    debtors: list[tuple[int, int]] = []
    creditors: list[tuple[int, int]] = []
    for uid, balance in cleaned.items():
        if balance < 0:
            heapq.heappush(debtors, (balance, uid))
        elif balance > 0:
            heapq.heappush(creditors, (-balance, uid))

    transfers: list[dict[str, int]] = []
    while debtors and creditors:
        neg_debt, debtor_id = heapq.heappop(debtors)
        neg_credit, creditor_id = heapq.heappop(creditors)
        debt = -neg_debt
        credit = -neg_credit

        payment = min(debt, credit)
        transfers.append(
            {
                "from_user_id": debtor_id,
                "to_user_id": creditor_id,
                "amount_paise": payment,
            }
        )

        rem_debt = debt - payment
        rem_credit = credit - payment
        if rem_debt > 0:
            heapq.heappush(debtors, (-rem_debt, debtor_id))
        if rem_credit > 0:
            heapq.heappush(creditors, (-rem_credit, creditor_id))

    return transfers
