from datetime import UTC, datetime, timedelta
from urllib.parse import parse_qs, urlparse

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import create_access_token, hash_reset_token, verify_password
from app.models.password_reset import PasswordResetToken
from app.models.user import User

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
ME_URL = "/api/v1/auth/me"
FORGOT_PASSWORD_URL = "/api/v1/auth/forgot-password"
RESET_PASSWORD_URL = "/api/v1/auth/reset-password"


def test_register_success(client: TestClient, db_session: Session) -> None:
    """Registering with valid details creates an Argon2-hashed user and hides password_hash."""
    payload = {
        "name": "Alice Sharma",
        "email": "Alice.Sharma@Example.com",
        "password": "StrongPassword123!",
    }

    response = client.post(REGISTER_URL, json=payload)

    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Alice Sharma"
    assert data["email"] == "alice.sharma@example.com"
    assert "id" in data
    assert "created_at" in data
    assert "updated_at" in data
    assert "password" not in data
    assert "password_hash" not in data

    user = db_session.scalar(
        select(User).where(User.email == "alice.sharma@example.com")
    )
    assert user is not None
    assert user.password_hash.startswith("$argon2")
    assert user.password_hash != payload["password"]
    assert verify_password(payload["password"], user.password_hash) is True


def test_register_duplicate_email_returns_409(client: TestClient) -> None:
    """Registering a duplicate email (including differing case) returns HTTP 409."""
    first_payload = {
        "name": "Bob Verma",
        "email": "bob@example.com",
        "password": "StrongPassword123!",
    }
    first_response = client.post(REGISTER_URL, json=first_payload)
    assert first_response.status_code == 201

    duplicate_payload = {
        "name": "Bob Duplicate",
        "email": "BOB@Example.com",
        "password": "AnotherPassword123!",
    }
    duplicate_response = client.post(REGISTER_URL, json=duplicate_payload)
    assert duplicate_response.status_code == 409
    assert "already exists" in duplicate_response.json()["detail"].lower()


def test_login_success(client: TestClient) -> None:
    """Logging in with valid credentials returns a JWT bearer token."""
    client.post(
        REGISTER_URL,
        json={
            "name": "Carol Singh",
            "email": "carol@example.com",
            "password": "StrongPassword123!",
        },
    )

    response = client.post(
        LOGIN_URL,
        json={
            "email": "Carol@Example.com",
            "password": "StrongPassword123!",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["token_type"] == "bearer"
    assert isinstance(data["access_token"], str)
    assert len(data["access_token"]) > 20


def test_login_incorrect_password_returns_401(client: TestClient) -> None:
    """Logging in with an incorrect password or unknown email returns HTTP 401."""
    client.post(
        REGISTER_URL,
        json={
            "name": "Dave Patel",
            "email": "dave@example.com",
            "password": "CorrectPassword123!",
        },
    )

    wrong_pw_response = client.post(
        LOGIN_URL,
        json={
            "email": "dave@example.com",
            "password": "WrongPassword123!",
        },
    )
    assert wrong_pw_response.status_code == 401
    assert wrong_pw_response.headers.get("www-authenticate") == "Bearer"

    unknown_email_response = client.post(
        LOGIN_URL,
        json={
            "email": "nobody@example.com",
            "password": "CorrectPassword123!",
        },
    )
    assert unknown_email_response.status_code == 401


def test_me_with_valid_token_returns_current_user(client: TestClient) -> None:
    """Accessing /auth/me with a valid JWT returns the authenticated user's profile."""
    reg_response = client.post(
        REGISTER_URL,
        json={
            "name": "Eve Gupta",
            "email": "eve@example.com",
            "password": "StrongPassword123!",
        },
    )
    assert reg_response.status_code == 201
    created_user = reg_response.json()

    login_response = client.post(
        LOGIN_URL,
        json={
            "email": "eve@example.com",
            "password": "StrongPassword123!",
        },
    )
    token = login_response.json()["access_token"]

    me_response = client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {token}"},
    )
    assert me_response.status_code == 200
    me_data = me_response.json()
    assert me_data["id"] == created_user["id"]
    assert me_data["name"] == "Eve Gupta"
    assert me_data["email"] == "eve@example.com"
    assert "password_hash" not in me_data


def test_me_without_token_returns_401(client: TestClient) -> None:
    """Accessing /auth/me without an Authorization header returns HTTP 401."""
    response = client.get(ME_URL)
    assert response.status_code == 401
    assert response.headers.get("www-authenticate") == "Bearer"


def test_me_with_invalid_or_expired_token_returns_401(client: TestClient) -> None:
    """Accessing /auth/me with a malformed, tampered, or expired token returns HTTP 401."""
    reg_response = client.post(
        REGISTER_URL,
        json={
            "name": "Frank Rao",
            "email": "frank@example.com",
            "password": "StrongPassword123!",
        },
    )
    user_id = reg_response.json()["id"]

    invalid_response = client.get(
        ME_URL,
        headers={"Authorization": "Bearer not.a.valid.jwt"},
    )
    assert invalid_response.status_code == 401

    expired_token = create_access_token(
        subject=user_id,
        expires_delta=timedelta(minutes=-5),
    )
    expired_response = client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert expired_response.status_code == 401


def test_forgot_password_unknown_email_returns_generic_message(
    client: TestClient,
    db_session: Session,
    monkeypatch,
) -> None:
    """Forgot-password returns the same generic success message for unknown emails."""
    sent_emails: list[dict] = []

    def _capture_email(to_email: str, reset_url: str, expires_minutes: int) -> None:
        sent_emails.append(
            {"to": to_email, "url": reset_url, "expires": expires_minutes}
        )

    monkeypatch.setattr(
        "app.services.auth_service.send_password_reset_email", _capture_email
    )

    response = client.post(
        FORGOT_PASSWORD_URL, json={"email": "doesnotexist@example.com"}
    )
    assert response.status_code == 200
    assert "if an account with that email exists" in response.json()["message"].lower()
    assert sent_emails == []
    assert db_session.scalars(select(PasswordResetToken)).all() == []


def test_forgot_and_reset_password_full_flow(
    client: TestClient,
    db_session: Session,
    monkeypatch,
) -> None:
    """Full reset flow stores only SHA-256 hash, updates Argon2 password, and invalidates token."""
    sent_emails: list[dict] = []

    def _capture_email(to_email: str, reset_url: str, expires_minutes: int) -> None:
        sent_emails.append(
            {"to": to_email, "url": reset_url, "expires": expires_minutes}
        )

    monkeypatch.setattr(
        "app.services.auth_service.send_password_reset_email", _capture_email
    )

    client.post(
        REGISTER_URL,
        json={
            "name": "Grace Reset",
            "email": "grace@example.com",
            "password": "OldPassword123!",
        },
    )

    forgot_resp = client.post(
        FORGOT_PASSWORD_URL, json={"email": "GRACE@Example.com"}
    )
    assert forgot_resp.status_code == 200
    assert len(sent_emails) == 1
    assert sent_emails[0]["to"] == "grace@example.com"
    assert sent_emails[0]["expires"] == 30

    parsed = urlparse(sent_emails[0]["url"])
    raw_token = parse_qs(parsed.query)["token"][0]
    assert raw_token

    token_record = db_session.scalar(select(PasswordResetToken))
    assert token_record is not None
    assert token_record.token_hash != raw_token
    assert token_record.token_hash == hash_reset_token(raw_token)
    assert token_record.used_at is None

    reset_resp = client.post(
        RESET_PASSWORD_URL,
        json={"token": raw_token, "new_password": "NewPassword456!"},
    )
    assert reset_resp.status_code == 200

    # Reusing the same token must fail.
    reuse_resp = client.post(
        RESET_PASSWORD_URL,
        json={"token": raw_token, "new_password": "AnotherPassword789!"},
    )
    assert reuse_resp.status_code == 400

    # Old password no longer works; new password succeeds.
    old_login = client.post(
        LOGIN_URL,
        json={"email": "grace@example.com", "password": "OldPassword123!"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        LOGIN_URL,
        json={"email": "grace@example.com", "password": "NewPassword456!"},
    )
    assert new_login.status_code == 200


def test_reset_password_rejects_expired_and_superseded_tokens(
    client: TestClient,
    db_session: Session,
    monkeypatch,
) -> None:
    """Expired tokens and tokens superseded by a newer request are rejected."""
    sent_tokens: list[str] = []

    def _capture_email(to_email: str, reset_url: str, expires_minutes: int) -> None:
        token = parse_qs(urlparse(reset_url).query)["token"][0]
        sent_tokens.append(token)

    monkeypatch.setattr(
        "app.services.auth_service.send_password_reset_email", _capture_email
    )

    client.post(
        REGISTER_URL,
        json={
            "name": "Henry Token",
            "email": "henry@example.com",
            "password": "StartPassword123!",
        },
    )

    client.post(FORGOT_PASSWORD_URL, json={"email": "henry@example.com"})
    client.post(FORGOT_PASSWORD_URL, json={"email": "henry@example.com"})
    first_token, second_token = sent_tokens

    # First token was invalidated when the second was issued.
    superseded_resp = client.post(
        RESET_PASSWORD_URL,
        json={"token": first_token, "new_password": "ValidPassword999!"},
    )
    assert superseded_resp.status_code == 400

    # Expire the second token manually.
    second_record = db_session.scalar(
        select(PasswordResetToken).where(
            PasswordResetToken.token_hash == hash_reset_token(second_token)
        )
    )
    assert second_record is not None
    second_record.expires_at = datetime.now(UTC).replace(tzinfo=None) - timedelta(
        minutes=1
    )
    db_session.commit()

    expired_resp = client.post(
        RESET_PASSWORD_URL,
        json={"token": second_token, "new_password": "ValidPassword999!"},
    )
    assert expired_resp.status_code == 400

    invalid_resp = client.post(
        RESET_PASSWORD_URL,
        json={"token": "completely-invalid-token", "new_password": "ValidPassword999!"},
    )
    assert invalid_resp.status_code == 400


def test_password_reset_invalidates_existing_jwt_sessions(
    client: TestClient,
    monkeypatch,
) -> None:
    """Resetting password increments token_version and invalidates prior access tokens."""
    sent_tokens: list[str] = []

    def _capture_email(to_email: str, reset_url: str, expires_minutes: int) -> None:
        token = parse_qs(urlparse(reset_url).query)["token"][0]
        sent_tokens.append(token)

    monkeypatch.setattr(
        "app.services.auth_service.send_password_reset_email", _capture_email
    )

    client.post(
        REGISTER_URL,
        json={
            "name": "Iris Session",
            "email": "iris@example.com",
            "password": "InitialPassword123!",
        },
    )

    # 1. Obtain access token and verify it works before password reset.
    login_before = client.post(
        LOGIN_URL,
        json={"email": "iris@example.com", "password": "InitialPassword123!"},
    )
    assert login_before.status_code == 200
    old_access_token = login_before.json()["access_token"]

    me_before = client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {old_access_token}"},
    )
    assert me_before.status_code == 200

    # 2. Request and complete password reset.
    forgot_resp = client.post(FORGOT_PASSWORD_URL, json={"email": "iris@example.com"})
    assert forgot_resp.status_code == 200
    reset_resp = client.post(
        RESET_PASSWORD_URL,
        json={"token": sent_tokens[0], "new_password": "UpdatedPassword456!"},
    )
    assert reset_resp.status_code == 200

    # 3. Old access token must now be rejected.
    me_after_old = client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {old_access_token}"},
    )
    assert me_after_old.status_code == 401

    # 4. Newly issued access token must work normally.
    login_after = client.post(
        LOGIN_URL,
        json={"email": "iris@example.com", "password": "UpdatedPassword456!"},
    )
    assert login_after.status_code == 200
    new_access_token = login_after.json()["access_token"]

    me_after_new = client.get(
        ME_URL,
        headers={"Authorization": f"Bearer {new_access_token}"},
    )
    assert me_after_new.status_code == 200
    assert me_after_new.json()["email"] == "iris@example.com"


def test_email_service_uses_resend_and_hides_tokens_in_production(
    monkeypatch,
    caplog,
) -> None:
    """Resend SDK is invoked when configured; production logs never expose reset links."""
    from app.core.config import settings
    from app.services import email_service

    captured_payloads: list[dict] = []

    def _fake_send(payload: dict) -> dict:
        captured_payloads.append(payload)
        return {"id": "email_test_123"}

    monkeypatch.setattr(email_service.resend.Emails, "send", _fake_send)
    monkeypatch.setattr(settings, "RESEND_API_KEY", "re_test_key_123")
    monkeypatch.setattr(
        settings, "EMAIL_FROM", "Expense Splitter <no-reply@example.com>"
    )

    reset_url = "http://localhost:5173/reset-password?token=secret-dev-token"
    email_service.send_password_reset_email("user@example.com", reset_url, 30)

    assert len(captured_payloads) == 1
    assert captured_payloads[0]["from"] == "Expense Splitter <no-reply@example.com>"
    assert captured_payloads[0]["to"] == ["user@example.com"]
    assert reset_url in captured_payloads[0]["text"]
    assert reset_url in captured_payloads[0]["html"]

    # Without API key in production, reset URL must NOT appear in logs.
    monkeypatch.setattr(settings, "RESEND_API_KEY", "")
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    with caplog.at_level("INFO", logger=email_service.logger.name):
        email_service.send_password_reset_email("user@example.com", reset_url, 30)

    assert "secret-dev-token" not in caplog.text
    assert "RESEND_API_KEY is not configured" in caplog.text
