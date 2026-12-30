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
    reg = client.post("/register", json={"name": name, "username": username, "password": password})
    assert reg.status_code == 201
    login = client.post("/login", json={"username": username, "password": password})
    assert login.status_code == 200
    return reg.json(), login.json()["access_token"]


def test_leader_invite_missing_user_and_accept_flow():
    leader, leader_token = _register_and_login("Leader", "leader_1")
    friend, friend_token = _register_and_login("Friend", "friend_2")
    leader_headers = {"Authorization": f"Bearer {leader_token}"}
    friend_headers = {"Authorization": f"Bearer {friend_token}"}

    group = client.post("/groups", json={"name": "Hostel"}, headers=leader_headers)
    assert group.status_code == 201
    group_id = group.json()["id"]

    # Unknown username returns 404 with "User does not exist"
    missing = client.post(
        f"/groups/{group_id}/invites",
        json={"username": "no_such_user"},
        headers=leader_headers,
    )
    assert missing.status_code == 404
    assert missing.json()["detail"] == "User does not exist"

    # Valid invite creates pending invite
    inv = client.post(
        f"/groups/{group_id}/invites",
        json={"username": "friend_2"},
        headers=leader_headers,
    )
    assert inv.status_code == 201
    invite_id = inv.json()["id"]

    # Friend sees incoming invite and accepts
    incoming = client.get("/invites/incoming", headers=friend_headers)
    assert incoming.status_code == 200
    assert len(incoming.json()) == 1
    assert incoming.json()[0]["id"] == invite_id

    acc = client.post(f"/invites/{invite_id}/accept", headers=friend_headers)
    assert acc.status_code == 200

    # Friend is now a member of the group
    members = client.get(f"/groups/{group_id}/members", headers=leader_headers)
    assert members.status_code == 200
    member_ids = {m.get("user_id", m.get("id")) for m in members.json()}
    assert leader["id"] in member_ids
    assert friend["id"] in member_ids