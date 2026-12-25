from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import ExpenseSplit
from app.services.splits import compute_splits


@pytest.fixture()
def test_engine(tmp_path):
    db_file = tmp_path / "test_week2.db"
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
def SessionLocalTest(test_engine):
    return sessionmaker(autocommit=False, autoflush=False, bind=test_engine)


@pytest.fixture()
def client(SessionLocalTest):
    def _override_get_db():
        db = SessionLocalTest()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = _override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


# --- Pure Unit Tests for compute_splits ---


def test_equal_split_even_and_remainder_deterministic():
    even = compute_splits(
        9000,
        "equal",
        [{"user_id": 2}, {"user_id": 1}, {"user_id": 3}],
    )
    assert even == [(1, 3000), (2, 3000), (3, 3000)]

    # 10000 / 3 = 3333 remainder 1 -> lowest user_id (10) gets +1 regardless of order
    order_a = compute_splits(
        10000,
        "equal",
        [{"user_id": 30}, {"user_id": 10}, {"user_id": 20}],
    )
    order_b = compute_splits(
        10000,
        "equal",
        [{"user_id": 10}, {"user_id": 20}, {"user_id": 30}],
    )
    assert order_a == [(10, 3334), (20, 3333), (30, 3333)]
    assert order_a == order_b


def test_exact_split_valid_mismatch_and_negative():
    exact = compute_splits(
        10000,
        "exact",
        [
            {"user_id": 1, "amount_paise": 6500},
            {"user_id": 2, "amount_paise": 3500},
            {"user_id": 3, "amount_paise": 0},
        ],
    )
    # 0-paise participant is skipped cleanly
    assert exact == [(1, 6500), (2, 3500)]

    with pytest.raises(
        ValueError,
        match=r"Split amounts \(9500 paise\) do not equal total \(10000 paise\)",
    ):
        compute_splits(
            10000,
            "exact",
            [
                {"user_id": 1, "amount_paise": 6000},
                {"user_id": 2, "amount_paise": 3500},
            ],
        )

    with pytest.raises(ValueError, match="cannot be negative"):
        compute_splits(
            1000,
            "exact",
            [
                {"user_id": 1, "amount_paise": -100},
                {"user_id": 2, "amount_paise": 1100},
            ],
        )


def test_percentage_split_hamilton_method_and_guards():
    res_thirds = compute_splits(
        1000,
        "percentage",
        [
            {"user_id": 1, "percentage": Decimal("33.33")},
            {"user_id": 2, "percentage": Decimal("33.33")},
            {"user_id": 3, "percentage": Decimal("33.34")},
        ],
    )
    # 333.3, 333.3, 333.4 -> largest remainder (0.4) goes to user 3
    assert res_thirds == [(1, 333), (2, 333), (3, 334)]
    assert sum(share for _, share in res_thirds) == 1000

    res_small = compute_splits(
        50,
        "percentage",
        [
            {"user_id": 1, "percentage": Decimal("1")},
            {"user_id": 2, "percentage": Decimal("1")},
            {"user_id": 3, "percentage": Decimal("98")},
        ],
    )
    # 0.5, 0.5, 49.0 -> tie on 0.5 breaks deterministically to user 1; user 2 (0) omitted
    assert res_small == [(1, 1), (3, 49)]

    with pytest.raises(ValueError, match="sum to 100%"):
        compute_splits(
            1000,
            "percentage",
            [
                {"user_id": 1, "percentage": Decimal("50")},
                {"user_id": 2, "percentage": Decimal("40")},
            ],
        )

    with pytest.raises(ValueError, match="between 0 and 100"):
        compute_splits(
            1000,
            "percentage",
            [
                {"user_id": 1, "percentage": Decimal("-10")},
                {"user_id": 2, "percentage": Decimal("110")},
            ],
        )

    with pytest.raises(ValueError, match="2 decimal places"):
        compute_splits(
            1000,
            "percentage",
            [
                {"user_id": 1, "percentage": Decimal("33.333")},
                {"user_id": 2, "percentage": Decimal("66.667")},
            ],
        )

    with pytest.raises(ValueError, match="finite"):
        compute_splits(
            1000,
            "percentage",
            [{"user_id": 1, "percentage": Decimal("NaN")}],
        )


def test_compute_splits_rejects_empty_duplicates_and_bad_totals():
    with pytest.raises(ValueError, match="At least one participant"):
        compute_splits(1000, "equal", [])

    with pytest.raises(ValueError, match="Duplicate"):
        compute_splits(1000, "equal", [{"user_id": 1}, {"user_id": 1}])

    with pytest.raises(ValueError, match="positive integer"):
        compute_splits(0, "equal", [{"user_id": 1}])


# --- API Integration Tests ---


def _signup(client: TestClient, name: str, email: str):
    res = client.post(
        "/auth/signup",
        json={"name": name, "email": email, "password": "Password123"},
    )
    assert res.status_code == 201
    return res.json()


def _hdr(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _setup_group_with_three_members(client: TestClient):
    aarav = _signup(client, "Aarav", "aarav@iitr.ac.in")
    ananya = _signup(client, "Ananya", "ananya@iitr.ac.in")
    rohan = _signup(client, "Rohan", "rohan@iitr.ac.in")
    outsider = _signup(client, "Outsider", "outsider@iitr.ac.in")

    grp = client.post(
        "/groups",
        json={"name": "Wing 2 Mess", "category": "Mess / Canteen"},
        headers=_hdr(aarav["access_token"]),
    ).json()

    for email in ("ananya@iitr.ac.in", "rohan@iitr.ac.in"):
        client.post(
            f"/groups/{grp['id']}/members",
            json={"email": email},
            headers=_hdr(aarav["access_token"]),
        )

    return grp, aarav, ananya, rohan, outsider


def test_create_list_and_get_expenses_all_split_types(client: TestClient):
    grp, aarav, ananya, rohan, outsider = _setup_group_with_three_members(client)
    gid = grp["id"]
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]
    r_id = rohan["user"]["id"]
    o_id = outsider["user"]["id"]

    t_old = (datetime.now(timezone.utc) - timedelta(days=2)).isoformat()
    t_mid = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
    t_new = datetime.now(timezone.utc).isoformat()

    # 1. Equal split
    r1 = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Night Canteen",
            "amount_paise": 10000,
            "split_type": "equal",
            "expense_date": t_old,
            "participants": [
                {"user_id": r_id},
                {"user_id": a_id},
                {"user_id": an_id},
            ],
        },
        headers=_hdr(aarav["access_token"]),
    )
    assert r1.status_code == 201
    exp1 = r1.json()
    assert exp1["paid_by"]["name"] == "Aarav"
    assert sum(s["owed_paise"] for s in exp1["splits"]) == 10000

    # 2. Exact split
    r2 = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": an_id,
            "description": "Maggi & Chai",
            "amount_paise": 7500,
            "split_type": "exact",
            "expense_date": t_mid,
            "participants": [
                {"user_id": a_id, "amount_paise": 4500},
                {"user_id": an_id, "amount_paise": 3000},
            ],
        },
        headers=_hdr(ananya["access_token"]),
    )
    assert r2.status_code == 201
    assert len(r2.json()["splits"]) == 2

    # 3. Percentage split
    r3 = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": r_id,
            "description": "Pizza Order",
            "amount_paise": 1000,
            "split_type": "percentage",
            "expense_date": t_new,
            "participants": [
                {"user_id": a_id, "percentage": 33.33},
                {"user_id": an_id, "percentage": 33.33},
                {"user_id": r_id, "percentage": 33.34},
            ],
        },
        headers=_hdr(rohan["access_token"]),
    )
    assert r3.status_code == 201
    assert sum(s["owed_paise"] for s in r3.json()["splits"]) == 1000

    # Non-member of group gets 403
    assert (
        client.get(
            f"/groups/{gid}/expenses", headers=_hdr(outsider["access_token"])
        ).status_code
        == 403
    )

    # Non-member payer or participant gets 400
    bad_payer = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": o_id,
            "description": "Invalid payer",
            "amount_paise": 500,
            "split_type": "equal",
            "participants": [{"user_id": a_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )
    assert bad_payer.status_code == 400

    bad_part = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Invalid participant",
            "amount_paise": 500,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": o_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )
    assert bad_part.status_code == 400

    # List returns newest-first by expense_date desc
    listed = client.get(
        f"/groups/{gid}/expenses", headers=_hdr(aarav["access_token"])
    )
    assert listed.status_code == 200
    descriptions = [e["description"] for e in listed.json()]
    assert descriptions == ["Pizza Order", "Maggi & Chai", "Night Canteen"]

    # Fetch single expense + 404 for wrong group
    detail = client.get(
        f"/groups/{gid}/expenses/{exp1['id']}", headers=_hdr(rohan["access_token"])
    )
    assert detail.status_code == 200
    assert detail.json()["description"] == "Night Canteen"

    other_grp = client.post(
        "/groups",
        json={"name": "Other Group"},
        headers=_hdr(outsider["access_token"]),
    ).json()
    wrong_grp = client.get(
        f"/groups/{other_grp['id']}/expenses/{exp1['id']}",
        headers=_hdr(outsider["access_token"]),
    )
    assert wrong_grp.status_code == 404


def test_patch_and_delete_expense_replace_and_cascade_splits(
    client: TestClient, SessionLocalTest
):
    grp, aarav, ananya, rohan, _ = _setup_group_with_three_members(client)
    gid = grp["id"]
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]
    r_id = rohan["user"]["id"]

    created = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Chai Run",
            "amount_paise": 3000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}, {"user_id": r_id}],
        },
        headers=_hdr(aarav["access_token"]),
    ).json()
    exp_id = created["id"]

    # Metadata-only PATCH preserves existing splits
    meta_patch = client.patch(
        f"/groups/{gid}/expenses/{exp_id}",
        json={"description": "Evening Chai Run"},
        headers=_hdr(ananya["access_token"]),
    )
    assert meta_patch.status_code == 200
    assert meta_patch.json()["description"] == "Evening Chai Run"
    assert len(meta_patch.json()["splits"]) == 3

    # Amount & split_type PATCH replaces old splits atomically with no stale rows
    split_patch = client.patch(
        f"/groups/{gid}/expenses/{exp_id}",
        json={
            "amount_paise": 5000,
            "split_type": "exact",
            "participants": [
                {"user_id": a_id, "amount_paise": 3500},
                {"user_id": r_id, "amount_paise": 1500},
            ],
        },
        headers=_hdr(rohan["access_token"]),
    )
    assert split_patch.status_code == 200
    splits = split_patch.json()["splits"]
    assert [(s["user_id"], s["owed_paise"]) for s in splits] == [
        (a_id, 3500),
        (r_id, 1500),
    ]

    with SessionLocalTest() as db:
        db_splits = (
            db.query(ExpenseSplit).filter(ExpenseSplit.expense_id == exp_id).all()
        )
        assert len(db_splits) == 2

    # DELETE returns 204 and cascades to remove ExpenseSplit rows
    del_res = client.delete(
        f"/groups/{gid}/expenses/{exp_id}", headers=_hdr(aarav["access_token"])
    )
    assert del_res.status_code == 204
    assert (
        client.get(
            f"/groups/{gid}/expenses/{exp_id}", headers=_hdr(aarav["access_token"])
        ).status_code
        == 404
    )

    with SessionLocalTest() as db:
        remaining = (
            db.query(ExpenseSplit).filter(ExpenseSplit.expense_id == exp_id).all()
        )
        assert remaining == []
