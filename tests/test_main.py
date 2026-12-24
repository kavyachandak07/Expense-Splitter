
def test_health_check(client):
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_signup_and_login(client):
    response = client.post(
        "/api/signup",
        json={
            "name": "Test User",
            "email": "test@example.com",
            "password": "secret123",
        },
    )
    assert response.status_code == 200

    response = client.post(
        "/api/login",
        json={
            "email": "test@example.com",
            "password": "secret123",
        },
    )
    assert response.status_code == 200
    assert "token" in response.json()


def test_wrong_password(client):
    client.post(
        "/api/signup",
        json={
            "name": "Test User",
            "email": "wrongpass@example.com",
            "password": "secret123",
        },
    )

    response = client.post(
        "/api/login",
        json={
            "email": "wrongpass@example.com",
            "password": "incorrect",
        },
    )
    assert response.status_code == 401


def test_me_and_logout(client):
    # Create an account
    response = client.post(
        "/api/signup",
        json={
            "name": "Me Test",
            "email": "me@example.com",
            "password": "secret123",
        },
    )
    assert response.status_code == 200

    # Log in
    response = client.post(
        "/api/login",
        json={
            "email": "me@example.com",
            "password": "secret123",
        },
    )
    assert response.status_code == 200
    token = response.json()["token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Check the logged-in user
    response = client.get("/api/me", headers=headers)
    assert response.status_code == 200
    assert response.json()["name"] == "Me Test"
    assert response.json()["email"] == "me@example.com"

    # Log out
    response = client.post("/api/logout", headers=headers)
    assert response.status_code == 200
    assert response.json() == {"ok": True}

    # Confirm the token no longer works
    response = client.get("/api/me", headers=headers)
    assert response.status_code == 401

def test_home_page_is_served(client):
    response = client.get("/")
    assert response.status_code == 200
    assert "SplitUp" in response.text
