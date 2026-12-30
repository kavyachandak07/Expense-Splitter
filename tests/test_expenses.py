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


def test_expenses_equal_remainder_custom_and_permissions():
    u1, t1 = _register_and_login("Alice", "alice_u")
    u2, t2 = _register_and_login("Bob", "bob_u")
    u3, t3 = _register_and_login("Charlie", "charlie_u")

    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}
    h3 = {"Authorization": f"Bearer {t3}"}

    group = client.post("/groups", json={"name": "Trip"}, headers=h1)
    assert group.status_code == 201
    group_id = group.json()["id"]
    code = group.json()["invite_code"]

    assert client.post("/groups/join", json={"invite_code": code}, headers=h2).status_code == 200

    # Non-member cannot add expense
    forbidden = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Snack",
            "amount_paise": 3000,
            "paid_by": u3["id"],
            "split_type": "equal",
        },
        headers=h3,
    )
    assert forbidden.status_code == 403

    # Equal split with 100 paise across 2 members -> 50 each
    eq = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Auto",
            "amount_paise": 100,
            "paid_by": u1["id"],
            "split_type": "equal",
        },
        headers=h1,
    )
    assert eq.status_code == 201

    # Custom split must match total
    bad_custom = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Dinner",
            "amount_paise": 1000,
            "paid_by": u1["id"],
            "split_type": "custom",
            "splits": [
                {"user_id": u1["id"], "share_paise": 400},
                {"user_id": u2["id"], "share_paise": 400},
            ],
        },
        headers=h1,
    )
    assert bad_custom.status_code == 400

    good_custom = client.post(
        f"/groups/{group_id}/expenses",
        json={
            "description": "Dinner",
            "amount_paise": 1000,
            "paid_by": u1["id"],
            "split_type": "custom",
            "splits": [
                {"user_id": u1["id"], "share_paise": 700},
                {"user_id": u2["id"], "share_paise": 300},
            ],
        },
        headers=h1,
    )
    assert good_custom.status_code == 201

    expenses = client.get(f"/groups/{group_id}/expenses", headers=h2)
    assert expenses.status_code == 200
    assert len(expenses.json()) == 2