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


def test_payments_and_net_balances():
    u1, t1 = _register_and_login("Alice", "alice@example.com")
    u2, t2 = _register_and_login("Bob", "bob@example.com")
    _, t3 = _register_and_login("Charlie", "charlie@example.com")

    h1 = {"Authorization": f"Bearer {t1}"}
    h2 = {"Authorization": f"Bearer {t2}"}
    h3 = {"Authorization": f"Bearer {t3}"}

    assert client.get("/groups/1/balances").status_code == 401

    group = client.post("/groups", json={"name": "Trip"}, headers=h1).json()
    gid = group["id"]
    client.post("/groups/join", json={"invite_code": group["invite_code"]}, headers=h2)

    assert client.get(f"/groups/{gid}/balances", headers=h3).status_code == 403
    assert client.post(
        f"/groups/{gid}/payments",
        json={"to_user": u1["id"], "amount_paise": 500},
        headers=h3,
    ).status_code == 403

    exp = client.post(
        f"/groups/{gid}/expenses",
        json={"description": "Lunch", "amount_paise": 1000, "split_type": "equal"},
        headers=h1,
    )
    assert exp.status_code == 201

    assert client.post(
        f"/groups/{gid}/payments",
        json={"to_user": u1["id"], "amount_paise": 100},
        headers=h1,
    ).status_code == 422

    pay = client.post(
        f"/groups/{gid}/payments",
        json={"to_user": u1["id"], "amount_paise": 500},
        headers=h2,
    )
    assert pay.status_code == 201

    balances = client.get(f"/groups/{gid}/balances", headers=h1)
    assert balances.status_code == 200
    by_user = {b["user_id"]: b for b in balances.json()}
    assert by_user[u1["id"]]["net_balance_paise"] == 0
    assert by_user[u2["id"]]["net_balance_paise"] == 0

    payments_list = client.get(f"/groups/{gid}/payments", headers=h2)
    assert payments_list.status_code == 200
    assert len(payments_list.json()) == 1