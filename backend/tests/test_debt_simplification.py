import uuid

import pytest

from app.services.debt_simplification import (
    DebtSimplificationError,
    SimplifiedTransfer,
    simplify_debts,
)

U1 = uuid.UUID("00000000-0000-0000-0000-000000000001")
U2 = uuid.UUID("00000000-0000-0000-0000-000000000002")
U3 = uuid.UUID("00000000-0000-0000-0000-000000000003")
U4 = uuid.UUID("00000000-0000-0000-0000-000000000004")
U5 = uuid.UUID("00000000-0000-0000-0000-000000000005")
U6 = uuid.UUID("00000000-0000-0000-0000-000000000006")


def _assert_post_transfer_zero(
    initial_balances: list[tuple[uuid.UUID, int]],
    transfers: list[SimplifiedTransfer],
) -> None:
    """Verify every transfer is valid and brings all member net balances strictly to 0."""
    ledger = {uid: bal for uid, bal in initial_balances}
    for tx in transfers:
        assert tx.payer_id != tx.payee_id
        assert tx.amount_paise > 0
        ledger[tx.payer_id] += tx.amount_paise
        ledger[tx.payee_id] -= tx.amount_paise
    assert all(bal == 0 for bal in ledger.values()), f"Non-zero residual ledger: {ledger}"


def test_all_zero_and_empty_balances() -> None:
    assert simplify_debts([]) == []
    assert simplify_debts([(U1, 0), (U2, 0), (U3, 0)]) == []


def test_single_creditor_multiple_debtors() -> None:
    balances = [(U1, 6000), (U2, -1500), (U3, -2500), (U4, -2000)]
    transfers = simplify_debts(balances)
    assert len(transfers) == 3
    assert all(tx.payee_id == U1 for tx in transfers)
    _assert_post_transfer_zero(balances, transfers)


def test_single_debtor_multiple_creditors() -> None:
    balances = [(U1, -9000), (U2, 4000), (U3, 3000), (U4, 2000)]
    transfers = simplify_debts(balances)
    assert len(transfers) == 3
    assert all(tx.payer_id == U1 for tx in transfers)
    _assert_post_transfer_zero(balances, transfers)


def test_circular_debts_cancel_out() -> None:
    # A owes B 1000, B owes C 1000, C owes A 1000 -> net balances are all 0
    edges = [(U1, U2, 1000), (U2, U3, 1000), (U3, U1, 1000)]
    net = {U1: 0, U2: 0, U3: 0}
    for payer, payee, amt in edges:
        net[payer] -= amt
        net[payee] += amt

    balances = list(net.items())
    assert simplify_debts(balances) == []


def test_realistic_six_person_hostel_trip_compression() -> None:
    # 6 members with messy intermediate trip expenses (sum = 0)
    balances = [
        (U1, 14500),
        (U2, 6250),
        (U3, -4750),
        (U4, -8100),
        (U5, -5400),
        (U6, -2500),
    ]
    transfers = simplify_debts(balances)
    assert len(transfers) <= 5
    _assert_post_transfer_zero(balances, transfers)


def test_invalid_balances_rejected() -> None:
    with pytest.raises(DebtSimplificationError):
        simplify_debts([(U1, 1000), (U2, -900)])
    with pytest.raises(DebtSimplificationError):
        simplify_debts([(U1, 500), (U1, -500)])
    with pytest.raises(DebtSimplificationError):
        simplify_debts([(U1, True), (U2, -1)])  # type: ignore[list-item]
