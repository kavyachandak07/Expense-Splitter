
import os
import tempfile

import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app


@pytest.fixture()
def client(monkeypatch):
    # Each test gets its own database.
    path = os.path.join(tempfile.mkdtemp(), "test.db")
    monkeypatch.setattr(db, "DB_PATH", path)
    db.init_db()
    return TestClient(app)


@pytest.fixture()
def make_user(client):
    """Create a user, log in, and return the authorization header."""

    def _make(name):
        email = f"{name}@test.com"
        client.post(
            "/api/signup",
            json={
                "name": name,
                "email": email,
                "password": "secret123",
            },
        )
        response = client.post(
            "/api/login",
            json={"email": email, "password": "secret123"},
        )
        return {"Authorization": "Bearer " + response.json()["token"]}

    return _make
