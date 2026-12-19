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


def test_groups_lifecycle_and_permissions():
    assert client.get("/groups").status_code == 401

    user1, token1 = _register_and_login("Alice", "alice@example.com")
    user2, token2 = _register_and_login("Bob", "bob@example.com")
    _, token3 = _register_and_login("Charlie", "charlie@example.com")

    h1 = {"Authorization": f"Bearer {token1}"}
    h2 = {"Authorization": f"Bearer {token2}"}
    h3 = {"Authorization": f"Bearer {token3}"}

    created = client.post("/groups", json={"name": "Goa Trip"}, headers=h1)
    assert created.status_code == 201
    group = created.json()
    group_id = group["id"]
    invite_code = group["invite_code"]
    assert group["created_by"] == user1["id"]

    members = client.get(f"/groups/{group_id}/members", headers=h1)
    assert members.status_code == 200
    assert [m["id"] for m in members.json()] == [user1["id"]]

    joined = client.post("/groups/join", json={"invite_code": invite_code}, headers=h2)
    assert joined.status_code == 200
    assert joined.json()["id"] == group_id

    dup_join = client.post("/groups/join", json={"invite_code": invite_code}, headers=h2)
    assert dup_join.status_code == 409

    bad_join = client.post("/groups/join", json={"invite_code": "NOPE1234"}, headers=h2)
    assert bad_join.status_code == 404

    bob_groups = client.get("/groups", headers=h2)
    assert bob_groups.status_code == 200
    assert [g["id"] for g in bob_groups.json()] == [group_id]

    forbidden = client.get(f"/groups/{group_id}/members", headers=h3)
    assert forbidden.status_code == 403

    members_after = client.get(f"/groups/{group_id}/members", headers=h2)
    assert members_after.status_code == 200
    assert {m["id"] for m in members_after.json()} == {user1["id"], user2["id"]}