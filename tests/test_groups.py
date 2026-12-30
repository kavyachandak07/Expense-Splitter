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


def test_groups_lifecycle_and_permissions():
    assert client.get("/groups").status_code == 401

    user1, token1 = _register_and_login("Alice", "alice_u")
    user2, token2 = _register_and_login("Bob", "bob_u")

    h1 = {"Authorization": f"Bearer {token1}"}
    h2 = {"Authorization": f"Bearer {token2}"}

    created = client.post("/groups", json={"name": "Hostel"}, headers=h1)
    assert created.status_code == 201
    group = created.json()
    group_id = group["id"]
    invite_code = group["invite_code"]

    # Non-member cannot view members
    assert client.get(f"/groups/{group_id}/members", headers=h2).status_code == 403

    # Join via invite code
    joined = client.post("/groups/join", json={"invite_code": invite_code}, headers=h2)
    assert joined.status_code == 200

    members = client.get(f"/groups/{group_id}/members", headers=h1)
    assert members.status_code == 200
    member_ids = {m["user_id"] for m in members.json()}
    assert member_ids == {user1["id"], user2["id"]}