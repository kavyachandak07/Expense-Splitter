from datetime import datetime, timedelta, timezone
from decimal import Decimal
import csv
import io

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker

from app.database import Base, get_db
from app.main import app
from app.models import Expense, ExpenseSplit, Group
from app.services.balances import format_inr
from app.services.splits import MAX_EXPENSE_PAISE, compute_splits
from seed import seed_data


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


# --- Part 2.2 Balance, Leave Guard & Seed Tests ---


def test_empty_group_balances_and_format_inr(client: TestClient):
    assert format_inr(15050) == "Rs 150.50"
    assert format_inr(-15050) == "-Rs 150.50"
    assert format_inr(0) == "Rs 0.00"

    aarav = _signup(client, "Aarav", "empty_bal@iitr.ac.in")
    hdr = _hdr(aarav["access_token"])
    grp = client.post("/groups", json={"name": "Empty Group"}, headers=hdr).json()

    res = client.get(f"/groups/{grp['id']}/balances", headers=hdr)
    assert res.status_code == 200
    body = res.json()
    assert body["total_spend_paise"] == 0
    assert body["expense_count"] == 0
    assert body["current_user_net_paise"] == 0
    assert len(body["balances"]) == 1
    assert body["balances"][0]["net_balance_paise"] == 0
    assert body["balances"][0]["is_member"] is True


def test_multi_expense_group_balances_zero_sum_and_sorting(client: TestClient):
    grp, aarav, ananya, rohan, outsider = _setup_group_with_three_members(client)
    gid = grp["id"]
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]
    r_id = rohan["user"]["id"]

    # Non-member cannot view group balances (403); missing group -> 404
    assert (
        client.get(
            f"/groups/{gid}/balances", headers=_hdr(outsider["access_token"])
        ).status_code
        == 403
    )
    assert (
        client.get("/groups/99999/balances", headers=_hdr(aarav["access_token"])).status_code
        == 404
    )

    # 1. Equal split with +1 paisa remainder: 10000 / 3 -> a_id:3334, an_id:3333, r_id:3333
    client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Mess Bill",
            "amount_paise": 10000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}, {"user_id": r_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )
    # 2. Exact split: 6000 paid by Ananya -> a_id:4000, r_id:2000
    client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": an_id,
            "description": "Canteen",
            "amount_paise": 6000,
            "split_type": "exact",
            "participants": [
                {"user_id": a_id, "amount_paise": 4000},
                {"user_id": r_id, "amount_paise": 2000},
            ],
        },
        headers=_hdr(ananya["access_token"]),
    )
    # 3. Percentage split: 1000 paid by Rohan -> 33.33 / 33.33 / 33.34 -> 333, 333, 334
    client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": r_id,
            "description": "Tea",
            "amount_paise": 1000,
            "split_type": "percentage",
            "participants": [
                {"user_id": a_id, "percentage": 33.33},
                {"user_id": an_id, "percentage": 33.33},
                {"user_id": r_id, "percentage": 33.34},
            ],
        },
        headers=_hdr(rohan["access_token"]),
    )

    bal_res = client.get(f"/groups/{gid}/balances", headers=_hdr(aarav["access_token"]))
    assert bal_res.status_code == 200
    data = bal_res.json()
    assert data["total_spend_paise"] == 17000
    assert data["expense_count"] == 3

    # Aarav: paid 10000, owed 3334+4000+333=7667 -> net +2333
    # Ananya: paid 6000, owed 3333+0+333=3666 -> net +2334
    # Rohan: paid 1000, owed 3333+2000+334=5667 -> net -4667
    assert data["current_user_net_paise"] == 2333
    balances = data["balances"]
    assert sum(b["net_balance_paise"] for b in balances) == 0
    assert [(b["user_id"], b["net_balance_paise"]) for b in balances] == [
        (an_id, 2334),
        (a_id, 2333),
        (r_id, -4667),
    ]


def test_leave_guard_and_former_member_preservation(client: TestClient):
    grp, aarav, ananya, rohan, _ = _setup_group_with_three_members(client)
    gid = grp["id"]
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]

    # Expense 1: Aarav pays 10000 split equally with Ananya -> Aarav +5000, Ananya -5000
    client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Supplies",
            "amount_paise": 10000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )

    # Ananya owes Rs 50.00 -> blocked from leaving
    owe_res = client.delete(f"/groups/{gid}/leave", headers=_hdr(ananya["access_token"]))
    assert owe_res.status_code == 400
    assert owe_res.json()["detail"] == "Cannot leave group while you owe Rs 50.00."

    # Aarav is owed Rs 50.00 -> blocked from leaving (balance guard triggers first)
    owed_res = client.delete(f"/groups/{gid}/leave", headers=_hdr(aarav["access_token"]))
    assert owed_res.status_code == 400
    assert owed_res.json()["detail"] == "Cannot leave group while you are owed Rs 50.00."

    # Offset Expense 2: Ananya pays 10000 split equally with Aarav -> both net 0
    client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": an_id,
            "description": "Reimbursement Bill",
            "amount_paise": 10000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}],
        },
        headers=_hdr(ananya["access_token"]),
    )

    # Now Ananya has net 0 and can leave cleanly, while history stays intact
    leave_ok = client.delete(f"/groups/{gid}/leave", headers=_hdr(ananya["access_token"]))
    assert leave_ok.status_code == 200

    bal_after = client.get(
        f"/groups/{gid}/balances", headers=_hdr(aarav["access_token"])
    ).json()
    assert bal_after["total_spend_paise"] == 20000
    assert sum(b["net_balance_paise"] for b in bal_after["balances"]) == 0
    by_uid = {b["user_id"]: b for b in bal_after["balances"]}
    assert by_uid[an_id]["is_member"] is False
    assert by_uid[an_id]["total_paid_paise"] == 10000
    assert by_uid[an_id]["total_owed_paise"] == 10000
    assert by_uid[an_id]["net_balance_paise"] == 0
    assert by_uid[a_id]["is_member"] is True


def test_groups_list_enrichment_and_user_balance_summary(client: TestClient):
    grp1, aarav, ananya, _, _ = _setup_group_with_three_members(client)
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]

    # Second group where Ananya pays and Aarav owes
    grp2 = client.post(
        "/groups",
        json={"name": "Trip Group", "category": "Trip"},
        headers=_hdr(ananya["access_token"]),
    ).json()
    client.post(
        f"/groups/{grp2['id']}/members",
        json={"email": "aarav@iitr.ac.in"},
        headers=_hdr(ananya["access_token"]),
    )

    # Group 1: Aarav pays 12000 split with Ananya -> Aarav +6000
    client.post(
        f"/groups/{grp1['id']}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Mess",
            "amount_paise": 12000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )
    # Group 2: Ananya pays 5000 split with Aarav -> Aarav -2500
    client.post(
        f"/groups/{grp2['id']}/expenses",
        json={
            "paid_by_user_id": an_id,
            "description": "Cab",
            "amount_paise": 5000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}],
        },
        headers=_hdr(ananya["access_token"]),
    )

    groups_list = client.get("/groups", headers=_hdr(aarav["access_token"])).json()
    by_gid = {g["id"]: g for g in groups_list}
    assert by_gid[grp1["id"]]["my_balance_paise"] == 6000
    assert by_gid[grp1["id"]]["total_spend_paise"] == 12000
    assert by_gid[grp1["id"]]["expense_count"] == 1
    assert by_gid[grp2["id"]]["my_balance_paise"] == -2500
    assert by_gid[grp2["id"]]["total_spend_paise"] == 5000
    assert by_gid[grp2["id"]]["expense_count"] == 1

    summary = client.get(
        "/balances/summary", headers=_hdr(aarav["access_token"])
    ).json()
    assert summary["total_owed_to_you_paise"] == 6000
    assert summary["total_you_owe_paise"] == 2500
    assert summary["net_balance_paise"] == 3500
    assert len(summary["groups"]) == 2


def test_seed_script_is_idempotent_with_realistic_expenses(SessionLocalTest):
    with SessionLocalTest() as db:
        seed_data(db)
        seed_data(db)

        assert db.query(Group).count() == 3
        assert db.query(Expense).count() == 7
        for group in db.query(Group).all():
            # Verify every seeded group's expense splits sum to total spend.
            total_exp = sum(e.amount_paise for e in group.expenses)
            total_splits = sum(
                s.owed_paise for e in group.expenses for s in e.splits
            )
            assert total_exp == total_splits > 0


# --- Week 2 Polish Tests ---


def test_expense_updated_tracking_and_max_cap(client: TestClient):
    grp, aarav, ananya, _, _ = _setup_group_with_three_members(client)
    gid = grp["id"]
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]

    # Exceeding MAX_EXPENSE_PAISE rejected in pure compute_splits and POST/PATCH
    with pytest.raises(ValueError, match="Rs 10,00,000.00"):
        compute_splits(MAX_EXPENSE_PAISE + 1, "equal", [{"user_id": a_id}])

    over_post = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Too expensive",
            "amount_paise": MAX_EXPENSE_PAISE + 1,
            "split_type": "equal",
            "participants": [{"user_id": a_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )
    assert over_post.status_code == 422
    assert "Amount cannot exceed Rs 10,00,000.00" in str(over_post.json())

    created = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "Mess bill",
            "amount_paise": 5000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}],
        },
        headers=_hdr(aarav["access_token"]),
    )
    assert created.status_code == 201
    exp = created.json()
    assert exp["updated_at"] is None
    assert exp["updated_by"] is None
    assert exp["updated_by_name"] is None

    over_patch = client.patch(
        f"/groups/{gid}/expenses/{exp['id']}",
        json={"amount_paise": MAX_EXPENSE_PAISE + 1},
        headers=_hdr(ananya["access_token"]),
    )
    assert over_patch.status_code == 422

    edited = client.patch(
        f"/groups/{gid}/expenses/{exp['id']}",
        json={"description": "Mess bill edited"},
        headers=_hdr(ananya["access_token"]),
    )
    assert edited.status_code == 200
    edited_json = edited.json()
    assert edited_json["updated_at"] is not None
    assert edited_json["updated_by"] == an_id
    assert edited_json["updated_by_name"] == "Ananya"


def test_csv_export_headers_formula_guard_and_permissions(client: TestClient):
    grp, aarav, ananya, rohan, outsider = _setup_group_with_three_members(client)
    gid = grp["id"]
    a_id = aarav["user"]["id"]
    an_id = ananya["user"]["id"]
    r_id = rohan["user"]["id"]

    # Non-member gets 403; missing group gets 404
    assert (
        client.get(
            f"/groups/{gid}/expenses/export",
            headers=_hdr(outsider["access_token"]),
        ).status_code
        == 403
    )
    assert (
        client.get(
            "/groups/99999/expenses/export",
            headers=_hdr(aarav["access_token"]),
        ).status_code
        == 404
    )

    exp = client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": a_id,
            "description": "=SUM(A1:A2)",
            "amount_paise": 10000,
            "split_type": "equal",
            "participants": [{"user_id": a_id}, {"user_id": an_id}, {"user_id": r_id}],
        },
        headers=_hdr(aarav["access_token"]),
    ).json()

    client.patch(
        f"/groups/{gid}/expenses/{exp['id']}",
        json={"description": "=SUM(A1:A2)"},
        headers=_hdr(ananya["access_token"]),
    )

    client.post(
        f"/groups/{gid}/expenses",
        json={
            "paid_by_user_id": r_id,
            "description": "+cmd|calc",
            "amount_paise": 2550,
            "split_type": "exact",
            "participants": [{"user_id": r_id, "amount_paise": 2550}],
        },
        headers=_hdr(rohan["access_token"]),
    )

    res = client.get(
        f"/groups/{gid}/expenses/export",
        headers=_hdr(aarav["access_token"]),
    )
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/csv")
    assert (
        res.headers["content-disposition"]
        == 'attachment; filename="wing-2-mess-expenses.csv"'
    )

    rows = list(csv.reader(io.StringIO(res.text)))
    assert rows[0] == [
        "Date",
        "Description",
        "Paid By",
        "Split Type",
        "Total (INR)",
        "Participant Shares",
        "Last Edited By",
    ]
    descriptions = {row[1] for row in rows[1:]}
    assert "'=SUM(A1:A2)" in descriptions
    assert "'+cmd|calc" in descriptions

    sum_row = next(row for row in rows[1:] if row[1] == "'=SUM(A1:A2)")
    assert sum_row[4] == "100.00"
    assert "Rs 33.34" in sum_row[5]
    assert sum_row[6] == "Ananya"
