"""Input that no form sends, but an attacker might. The right answer is a refusal, never a crash."""

import pytest

from app import security
from app.config import get_settings
from app.guards import MAX_BODY_BYTES

JSON = {"Content-Type": "application/json"}


def log_in(client, email, password="mess-food-42"):
    return client.post("/auth/login", data={"username": email, "password": password})


def test_a_null_character_in_the_login_email_is_just_a_wrong_email(client):
    # PostgreSQL raises an error when a query contains one. SQLite doesn't mind.
    response = log_in(client, "aman\x00@iitr.ac.in")
    assert response.status_code == 401
    assert response.json()["detail"] == "Incorrect email or password"


def test_login_with_bytes_that_are_not_text(client):
    form = JSON | {"Content-Type": "application/x-www-form-urlencoded"}
    response = client.post("/auth/login", content=b"username=%ff%fe&password=%ff", headers=form)
    assert response.status_code == 401


@pytest.mark.parametrize(
    "name",
    [
        '"\\ud800"',  # half of an emoji: valid JSON, but not valid text
        "NaN",  # not valid JSON, but Python reads it
    ],
)
def test_input_that_cannot_be_repeated_is_refused_without_a_crash(client, sign_up, name):
    headers = sign_up("Aman") | JSON
    response = client.post("/groups", content=f'{{"name": {name}}}', headers=headers)
    assert response.status_code == 422
    assert response.json()["detail"][0]["loc"] == ["body", "name"]


def test_a_refused_password_is_not_repeated_in_the_reply(client):
    form = {"name": "Aman", "email": "aman@iitr.ac.in", "password": "secret7"}
    response = client.post("/auth/signup", json=form)
    assert response.status_code == 422
    assert "at least 8" in response.json()["detail"][0]["msg"]
    assert "secret7" not in response.text


def test_a_huge_request_is_refused_and_the_web_app_can_read_why(client):
    origin = get_settings().cors_origin_list[0]
    headers = JSON | {"Origin": origin}
    response = client.post("/auth/signup", content=b" " * (MAX_BODY_BYTES + 1), headers=headers)
    assert response.status_code == 413
    # Without this header the browser hides the reply, and the app could only say "can't reach".
    assert response.headers["Access-Control-Allow-Origin"] == origin


def test_replies_say_that_browsers_must_not_guess_the_type(client):
    assert client.get("/health").headers["X-Content-Type-Options"] == "nosniff"


def test_an_unknown_email_takes_as_much_work_as_a_wrong_password(client, sign_up, monkeypatch):
    sign_up("Aman")
    log_in(client, "nobody@iitr.ac.in")  # makes the stand-in hash, which happens only once
    checks = []
    real_check = security.bcrypt.checkpw
    monkeypatch.setattr(
        security.bcrypt, "checkpw", lambda *args: checks.append(1) or real_check(*args)
    )
    log_in(client, "aman@iitr.ac.in", "wrong-password")
    work_for_a_real_account = len(checks)
    checks.clear()
    log_in(client, "nobody@iitr.ac.in", "wrong-password")
    assert len(checks) == work_for_a_real_account == 1
