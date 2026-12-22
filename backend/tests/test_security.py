from datetime import UTC, datetime, timedelta

import jwt
import pytest
from pydantic import ValidationError

from app.config import Settings, get_settings
from app.security import (
    JWT_ALGORITHM,
    InvalidTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)


def sign(claims: dict, key: str | None = None) -> str:
    """Build a token by hand, so tests can make ones the app itself would never issue."""
    return jwt.encode(claims, key or get_settings().jwt_secret, algorithm=JWT_ALGORITHM)


def in_one_hour() -> datetime:
    return datetime.now(UTC) + timedelta(hours=1)


def test_hash_hides_the_password_and_verifies():
    hashed = hash_password("mess-food-42")
    assert "mess-food-42" not in hashed
    assert verify_password("mess-food-42", hashed)
    assert not verify_password("mess-food-43", hashed)


def test_same_password_hashes_differently_each_time():
    assert hash_password("mess-food-42") != hash_password("mess-food-42")


def test_verify_rejects_password_longer_than_bcrypt_limit():
    # The first 72 bytes match, so plain truncation would wrongly accept this.
    hashed = hash_password("a" * 72)
    assert not verify_password("a" * 73, hashed)


def test_token_round_trip_returns_user_id():
    assert decode_access_token(create_access_token(7)) == 7


def test_expired_token_is_rejected():
    expired = sign({"sub": "7", "exp": datetime.now(UTC) - timedelta(seconds=1)})
    with pytest.raises(InvalidTokenError):
        decode_access_token(expired)


def test_token_signed_with_another_key_is_rejected():
    forged = sign({"sub": "7", "exp": in_one_hour()}, key="x" * 32)
    with pytest.raises(InvalidTokenError):
        decode_access_token(forged)


def test_unsigned_token_is_rejected():
    unsigned = jwt.encode({"sub": "7", "exp": in_one_hour()}, key=None, algorithm="none")
    with pytest.raises(InvalidTokenError):
        decode_access_token(unsigned)


@pytest.mark.parametrize("missing", ["sub", "exp"])
def test_token_missing_a_required_claim_is_rejected(missing):
    claims = {"sub": "7", "exp": in_one_hour()}
    del claims[missing]
    with pytest.raises(InvalidTokenError):
        decode_access_token(sign(claims))


@pytest.mark.parametrize("token", ["", "garbage", "a.b.c"])
def test_malformed_token_is_rejected(token):
    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_token_with_non_numeric_subject_is_rejected():
    with pytest.raises(InvalidTokenError):
        decode_access_token(sign({"sub": "admin", "exp": in_one_hour()}))


def test_production_refuses_to_start_without_jwt_secret(monkeypatch):
    monkeypatch.delenv("JWT_SECRET", raising=False)
    with pytest.raises(ValidationError, match="JWT_SECRET must be set"):
        Settings(_env_file=None, environment="production")


def test_production_starts_with_jwt_secret_from_environment(monkeypatch):
    monkeypatch.setenv("JWT_SECRET", "s" * 64)
    assert Settings(_env_file=None, environment="production").jwt_secret == "s" * 64


def test_short_jwt_secret_is_refused():
    with pytest.raises(ValidationError):
        Settings(_env_file=None, jwt_secret="too-short")
