import pytest
from sqlalchemy import select

from app.models import User
from app.security import create_access_token

AMAN = {"name": "Aman", "email": "aman@iitr.ac.in", "password": "mess-food-42"}


def signup(client, **overrides):
    return client.post("/auth/signup", json=AMAN | overrides)


def login(client, email=AMAN["email"], password=AMAN["password"]):
    return client.post("/auth/login", data={"username": email, "password": password})


def get_me(client, token):
    return client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})


def test_signup_returns_user_without_any_password_field(client):
    response = signup(client)
    assert response.status_code == 201
    assert response.json() == {
        "id": 1,
        "name": "Aman",
        "email": "aman@iitr.ac.in",
        "upi_id": None,
    }


def test_signup_stores_a_hash_not_the_password(client, db):
    signup(client)
    user = db.scalars(select(User)).one()
    assert user.password_hash.startswith("$2b$")
    assert AMAN["password"] not in user.password_hash


def test_signup_tidies_name_and_email(client):
    body = signup(client, name="  Aman  ", email="AMAN@IITR.ac.in").json()
    assert body["name"] == "Aman"
    assert body["email"] == "aman@iitr.ac.in"


def test_duplicate_email_is_a_conflict_even_in_different_case(client, db):
    signup(client)
    response = signup(client, name="Impostor", email="AMAN@iitr.ac.in")
    assert response.status_code == 409
    assert [u.name for u in db.scalars(select(User))] == ["Aman"]


@pytest.mark.parametrize(
    "bad_field",
    [
        {"name": "   "},
        {"name": "x" * 81},
        {"name": "Am\x00an"},
        {"email": "not-an-email"},
        {"password": "short"},
        {"password": "a" * 73},
        {"password": "अ" * 25},  # only 25 characters, but 75 bytes
    ],
)
def test_signup_rejects_invalid_input(client, db, bad_field):
    assert signup(client, **bad_field).status_code == 422
    assert db.scalars(select(User)).all() == []


def test_login_token_works_on_me(client):
    signup(client)
    response = login(client)
    assert response.status_code == 200
    assert response.json()["token_type"] == "bearer"

    me = get_me(client, response.json()["access_token"])
    assert me.status_code == 200
    assert me.json()["email"] == "aman@iitr.ac.in"


def test_login_ignores_email_case(client):
    signup(client)
    assert login(client, email=" Aman@IITR.ac.in ").status_code == 200


def test_wrong_password_and_unknown_email_look_the_same(client):
    signup(client)
    wrong_password = login(client, password="wrong-password")
    unknown_email = login(client, email="nobody@iitr.ac.in")
    assert wrong_password.status_code == unknown_email.status_code == 401
    assert wrong_password.json() == unknown_email.json()


def test_login_with_overlong_password_is_401_not_a_crash(client):
    signup(client)
    assert login(client, password="a" * 500).status_code == 401


def test_me_requires_a_token(client):
    response = client.get("/auth/me")
    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_me_rejects_an_invalid_token(client):
    assert get_me(client, "garbage").status_code == 401


def test_token_stops_working_when_the_user_is_deleted(client, db):
    signup(client)
    token = login(client).json()["access_token"]
    db.delete(db.scalars(select(User)).one())
    db.commit()
    assert get_me(client, token).status_code == 401


def test_each_token_identifies_its_own_user(client):
    signup(client)
    riya_id = signup(client, name="Riya", email="riya@iitr.ac.in").json()["id"]
    assert get_me(client, create_access_token(riya_id)).json()["name"] == "Riya"
