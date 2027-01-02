from fastapi.testclient import TestClient


def test_full_expense_lifecycle_balances_and_settlements(
    client: TestClient,
    auth_factory,
) -> None:
    alice = auth_factory("Alice", "alice@iitr.ac.in", upi_id="alice@okaxis")
    bob = auth_factory("Bob", "bob@iitr.ac.in", upi_id="bob@okicici")
    charlie = auth_factory("Charlie", "charlie@iitr.ac.in")
    eve = auth_factory("Eve", "eve@iitr.ac.in")

    alice_id = alice["user"]["id"]
    bob_id = bob["user"]["id"]
    charlie_id = charlie["user"]["id"]
    eve_id = eve["user"]["id"]

    # Create group, invite Bob & Charlie, and have them accept
    group_resp = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Cautley Bhawan Mess", "description": "Weekend Trip"},
    )
    assert group_resp.status_code == 201
    group_id = group_resp.json()["id"]

    bob_inv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob@iitr.ac.in"},
    )
    assert bob_inv.status_code == 201
    assert (
        client.post(f"/api/invites/{bob_inv.json()['id']}/accept", headers=bob["headers"]).status_code
        == 200
    )

    charlie_inv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "charlie@iitr.ac.in"},
    )
    assert charlie_inv.status_code == 201
    assert (
        client.post(
            f"/api/invites/{charlie_inv.json()['id']}/accept",
            headers=charlie["headers"],
        ).status_code
        == 200
    )

    # IDOR checks: non-member Eve receives 403 across expense, balance, and settlement routes
    assert client.get(f"/api/groups/{group_id}/expenses", headers=eve["headers"]).status_code == 403
    assert client.get(f"/api/groups/{group_id}/balances", headers=eve["headers"]).status_code == 403
    assert client.get(f"/api/groups/{group_id}/settlements", headers=eve["headers"]).status_code == 403
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses",
            headers=eve["headers"],
            json={
                "title": "Intruder Bill",
                "amount_paise": 1000,
                "paid_by": alice_id,
                "split_type": "equal",
                "participant_ids": [alice_id, bob_id],
            },
        ).status_code
        == 403
    )

    # 1) Equal split expense: ₹100.00 (10000 paise) paid by Alice for all 3
    exp1_resp = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=alice["headers"],
        json={
            "title": "Chai & Maggi",
            "amount_paise": 10000,
            "paid_by": alice_id,
            "split_type": "equal",
            "participant_ids": [alice_id, bob_id, charlie_id],
        },
    )
    assert exp1_resp.status_code == 201, exp1_resp.text
    exp1 = exp1_resp.json()
    assert sum(s["amount_paise"] for s in exp1["splits"]) == 10000
    assert sorted(s["amount_paise"] for s in exp1["splits"]) == [3333, 3333, 3334]

    # 2) Exact split expense: ₹50.00 (5000 paise) paid by Bob
    exp2_resp = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=bob["headers"],
        json={
            "title": "Auto Rickshaw",
            "amount_paise": 5000,
            "paid_by": bob_id,
            "split_type": "exact",
            "splits": [
                {"user_id": alice_id, "amount_paise": 2000},
                {"user_id": charlie_id, "amount_paise": 3000},
            ],
        },
    )
    assert exp2_resp.status_code == 201, exp2_resp.text
    exp2_id = exp2_resp.json()["id"]

    # 3) Percentage split expense: 10001 paise paid by Charlie (33.33% / 33.33% / 33.34%)
    exp3_resp = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=charlie["headers"],
        json={
            "title": "Stationery",
            "amount_paise": 10001,
            "paid_by": charlie_id,
            "split_type": "percentage",
            "splits": [
                {"user_id": alice_id, "percentage_bps": 3333},
                {"user_id": bob_id, "percentage_bps": 3333},
                {"user_id": charlie_id, "percentage_bps": 3334},
            ],
        },
    )
    assert exp3_resp.status_code == 201, exp3_resp.text
    exp3 = exp3_resp.json()
    assert sum(s["amount_paise"] for s in exp3["splits"]) == 10001

    # Invalid edit must fail with 400 AND leave exp2 unchanged
    bad_edit = client.put(
        f"/api/groups/{group_id}/expenses/{exp2_id}",
        headers=alice["headers"],
        json={
            "title": "Tampered",
            "amount_paise": 5000,
            "paid_by": bob_id,
            "split_type": "exact",
            "splits": [
                {"user_id": alice_id, "amount_paise": 2000},
                {"user_id": charlie_id, "amount_paise": 2000},
            ],
        },
    )
    assert bad_edit.status_code == 400

    # Valid atomic edit on exp2: change to ₹60.00 (6000 paise) split equally among all 3
    good_edit = client.put(
        f"/api/groups/{group_id}/expenses/{exp2_id}",
        headers=bob["headers"],
        json={
            "title": "Auto Rickshaw (Updated)",
            "amount_paise": 6000,
            "paid_by": bob_id,
            "split_type": "equal",
            "participant_ids": [alice_id, bob_id, charlie_id],
        },
    )
    assert good_edit.status_code == 200, good_edit.text
    assert good_edit.json()["title"] == "Auto Rickshaw (Updated)"
    assert [s["amount_paise"] for s in good_edit.json()["splits"]] == [2000, 2000, 2000]

    # Delete exp3 atomically
    del_resp = client.delete(
        f"/api/groups/{group_id}/expenses/{exp3['id']}",
        headers=charlie["headers"],
    )
    assert del_resp.status_code == 204

    # History should have 2 remaining expenses
    history_resp = client.get(f"/api/groups/{group_id}/expenses", headers=alice["headers"])
    assert history_resp.status_code == 200
    assert len(history_resp.json()) == 2

    # Check balances sum to 0 and simplified transfers include payee UPI ID
    bal_resp = client.get(f"/api/groups/{group_id}/balances", headers=alice["headers"])
    assert bal_resp.status_code == 200, bal_resp.text
    bal_data = bal_resp.json()
    balances = bal_data["balances"]
    assert sum(b["net_balance_paise"] for b in balances) == 0

    transfers = bal_data["simplified_transfers"]
    assert len(transfers) >= 1
    for tx in transfers:
        if tx["payee_id"] == alice_id:
            assert tx["payee_upi_id"] == "alice@okaxis"

    # Non-member participant in expense or settlement is rejected
    assert (
        client.post(
            f"/api/groups/{group_id}/expenses",
            headers=alice["headers"],
            json={
                "title": "Bad Member",
                "amount_paise": 1000,
                "paid_by": eve_id,
                "split_type": "equal",
                "participant_ids": [alice_id, bob_id],
            },
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            headers=alice["headers"],
            json={"payer_id": eve_id, "payee_id": alice_id, "amount_paise": 500},
        ).status_code
        == 400
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            headers=alice["headers"],
            json={"payer_id": alice_id, "payee_id": alice_id, "amount_paise": 500},
        ).status_code
        == 422
    )

    # Record every simplified transfer as a settlement
    for tx in transfers:
        settle_resp = client.post(
            f"/api/groups/{group_id}/settlements",
            headers=alice["headers"],
            json={
                "payer_id": tx["payer_id"],
                "payee_id": tx["payee_id"],
                "amount_paise": tx["amount_paise"],
            },
        )
        assert settle_resp.status_code == 201, settle_resp.text

    # Settlement history matches recorded transfers
    settlements_list = client.get(
        f"/api/groups/{group_id}/settlements",
        headers=bob["headers"],
    )
    assert settlements_list.status_code == 200
    assert len(settlements_list.json()) == len(transfers)

    # Final balances must all be strictly 0 and simplified_transfers empty
    final_bal_resp = client.get(f"/api/groups/{group_id}/balances", headers=charlie["headers"])
    assert final_bal_resp.status_code == 200
    final_data = final_bal_resp.json()
    assert all(b["net_balance_paise"] == 0 for b in final_data["balances"])
    assert final_data["simplified_transfers"] == []

    # CSV export: non-member rejected, member gets valid CSV containing expenses & settlements
    assert client.get(f"/api/groups/{group_id}/export.csv", headers=eve["headers"]).status_code == 403
    csv_resp = client.get(f"/api/groups/{group_id}/export.csv", headers=alice["headers"])
    assert csv_resp.status_code == 200
    assert csv_resp.headers["content-type"].startswith("text/csv")
    csv_lines = [line for line in csv_resp.text.strip().splitlines() if line]
    assert csv_lines[0].startswith("record_type,id,created_at,title_or_note")
    assert any("Chai & Maggi" in line and "100.00" in line for line in csv_lines)
    assert any(line.startswith("settlement,") for line in csv_lines)
