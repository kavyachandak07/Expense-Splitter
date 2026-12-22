from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, delete, event
from sqlalchemy.orm import sessionmaker

from app.config import settings
from app.database import Base, get_db
from app.main import app
from app.models import Group, GroupMember, User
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


def test_sqlite_foreign_key_cascade_deletes_group_members(db_session):
    user = User(name="Aarav", email="cascade@iitr.ac.in", password_hash="x")
    db_session.add(user)
    db_session.flush()

    group = Group(
        name="Cascade Check",
        category="Other",
        invite_code="CSC234",
        created_by=user.id,
    )
    db_session.add(group)
    db_session.flush()

    db_session.add(GroupMember(group_id=group.id, user_id=user.id))
    db_session.commit()

    # Core SQL DELETE bypasses ORM cascade so this verifies SQLite ON DELETE CASCADE.
    db_session.execute(delete(Group).where(Group.id == group.id))
    db_session.commit()

    remaining = db_session.query(GroupMember).filter(GroupMember.group_id == group.id).all()
    assert remaining == []


def test_upi_id_validation_on_signup_and_profile_update(client: TestClient):
    bad_signup = _signup(
        client, "Bad UPI", "badupi@iitr.ac.in", upi_id="not-a-valid-upi"
    )
    assert bad_signup.status_code == 422
    assert "Enter a valid UPI ID (e.g. name@oksbi)" in str(bad_signup.json())

    good_signup = _signup(
        client, "Good UPI", "goodupi@iitr.ac.in", upi_id="  good.user@oksbi  "
    )
    assert good_signup.status_code == 201
    token = good_signup.json()["access_token"]
    assert good_signup.json()["user"]["upi_id"] == "good.user@oksbi"

    bad_patch = client.patch(
        "/auth/me",
        json={"upi_id": "a@b"},
        headers=_auth_header(token),
    )
    assert bad_patch.status_code == 422
    assert "Enter a valid UPI ID (e.g. name@oksbi)" in str(bad_patch.json())

    clear_patch = client.patch(
        "/auth/me",
        json={"upi_id": "   "},
        headers=_auth_header(token),
    )
    assert clear_patch.status_code == 200
    assert clear_patch.json()["upi_id"] is None


def test_group_categories_and_validation(client: TestClient):
    user = _signup(client, "Aarav", "cat@iitr.ac.in").json()
    hdr = _auth_header(user["access_token"])

    default_grp = client.post("/groups", json={"name": "Default Cat"}, headers=hdr)
    assert default_grp.status_code == 201
    assert default_grp.json()["category"] == "Other"

    mess_grp = client.post(
        "/groups",
        json={"name": "Wing 2 Mess", "category": "Mess / Canteen"},
        headers=hdr,
    )
    assert mess_grp.status_code == 201
    assert mess_grp.json()["category"] == "Mess / Canteen"

    bad_cat = client.post(
        "/groups",
        json={"name": "Invalid", "category": "Gaming"},
        headers=hdr,
    )
    assert bad_cat.status_code == 422

    listed = client.get("/groups", headers=hdr).json()
    assert {g["category"] for g in listed} == {"Other", "Mess / Canteen"}


def test_regenerate_invite_code_and_leave_group(client: TestClient):
    creator = _signup(client, "Creator", "creator@iitr.ac.in").json()
    member = _signup(client, "Member", "member@iitr.ac.in").json()
    outsider = _signup(client, "Outsider", "outsider@iitr.ac.in").json()

    creator_hdr = _auth_header(creator["access_token"])
    member_hdr = _auth_header(member["access_token"])
    outsider_hdr = _auth_header(outsider["access_token"])

    group = client.post(
        "/groups",
        json={"name": "Room 214", "category": "Room"},
        headers=creator_hdr,
    ).json()
    old_code = group["invite_code"]

    # Member joins with initial code
    assert (
        client.post(
            "/groups/join", json={"invite_code": old_code}, headers=member_hdr
        ).status_code
        == 200
    )

    # Non-creator member cannot regenerate code (403)
    assert (
        client.post(
            f"/groups/{group['id']}/regenerate-code", headers=member_hdr
        ).status_code
        == 403
    )

    # Creator regenerates code; old code becomes invalid
    regen = client.post(
        f"/groups/{group['id']}/regenerate-code", headers=creator_hdr
    )
    assert regen.status_code == 200
    new_code = regen.json()["invite_code"]
    assert new_code != old_code
    assert (
        client.post(
            "/groups/join", json={"invite_code": old_code}, headers=outsider_hdr
        ).status_code
        == 404
    )

    # Creator cannot leave while another member is still in the group (400)
    blocked_leave = client.delete(
        f"/groups/{group['id']}/leave", headers=creator_hdr
    )
    assert blocked_leave.status_code == 400
    assert (
        blocked_leave.json()["detail"]
        == "You cannot leave while other members are in the group."
    )

    # Regular member leaves cleanly (200)
    member_leave = client.delete(
        f"/groups/{group['id']}/leave", headers=member_hdr
    )
    assert member_leave.status_code == 200
    assert client.get(f"/groups/{group['id']}", headers=member_hdr).status_code == 403

    # Sole remaining creator leaving deletes the group cleanly
    sole_leave = client.delete(
        f"/groups/{group['id']}/leave", headers=creator_hdr
    )
    assert sole_leave.status_code == 200
    assert client.get(f"/groups/{group['id']}", headers=creator_hdr).status_code == 404
