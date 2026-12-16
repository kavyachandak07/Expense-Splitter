from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models import Group, User
from app.routers.groups import INVITE_CODE_ALPHABET, generate_invite_code
from app.security import ALGORITHM


@pytest.fixture()
def test_engine(tmp_path):
    db_file = tmp_path / "test_week1_part2.db"
    engine = create_engine(
        f"sqlite:///{db_file}", connect_args={"check_same_thread": False}
    )

    @event.listens_for(engine, "connect")
    def _fk_on(dbapi_conn, _record):
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    Base.metadata.create_all(bind=engine)
    yield engine
    engine.dispose()


@pytest.fixture()
def db_session(test_engine):
    Session = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)
    session = Session()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture()
def client(test_engine):
    Session = sessionmaker(autocommit=False, autoflush=False, bind=test_engine)

    def _override_get_db():
        db = Session()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _signup(
    client: TestClient,
    name: str,
    email: str,
    password: str = "secret123",
    upi_id: str | None = None,
):
    payload = {"name": name, "email": email, "password": password}
    if upi_id is not None:
        payload["upi_id"] = upi_id
    return client.post("/auth/signup", json=payload)


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def test_signup_login_and_profile_endpoints(client: TestClient):
    res = _signup(client, "Aarav", "Aarav@IITR.ac.in", upi_id="aarav@okicici")
    assert res.status_code == 201
    data = res.json()
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "aarav@iitr.ac.in"
    assert data["user"]["upi_id"] == "aarav@okicici"
    assert "password_hash" not in data["user"]
    token = data["access_token"]

    # Duplicate email returns 409 Conflict
    dup = _signup(client, "Aarav 2", "aarav@iitr.ac.in")
    assert dup.status_code == 409

    # Short password returns 422
    short_pw = _signup(client, "Short", "short@iitr.ac.in", password="123")
    assert short_pw.status_code == 422

    # Wrong password and unknown email both return 401
    assert (
        client.post(
            "/auth/login", json={"email": "aarav@iitr.ac.in", "password": "wrong"}
        ).status_code
        == 401
    )
    assert (
        client.post(
            "/auth/login", json={"email": "nobody@iitr.ac.in", "password": "secret123"}
        ).status_code
        == 401
    )

    # Valid login returns JWT + user
    login_res = client.post(
        "/auth/login", json={"email": "AARAV@iitr.ac.in", "password": "secret123"}
    )
    assert login_res.status_code == 200
    assert login_res.json()["user"]["id"] == data["user"]["id"]

    # GET /auth/me + PATCH /auth/me (updating name does not wipe upi_id)
    me_res = client.get("/auth/me", headers=_auth_header(token))
    assert me_res.status_code == 200
    assert me_res.json()["name"] == "Aarav"

    patch_name = client.patch(
        "/auth/me", json={"name": "Aarav Sharma"}, headers=_auth_header(token)
    )
    assert patch_name.status_code == 200
    assert patch_name.json()["name"] == "Aarav Sharma"
    assert patch_name.json()["upi_id"] == "aarav@okicici"

    patch_upi = client.patch(
        "/auth/me", json={"upi_id": "aarav@ybl"}, headers=_auth_header(token)
    )
    assert patch_upi.status_code == 200
    assert patch_upi.json()["name"] == "Aarav Sharma"
    assert patch_upi.json()["upi_id"] == "aarav@ybl"


def test_auth_rejects_missing_tampered_and_expired_tokens(client: TestClient):
    assert client.get("/auth/me").status_code == 401
    assert (
        client.get("/auth/me", headers=_auth_header("not.a.real.jwt")).status_code
        == 401
    )

    expired_token = jwt.encode(
        {
            "sub": "1",
            "exp": datetime.now(timezone.utc) - timedelta(minutes=5),
        },
        settings.SECRET_KEY,
        algorithm=ALGORITHM,
    )
    assert client.get("/auth/me", headers=_auth_header(expired_token)).status_code == 401


def test_generate_invite_code_alphabet_and_collision_retry(db_session, monkeypatch):
    user = User(name="Seed", email="seed@iitr.ac.in", password_hash="x")
    db_session.add(user)
    db_session.flush()
    db_session.add(
        Group(name="Existing", invite_code="AAAAAA", created_by=user.id)
    )
    db_session.commit()

    # Force 6 'A's first (collision), then 6 'B's (unique).
    sequence = iter(["A"] * 6 + ["B"] * 6)
    monkeypatch.setattr("app.routers.groups.secrets.choice", lambda _alpha: next(sequence))

    code = generate_invite_code(db_session)
    assert code == "BBBBBB"
    assert len(code) == 6
    assert set(code).issubset(set(INVITE_CODE_ALPHABET))
    for ambiguous in ("0", "O", "1", "I", "L"):
        assert ambiguous not in INVITE_CODE_ALPHABET


def test_groups_create_list_detail_join_and_add_member(client: TestClient):
    aarav = _signup(client, "Aarav", "aarav@iitr.ac.in", upi_id="aarav@okaxis").json()
    diya = _signup(client, "Diya", "diya@iitr.ac.in").json()
    rohan = _signup(client, "Rohan", "rohan@iitr.ac.in").json()
    kabir = _signup(client, "Kabir", "kabir@iitr.ac.in").json()

    aarav_hdr = _auth_header(aarav["access_token"])
    diya_hdr = _auth_header(diya["access_token"])
    rohan_hdr = _auth_header(rohan["access_token"])
    kabir_hdr = _auth_header(kabir["access_token"])

    # Create group -> atomic creator membership + 6-char invite code
    create_res = client.post(
        "/groups",
        json={"name": "Bhawan Mess", "description": "Rajendra Bhawan"},
        headers=aarav_hdr,
    )
    assert create_res.status_code == 201
    group = create_res.json()
    invite_code = group["invite_code"]
    assert len(invite_code) == 6
    assert [m["email"] for m in group["members"]] == ["aarav@iitr.ac.in"]

    # Join via lowercase + whitespace-padded invite code
    join_res = client.post(
        "/groups/join",
        json={"invite_code": f"  {invite_code.lower()}  "},
        headers=diya_hdr,
    )
    assert join_res.status_code == 200
    assert len(join_res.json()["members"]) == 2

    # Joining again -> 409 Conflict; bad invite code -> 404 Not Found
    assert (
        client.post(
            "/groups/join", json={"invite_code": invite_code}, headers=diya_hdr
        ).status_code
        == 409
    )
    assert (
        client.post(
            "/groups/join", json={"invite_code": "ZZZZZZ"}, headers=rohan_hdr
        ).status_code
        == 404
    )

    # Non-member cannot view group or add members (403); missing group -> 404
    assert client.get(f"/groups/{group['id']}", headers=rohan_hdr).status_code == 403
    assert client.get("/groups/99999", headers=aarav_hdr).status_code == 404
    assert (
        client.post(
            f"/groups/{group['id']}/members",
            json={"email": "kabir@iitr.ac.in"},
            headers=rohan_hdr,
        ).status_code
        == 403
    )

    # Existing member adds Rohan by email (201)
    add_res = client.post(
        f"/groups/{group['id']}/members",
        json={"email": "Rohan@IITR.ac.in"},
        headers=diya_hdr,
    )
    assert add_res.status_code == 201
    assert len(add_res.json()["members"]) == 3

    # Duplicate member -> 409; unregistered email -> 404
    assert (
        client.post(
            f"/groups/{group['id']}/members",
            json={"email": "rohan@iitr.ac.in"},
            headers=aarav_hdr,
        ).status_code
        == 409
    )
    assert (
        client.post(
            f"/groups/{group['id']}/members",
            json={"email": "missing@iitr.ac.in"},
            headers=aarav_hdr,
        ).status_code
        == 404
    )

    # GET /groups lists only groups the caller belongs to with accurate member_count
    aarav_list = client.get("/groups", headers=aarav_hdr)
    assert aarav_list.status_code == 200
    assert len(aarav_list.json()) == 1
    assert aarav_list.json()[0]["member_count"] == 3

    kabir_list = client.get("/groups", headers=kabir_hdr)
    assert kabir_list.status_code == 200
    assert kabir_list.json() == []

    # GET /groups/{id} returns full member info including upi_id and joined_at
    detail = client.get(f"/groups/{group['id']}", headers=rohan_hdr)
    assert detail.status_code == 200
    assert detail.json()["invite_code"] == invite_code
    assert detail.json()["members"][0]["upi_id"] == "aarav@okaxis"
    assert "joined_at" in detail.json()["members"][0]


def test_cors_allows_vite_origins(client: TestClient):
    res = client.options(
        "/groups",
        headers={
            "Origin": "http://localhost:5173",
            "Access-Control-Request-Method": "GET",
            "Access-Control-Request-Headers": "Authorization",
        },
    )
    assert res.status_code == 200
    assert res.headers.get("access-control-allow-origin") == "http://localhost:5173"
