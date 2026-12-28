from fastapi.testclient import TestClient
import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.settlement import Settlement
from app.services import email_service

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


def _setup_group_with_debt(client: TestClient) -> dict:
    """Alice (admin) pays â‚¹1,000 split with Bob (member). Bob owes Alice â‚¹500."""
    alice, alice_h = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, bob_h = _create_user_and_headers(client, "Bob", "bob@example.com")
    charlie, charlie_h = _create_user_and_headers(client, "Charlie", "charlie@example.com")
    outsider, outsider_h = _create_user_and_headers(client, "Outsider", "outsider@example.com")

    group = client.post(GROUPS_URL, json={"name": "Hostel"}, headers=alice_h).json()
    for user in (bob, charlie):
        r = client.post(
            f"/api/v1/groups/{group['id']}/members",
            json={"email": user["email"]},
            headers=alice_h,
        )
        assert r.status_code == 201

    exp = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Electricity",
            "total_amount": 100000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": alice["id"], "paid_amount": 100000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=alice_h,
    )
    assert exp.status_code == 201

    return {
        "group": group,
        "alice": (alice, alice_h),
        "bob": (bob, bob_h),
        "charlie": (charlie, charlie_h),
        "outsider": (outsider, outsider_h),
    }


def test_settlement_endpoints_require_auth_and_delete_removed(
    client: TestClient,
) -> None:
    """Auth required on all routes, and DELETE /settlements/{id} is removed (405)."""
    assert client.get("/api/v1/groups/1/settlements").status_code == 401
    assert client.post("/api/v1/groups/1/settlements", json={}).status_code == 401
    assert client.get("/api/v1/settlements/1").status_code == 401
    assert client.patch("/api/v1/settlements/1", json={"status": "completed"}).status_code == 401
    assert client.delete("/api/v1/settlements/1").status_code == 405


def test_settlement_permission_matrix_audit_trail_and_immutability(
    client: TestClient,
    db_session: Session,
) -> None:
    """Enforce receiver-only confirmation, immutable completed records, and full audit fields."""
    setup = _setup_group_with_debt(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]  # admin & creditor
    bob, bob_h = setup["bob"]        # member & debtor
    charlie, charlie_h = setup["charlie"]  # third member

    # Regular member cannot record a payment on behalf of someone else
    assert (
        client.post(
            f"/api/v1/groups/{gid}/settlements",
            json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 30000},
            headers=charlie_h,
        ).status_code
        == 403
    )

    # Admin CAN record on behalf of Bob (stored as created_by), always pending
    on_behalf = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 30000},
        headers=alice_h,
    )
    assert on_behalf.status_code == 201
    ob_data = on_behalf.json()
    assert ob_data["created_by"] == alice["id"]
    assert ob_data["payer_id"] == bob["id"]
    assert ob_data["status"] == "pending"

    # Nobody (not even admin) can create directly as completed
    assert (
        client.post(
            f"/api/v1/groups/{gid}/settlements",
            json={
                "payer_id": bob["id"],
                "receiver_id": alice["id"],
                "amount": 10000,
                "status": "completed",
            },
            headers=alice_h,
        ).status_code
        == 422
    )
    assert (
        client.post(
            f"/api/v1/groups/{gid}/settlements",
            json={
                "payer_id": bob["id"],
                "receiver_id": alice["id"],
                "amount": 10000,
                "status": "completed",
            },
            headers=bob_h,
        ).status_code
        == 422
    )

    # DELETE is removed â€” pending settlements MUST be cancelled instead
    assert client.delete(f"/api/v1/settlements/{ob_data['id']}", headers=bob_h).status_code == 405
    assert client.delete(f"/api/v1/settlements/{ob_data['id']}", headers=alice_h).status_code == 405

    # cancellation_reason cannot be passed without status='cancelled'
    assert (
        client.patch(
            f"/api/v1/settlements/{ob_data['id']}",
            json={"cancellation_reason": "Oops"},
            headers=bob_h,
        ).status_code
        == 422
    )

    # Bob cancels the admin-created pending settlement with a reason
    cancel_resp = client.patch(
        f"/api/v1/settlements/{ob_data['id']}",
        json={
            "status": "cancelled",
            "cancellation_reason": "  Incorrect amount entered  ",
        },
        headers=bob_h,
    )
    assert cancel_resp.status_code == 200
    c_data = cancel_resp.json()
    assert c_data["status"] == "cancelled"
    assert c_data["cancelled_by"] == bob["id"]
    assert c_data["cancelled_by_name"] == "Bob"
    assert c_data["cancelled_at"] is not None
    assert c_data["cancellation_reason"] == "Incorrect amount entered"
    assert c_data["confirmed_by"] is None
    assert c_data["confirmed_at"] is None
    # Cancelled record stays permanently in DB
    assert db_session.scalar(select(Settlement).where(Settlement.id == ob_data["id"])) is not None

    # 1. Bob creates a new pending settlement of â‚¹300
    create_resp = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": bob["id"],
            "receiver_id": alice["id"],
            "amount": 30000,
            "notes": "UPI ref #123",
        },
        headers=bob_h,
    )
    assert create_resp.status_code == 201
    s = create_resp.json()
    assert s["status"] == "pending"
    assert s["confirmed_by"] is None
    assert s["confirmed_at"] is None
    assert s["cancelled_by"] is None
    assert s["cancelled_at"] is None
    assert s["cancellation_reason"] is None

    # Pending settlement does NOT alter balances
    bal = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    assert {m["user_id"]: m["net_balance"] for m in bal["members"]}[bob["id"]] == -50000

    # Payer (Bob) and third member (Charlie) CANNOT confirm receipt
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"status": "completed"},
            headers=bob_h,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"status": "completed"},
            headers=charlie_h,
        ).status_code
        == 403
    )

    # 2. Receiver (Alice) confirms receipt -> completed with full audit trail
    comp = client.patch(
        f"/api/v1/settlements/{s['id']}",
        json={"status": "completed"},
        headers=alice_h,
    )
    assert comp.status_code == 200
    comp_data = comp.json()
    assert comp_data["status"] == "completed"
    assert comp_data["confirmed_by"] == alice["id"]
    assert comp_data["confirmed_by_name"] == "Alice"
    assert comp_data["confirmed_at"] is not None
    assert comp_data["settled_at"] is not None

    bal2 = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    by_id2 = {m["user_id"]: m["net_balance"] for m in bal2["members"]}
    assert by_id2[alice["id"]] == 20000
    assert by_id2[bob["id"]] == -20000
    assert bal2["balance_sum_check"] == 0

    # 3. Completed settlement is IMMUTABLE for payer, receiver, and admin (409)
    for headers in (bob_h, alice_h):
        for payload in (
            {"status": "completed"},
            {"status": "cancelled"},
            {"status": "pending"},
            {"notes": "Tampered note"},
        ):
            assert (
                client.patch(
                    f"/api/v1/settlements/{s['id']}",
                    json=payload,
                    headers=headers,
                ).status_code
                == 409
            )
    assert client.delete(f"/api/v1/settlements/{s['id']}", headers=alice_h).status_code == 405

    # Third member gets 403 on completed settlement mutation
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"notes": "Intrusion"},
            headers=charlie_h,
        ).status_code
        == 403
    )


def test_admin_who_is_not_receiver_cannot_confirm_receipt(client: TestClient) -> None:
    """Group admin CANNOT confirm receipt unless the admin is the settlement's receiver."""
    setup = _setup_group_with_debt(client)
    gid = setup["group"]["id"]
    _, alice_h = setup["alice"]  # admin
    bob, bob_h = setup["bob"]
    charlie, charlie_h = setup["charlie"]

    exp = client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Groceries",
            "total_amount": 60000,
            "expense_date": "2026-12-23",
            "payers": [{"user_id": charlie["id"], "paid_amount": 60000}],
            "split_type": "equal",
            "splits": [{"user_id": charlie["id"]}, {"user_id": bob["id"]}],
        },
        headers=charlie_h,
    )
    assert exp.status_code == 201

    pending = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={"payer_id": bob["id"], "receiver_id": charlie["id"], "amount": 20000},
        headers=bob_h,
    ).json()

    assert (
        client.patch(
            f"/api/v1/settlements/{pending['id']}",
            json={"status": "completed"},
            headers=alice_h,
        ).status_code
        == 403
    )

    confirmed = client.patch(
        f"/api/v1/settlements/{pending['id']}",
        json={"status": "completed"},
        headers=charlie_h,
    )
    assert confirmed.status_code == 200
    assert confirmed.json()["confirmed_by"] == charlie["id"]
    assert confirmed.json()["confirmed_at"] is not None


def test_settlement_validations_and_duplicate_pending_protection(
    client: TestClient,
) -> None:
    """Reject invalid amounts, directions, self-payments, non-members, and overlapping pendings."""
    setup = _setup_group_with_debt(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, bob_h = setup["bob"]
    outsider, _ = setup["outsider"]
    url = f"/api/v1/groups/{gid}/settlements"

    for bad_amt in (0, -500, 100.5, True):
        assert (
            client.post(
                url,
                json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": bad_amt},
                headers=bob_h,
            ).status_code
            == 422
        )

    assert (
        client.post(
            url,
            json={"payer_id": bob["id"], "receiver_id": bob["id"], "amount": 1000},
            headers=bob_h,
        ).status_code
        == 422
    )
    assert (
        client.post(
            url,
            json={
                "payer_id": bob["id"],
                "receiver_id": alice["id"],
                "amount": 1000,
                "status": "cancelled",
            },
            headers=bob_h,
        ).status_code
        == 422
    )
    assert (
        client.post(
            url,
            json={"payer_id": outsider["id"], "receiver_id": alice["id"], "amount": 1000},
            headers=alice_h,
        ).status_code
        == 400
    )
    assert (
        client.post(
            url,
            json={"payer_id": alice["id"], "receiver_id": bob["id"], "amount": 1000},
            headers=alice_h,
        ).status_code
        == 400
    )
    assert (
        client.post(
            url,
            json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 60000},
            headers=bob_h,
        ).status_code
        == 400
    )

    assert (
        client.post(
            url,
            json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 40000},
            headers=bob_h,
        ).status_code
        == 201
    )
    assert (
        client.post(
            url,
            json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 20000},
            headers=bob_h,
        ).status_code
        == 409
    )


def test_settlement_authorization_filtering_and_history_preservation(
    client: TestClient,
    db_session: Session,
) -> None:
    """Enforce access controls, status filtering, and permanent cancellation history."""
    setup = _setup_group_with_debt(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, bob_h = setup["bob"]
    charlie, charlie_h = setup["charlie"]
    _, outsider_h = setup["outsider"]

    assert client.get(f"/api/v1/groups/{gid}/settlements", headers=outsider_h).status_code == 403
    assert (
        client.post(
            f"/api/v1/groups/{gid}/settlements",
            json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 10000},
            headers=outsider_h,
        ).status_code
        == 403
    )

    s1 = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 20000},
        headers=bob_h,
    ).json()

    # Third member can VIEW, cannot cancel
    assert client.get(f"/api/v1/settlements/{s1['id']}", headers=charlie_h).status_code == 200
    assert (
        client.patch(
            f"/api/v1/settlements/{s1['id']}",
            json={"status": "cancelled"},
            headers=charlie_h,
        ).status_code
        == 403
    )
    assert client.get(f"/api/v1/settlements/{s1['id']}", headers=outsider_h).status_code == 403

    # Second settlement created pending then confirmed by receiver
    s2 = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 10000},
        headers=bob_h,
    ).json()
    assert (
        client.patch(
            f"/api/v1/settlements/{s2['id']}",
            json={"status": "completed"},
            headers=alice_h,
        ).status_code
        == 200
    )

    # Cancel s1 instead of deleting â€” both records remain permanently
    cancel_s1 = client.patch(
        f"/api/v1/settlements/{s1['id']}",
        json={"status": "cancelled", "cancellation_reason": "Duplicate transfer"},
        headers=alice_h,
    )
    assert cancel_s1.status_code == 200
    assert cancel_s1.json()["cancelled_by"] == alice["id"]
    assert cancel_s1.json()["cancellation_reason"] == "Duplicate transfer"

    cancelled_list = client.get(
        f"/api/v1/groups/{gid}/settlements?status=cancelled", headers=alice_h
    ).json()
    assert cancelled_list["total"] == 1
    assert cancelled_list["items"][0]["id"] == s1["id"]

    completed_list = client.get(
        f"/api/v1/groups/{gid}/settlements?status=completed", headers=alice_h
    ).json()
    assert completed_list["total"] == 1
    assert completed_list["items"][0]["id"] == s2["id"]

    assert db_session.scalar(select(Settlement).where(Settlement.id == s1["id"])) is not None
    assert db_session.scalar(select(Settlement).where(Settlement.id == s2["id"])) is not None


def test_settlement_resend_email_notifications_and_resilience(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Verify Resend notifications fire on create/confirm/cancel with reason and stay resilient."""
    sent_payloads: list[dict] = []

    def _fake_send(payload: dict) -> dict:
        sent_payloads.append(payload)
        return {"id": "email_test_id"}

    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_key")
    monkeypatch.setattr(email_service.resend.Emails, "send", _fake_send)

    setup = _setup_group_with_debt(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]
    bob, bob_h = setup["bob"]

    # Create pending -> notifies receiver (Alice)
    s = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": bob["id"],
            "receiver_id": alice["id"],
            "amount": 20000,
            "notes": "<script>alert(1)</script>",
        },
        headers=bob_h,
    ).json()
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["to"] == ["alice@example.com"]
    assert "â‚¹200.00" in sent_payloads[0]["subject"]
    assert "<script>" not in sent_payloads[0]["html"]
    assert "&lt;script&gt;" in sent_payloads[0]["html"]

    # Confirm receipt -> notifies payer (Bob)
    comp = client.patch(
        f"/api/v1/settlements/{s['id']}",
        json={"status": "completed"},
        headers=alice_h,
    )
    assert comp.status_code == 200
    assert len(sent_payloads) == 2
    assert sent_payloads[1]["to"] == ["bob@example.com"]
    assert "confirmed" in sent_payloads[1]["subject"].lower()

    # Cancel pending with reason -> notifies receiver (Alice) with escaped reason
    s_cancel = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 10000},
        headers=bob_h,
    ).json()
    sent_payloads.clear()
    cancel_resp = client.patch(
        f"/api/v1/settlements/{s_cancel['id']}",
        json={
            "status": "cancelled",
            "cancellation_reason": "Wrong amount <b>oops</b>",
        },
        headers=bob_h,
    )
    assert cancel_resp.status_code == 200
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["to"] == ["alice@example.com"]
    assert "cancelled" in sent_payloads[0]["subject"].lower()
    assert "Wrong amount" in sent_payloads[0]["text"]
    assert "<b>oops</b>" not in sent_payloads[0]["html"]
    assert "&lt;b&gt;oops&lt;/b&gt;" in sent_payloads[0]["html"]

    # Email provider failure must NOT fail or roll back the settlement creation
    def _failing_send(_payload: dict) -> None:
        raise RuntimeError("Resend outage")

    monkeypatch.setattr(email_service.resend.Emails, "send", _failing_send)
    resilient = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={"payer_id": bob["id"], "receiver_id": alice["id"], "amount": 10000},
        headers=bob_h,
    )
    assert resilient.status_code == 201


def test_receiver_initiated_settlement_and_admin_on_behalf_both_sides(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Test receiver-initiated workflow, admin on-behalf of either side, and emails."""
    sent_payloads: list[dict] = []

    def _fake_send(payload: dict) -> dict:
        sent_payloads.append(payload)
        return {"id": "email_two_way"}

    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_key")
    monkeypatch.setattr(email_service.resend.Emails, "send", _fake_send)

    setup = _setup_group_with_debt(client)
    gid = setup["group"]["id"]
    alice, alice_h = setup["alice"]  # admin & creditor (owed â‚¹500 by Bob)
    bob, bob_h = setup["bob"]        # member & debtor
    charlie, charlie_h = setup["charlie"]  # third member

    # --- Scenario B: Receiver (Alice) initiates receipt of â‚¹200 from Bob ---
    # Cannot spoof initiated_by_role='payer' when current user is the receiver
    assert (
        client.post(
            f"/api/v1/groups/{gid}/settlements",
            json={
                "payer_id": bob["id"],
                "receiver_id": alice["id"],
                "amount": 20000,
                "initiated_by_role": "payer",
            },
            headers=alice_h,
        ).status_code
        == 400
    )

    rec_init = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": bob["id"],
            "receiver_id": alice["id"],
            "amount": 20000,
        },
        headers=alice_h,
    )
    assert rec_init.status_code == 201
    s = rec_init.json()
    assert s["status"] == "pending"
    assert s["initiated_by_role"] == "receiver"
    assert s["expected_confirmer_id"] == bob["id"]
    assert s["created_by"] == alice["id"]

    # Payer (Bob) receives the pending email asking to confirm payment sent
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["to"] == ["bob@example.com"]
    assert "payment sent" in sent_payloads[0]["subject"].lower()

    # Receiver (Alice) CANNOT confirm her own record (403)
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"status": "completed"},
            headers=alice_h,
        ).status_code
        == 403
    )
    # Third member (Charlie) CANNOT confirm (403)
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"status": "completed"},
            headers=charlie_h,
        ).status_code
        == 403
    )

    # Payer (Bob) confirms payment sent -> completed, Alice receives confirmation email
    sent_payloads.clear()
    confirm = client.patch(
        f"/api/v1/settlements/{s['id']}",
        json={"status": "completed"},
        headers=bob_h,
    )
    assert confirm.status_code == 200
    assert confirm.json()["status"] == "completed"
    assert confirm.json()["confirmed_by"] == bob["id"]
    assert confirm.json()["confirmed_at"] is not None
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["to"] == ["alice@example.com"]

    # Balances updated: Alice +30000, Bob -30000
    bal = client.get(f"/api/v1/groups/{gid}/balances", headers=alice_h).json()
    by_id = {m["user_id"]: m["net_balance"] for m in bal["members"]}
    assert by_id[alice["id"]] == 30000
    assert by_id[bob["id"]] == -30000

    # --- Admin (Alice) initiates on behalf of receiver (Charlie) for a Bob->Charlie debt ---
    exp2 = client.post(
        f"/api/v1/groups/{gid}/expenses",
        json={
            "description": "Fuel",
            "total_amount": 40000,
            "expense_date": "2026-12-27",
            "payers": [{"user_id": charlie["id"], "paid_amount": 40000}],
            "split_type": "equal",
            "splits": [{"user_id": charlie["id"]}, {"user_id": bob["id"]}],
        },
        headers=charlie_h,
    )
    assert exp2.status_code == 201

    admin_on_behalf_missing_role = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": bob["id"],
            "receiver_id": charlie["id"],
            "amount": 15000,
        },
        headers=alice_h,
    )
    assert admin_on_behalf_missing_role.status_code == 400
    assert "explicitly specify" in admin_on_behalf_missing_role.json()["detail"].lower()

    admin_on_behalf_rec = client.post(
        f"/api/v1/groups/{gid}/settlements",
        json={
            "payer_id": bob["id"],
            "receiver_id": charlie["id"],
            "amount": 15000,
            "initiated_by_role": "receiver",
        },
        headers=alice_h,
    )
    assert admin_on_behalf_rec.status_code == 201
    ar = admin_on_behalf_rec.json()
    assert ar["created_by"] == alice["id"]
    assert ar["payer_id"] == bob["id"]
    assert ar["receiver_id"] == charlie["id"]
    assert ar["initiated_by_role"] == "receiver"
    assert ar["expected_confirmer_id"] == bob["id"]

    # Admin (creator) and receiver (Charlie) CANNOT confirm; payer (Bob) MUST confirm
    assert (
        client.patch(
            f"/api/v1/settlements/{ar['id']}",
            json={"status": "completed"},
            headers=alice_h,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/settlements/{ar['id']}",
            json={"status": "completed"},
            headers=charlie_h,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/settlements/{ar['id']}",
            json={"status": "completed"},
            headers=bob_h,
        ).status_code
        == 200
    )


def test_exact_nihar_receiver_initiated_reproduction_and_cross_group_isolation(
    client: TestClient,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Reproduce exact Nihar (receiver, regular member) vs Admin Verify (payer) â‚¹266.66 flow
    and verify cross-group admin privileges are strictly isolated."""
    sent_payloads: list[dict] = []

    def _fake_send(payload: dict) -> dict:
        sent_payloads.append(payload)
        return {"id": "email_nihar_repro"}

    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_key")
    monkeypatch.setattr(email_service.resend.Emails, "send", _fake_send)

    admin, admin_h = _create_user_and_headers(
        client, "Admin Verify", "groupadmin_verify@example.com"
    )
    nihar, nihar_h = _create_user_and_headers(
        client, "Nihar", "nihar3816@gmail.com"
    )
    third, third_h = _create_user_and_headers(
        client, "Third Member", "third_member@example.com"
    )

    # Group xyz: Admin Verify is admin, Nihar and Third are regular members
    xyz = client.post(GROUPS_URL, json={"name": "xyz"}, headers=admin_h).json()
    for user in (nihar, third):
        assert (
            client.post(
                f"/api/v1/groups/{xyz['id']}/members",
                json={"email": user["email"]},
                headers=admin_h,
            ).status_code
            == 201
        )

    # Separate group where Third Member IS admin (must grant ZERO admin rights in xyz)
    other_group = client.post(
        GROUPS_URL, json={"name": "Other Group"}, headers=third_h
    ).json()
    assert other_group["my_role"] == "admin"

    # Nihar pays â‚¹800.00 split equally 3 ways -> Admin Verify owes Nihar at least â‚¹266.66
    exp = client.post(
        f"/api/v1/groups/{xyz['id']}/expenses",
        json={
            "description": "Shared dinner",
            "total_amount": 80000,
            "expense_date": "2026-12-27",
            "payers": [{"user_id": nihar["id"], "paid_amount": 80000}],
            "split_type": "equal",
            "splits": [
                {"user_id": admin["id"]},
                {"user_id": nihar["id"]},
                {"user_id": third["id"]},
            ],
        },
        headers=nihar_h,
    )
    assert exp.status_code == 201

    # Third member (even though admin of Other Group!) CANNOT initiate in xyz
    assert (
        client.post(
            f"/api/v1/groups/{xyz['id']}/settlements",
            json={
                "payer_id": admin["id"],
                "receiver_id": nihar["id"],
                "amount": 26666,
                "status": "pending",
                "initiated_by_role": "receiver",
            },
            headers=third_h,
        ).status_code
        == 403
    )

    # Nihar (regular member, actual receiver) initiates â‚¹266.66 received from Admin Verify
    resp = client.post(
        f"/api/v1/groups/{xyz['id']}/settlements",
        json={
            "payer_id": admin["id"],
            "receiver_id": nihar["id"],
            "amount": 26666,
            "status": "pending",
            "initiated_by_role": "receiver",
        },
        headers=nihar_h,
    )
    assert resp.status_code == 201
    s = resp.json()
    assert s["status"] == "pending"
    assert s["payer_id"] == admin["id"]
    assert s["receiver_id"] == nihar["id"]
    assert s["initiated_by_role"] == "receiver"
    assert s["created_by"] == nihar["id"]
    assert s["expected_confirmer_id"] == admin["id"]

    # Pending email went to Admin Verify
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["to"] == ["groupadmin_verify@example.com"]
    assert "â‚¹266.66" in sent_payloads[0]["subject"]

    # Nihar cannot self-confirm; Third member cannot confirm
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"status": "completed"},
            headers=nihar_h,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/settlements/{s['id']}",
            json={"status": "completed"},
            headers=third_h,
        ).status_code
        == 403
    )

    # Cross-group: cannot create settlement in Other Group referencing xyz balances/members
    assert (
        client.post(
            f"/api/v1/groups/{other_group['id']}/settlements",
            json={
                "payer_id": admin["id"],
                "receiver_id": nihar["id"],
                "amount": 26666,
                "initiated_by_role": "payer",
            },
            headers=third_h,
        ).status_code
        == 400
    )

    # Admin Verify (payer) confirms payment sent -> completed; Nihar receives confirmation email
    sent_payloads.clear()
    confirm = client.patch(
        f"/api/v1/settlements/{s['id']}",
        json={"status": "completed"},
        headers=admin_h,
    )
    assert confirm.status_code == 200
    assert confirm.json()["status"] == "completed"
    assert confirm.json()["confirmed_by"] == admin["id"]
    assert len(sent_payloads) == 1
    assert sent_payloads[0]["to"] == ["nihar3816@gmail.com"]

    # Contradictory payer-supplied role is rejected explicitly
    assert (
        client.post(
            f"/api/v1/groups/{xyz['id']}/settlements",
            json={
                "payer_id": admin["id"],
                "receiver_id": nihar["id"],
                "amount": 1,
                "initiated_by_role": "receiver",
            },
            headers=admin_h,
        ).status_code
        == 400
    )

    # Also verify receiver-initiated works when the receiver IS the group admin
    admin_group = client.post(
        GROUPS_URL, json={"name": "Nihar Admin Group"}, headers=nihar_h
    ).json()
    client.post(
        f"/api/v1/groups/{admin_group['id']}/members",
        json={"email": admin["email"]},
        headers=nihar_h,
    )
    client.post(
        f"/api/v1/groups/{admin_group['id']}/expenses",
        json={
            "description": "Trip cab",
            "total_amount": 53332,
            "expense_date": "2026-12-27",
            "payers": [{"user_id": nihar["id"], "paid_amount": 53332}],
            "split_type": "equal",
            "splits": [{"user_id": nihar["id"]}, {"user_id": admin["id"]}],
        },
        headers=nihar_h,
    )
    admin_rec = client.post(
        f"/api/v1/groups/{admin_group['id']}/settlements",
        json={
            "payer_id": admin["id"],
            "receiver_id": nihar["id"],
            "amount": 26666,
            "initiated_by_role": "receiver",
        },
        headers=nihar_h,
    )
    assert admin_rec.status_code == 201
    assert admin_rec.json()["initiated_by_role"] == "receiver"
    assert admin_rec.json()["expected_confirmer_id"] == admin["id"]
