import uuid

from fastapi.testclient import TestClient

from app.main import app


def browser():
    # https, because the live site only sends the login cookie over HTTPS.
    return TestClient(app, base_url="https://testserver")


def new_name():
    return "u" + uuid.uuid4().hex[:10]


def signup(client, username, password="password123"):
    return client.post("/api/signup", json={"username": username, "name": "Asha", "password": password})


def test_signup_logs_you_in_and_hides_the_password():
    client, username = browser(), new_name()
    response = signup(client, username)
    assert response.status_code == 201
    assert "password" not in response.text
    assert client.get("/api/me").json()["username"] == username


def test_username_cannot_be_taken_twice():
    username = new_name()
    signup(browser(), username)
    assert signup(browser(), username.upper()).status_code == 409


def test_short_password_is_rejected():
    assert signup(browser(), new_name(), "short").status_code == 400


def test_login_logout():
    username = new_name()
    signup(browser(), username)
    client = browser()
    wrong = client.post("/api/login", json={"username": username, "password": "wrongpass"})
    assert wrong.status_code == 401
    right = client.post("/api/login", json={"username": username, "password": "password123"})
    assert right.status_code == 200
    client.post("/api/logout", json={})
    assert client.get("/api/me").status_code == 401
