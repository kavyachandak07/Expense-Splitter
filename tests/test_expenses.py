from fastapi.testclient import TestClient

from app.db import get_conn, init_db
from app.main import app


def setup_function():
    init_db()
    conn = get_conn()
    try:
        for table in ("payments", "splits", "expenses", "members", "expense_groups", "users"):
            conn.execute(f"DELETE FROM {table}")
        conn.commit()
    finally:
        conn.close()


client = TestClient(app)


def _register_and_login(name: str, email: str, password: str = "secret123") -> tuple[dict, str]:
    reg = client.post("/register", json={"name": name, "email": email, "password": password})
    assert reg.status_code == 201
    login = client.post("/login", json={"email": email, "password": password})
    assert login.status_code == 200
    return reg.json(), login.json()["access_token"]


def test_expenses_equal_remainder_custom_and_permissions():
    u1, t1 = _register_and_login("Alice", "alice@example.com")
    u2, t2 = _register_and_login("Bob", "bob@example.com")
    u3, t3 = _register_and_login("Charlie", "charlie@example.com")
    _, t4 = _register_and_login("Dave", "dave@example.com")

    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}
    h3 = {"Authorization": f"Bearer {t3}"}
    h4 = {"Authorization": f"Bearer {t4}"}

    assert client.get("/groups/1/expenses").status_code == 401

    group = client.post("/groups", json={"name": "Dinner"}, headers=h1).json()
    gid = group["id"]
    client.post("/groups/join", json={"invite_code": group["invite_code"]}, headers=h2)
    client.post("/groups/join", json={"invite_code": group["invite_code"]}, headers=h3)

    assert client.get(f"/groups/{gid}/expenses", headers=h4).status_code == 403
    assert client.post(
        f"/groups/{gid}/expenses",
        json={"description": "Cab", "amount_paise": 300, "split_type": "equal"},
        headers=h4,
    ).status_code == 403

    eq = client.post(
        f"/groups/{gid}/expenses",
        json={"description": "Snacks", "amount_paise": 100, "split_type": "equal"},
        headers=h1,
    )
    assert eq.status_code == 201
    assert sum(s["share_paise"] for s in eq.json()["splits"]) == 100

    bad_custom = client.post(
        f"/groups/{gid}/expenses",
        json={
            "description": "Hotel",
            "amount_paise": 1000,
            "split_type": "custom",
            "splits": [
                {"user_id": u1["id"], "share_paise": 400},
                {"user_id": u2["id"], "share_paise": 400},
            ],
        },
        headers=h1,
    )
    assert bad_custom.status_code == 422

    good_custom = client.post(
        f"/groups/{gid}/expenses",
        json={
            "description": "Hotel",
            "amount_paise": 1000,
            "split_type": "custom",
            "splits": [
                {"user_id": u1["id"], "share_paise": 500},
                {"user_id": u2["id"], "share_paise": 300},
                {"user_id": u3["id"], "share_paise": 200},
            ],
        },
        headers=h2,
    )
    assert good_custom.status_code == 201

    listed = client.get(f"/groups/{gid}/expenses", headers=h2)
    assert listed.status_code == 200
    assert len(listed.json()) == 2