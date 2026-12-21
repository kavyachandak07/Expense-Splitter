
import os
import tempfile
import shutil

import pytest
from fastapi.testclient import TestClient

from app import db
from app.main import app


@pytest.fixture()
def client(monkeypatch):
    # Each test gets its own database.
    temp_dir = tempfile.mkdtemp()
    path = os.path.join(temp_dir, "test.db")
    monkeypatch.setattr(db, "DB_PATH", path)

    db.init_db()

    with TestClient(app) as test_client:
        yield test_client

    shutil.rmtree(temp_dir, ignore_errors=True)


@pytest.fixture()
def make_user(client):
    """Create a user, log in, and return the authorization header."""

    def _make(name):
        email = f"{name}@test.com"

        signup_response = client.post(
            "/api/signup",
            json={
                "name": name,
                "email": email,
                "password": "secret123",
            },
        )
        assert signup_response.status_code == 200

        response = client.post(
            "/api/login",
            json={"email": email, "password": "secret123"},
        )
        assert response.status_code == 200

        return {
            "Authorization": "Bearer " + response.json()["token"]
        }

    return _make
