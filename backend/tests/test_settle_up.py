import pytest

from settle_up import compute_settle_up_plan


def apply_plan(
    balances: dict[int, int], transfers: list[dict[str, int]]
) -> dict[int, int]:
    """Apply transfers onto a copy of balances to verify every member ends at 0."""
    settled = dict(balances)
    for tx in transfers:
        assert type(tx["amount_paise"]) is int
        assert tx["amount_paise"] > 0
        assert tx["from_user_id"] != tx["to_user_id"]
        settled[tx["from_user_id"]] += tx["amount_paise"]
        settled[tx["to_user_id"]] -= tx["amount_paise"]
    return settled


class TestComputeSettleUpPlan:
    def test_empty_balances_returns_empty_plan(self):
        assert compute_settle_up_plan({}) == []

    def test_all_zero_balances_returns_empty_plan(self):
        assert compute_settle_up_plan({1: 0, 2: 0, 3: 0}) == []

    def test_simple_two_person_settlement(self):
        assert compute_settle_up_plan({1: 500, 2: -500}) == [
            {"from_user_id": 2, "to_user_id": 1, "amount_paise": 500}
        ]

    def test_one_creditor_multiple_debtors_tie_breaks_by_user_id(self):
        plan = compute_settle_up_plan({1: 600, 4: -300, 2: -300})
        assert plan == [
            {"from_user_id": 2, "to_user_id": 1, "amount_paise": 300},
            {"from_user_id": 4, "to_user_id": 1, "amount_paise": 300},
        ]

    def test_multiple_creditors_one_debtor_tie_breaks_by_user_id(self):
        plan = compute_settle_up_plan({5: 300, 2: 300, 3: -600})
        assert plan == [
            {"from_user_id": 3, "to_user_id": 2, "amount_paise": 300},
            {"from_user_id": 3, "to_user_id": 5, "amount_paise": 300},
        ]

    def test_partial_repush_matches_largest_first(self):
        # Round 1: user 3 (600) pays user 1 (500) -> user 3 still owes 100
        # Round 2: user 4 (300) pays user 2 (400) -> user 2 still owed 100
        # Round 3: user 3 (100) pays user 2 (100)
        balances = {1: 500, 2: 400, 3: -600, 4: -300}
        plan = compute_settle_up_plan(balances)
        assert plan == [
            {"from_user_id": 3, "to_user_id": 1, "amount_paise": 500},
            {"from_user_id": 4, "to_user_id": 2, "amount_paise": 300},
            {"from_user_id": 3, "to_user_id": 2, "amount_paise": 100},
        ]
        assert all(v == 0 for v in apply_plan(balances, plan).values())

    def test_ignores_already_settled_members(self):
        balances = {1: 700, 2: 0, 3: -400, 4: -300, 5: 0}
        plan = compute_settle_up_plan(balances)
        assert len(plan) == 2
        assert all(2 not in (tx["from_user_id"], tx["to_user_id"]) for tx in plan)
        assert all(5 not in (tx["from_user_id"], tx["to_user_id"]) for tx in plan)
        assert all(v == 0 for v in apply_plan(balances, plan).values())

    def test_order_independent(self):
        b1 = {10: 1500, 2: -700, 5: 200, 7: -1000}
        b2 = {7: -1000, 5: 200, 2: -700, 10: 1500}
        assert compute_settle_up_plan(b1) == compute_settle_up_plan(b2)

    def test_respects_max_k_minus_1_transfers_and_zeroes_all(self):
        balances = {1: 12345, 2: -4567, 3: 890, 4: -3210, 5: -5458, 6: 0}
        plan = compute_settle_up_plan(balances)
        nonzero_count = sum(1 for v in balances.values() if v != 0)
        assert len(plan) <= nonzero_count - 1
        assert all(v == 0 for v in apply_plan(balances, plan).values())

    def test_rejects_nonzero_sum(self):
        with pytest.raises(ValueError, match="sum to 0"):
            compute_settle_up_plan({1: 500, 2: -400})

    @pytest.mark.parametrize("bad_uid", [0, -1, True, 1.5])
    def test_rejects_invalid_user_id(self, bad_uid):
        with pytest.raises(ValueError):
            compute_settle_up_plan({bad_uid: 0})

    @pytest.mark.parametrize("bad_balance", [100.5, True, "100"])
    def test_rejects_invalid_balance(self, bad_balance):
        with pytest.raises(ValueError, match="integer"):
            compute_settle_up_plan({1: bad_balance, 2: -100})
