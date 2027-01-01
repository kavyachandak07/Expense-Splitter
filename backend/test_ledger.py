import random
import pytest
from fastapi import HTTPException
from main import CreateExpenseRequest, compute_splits, run_cpp_solver


# --- 1. Equal Split & Deterministic Remainder Policy ---
def test_equal_split_exact():
    req = CreateExpenseRequest(
        description="Cab",
        paid_by="u1",
        total_amount_paise=60000,
        split_type="EQUAL",
        participant_ids=["u1", "u2", "u3"],
    )
    splits = compute_splits(req)
    assert splits == [
        {"user_id": "u1", "owed_amount_paise": 20000},
        {"user_id": "u2", "owed_amount_paise": 20000},
        {"user_id": "u3", "owed_amount_paise": 20000},
    ]
    assert sum(s["owed_amount_paise"] for s in splits) == 60000


def test_equal_split_remainder_zero_drift():
    # ₹100.00 split 3 ways -> 33.34, 33.33, 33.33 (deterministic, zero drift)
    req = CreateExpenseRequest(
        description="Dinner",
        paid_by="u1",
        total_amount_paise=10000,
        split_type="EQUAL",
        participant_ids=["u1", "u2", "u3"],
    )
    splits = compute_splits(req)
    assert [s["owed_amount_paise"] for s in splits] == [3334, 3333, 3333]
    assert sum(s["owed_amount_paise"] for s in splits) == 10000


def test_equal_split_deduplicates_participants():
    req = CreateExpenseRequest(
        description="Snacks",
        paid_by="u1",
        total_amount_paise=1000,
        split_type="EQUAL",
        participant_ids=["u1", "u1", "u2"],
    )
    splits = compute_splits(req)
    assert len(splits) == 2
    assert sum(s["owed_amount_paise"] for s in splits) == 1000


# --- 2. Exact Split & Validation ---
def test_exact_split_valid():
    req = CreateExpenseRequest(
        description="Mess Extras",
        paid_by="u1",
        total_amount_paise=70000,
        split_type="EXACT",
        exact_splits={"u1": 20000, "u2": 50000, "u3": 0},
    )
    splits = compute_splits(req)
    assert splits == [
        {"user_id": "u1", "owed_amount_paise": 20000},
        {"user_id": "u2", "owed_amount_paise": 50000},
    ]


def test_exact_split_mismatch_rejected():
    req = CreateExpenseRequest(
        description="Bad Exact",
        paid_by="u1",
        total_amount_paise=70000,
        split_type="EXACT",
        exact_splits={"u1": 20000, "u2": 40000},
    )
    with pytest.raises(HTTPException) as exc:
        compute_splits(req)
    assert exc.value.status_code == 400


def test_negative_or_zero_amount_rejected():
    req = CreateExpenseRequest(
        description="Invalid",
        paid_by="u1",
        total_amount_paise=0,
        split_type="EQUAL",
        participant_ids=["u1"],
    )
    with pytest.raises(HTTPException) as exc:
        compute_splits(req)
    assert exc.value.status_code == 400


# --- 3. Percentage Split (Largest Remainder Method) ---
def test_percentage_split_largest_remainder():
    # ₹10.00 (1000 paise) split 33.333 / 33.333 / 33.334 -> u3 has largest remainder
    req = CreateExpenseRequest(
        description="Shared Order",
        paid_by="u1",
        total_amount_paise=1000,
        split_type="PERCENTAGE",
        percentage_splits={"u1": 33.333, "u2": 33.333, "u3": 33.334},
    )
    splits = {s["user_id"]: s["owed_amount_paise"] for s in compute_splits(req)}
    assert splits == {"u1": 333, "u2": 333, "u3": 334}
    assert sum(splits.values()) == 1000


def test_percentage_split_not_100_rejected():
    req = CreateExpenseRequest(
        description="Bad Pct",
        paid_by="u1",
        total_amount_paise=10000,
        split_type="PERCENTAGE",
        percentage_splits={"u1": 50.0, "u2": 40.0},
    )
    with pytest.raises(HTTPException) as exc:
        compute_splits(req)
    assert exc.value.status_code == 400


@pytest.mark.parametrize("pcts", [(50.005, 50.004), (49.995, 49.996), (33.33, 33.33, 33.34)])
def test_percentage_tolerance_never_changes_the_total(pcts):
    req = CreateExpenseRequest(
        description="Big Bill",
        paid_by="u0",
        total_amount_paise=1000000,
        split_type="PERCENTAGE",
        percentage_splits={f"u{i}": p for i, p in enumerate(pcts)},
    )
    assert sum(s["owed_amount_paise"] for s in compute_splits(req)) == 1000000


# --- 4. C++20 Debt Simplification Solver Tests ---
def _apply_transfers(balances: list[int], transfers: list[tuple[int, int, int]]) -> list[int]:
    after = list(balances)
    for debtor_idx, creditor_idx, amt in transfers:
        assert amt > 0
        after[debtor_idx] += amt
        after[creditor_idx] -= amt
    return after


def test_solver_already_settled():
    _, transfers = run_cpp_solver([0, 0, 0])
    assert transfers == []


def test_solver_bitmask_dp_beats_greedy():
    # Greedy takes 4 transfers here; optimal Bitmask DP partitions into
    # {-700, +700} and {-1000, +600, +400} for exactly 3 transfers.
    balances = [-1000, -700, 700, 600, 400]
    algo, transfers = run_cpp_solver(balances)
    assert algo == "BITMASK_DP"
    assert len(transfers) == 3
    assert _apply_transfers(balances, transfers) == [0, 0, 0, 0, 0]


def test_solver_randomized_zero_sum_property():
    rng = random.Random(42)
    for _ in range(50):
        n = rng.randint(2, 10)
        balances = [rng.randint(-50000, 50000) for _ in range(n - 1)]
        balances.append(-sum(balances))  # Guarantee closed zero-sum ledger

        _, transfers = run_cpp_solver(balances)
        after = _apply_transfers(balances, transfers)

        assert all(b == 0 for b in after), f"Residual balance after settlement: {after}"
        non_zero = sum(1 for b in balances if b != 0)
        if non_zero > 0:
            assert len(transfers) <= non_zero - 1


def test_solver_large_group_fallback():
    # Verifies greedy fallback clears balances cleanly for groups larger than DP threshold
    rng = random.Random(99)
    n = 22
    balances = [rng.randint(-20000, 20000) for _ in range(n - 1)]
    balances.append(-sum(balances))

    _, transfers = run_cpp_solver(balances)
    after = _apply_transfers(balances, transfers)
    assert all(b == 0 for b in after)
    assert len(transfers) <= n - 1