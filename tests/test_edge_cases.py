from datetime import datetime, timedelta, timezone
import os
import sqlite3

from fastapi.testclient import TestClient
import jwt

from app.auth import ALGORITHM, SECRET_KEY
from app.db import get_conn, init_db
from app.main import app
from app.payments import compute_settlement_plan

client = TestClient(app)


def setup_function():
    init_db()
    with get_conn() as conn:
        for table in (
            "group_invites",
            "payments",
            "splits",
            "expenses",
            "members",
            "expense_groups",
            "users",
        ):
            conn.execute(f"DELETE FROM {table}")


def _register_and_login(
    name: str,
    username: str,
    password: str = "secret123",
    email: str | None = None,
) -> tuple[dict, str]:
    payload = {"name": name, "username": username, "password": password}
    if email is not None:
        payload["email"] = email
    reg = client.post("/register", json=payload)
    assert reg.status_code == 201
    login = client.post("/login", json={"username": username, "password": password})
    assert login.status_code == 200
    return reg.json(), login.json()["access_token"]


def _create_group_with_members(names: list[tuple[str, str]]) -> tuple[int, list[tuple[dict, dict]]]:
    users_and_headers = []
    for name, username in names:
        user, token = _register_and_login(name, username)
        users_and_headers.append((user, {"Authorization": f"Bearer {token}"}))

    leader_headers = users_and_headers[0][1]
    group = client.post("/groups", json={"name": "Test Group"}, headers=leader_headers)
    assert group.status_code == 201
    group_id = group.json()["id"]
    invite_code = group.json()["invite_code"]

    for _, headers in users_and_headers[1:]:
        joined = client.post("/groups/join", json={"invite_code": invite_code}, headers=headers)
        assert joined.status_code == 200

    return group_id, users_and_headers


def test_overpayment_flips_net_balances():
    group_id, users = _create_group_with_members([("Asha", "asha_u"), ("Bala", "bala_u")])
    u1, h1 = users[0]
    u2, h2 = users[1]

    exp = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Mess bill",
            "amount_paise": 3001,
            "paid_by": u1["id"],
            "split_type": "equal",
        },
        headers=h1,
    )
    assert exp.status_code == 201
    splits = {s["user_id"]: s["share_paise"] for s in exp.json()["splits"]}
    assert splits[u1["id"]] == 1501
    assert splits[u2["id"]] == 1500

    pay = client.post(
        f"/groups/{group_id}/payments",
        json={"from_user": u2["id"], "to_user": u1["id"], "amount_paise": 1501},
        headers=h2,
    )
    assert pay.status_code == 201

    balances = {r["user_id"]: r["net_paise"] for r in client.get(f"/groups/{group_id}/balances", headers=h1).json()}
    assert balances[u1["id"]] == -1
    assert balances[u2["id"]] == 1

    settle = client.get(f"/groups/{group_id}/settle-up", headers=h1)
    assert settle.status_code == 200
    assert settle.json() == [{"from_user": u1["id"], "to_user": u2["id"], "amount_paise": 1}]


def test_settle_up_heap_minimizes_transfers():
    # Example 1: A +50, B -20, C -30 -> 2 payments
    plan1 = compute_settlement_plan(
        [
            {"user_id": 1, "net_paise": 5000},
            {"user_id": 2, "net_paise": -2000},
            {"user_id": 3, "net_paise": -3000},
        ]
    )
    assert len(plan1) == 2
    assert plan1 == [
        {"from_user": 3, "to_user": 1, "amount_paise": 3000},
        {"from_user": 2, "to_user": 1, "amount_paise": 2000},
    ]

    # Example 2: Heap beats naive two-pointer order (2 payments instead of 3)
    plan2 = compute_settlement_plan(
        [
            {"user_id": 1, "net_paise": 5000},
            {"user_id": 2, "net_paise": 2000},
            {"user_id": 3, "net_paise": -2000},
            {"user_id": 4, "net_paise": -5000},
        ]
    )
    assert len(plan2) == 2
    assert plan2 == [
        {"from_user": 4, "to_user": 1, "amount_paise": 5000},
        {"from_user": 3, "to_user": 2, "amount_paise": 2000},
    ]


def test_settle_up_edge_cases():
    group_id, users = _create_group_with_members([("Solo", "solo_u")])
    u1, h1 = users[0]

    # No expenses yet
    assert client.get(f"/groups/{group_id}/settle-up", headers=h1).json() == []

    # Single member expense -> net 0 -> 0 payments
    exp = client.post(
        f"/groups/{group_id}/expenses",
        json={"description": "Tea", "amount_paise": 500, "paid_by": u1["id"], "split_type": "equal"},
        headers=h1,
    )
    assert exp.status_code == 201
    assert client.get(f"/groups/{group_id}/settle-up", headers=h1).json() == []

    # Two members paying equal amounts -> net 0 -> 0 payments
    group2, u2_list = _create_group_with_members([("P1", "p1_user"), ("P2", "p2_user")])
    p1, hp1 = u2_list[0]
    p2, hp2 = u2_list[1]
    assert client.post(
        f"/groups/{group2}/expenses",
        json={"description": "Lunch", "amount_paise": 2000, "paid_by": p1["id"], "split_type": "equal"},
        headers=hp1,
    ).status_code == 201
    assert client.post(
        f"/groups/{group2}/expenses",
        json={"description": "Dinner", "amount_paise": 2000, "paid_by": p2["id"], "split_type": "equal"},
        headers=hp2,
    ).status_code == 201
    assert client.get(f"/groups/{group2}/settle-up", headers=hp1).json() == []


def test_non_member_rejected_on_balances_payments_and_settle_up():
    group_id, users = _create_group_with_members([("Member", "member_u")])
    m1, hm1 = users[0]
    outsider, outsider_token = _register_and_login("Outsider", "outsider_u")
    ho = {"Authorization": f"Bearer {outsider_token}"}

    assert client.get(f"/groups/{group_id}/balances", headers=ho).status_code == 403
    assert client.get(f"/groups/{group_id}/payments", headers=ho).status_code == 403
    assert client.get(f"/groups/{group_id}/settle-up", headers=ho).status_code == 403
    assert (
        client.post(
            f"/groups/{group_id}/payments",
            json={"from_user": outsider["id"], "to_user": m1["id"], "amount_paise": 100},
            headers=ho,
        ).status_code
        == 403
    )


def test_zero_negative_and_self_payment_validation():
    group_id, users = _create_group_with_members([("A1", "a1_user"), ("B1", "b1_user")])
    u1, h1 = users[0]
    u2, _ = users[1]

    for bad_amount in (0, -100):
        assert (
            client.post(
                f"/groups/{group_id}/expenses",
                json={"description": "Bad", "amount_paise": bad_amount, "paid_by": u1["id"]},
                headers=h1,
            ).status_code
            == 422
        )
        assert (
            client.post(
                f"/groups/{group_id}/payments",
                json={"from_user": u2["id"], "to_user": u1["id"], "amount_paise": bad_amount},
                headers=h1,
            ).status_code
            == 422
        )

    assert (
        client.post(
            f"/groups/{group_id}/payments",
            json={"from_user": u1["id"], "to_user": u1["id"], "amount_paise": 100},
            headers=h1,
        ).status_code
        == 422
    )


def test_custom_split_and_equal_edge_cases():
    group_id, users = _create_group_with_members([("U1", "u1_user"), ("U2", "u2_user")])
    u1, h1 = users[0]
    u2, _ = users[1]
    outsider, _ = _register_and_login("Out", "out_user")

    # Zero share is allowed in custom split when total matches
    zero_ok = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Just for U1",
            "amount_paise": 1000,
            "paid_by": u1["id"],
            "split_type": "custom",
            "splits": [
                {"user_id": u1["id"], "share_paise": 1000},
                {"user_id": u2["id"], "share_paise": 0},
            ],
        },
        headers=h1,
    )
    assert zero_ok.status_code == 201

    # Mismatched sum still returns 400 (existing API contract)
    mismatch = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Mismatch",
            "amount_paise": 1000,
            "paid_by": u1["id"],
            "split_type": "custom",
            "splits": [
                {"user_id": u1["id"], "share_paise": 500},
                {"user_id": u2["id"], "share_paise": 499},
            ],
        },
        headers=h1,
    )
    assert mismatch.status_code == 400

    # Empty member_ids is rejected instead of silently splitting across everyone
    empty_members = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "No one",
            "amount_paise": 500,
            "paid_by": u1["id"],
            "split_type": "equal",
            "member_ids": [],
        },
        headers=h1,
    )
    assert empty_members.status_code == 422

    # Non-member paid_by returns 422
    bad_payer = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Bad payer",
            "amount_paise": 500,
            "paid_by": outsider["id"],
            "split_type": "equal",
        },
        headers=h1,
    )
    assert bad_payer.status_code == 422


def test_auth_and_invite_edge_cases():
    # Multiple NULL emails are allowed; duplicate email returns 409
    _register_and_login("E1", "e1_user", email=None)
    _register_and_login("E2", "e2_user", email=None)
    _register_and_login("E3", "e3_user", email="same@college.edu")
    dup_email = client.post(
        "/register",
        json={"name": "E4", "username": "e4_user", "password": "secret123", "email": "SAME@college.edu"},
    )
    assert dup_email.status_code == 409

    # Wrong password returns 401 with real detail
    bad_login = client.post("/login", json={"username": "e1_user", "password": "wrongpassword"})
    assert bad_login.status_code == 401
    assert bad_login.json()["detail"] == "Invalid username or password"

    # Expired token returns 401
    expired = jwt.encode(
        {"sub": "1", "exp": datetime.now(timezone.utc) - timedelta(minutes=5)},
        SECRET_KEY,
        algorithm=ALGORITHM,
    )
    assert client.get("/me", headers={"Authorization": f"Bearer {expired}"}).status_code == 401

    # Invite permissions and double-accept/decline
    leader, leader_tok = _register_and_login("Lead", "lead_inv")
    member, member_tok = _register_and_login("Mem", "mem_inv")
    other, other_tok = _register_and_login("Oth", "oth_inv")
    hl = {"Authorization": f"Bearer {leader_tok}"}
    hm = {"Authorization": f"Bearer {member_tok}"}
    ho = {"Authorization": f"Bearer {other_tok}"}

    gid = client.post("/groups", json={"name": "Room 101"}, headers=hl).json()["id"]
    inv = client.post(f"/groups/{gid}/invites", json={"username": "mem_inv"}, headers=hl)
    assert inv.status_code == 201
    inv_id = inv.json()["id"]

    # Wrong person cannot accept or decline
    assert client.post(f"/invites/{inv_id}/accept", headers=ho).status_code == 403
    assert client.post(f"/invites/{inv_id}/decline", headers=ho).status_code == 403

    # Accept once succeeds; second accept returns 409
    assert client.post(f"/invites/{inv_id}/accept", headers=hm).status_code == 200
    assert client.post(f"/invites/{inv_id}/accept", headers=hm).status_code == 409

    # Non-leader member cannot send invites
    assert client.post(f"/groups/{gid}/invites", json={"username": "oth_inv"}, headers=hm).status_code == 403

    # Decline then accept returns 409
    inv2 = client.post(f"/groups/{gid}/invites", json={"username": "oth_inv"}, headers=hl).json()["id"]
    assert client.post(f"/invites/{inv2}/decline", headers=ho).status_code == 200
    assert client.post(f"/invites/{inv2}/accept", headers=ho).status_code == 409


def test_init_db_idempotent_fresh_and_legacy(tmp_path, monkeypatch):
    legacy_db = tmp_path / "legacy.db"
    monkeypatch.setenv("SPLITUP_DB_PATH", str(legacy_db))

    # Build a legacy schema matching old splitup.db (composite PK members, email NOT NULL, no created_by)
    conn = sqlite3.connect(legacy_db)
    conn.execute(
        "CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)"
    )
    conn.execute(
        "CREATE TABLE expense_groups (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, invite_code TEXT NOT NULL UNIQUE)"
    )
    conn.execute(
        "CREATE TABLE members (group_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY (group_id, user_id), FOREIGN KEY (group_id) REFERENCES expense_groups(id), FOREIGN KEY (user_id) REFERENCES users(id))"
    )
    conn.execute("INSERT INTO users (name, email, password_hash) VALUES ('Old', 'old@example.com', 'hash')")
    conn.execute("INSERT INTO expense_groups (name, invite_code) VALUES ('OldGroup', 'OLD12345')")
    conn.execute("INSERT INTO members (group_id, user_id) VALUES (1, 1)")
    conn.commit()
    conn.close()

    init_db()
    init_db()

    with get_conn() as c:
        user_cols = {r["name"]: r for r in c.execute("PRAGMA table_info(users)").fetchall()}
        assert user_cols["username"]["notnull"] == 1
        assert user_cols["email"]["notnull"] == 0
        assert c.execute("SELECT created_by FROM expense_groups WHERE id = 1").fetchone()[0] == 1
        assert c.execute("PRAGMA foreign_key_check").fetchall() == []
        indexes = {r["name"] for r in c.execute("SELECT name FROM sqlite_master WHERE type='index'").fetchall()}
        assert "idx_members_user_id" in indexes
        assert "idx_expenses_group_id" in indexes
        assert "idx_payments_group_id" in indexes
        assert "idx_group_invites_incoming" in indexes


def test_health_and_sql_injection_safety():
    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    _, token = _register_and_login("Safe", "safe_u")
    headers = {"Authorization": f"Bearer {token}"}
    gid = client.post("/groups", json={"name": "Hostel"}, headers=headers).json()["id"]

    payload_desc = "'; DROP TABLE expenses; --"
    exp = client.post(
        f"/groups/{gid}/expenses",
        json={"description": payload_desc, "amount_paise": 250},
        headers=headers,
    )
    assert exp.status_code == 201
    assert exp.json()["description"] == payload_desc
    assert len(client.get(f"/groups/{gid}/expenses", headers=headers).json()) == 1
