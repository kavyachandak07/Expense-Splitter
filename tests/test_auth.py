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


def test_register_login_and_me():
    reg = client.post(
        "/register",
        json={"name": "Shubham", "email": "shubham@example.com", "password": "secret123"},
    )
    assert reg.status_code == 201
    user = reg.json()
    assert user["email"] == "shubham@example.com"
    assert "password_hash" not in user

    dup = client.post(
        "/register",
        json={"name": "Shubham", "email": "shubham@example.com", "password": "secret123"},
    )
    assert dup.status_code == 409

    login = client.post(
        "/login",
        json={"email": "shubham@example.com", "password": "secret123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]

    bad_login = client.post(
        "/login",
        json={"email": "shubham@example.com", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    unauth = client.get("/me")
    assert unauth.status_code == 401

    me = client.get("/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["id"] == user["id"]