from datetime import timedelta
import random

from fastapi.testclient import TestClient

from app.auth.security import create_access_token
from app.services.debt_simplification import simplify_debts
from app.services.splits import (
    calculate_equal_splits,
    calculate_percentage_splits,
)


def test_expired_and_tampered_jwt_rejected(client: TestClient, auth_factory) -> None:
    alice = auth_factory("Alice", "alice_jwt@iitr.ac.in")
    expired_token = create_access_token(
        subject=alice["user"]["id"],
        expires_delta=timedelta(seconds=-10),
    )
    assert (
        client.get("/api/auth/me", headers={"Authorization": f"Bearer {expired_token}"}).status_code
        == 401
    )
    assert (
        client.get("/api/auth/me", headers={"Authorization": "Bearer not.a.valid.jwt"}).status_code
        == 401
    )


def test_cross_group_expense_idor_and_split_type_switching(
    client: TestClient,
    auth_factory,
) -> None:
    alice = auth_factory("Alice", "alice_cg@iitr.ac.in")
    bob = auth_factory("Bob", "bob_cg@iitr.ac.in")
    alice_id = alice["user"]["id"]
    bob_id = bob["user"]["id"]

    g1 = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Group One"},
    ).json()["id"]
    g2 = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Group Two"},
    ).json()["id"]

    inv1 = client.post(
        f"/api/groups/{g1}/invites",
        headers=alice["headers"],
        json={"email": "bob_cg@iitr.ac.in"},
    ).json()["id"]
    client.post(f"/api/invites/{inv1}/accept", headers=bob["headers"])

    inv2 = client.post(
        f"/api/groups/{g2}/invites",
        headers=alice["headers"],
        json={"email": "bob_cg@iitr.ac.in"},
    ).json()["id"]
    client.post(f"/api/invites/{inv2}/accept", headers=bob["headers"])

    # Create percentage expense in Group 1
    exp_resp = client.post(
        f"/api/groups/{g1}/expenses",
        headers=alice["headers"],
        json={
            "title": "=HYPERLINK(\"http://evil\", \"Click\")",
            "amount_paise": 1000,
            "paid_by": alice_id,
            "split_type": "percentage",
            "splits": [
                {"user_id": alice_id, "percentage_bps": 6000},
                {"user_id": bob_id, "percentage_bps": 4000},
            ],
        },
    )
    assert exp_resp.status_code == 201
    exp_id = exp_resp.json()["id"]
    assert all(s["percentage_bps"] is not None for s in exp_resp.json()["splits"])

    # Cross-group IDOR: Bob (member of both G1 and G2) tries editing/deleting G1's expense via G2
    assert (
        client.put(
            f"/api/groups/{g2}/expenses/{exp_id}",
            headers=bob["headers"],
            json={
                "title": "Hijacked",
                "amount_paise": 500,
                "paid_by": bob_id,
                "split_type": "equal",
                "participant_ids": [alice_id, bob_id],
            },
        ).status_code
        == 404
    )
    assert client.delete(f"/api/groups/{g2}/expenses/{exp_id}", headers=bob["headers"]).status_code == 404

    # CSV export must neutralize spreadsheet formula prefix '='
    csv_resp = client.get(f"/api/groups/{g1}/export.csv", headers=alice["headers"])
    assert csv_resp.status_code == 200
    assert "'=HYPERLINK" in csv_resp.text

    # Switching percentage -> equal on PUT must clear percentage_bps to None
    edit_resp = client.put(
        f"/api/groups/{g1}/expenses/{exp_id}",
        headers=alice["headers"],
        json={
            "title": "Plain Chai",
            "amount_paise": 501,
            "paid_by": bob_id,
            "split_type": "equal",
            "participant_ids": [alice_id, bob_id],
        },
    )
    assert edit_resp.status_code == 200
    edited = edit_resp.json()
    assert edited["split_type"] == "equal"
    assert sum(s["amount_paise"] for s in edited["splits"]) == 501
    assert all(s["percentage_bps"] is None for s in edited["splits"])


def test_large_bigint_and_many_expense_stress_ledger(
    client: TestClient,
    auth_factory,
) -> None:
    users = [auth_factory(f"Member{i}", f"m{i}_stress@iitr.ac.in") for i in range(6)]
    owner = users[0]
    member_ids = [u["user"]["id"] for u in users]

    group_id = client.post(
        "/api/groups",
        headers=owner["headers"],
        json={"name": "Ladakh Bike Trip"},
    ).json()["id"]

    for u in users[1:]:
        inv_resp = client.post(
            f"/api/groups/{group_id}/invites",
            headers=owner["headers"],
            json={"email": u["user"]["email"]},
        )
        assert inv_resp.status_code == 201
        acc_resp = client.post(
            f"/api/invites/{inv_resp.json()['id']}/accept",
            headers=u["headers"],
        )
        assert acc_resp.status_code == 200

    # Large BIGINT amount (₹10,00,00,000.07 = 10_000_000_007 paise) split equally across 6
    big_amount = 10_000_000_007
    big_resp = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=owner["headers"],
        json={
            "title": "Big Deposit",
            "amount_paise": big_amount,
            "paid_by": member_ids[0],
            "split_type": "equal",
            "participant_ids": member_ids,
        },
    )
    assert big_resp.status_code == 201
    assert sum(s["amount_paise"] for s in big_resp.json()["splits"]) == big_amount

    # 30 randomized expenses (equal + percentage) with deterministic seed
    rng = random.Random(42)
    created_ids: list[str] = []
    for idx in range(30):
        payer = rng.choice(member_ids)
        amt = rng.randint(1, 250_000)
        if idx % 2 == 0:
            chosen = rng.sample(member_ids, k=rng.randint(2, len(member_ids)))
            payload = {
                "title": f"Expense {idx}",
                "amount_paise": amt,
                "paid_by": payer,
                "split_type": "equal",
                "participant_ids": chosen,
            }
        else:
            # Random bps summing to 10000
            weights = [rng.randint(1, 50) for _ in member_ids]
            total_w = sum(weights)
            bps_list = [(w * 10_000) // total_w for w in weights]
            bps_list[0] += 10_000 - sum(bps_list)
            payload = {
                "title": f"Pct Expense {idx}",
                "amount_paise": amt,
                "paid_by": payer,
                "split_type": "percentage",
                "splits": [
                    {"user_id": uid, "percentage_bps": bps}
                    for uid, bps in zip(member_ids, bps_list, strict=True)
                ],
            }
        res = client.post(f"/api/groups/{group_id}/expenses", headers=owner["headers"], json=payload)
        assert res.status_code == 201, res.text
        created_ids.append(res.json()["id"])

    # Delete a few and record a partial settlement
    for exp_id in created_ids[:3]:
        assert client.delete(f"/api/groups/{group_id}/expenses/{exp_id}", headers=owner["headers"]).status_code == 204

    bal_resp = client.get(f"/api/groups/{group_id}/balances", headers=owner["headers"])
    assert bal_resp.status_code == 200
    bal_data = bal_resp.json()
    assert sum(b["net_balance_paise"] for b in bal_data["balances"]) == 0
    assert len(bal_data["simplified_transfers"]) <= len(users) - 1

    # Partial settlement on first transfer must keep sum(net_balance) == 0
    if bal_data["simplified_transfers"]:
        first_tx = bal_data["simplified_transfers"][0]
        partial_amt = max(1, first_tx["amount_paise"] // 2)
        s_resp = client.post(
            f"/api/groups/{group_id}/settlements",
            headers=owner["headers"],
            json={
                "payer_id": first_tx["payer_id"],
                "payee_id": first_tx["payee_id"],
                "amount_paise": partial_amt,
            },
        )
        assert s_resp.status_code == 201

    after_partial = client.get(f"/api/groups/{group_id}/balances", headers=owner["headers"]).json()
    assert sum(b["net_balance_paise"] for b in after_partial["balances"]) == 0

    # Settle remaining transfers completely
    for tx in after_partial["simplified_transfers"]:
        res = client.post(
            f"/api/groups/{group_id}/settlements",
            headers=owner["headers"],
            json={
                "payer_id": tx["payer_id"],
                "payee_id": tx["payee_id"],
                "amount_paise": tx["amount_paise"],
            },
        )
        assert res.status_code == 201

    final_data = client.get(f"/api/groups/{group_id}/balances", headers=owner["headers"]).json()
    assert all(b["net_balance_paise"] == 0 for b in final_data["balances"])
    assert final_data["simplified_transfers"] == []


def test_pure_algorithm_extreme_one_paisa_splits_and_20_member_heap() -> None:
    import uuid

    ids = [uuid.UUID(int=i + 1) for i in range(20)]
    eq = calculate_equal_splits(1, ids)
    assert sum(s.amount_paise for s in eq) == 1
    assert sum(1 for s in eq if s.amount_paise == 1) == 1

    pct = calculate_percentage_splits(1, [(uid, 500) for uid in ids])
    assert sum(s.amount_paise for s in pct) == 1

    balances = [(ids[i], (1000 if i < 10 else -1000)) for i in range(20)]
    transfers = simplify_debts(balances)
    assert len(transfers) <= 19
    ledger = {uid: bal for uid, bal in balances}
    for tx in transfers:
        ledger[tx.payer_id] += tx.amount_paise
        ledger[tx.payee_id] -= tx.amount_paise
    assert all(v == 0 for v in ledger.values())
