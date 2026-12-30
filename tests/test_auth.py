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


def test_register_login_and_me():
    reg = client.post(
        "/register",
        json={"name": "Shubham", "username": "shubham_dev", "password": "secret123"},
    )
    assert reg.status_code == 201
    user = reg.json()
    assert user["username"] == "shubham_dev"
    assert user["email"] is None

    dup = client.post(
        "/register",
        json={"name": "Other", "username": "SHUBHAM_DEV", "password": "secret123"},
    )
    assert dup.status_code == 409

    login = client.post(
        "/login",
        json={"username": "shubham_dev", "password": "secret123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    me = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["id"] == user["id"]
    assert me.json()["username"] == "shubham_dev"