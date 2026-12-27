import pytest
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.services.debt_simplification_service import (
    EXACT_DP_MAX_PARTICIPANTS,
    _settle_greedy,
    simplify_balances,
    simplify_balances_with_metadata,
)

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
GROUPS_URL = "/api/v1/groups/"


def _create_user_and_headers(
    client: TestClient,
    name: str,
    email: str,
    password: str = "StrongPassword123!",
) -> tuple[dict, dict[str, str]]:
    reg = client.post(
        REGISTER_URL, json={"name": name, "email": email, "password": password}
    )
    assert reg.status_code == 201
    login = client.post(LOGIN_URL, json={"email": email, "password": password})
    assert login.status_code == 200
    return reg.json(), {"Authorization": f"Bearer {login.json()['access_token']}"}


def _setup_group(client: TestClient) -> dict:
    alice, alice_h = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, bob_h = _create_user_and_headers(client, "Bob", "bob@example.com")
    charlie, charlie_h = _create_user_and_headers(client, "Charlie", "charlie@example.com")
    dave, dave_h = _create_user_and_headers(client, "Dave", "dave@example.com")
    outsider, outsider_h = _create_user_and_headers(client, "Outsider", "outsider@example.com")

    group = client.post(GROUPS_URL, json={"name": "Balance Trip"}, headers=alice_h).json()
    for user in (bob, charlie, dave):
        r = client.post(
            f"/api/v1/groups/{group['id']}/members",
            json={"email": user["email"]},
            headers=alice_h,
        )
        assert r.status_code == 201

    return {
        "group": group,
        "alice": (alice, alice_h),
        "bob": (bob, bob_h),
        "charlie": (charlie, charlie_h),
        "dave": (dave, dave_h),
        "outsider": (outsider, outsider_h),
    }


def test_balance_and_debt_endpoints_require_auth_and_membership(
    client: TestClient,
) -> None:
    """Balances and debts require JWT auth and group membership."""
    assert client.get("/api/v1/groups/1/balances").status_code == 401
    assert client.get("/api/v1/groups/1/balances/me").status_code == 401
    assert client.get("/api/v1/groups/1/debts").status_code == 401

    setup = _setup_group(client)
    gid = setup["group"]["id"]
    _, outsider_h = setup["outsider"]
    _, alice_h = setup["alice"]

    assert client.get(f"/api/v1/groups/{gid}/balances", headers=outsider_h).status_code == 403
    assert client.get(f"/api/v1/groups/{gid}/balances/me", headers=outsider_h).status_code == 403
    assert client.get(f"/api/v1/groups/{gid}/debts", headers=outsider_h).status_code == 403
    assert client.get("/api/v1/groups/99999/balances", headers=alice_h).status_code == 404


def test_empty_group_balances_and_debts(client: TestClient) -> None:
    """Groups without expenses report zero balances for all members and no debts."""
    setup = _setup_group(client)
    gid = setup["group"]["id"]
    _, alice_h = setup["alice"]

    bal_resp = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h)
    assert bal_resp.status_code == 200
    bal = bal_resp.json()
    assert bal["total_group_spend"] == 0
    assert bal["expense_count"] == 0
    assert bal["balance_sum_check"] == 0
    assert len(bal["members"]) == 4
    assert all(m["net_balance"] == 0 and m["status"] == "settled" for m in bal["members"])

    debt_resp = client.get(f"/api/v1/groups/{gid}/debts", headers=alice_h)
    assert debt_resp.status_code == 200
    debt = debt_resp.json()
    assert debt["is_settled"] is True
    assert debt["transaction_count"] == 0
    assert debt["suggestions"] == []


def test_balances_with_all_split_methods_multi_payer_and_idle_member(
    client: TestClient,
) -> None:
    """Compute exact balances across equal, percentage, custom splits and multi-payers."""
    setup = _setup_group(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, bob_h = setup["bob"]
    charlie, _ = setup["charlie"]
    dave, _ = setup["dave"]  # Never participates in any expense

    # Expense 1: EQUAL split, 10000 paise (â‚¹100) paid by Alice across Alice, Bob, Charlie
    # Lowest user_id gets 3334; others 3333.
    r1 = client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Lunch",
            "total_amount": 10000,
            "expense_date": "2026-12-20",
            "payers": [{"user_id": alice["id"], "paid_amount": 10000}],
            "split_type": "equal",
            "splits": [
                {"user_id": alice["id"]},
                {"user_id": bob["id"]},
                {"user_id": charlie["id"]},
            ],
        },
        headers=alice_h,
    )
    assert r1.status_code == 201
    e1_owed = {s["user_id"]: s["owed_amount"] for s in r1.json()["splits"]}

    # Expense 2: PERCENTAGE split, 20000 paise (â‚¹200) multi-payer (Alice 12000, Bob 8000)
    # Alice 50%, Bob 25%, Charlie 25% -> 10000, 5000, 5000
    r2 = client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Hotel",
            "total_amount": 20000,
            "expense_date": "2026-12-21",
            "payers": [
                {"user_id": alice["id"], "paid_amount": 12000},
                {"user_id": bob["id"], "paid_amount": 8000},
            ],
            "split_type": "percentage",
            "splits": [
                {"user_id": alice["id"], "percentage": 50},
                {"user_id": bob["id"], "percentage": 25},
                {"user_id": charlie["id"], "percentage": 25},
            ],
        },
        headers=bob_h,
    )
    assert r2.status_code == 201

    # Expense 3: CUSTOM split, 5000 paise (â‚¹50) paid by Charlie; Bob owes 4000, Charlie 1000
    r3 = client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Snacks",
            "total_amount": 5000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": charlie["id"], "paid_amount": 5000}],
            "split_type": "custom",
            "splits": [
                {"user_id": bob["id"], "owed_amount": 4000},
                {"user_id": charlie["id"], "owed_amount": 1000},
            ],
        },
        headers=alice_h,
    )
    assert r3.status_code == 201

    bal = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    assert bal["total_group_spend"] == 35000
    assert bal["expense_count"] == 3
    assert bal["balance_sum_check"] == 0

    by_id = {m["user_id"]: m for m in bal["members"]}
    assert by_id[alice["id"]]["total_paid"] == 22000
    assert by_id[alice["id"]]["total_owed"] == e1_owed[alice["id"]] + 10000
    assert by_id[alice["id"]]["net_balance"] == 22000 - (e1_owed[alice["id"]] + 10000)
    assert by_id[alice["id"]]["status"] == "creditor"

    assert by_id[bob["id"]]["total_paid"] == 8000
    assert by_id[bob["id"]]["total_owed"] == e1_owed[bob["id"]] + 5000 + 4000
    assert by_id[bob["id"]]["status"] == "debtor"

    assert by_id[dave["id"]]["total_paid"] == 0
    assert by_id[dave["id"]]["total_owed"] == 0
    assert by_id[dave["id"]]["net_balance"] == 0
    assert by_id[dave["id"]]["status"] == "settled"
    assert sum(m["net_balance"] for m in bal["members"]) == 0

    # /balances/me matches Alice's row
    me = client.get(f"/api/v1/groups/{gid}/balances/me", headers=alice_h).json()
    assert me["balance"] == by_id[alice["id"]]


def test_balances_with_pending_completed_and_cancelled_settlements(
    client: TestClient,
) -> None:
    """Only completed settlements affect balances; pending and cancelled do not."""
    setup = _setup_group(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, bob_h = setup["bob"]
    charlie, _ = setup["charlie"]

    # Alice pays 90000 (â‚¹900), split equally among Alice, Bob, Charlie -> 30000 each
    # Alice: +60000, Bob: -30000, Charlie: -30000
    exp = client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Dinner",
            "total_amount": 90000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": alice["id"], "paid_amount": 90000}],
            "split_type": "equal",
            "splits": [
                {"user_id": alice["id"]},
                {"user_id": bob["id"]},
                {"user_id": charlie["id"]},
            ],
        },
        headers=alice_h,
    )
    assert exp.status_code == 201

    # Pending settlement Bob -> Alice 20000 (NO effect)
    pending = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": bob["id"],
            "receiver_id": alice["id"],
            "amount": 20000,
            "status": "pending",
        },
        headers=bob_h,
    ).json()

    bal1 = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    b1 = {m["user_id"]: m["net_balance"] for m in bal1["members"]}
    assert b1[alice["id"]] == 60000
    assert b1[bob["id"]] == -30000
    assert bal1["pending_settlement_count"] == 1
    assert bal1["completed_settlement_count"] == 0

    # Complete pending settlement -> Alice +40000, Bob -10000, Charlie -30000
    client.patch(
        f"/api/v1/settlements/{pending['id']}",
        json={"status": "completed"},
        headers=alice_h,
    )
    bal2 = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    b2 = {m["user_id"]: m["net_balance"] for m in bal2["members"]}
    assert b2[alice["id"]] == 40000
    assert b2[bob["id"]] == -10000
    assert b2[charlie["id"]] == -30000
    assert bal2["balance_sum_check"] == 0
    assert bal2["completed_settlement_count"] == 1

    # Cancelled settlement Charlie -> Alice 10000 -> create pending then cancel (NO effect)
    cancelled = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": charlie["id"],
            "receiver_id": alice["id"],
            "amount": 10000,
        },
        headers=alice_h,
    ).json()
    client.patch(
        f"/api/v1/settlements/{cancelled['id']}",
        json={"status": "cancelled"},
        headers=alice_h,
    )
    bal3 = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    b3 = {m["user_id"]: m["net_balance"] for m in bal3["members"]}
    assert b3 == b2


def test_removed_member_preserves_zero_sum_balance(client: TestClient) -> None:
    """Historical participant removed from group remains in balances so sum is zero."""
    setup = _setup_group(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, _ = setup["bob"]

    client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Tickets",
            "total_amount": 10000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": alice["id"], "paid_amount": 10000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=alice_h,
    )
    assert (
        client.delete(
            f"/api/v1/groups/{gid}/members/{bob['id']}", headers=alice_h
        ).status_code
        == 204
    )

    bal = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    assert bal["balance_sum_check"] == 0
    by_id = {m["user_id"]: m for m in bal["members"]}
    assert by_id[bob["id"]]["is_current_member"] is False
    assert by_id[bob["id"]]["net_balance"] == -5000
    assert by_id[alice["id"]]["net_balance"] == 5000


def test_debt_simplification_algorithm_cases() -> None:
    """Verify exactness, determinism, zero handling, and minimal transactions."""
    # Empty & zero balances
    assert simplify_balances({}) == []
    assert simplify_balances({1: 0, 2: 0}) == []

    # One debtor, one creditor
    assert simplify_balances({1: 5000, 2: -5000}) == [(2, 1, 5000)]

    # Prompt example: A +800, B -500, C -300
    assert simplify_balances({1: 80000, 2: -50000, 3: -30000}) == [
        (2, 1, 50000),
        (3, 1, 30000),
    ]

    # Exact-pair optimization beats naive greedy (3 txns instead of 4)
    optimized = simplify_balances(
        {1: 10000, 2: 5000, 3: -5000, 4: -6000, 5: -4000}
    )
    assert len(optimized) == 3
    assert (3, 2, 5000) in optimized
    assert (4, 1, 6000) in optimized
    assert (5, 1, 4000) in optimized

    # Determinism across insertion orders
    run_a = simplify_balances({1: 334, 2: 333, 3: -333, 4: -334})
    run_b = simplify_balances({4: -334, 2: 333, 3: -333, 1: 334})
    assert run_a == run_b

    # Verify exact cancellation on unequal balances
    balances = {1: 12345, 2: 6789, 3: -4321, 4: -9876, 5: -4937}
    txns = simplify_balances(balances)
    deltas = {uid: 0 for uid in balances}
    for frm, to, amt in txns:
        assert frm != to
        assert amt > 0
        deltas[frm] += amt
        deltas[to] -= amt
    for uid, orig in balances.items():
        assert orig + deltas[uid] == 0

    # Non-zero sum rejected
    with pytest.raises(ValueError, match="sum to zero"):
        simplify_balances({1: 100, 2: -50})


def test_debts_endpoint_labels_suggestions_as_unpaid(client: TestClient) -> None:
    """GET /groups/{id}/debts returns unpaid suggested payments matching balances."""
    setup = _setup_group(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, _ = setup["bob"]
    charlie, _ = setup["charlie"]

    # Alice pays 110000 (â‚¹1,100), custom: Alice 30000, Bob 50000, Charlie 30000
    # Alice: +80000, Bob: -50000, Charlie: -30000
    client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Villa",
            "total_amount": 110000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": alice["id"], "paid_amount": 110000}],
            "split_type": "custom",
            "splits": [
                {"user_id": alice["id"], "owed_amount": 30000},
                {"user_id": bob["id"], "owed_amount": 50000},
                {"user_id": charlie["id"], "owed_amount": 30000},
            ],
        },
        headers=alice_h,
    )

    debts = client.get(f"/api/v1/groups/{gid}/debts", headers=alice_h).json()
    assert debts["is_settled"] is False
    assert debts["transaction_count"] == 2
    assert debts["total_outstanding_amount"] == 80000
    assert "unpaid debts" in debts["note"].lower()
    assert debts["suggestions"][0]["from_user_id"] == bob["id"]
    assert debts["suggestions"][0]["to_user_id"] == alice["id"]
    assert debts["suggestions"][0]["amount"] == 50000
    assert debts["suggestions"][0]["status"] == "suggested"
    assert debts["suggestions"][1]["from_user_id"] == charlie["id"]
    assert debts["suggestions"][1]["amount"] == 30000
    assert debts["algorithm"] == "exact_dp"
    assert debts["exact_optimal"] is True


def test_exact_dp_beats_greedy_on_non_trivial_zero_sum_subsets() -> None:
    """Demonstrate cases where greedy fails to minimize transfers, while exact DP succeeds."""
    # Case 1: 6 members, NO exact opposite pairs exist.
    # Optimal partition: {1:+2000, 5:-1000, 6:-1000} and {2:+1300, 3:+1100, 4:-2400} -> 4 txns.
    # Greedy largest-match produces 5 txns.
    case_6 = {1: 2000, 2: 1300, 3: 1100, 4: -2400, 5: -1000, 6: -1000}
    greedy_txns = _settle_greedy(case_6)
    dp_txns, algorithm, exact_optimal = simplify_balances_with_metadata(case_6)
    assert len(greedy_txns) == 5
    assert len(dp_txns) == 4
    assert len(dp_txns) < len(greedy_txns)
    assert algorithm == "exact_dp"
    assert exact_optimal is True

    # Verify exact settlement cancellation
    deltas = {uid: 0 for uid in case_6}
    for frm, to, amt in dp_txns:
        assert frm != to and amt > 0
        deltas[frm] += amt
        deltas[to] -= amt
    assert all(case_6[uid] + deltas[uid] == 0 for uid in case_6)

    # Case 2: 9 members, 3 disjoint 3-person zero-sum subsets, NO exact opposite pairs.
    # Optimal = 9 - 3 = 6 transfers.
    case_9 = {
        1: 1000, 2: -400, 3: -600,
        4: 1200, 5: -700, 6: -500,
        7: 1100, 8: -800, 9: -300,
    }
    greedy_9 = _settle_greedy(case_9)
    dp_9, alg_9, opt_9 = simplify_balances_with_metadata(case_9)
    assert len(dp_9) == 6
    assert len(greedy_9) > len(dp_9)
    assert alg_9 == "exact_dp"
    assert opt_9 is True


def test_exact_dp_api_beats_greedy_and_fallback_for_large_groups(
    client: TestClient,
) -> None:
    """Verify exact_dp metadata via API and safe greedy_fallback above limit."""
    # Large group > EXACT_DP_MAX_PARTICIPANTS (18 distinct non-zero balances, no exact pairs)
    assert EXACT_DP_MAX_PARTICIPANTS == 16
    large_balances: dict[int, int] = {}
    credit_sum = 0
    for i in range(1, 10):
        amt = 1000 + i * 17
        large_balances[i] = amt
        credit_sum += amt
    debit_running = 0
    for i in range(10, 18):
        amt = 1000 + (i - 9) * 23
        large_balances[i] = -amt
        debit_running += amt
    large_balances[18] = -(credit_sum - debit_running)
    assert sum(large_balances.values()) == 0

    transfers, alg, is_opt = simplify_balances_with_metadata(large_balances)
    assert alg == "greedy_fallback"
    assert is_opt is False
    deltas = {uid: 0 for uid in large_balances}
    for frm, to, amt in transfers:
        assert frm != to and amt > 0
        deltas[frm] += amt
        deltas[to] -= amt
    assert all(large_balances[uid] + deltas[uid] == 0 for uid in large_balances)

    # Also test exact_dp through the live HTTP endpoint for the 6-member non-greedy case
    users_and_headers = [
        _create_user_and_headers(client, f"User{i}", f"dp_user{i}@example.com")
        for i in range(1, 7)
    ]
    alice, alice_h = users_and_headers[0]
    group = client.post(GROUPS_URL, json={"name": "DP Group"}, headers=alice_h).json()
    for user, _ in users_and_headers[1:]:
        assert (
            client.post(
                f"/api/v1/groups/{group['id']}/members",
                json={"email": user["email"]},
                headers=alice_h,
            ).status_code
            == 201
        )

    # Single multi-payer custom expense producing {+2000, +1300, +1100, -2400, -1000, -1000}
    u = [uh[0]["id"] for uh in users_and_headers]
    exp = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Six-way bill",
            "total_amount": 4400,
            "expense_date": "2026-12-27",
            "payers": [
                {"user_id": u[0], "paid_amount": 2000},
                {"user_id": u[1], "paid_amount": 1300},
                {"user_id": u[2], "paid_amount": 1100},
            ],
            "split_type": "custom",
            "splits": [
                {"user_id": u[3], "owed_amount": 2400},
                {"user_id": u[4], "owed_amount": 1000},
                {"user_id": u[5], "owed_amount": 1000},
            ],
        },
        headers=alice_h,
    )
    assert exp.status_code == 201

    debts = client.get(f"/api/v1/groups/{group['id']}/debts", headers=alice_h).json()
    assert debts["algorithm"] == "exact_dp"
    assert debts["exact_optimal"] is True
    assert debts["transaction_count"] == 4
    assert debts["total_outstanding_amount"] == 4400
