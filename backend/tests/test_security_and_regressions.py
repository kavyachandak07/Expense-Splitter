from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
import jwt
import pytest
from sqlalchemy import create_engine, event
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from app.config import Settings, get_settings
from app.database import Base, get_db
from app.main import app as fastapi_app
from app.models.group import Group, GroupInvite, GroupJoinRequest, GroupMember
from app.schemas.expense import MAX_AMOUNT_PAISE


def test_departed_member_expenses_are_locked_and_preserve_zero_sum(
    client: TestClient,
    auth_factory,
) -> None:
    alice = auth_factory("Alice Lock", "alice_lock@iitr.ac.in")
    bob = auth_factory("Bob Lock", "bob_lock@iitr.ac.in")
    alice_id = alice["user"]["id"]
    bob_id = bob["user"]["id"]

    group_id = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Locked Ledger Group"},
    ).json()["id"]

    inv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob_lock@iitr.ac.in"},
    ).json()["id"]
    assert client.post(f"/api/invites/{inv}/accept", headers=bob["headers"]).status_code == 200

    # Alice pays 10000 split equally; Bob pays 2000 split equally
    e1 = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=alice["headers"],
        json={
            "title": "Dinner",
            "amount_paise": 10000,
            "paid_by": alice_id,
            "split_type": "equal",
            "participant_ids": [alice_id, bob_id],
        },
    )
    assert e1.status_code == 201
    assert e1.json()["is_locked"] is False
    e1_id = e1.json()["id"]

    e2 = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=bob["headers"],
        json={
            "title": "Coffee",
            "amount_paise": 2000,
            "paid_by": bob_id,
            "split_type": "equal",
            "participant_ids": [alice_id, bob_id],
        },
    )
    assert e2.status_code == 201
    e2_id = e2.json()["id"]

    # Bob settles net 4000 paise to Alice, then leaves
    settle = client.post(
        f"/api/groups/{group_id}/settlements",
        headers=bob["headers"],
        json={"payer_id": bob_id, "payee_id": alice_id, "amount_paise": 4000},
    )
    assert settle.status_code == 201
    assert client.post(f"/api/groups/{group_id}/leave", headers=bob["headers"]).status_code == 200

    # Both expenses involving departed Bob must be locked and reject PUT/DELETE with 409
    expenses = client.get(f"/api/groups/{group_id}/expenses", headers=alice["headers"]).json()
    assert len(expenses) == 2
    assert all(exp["is_locked"] is True for exp in expenses)
    assert all(exp["lock_reason"] for exp in expenses)

    for exp_id in (e1_id, e2_id):
        put_resp = client.put(
            f"/api/groups/{group_id}/expenses/{exp_id}",
            headers=alice["headers"],
            json={
                "title": "Rewrite History",
                "amount_paise": 100,
                "paid_by": alice_id,
                "split_type": "equal",
                "participant_ids": [alice_id],
            },
        )
        assert put_resp.status_code == 409
        del_resp = client.delete(
            f"/api/groups/{group_id}/expenses/{exp_id}",
            headers=alice["headers"],
        )
        assert del_resp.status_code == 409

    # Remaining member balances must stay valid (sum == 0, never 500 DebtSimplificationError)
    bal = client.get(f"/api/groups/{group_id}/balances", headers=alice["headers"])
    assert bal.status_code == 200
    assert bal.json()["balances"][0]["net_balance_paise"] == 0
    assert bal.json()["simplified_transfers"] == []


def test_search_wildcard_bypass_blocked_and_upi_validated(
    client: TestClient,
    auth_factory,
) -> None:
    searcher = auth_factory("Searcher", "searcher@iitr.ac.in")
    auth_factory("Target Student", "target_student@iitr.ac.in")

    for bad_q in ("%%%", "___", "%a_", "a%%"):
        resp = client.get(f"/api/users/search?q={bad_q}", headers=searcher["headers"])
        assert resp.status_code == 200
        assert resp.json() == []

    good_resp = client.get("/api/users/search?q=tar", headers=searcher["headers"])
    assert good_resp.status_code == 200
    assert [u["email"] for u in good_resp.json()] == ["target_student@iitr.ac.in"]

    # Invalid UPI rejected on register and PATCH /me
    bad_reg = client.post(
        "/api/auth/register",
        json={
            "name": "Bad Upi",
            "email": "bad_upi@iitr.ac.in",
            "password": "password123",
            "upi_id": "invalid upi string",
        },
    )
    assert bad_reg.status_code == 422

    bad_patch = client.patch(
        "/api/auth/me",
        headers=searcher["headers"],
        json={"upi_id": "notvalid"},
    )
    assert bad_patch.status_code == 422

    ok_patch = client.patch(
        "/api/auth/me",
        headers=searcher["headers"],
        json={"upi_id": "searcher@okaxis"},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["upi_id"] == "searcher@okaxis"

    cleared_patch = client.patch(
        "/api/auth/me",
        headers=searcher["headers"],
        json={"upi_id": None},
    )
    assert cleared_patch.status_code == 200
    assert cleared_patch.json()["upi_id"] is None


def test_bigint_overflow_amounts_return_422(client: TestClient, auth_factory) -> None:
    alice = auth_factory("Alice Cap", "alice_cap@iitr.ac.in")
    bob = auth_factory("Bob Cap", "bob_cap@iitr.ac.in")
    alice_id = alice["user"]["id"]
    bob_id = bob["user"]["id"]

    group_id = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Overflow Test"},
    ).json()["id"]
    inv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob_cap@iitr.ac.in"},
    ).json()["id"]
    client.post(f"/api/invites/{inv}/accept", headers=bob["headers"])

    too_big = MAX_AMOUNT_PAISE + 1
    huge_64bit_overflow = 10**20

    for amount in (too_big, huge_64bit_overflow):
        exp_resp = client.post(
            f"/api/groups/{group_id}/expenses",
            headers=alice["headers"],
            json={
                "title": "Too Huge",
                "amount_paise": amount,
                "paid_by": alice_id,
                "split_type": "equal",
                "participant_ids": [alice_id, bob_id],
            },
        )
        assert exp_resp.status_code == 422

        settle_resp = client.post(
            f"/api/groups/{group_id}/settlements",
            headers=alice["headers"],
            json={"payer_id": alice_id, "payee_id": bob_id, "amount_paise": amount},
        )
        assert settle_resp.status_code == 422


def test_partial_unique_indexes_enforced_at_db_level(
    client: TestClient,
    auth_factory,
    db_session: Session,
) -> None:
    owner = auth_factory("OwnerIdx", "owner_idx@iitr.ac.in")
    u1 = auth_factory("User1Idx", "u1_idx@iitr.ac.in")
    u2 = auth_factory("User2Idx", "u2_idx@iitr.ac.in")

    group_id_str = client.post(
        "/api/groups",
        headers=owner["headers"],
        json={"name": "Index Guard Group"},
    ).json()["id"]

    import uuid

    gid = uuid.UUID(group_id_str)
    owner_uid = uuid.UUID(owner["user"]["id"])
    u1_uid = uuid.UUID(u1["user"]["id"])
    u2_uid = uuid.UUID(u2["user"]["id"])

    # Cannot have two co_admins in the same group
    db_session.add(GroupMember(group_id=gid, user_id=u1_uid, role="co_admin"))
    db_session.commit()

    db_session.add(GroupMember(group_id=gid, user_id=u2_uid, role="co_admin"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Cannot have two pending invites for same (group_id, invitee_id)
    db_session.add(GroupInvite(group_id=gid, invited_by=owner_uid, invitee_id=u2_uid, status="pending"))
    db_session.commit()
    db_session.add(GroupInvite(group_id=gid, invited_by=owner_uid, invitee_id=u2_uid, status="pending"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()

    # Cannot have two pending join requests for same (group_id, requester_id)
    db_session.add(GroupJoinRequest(group_id=gid, requester_id=u2_uid, status="pending"))
    db_session.commit()
    db_session.add(GroupJoinRequest(group_id=gid, requester_id=u2_uid, status="pending"))
    with pytest.raises(IntegrityError):
        db_session.commit()
    db_session.rollback()


def test_production_secret_validation_and_token_type_claim(
    client: TestClient,
    auth_factory,
) -> None:
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        Settings(ENVIRONMENT="production")

    prod = Settings(ENVIRONMENT="production", JWT_SECRET_KEY="x" * 32)
    assert prod.ENVIRONMENT == "production"

    alice = auth_factory("Alice Jwt", "alice_jwt_type@iitr.ac.in")
    settings = get_settings()
    wrong_type_token = jwt.encode(
        {
            "sub": alice["user"]["id"],
            "type": "refresh",
            "exp": int((datetime.now(timezone.utc) + timedelta(minutes=10)).timestamp()),
        },
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    resp = client.get("/api/auth/me", headers={"Authorization": f"Bearer {wrong_type_token}"})
    assert resp.status_code == 401


def test_activity_audit_trail_rejoin_and_pagination(
    client: TestClient,
    auth_factory,
) -> None:
    alice = auth_factory("Alice Audit", "alice_audit@iitr.ac.in")
    bob = auth_factory("Bob Audit", "bob_audit@iitr.ac.in")
    alice_id = alice["user"]["id"]
    bob_id = bob["user"]["id"]

    group_id = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Audit Group"},
    ).json()["id"]

    inv1 = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob_audit@iitr.ac.in"},
    ).json()["id"]
    assert client.post(f"/api/invites/{inv1}/accept", headers=bob["headers"]).status_code == 200

    exp = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=alice["headers"],
        json={
            "title": "Mess Extra",
            "amount_paise": 1000,
            "paid_by": alice_id,
            "split_type": "equal",
            "participant_ids": [alice_id, bob_id],
        },
    ).json()

    assert (
        client.put(
            f"/api/groups/{group_id}/expenses/{exp['id']}",
            headers=alice["headers"],
            json={
                "title": "Mess Extra Edited",
                "amount_paise": 1200,
                "paid_by": alice_id,
                "split_type": "equal",
                "participant_ids": [alice_id, bob_id],
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            headers=bob["headers"],
            json={"payer_id": bob_id, "payee_id": alice_id, "amount_paise": 600},
        ).status_code
        == 201
    )

    # Bob leaves and later re-joins: pre-rejoin events should NOT be unread for Bob
    assert client.post(f"/api/groups/{group_id}/leave", headers=bob["headers"]).status_code == 200
    inv2 = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob_audit@iitr.ac.in"},
    ).json()["id"]
    rejoin = client.post(f"/api/invites/{inv2}/accept", headers=bob["headers"]).json()
    assert rejoin["unread_activity_count"] == 0

    bob_acts = client.get(f"/api/groups/{group_id}/activities", headers=bob["headers"]).json()
    assert all(a["is_unread"] is False for a in bob_acts)
    event_types = {a["event_type"] for a in bob_acts}
    assert {"group_created", "member_joined", "expense_edited", "settlement_recorded", "member_left"}.issubset(
        event_types
    )

    # Pagination slices activities cleanly
    page1 = client.get(
        f"/api/groups/{group_id}/activities?limit=2&offset=0",
        headers=alice["headers"],
    ).json()
    page2 = client.get(
        f"/api/groups/{group_id}/activities?limit=2&offset=2",
        headers=alice["headers"],
    ).json()
    assert len(page1) == 2
    assert len(page2) == 2
    assert {a["id"] for a in page1}.isdisjoint({a["id"] for a in page2})


def test_concurrent_leave_vs_expense_preserves_ledger_zero_sum(tmp_path: Path) -> None:
    db_file = tmp_path / "concurrent.db"
    engine = create_engine(
        f"sqlite:///{db_file}",
        connect_args={"check_same_thread": False, "timeout": 10},
    )

    @event.listens_for(engine, "connect")
    def _fks(conn, _rec) -> None:
        cur = conn.cursor()
        cur.execute("PRAGMA foreign_keys=ON")
        cur.execute("PRAGMA busy_timeout=5000")
        cur.close()

    Base.metadata.create_all(bind=engine)
    SessionMaker = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def _override():
        s = SessionMaker()
        try:
            yield s
        finally:
            s.close()

    fastapi_app.dependency_overrides[get_db] = _override
    try:
        with TestClient(fastapi_app) as c:
            alice = c.post(
                "/api/auth/register",
                json={"name": "Alice Race", "email": "alice_race@iitr.ac.in", "password": "password123"},
            )
            assert alice.status_code == 201
            bob = c.post(
                "/api/auth/register",
                json={"name": "Bob Race", "email": "bob_race@iitr.ac.in", "password": "password123"},
            )
            assert bob.status_code == 201

            a_tok = c.post(
                "/api/auth/login",
                json={"email": "alice_race@iitr.ac.in", "password": "password123"},
            ).json()
            b_tok = c.post(
                "/api/auth/login",
                json={"email": "bob_race@iitr.ac.in", "password": "password123"},
            ).json()
            a_hdr = {"Authorization": f"Bearer {a_tok['access_token']}"}
            b_hdr = {"Authorization": f"Bearer {b_tok['access_token']}"}
            a_id = a_tok["user"]["id"]
            b_id = b_tok["user"]["id"]

            gid = c.post("/api/groups", headers=a_hdr, json={"name": "Race Group"}).json()["id"]
            inv = c.post(
                f"/api/groups/{gid}/invites",
                headers=a_hdr,
                json={"email": "bob_race@iitr.ac.in"},
            ).json()["id"]
            assert c.post(f"/api/invites/{inv}/accept", headers=b_hdr).status_code == 200

            def do_leave() -> int:
                return c.post(f"/api/groups/{gid}/leave", headers=b_hdr).status_code

            def do_expense() -> int:
                return c.post(
                    f"/api/groups/{gid}/expenses",
                    headers=a_hdr,
                    json={
                        "title": "Concurrent Split",
                        "amount_paise": 1000,
                        "paid_by": a_id,
                        "split_type": "equal",
                        "participant_ids": [a_id, b_id],
                    },
                ).status_code

            with ThreadPoolExecutor(max_workers=2) as pool:
                f_leave = pool.submit(do_leave)
                f_exp = pool.submit(do_expense)
                leave_code = f_leave.result()
                exp_code = f_exp.result()

            assert leave_code in (200, 409)
            assert exp_code in (201, 400)

            # Regardless of execution order, GET /balances must succeed with sum == 0
            bal = c.get(f"/api/groups/{gid}/balances", headers=a_hdr)
            assert bal.status_code == 200
            assert sum(b["net_balance_paise"] for b in bal.json()["balances"]) == 0
    finally:
        fastapi_app.dependency_overrides.clear()
        engine.dispose()


def test_alembic_upgrade_downgrade_roundtrip(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    db_file = tmp_path / "alembic_roundtrip.db"
    backend_dir = Path(__file__).resolve().parents[1]
    alembic_ini = backend_dir / "alembic.ini"

    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file}")
    get_settings.cache_clear()
    try:
        cfg = Config(str(alembic_ini))
        cfg.set_main_option("script_location", str(backend_dir / "alembic"))
        command.upgrade(cfg, "head")
        command.downgrade(cfg, "base")
        command.upgrade(cfg, "head")
    finally:
        get_settings.cache_clear()


def test_csv_sanitizes_leading_whitespace_formula_prefixes(
    client: TestClient,
    auth_factory,
) -> None:
    from app.routers.balances import _sanitize_csv_cell

    assert _sanitize_csv_cell("  =HYPERLINK(\"http://evil\")").startswith("'")
    assert _sanitize_csv_cell("\n+SUM(A1:A2)").startswith("'")
    assert _sanitize_csv_cell("Normal Tea") == "Normal Tea"

    alice = auth_factory("Alice Csv", "alice_csv@iitr.ac.in")
    gid = client.post("/api/groups", headers=alice["headers"], json={"name": "CSV Guard"}).json()["id"]
    exp = client.post(
        f"/api/groups/{gid}/expenses",
        headers=alice["headers"],
        json={
            "title": "+1+1",
            "amount_paise": 500,
            "paid_by": alice["user"]["id"],
            "split_type": "equal",
            "participant_ids": [alice["user"]["id"]],
        },
    )
    assert exp.status_code == 201
    csv_resp = client.get(f"/api/groups/{gid}/export.csv", headers=alice["headers"])
    assert csv_resp.status_code == 200
    assert "'+1+1" in csv_resp.text


def test_list_my_groups_returns_accurate_net_balance_paise(
    client: TestClient,
    auth_factory,
) -> None:
    alice = auth_factory("Alice Dash", "alice_dash@iitr.ac.in")
    bob = auth_factory("Bob Dash", "bob_dash@iitr.ac.in")
    alice_id = alice["user"]["id"]
    bob_id = bob["user"]["id"]

    gid = client.post("/api/groups", headers=alice["headers"], json={"name": "Dash Balance"}).json()["id"]
    inv = client.post(
        f"/api/groups/{gid}/invites",
        headers=alice["headers"],
        json={"email": "bob_dash@iitr.ac.in"},
    ).json()["id"]
    assert client.post(f"/api/invites/{inv}/accept", headers=bob["headers"]).status_code == 200

    assert client.get("/api/groups", headers=alice["headers"]).json()[0]["my_net_balance_paise"] == 0

    assert (
        client.post(
            f"/api/groups/{gid}/expenses",
            headers=alice["headers"],
            json={
                "title": "Mess Bill",
                "amount_paise": 5000,
                "paid_by": alice_id,
                "split_type": "equal",
                "participant_ids": [alice_id, bob_id],
            },
        ).status_code
        == 201
    )

    assert client.get("/api/groups", headers=alice["headers"]).json()[0]["my_net_balance_paise"] == 2500
    assert client.get("/api/groups", headers=bob["headers"]).json()[0]["my_net_balance_paise"] == -2500

    assert (
        client.post(
            f"/api/groups/{gid}/settlements",
            headers=bob["headers"],
            json={"payer_id": bob_id, "payee_id": alice_id, "amount_paise": 1000},
        ).status_code
        == 201
    )
    assert client.get("/api/groups", headers=alice["headers"]).json()[0]["my_net_balance_paise"] == 1500
    assert client.get("/api/groups", headers=bob["headers"]).json()[0]["my_net_balance_paise"] == -1500


