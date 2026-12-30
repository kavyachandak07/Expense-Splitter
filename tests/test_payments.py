from fastapi.testclient import TestClient

from app.db import get_conn, init_db
from app.main import app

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


def _register_and_login(name: str, username: str, password: str = "secret123") -> tuple[dict, str]:
    reg = client.post(
        "/register",
        json={"name": name, "username": username, "password": password},
    )
    assert reg.status_code == 201
    login = client.post(
        "/login",
        json={"username": username, "password": password},
    )
    assert login.status_code == 200
    return reg.json(), login.json()["access_token"]


def test_payments_and_net_balances():
    u1, t1 = _register_and_login("Alice", "alice_u")
    u2, t2 = _register_and_login("Bob", "bob_u")

    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}

    group = client.post("/groups", json={"name": "Canteen"}, headers=h1)
    assert group.status_code == 201
    group_id = group.json()["id"]
    code = group.json()["invite_code"]

    assert client.post("/groups/join", json={"invite_code": code}, headers=h2).status_code == 200

    exp = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Tea",
            "amount_paise": 10000,
            "paid_by": u1["id"],
            "split_type": "equal",
        },
        headers=h1,
    )
    assert exp.status_code == 201

    balances = client.get(f"/groups/{group_id}/balances", headers=h1)
    assert balances.status_code == 200
    bal_map = {row["user_id"]: row["net_paise"] for row in balances.json()}
    assert bal_map[u1["id"]] == 5000
    assert bal_map[u2["id"]] == -5000

    pay = client.post(
        f"/groups/{group_id}/payments",
        json={"from_user": u2["id"], "to_user": u1["id"], "amount_paise": 5000},
        headers=h2,
    )
    assert pay.status_code == 201

    settled = client.get(f"/groups/{group_id}/balances", headers=h1)
    assert settled.status_code == 200
    settled_map = {row["user_id"]: row["net_paise"] for row in settled.json()}
    assert settled_map[u1["id"]] == 0
    assert settled_map[u2["id"]] == 0