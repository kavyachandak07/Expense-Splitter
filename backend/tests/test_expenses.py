from decimal import Decimal

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.category import ExpenseCategory
from app.models.expense import Expense, ExpensePayer, ExpenseSplit
from app.services.expense_service import (
    calculate_equal_splits,
    calculate_percentage_splits,
)

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
GROUPS_URL = "/api/v1/groups/"
CATEGORIES_URL = "/api/v1/expenses/categories"


def _create_user_and_headers(
    client: TestClient,
    name: str,
    email: str,
    password: str = "StrongPassword123!",
) -> tuple[dict, dict[str, str]]:
    reg_resp = client.post(
        REGISTER_URL,
        json={"name": name, "email": email, "password": password},
    )
    assert reg_resp.status_code == 201
    user = reg_resp.json()

    login_resp = client.post(
        LOGIN_URL,
        json={"email": email, "password": password},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    return user, {"Authorization": f"Bearer {token}"}


def _setup_group_with_members(
    client: TestClient,
    db_session: Session,
) -> dict:
    alice, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, bob_headers = _create_user_and_headers(client, "Bob", "bob@example.com")
    charlie, charlie_headers = _create_user_and_headers(
        client, "Charlie", "charlie@example.com"
    )
    outsider, outsider_headers = _create_user_and_headers(
        client, "Outsider", "outsider@example.com"
    )

    group = client.post(
        GROUPS_URL,
        json={"name": "Goa Trip", "description": "Beach weekend"},
        headers=alice_headers,
    ).json()

    for member in (bob, charlie):
        resp = client.post(
            f"/api/v1/groups/{group['id']}/members",
            json={"email": member["email"]},
            headers=alice_headers,
        )
        assert resp.status_code == 201

    food = ExpenseCategory(name="Food & Dining")
    travel = ExpenseCategory(name="Travel")
    db_session.add_all([food, travel])
    db_session.commit()
    db_session.refresh(food)
    db_session.refresh(travel)

    return {
        "group": group,
        "alice": (alice, alice_headers),
        "bob": (bob, bob_headers),
        "charlie": (charlie, charlie_headers),
        "outsider": (outsider, outsider_headers),
        "food": food,
        "travel": travel,
    }


def test_equal_split_helper_deterministic_remainder() -> None:
    """Equal splits distribute remainder paise to lowest user IDs regardless of input order."""
    forward = calculate_equal_splits(1000, [1, 2, 3])
    reversed_order = calculate_equal_splits(1000, [3, 1, 2])
    assert forward == {1: 334, 2: 333, 3: 333}
    assert reversed_order == forward
    assert sum(forward.values()) == 1000

    assert calculate_equal_splits(100, [5, 2, 9]) == {2: 34, 5: 33, 9: 33}


def test_percentage_split_helper_largest_remainder_exact_sum() -> None:
    """Percentage splits use integer basis points and Largest Remainder Method."""
    result = calculate_percentage_splits(
        1000,
        [(1, Decimal("33.33")), (2, Decimal("33.33")), (3, Decimal("33.34"))],
    )
    assert result[1][0] == 333
    assert result[2][0] == 333
    assert result[3][0] == 334
    assert sum(amount for amount, _ in result.values()) == 1000

    # Tie-breaker on equal remainders prefers ascending user_id
    tie = calculate_percentage_splits(
        1001,
        [(10, Decimal("50.00")), (2, Decimal("50.00"))],
    )
    assert tie[2][0] == 501
    assert tie[10][0] == 500
    assert sum(amount for amount, _ in tie.values()) == 1001


def test_expenses_require_authentication(client: TestClient) -> None:
    """All expense endpoints reject unauthenticated requests with HTTP 401."""
    assert client.get(CATEGORIES_URL).status_code == 401
    assert client.get("/api/v1/groups/1/expenses").status_code == 401
    assert client.post("/api/v1/groups/1/expenses", json={}).status_code == 401
    assert client.get("/api/v1/expenses/1").status_code == 401
    assert client.patch("/api/v1/expenses/1", json={"description": "X"}).status_code == 401
    assert client.delete("/api/v1/expenses/1").status_code == 401


def test_list_categories(client: TestClient, db_session: Session) -> None:
    """Authenticated users can list available expense categories ordered by name."""
    setup = _setup_group_with_members(client, db_session)
    _, alice_headers = setup["alice"]

    resp = client.get(CATEGORIES_URL, headers=alice_headers)
    assert resp.status_code == 200
    names = [c["name"] for c in resp.json()]
    assert names == ["Food & Dining", "Travel"]


def test_create_expense_equal_split_with_remainder(
    client: TestClient,
    db_session: Session,
) -> None:
    """Create an expense with equal split and verify deterministic paisa remainder."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, _ = setup["bob"]
    charlie, _ = setup["charlie"]
    food = setup["food"]

    resp = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "  Seafood Dinner  ",
            "total_amount": 100000,
            "category_id": food.id,
            "expense_date": "2026-12-20",
            "notes": "  Included tip  ",
            "payers": [{"user_id": alice["id"], "paid_amount": 100000}],
            "split_type": "equal",
            "splits": [
                {"user_id": charlie["id"]},
                {"user_id": alice["id"]},
                {"user_id": bob["id"]},
            ],
        },
        headers=alice_headers,
    )

    assert resp.status_code == 201
    data = resp.json()
    assert data["description"] == "Seafood Dinner"
    assert data["total_amount"] == 100000
    assert data["category_id"] == food.id
    assert data["category_name"] == "Food & Dining"
    assert data["created_by"] == alice["id"]
    assert data["created_by_name"] == "Alice"
    assert data["expense_date"] == "2026-12-20"
    assert data["notes"] == "Included tip"
    assert data["split_type"] == "equal"

    splits_by_user = {s["user_id"]: s["owed_amount"] for s in data["splits"]}
    lowest_id = min(alice["id"], bob["id"], charlie["id"])
    assert sum(splits_by_user.values()) == 100000
    assert splits_by_user[lowest_id] == 33334
    for uid, amount in splits_by_user.items():
        if uid != lowest_id:
            assert amount == 33333


def test_create_expense_percentage_split_and_exact_rounding(
    client: TestClient,
    db_session: Session,
) -> None:
    """Create a percentage-split expense and ensure paise sum equals total exactly."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, _ = setup["alice"]
    bob, bob_headers = setup["bob"]
    charlie, _ = setup["charlie"]

    resp = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Cab rides",
            "total_amount": 1000,
            "expense_date": "2026-12-21",
            "payers": [{"user_id": bob["id"], "paid_amount": 1000}],
            "split_type": "percentage",
            "splits": [
                {"user_id": alice["id"], "percentage": "33.33"},
                {"user_id": bob["id"], "percentage": "33.33"},
                {"user_id": charlie["id"], "percentage": "33.34"},
            ],
        },
        headers=bob_headers,
    )

    assert resp.status_code == 201
    data = resp.json()
    assert data["split_type"] == "percentage"
    by_user = {s["user_id"]: s for s in data["splits"]}
    assert by_user[alice["id"]]["owed_amount"] == 333
    assert by_user[bob["id"]]["owed_amount"] == 333
    assert by_user[charlie["id"]]["owed_amount"] == 334
    assert by_user[charlie["id"]]["percentage"] == "33.34"
    assert sum(s["owed_amount"] for s in data["splits"]) == 1000


def test_create_expense_custom_split_and_multiple_payers(
    client: TestClient,
    db_session: Session,
) -> None:
    """Support multiple payers (₹600 + ₹400 = ₹1,000) with custom splits including 0."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, _ = setup["bob"]
    charlie, _ = setup["charlie"]

    resp = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Hotel booking",
            "total_amount": 100000,
            "expense_date": "2026-12-22",
            "payers": [
                {"user_id": alice["id"], "paid_amount": 60000},
                {"user_id": bob["id"], "paid_amount": 40000},
            ],
            "split_type": "custom",
            "splits": [
                {"user_id": alice["id"], "owed_amount": 50000},
                {"user_id": bob["id"], "owed_amount": 50000},
                {"user_id": charlie["id"], "owed_amount": 0},
            ],
        },
        headers=alice_headers,
    )

    assert resp.status_code == 201
    data = resp.json()
    payers_by_user = {p["user_id"]: p["paid_amount"] for p in data["payers"]}
    assert payers_by_user == {alice["id"]: 60000, bob["id"]: 40000}
    splits_by_user = {s["user_id"]: s["owed_amount"] for s in data["splits"]}
    assert splits_by_user == {alice["id"]: 50000, bob["id"]: 50000, charlie["id"]: 0}


def test_invalid_amounts_and_payloads_rejected(
    client: TestClient,
    db_session: Session,
) -> None:
    """Reject zero/negative/float/bool amounts, mismatches, duplicates, and bad percentages."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, _ = setup["bob"]
    url = f"/api/v1/groups/{group['id']}/expenses"

    base = {
        "description": "Test",
        "total_amount": 1000,
        "expense_date": "2026-12-22",
        "payers": [{"user_id": alice["id"], "paid_amount": 1000}],
        "split_type": "equal",
        "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
    }

    # Zero total amount
    assert client.post(url, json={**base, "total_amount": 0}, headers=alice_headers).status_code == 422
    # Negative total amount
    assert client.post(url, json={**base, "total_amount": -500}, headers=alice_headers).status_code == 422
    # Float total amount (must be integer paise)
    assert client.post(url, json={**base, "total_amount": 10.5}, headers=alice_headers).status_code == 422
    # Boolean total amount
    assert client.post(url, json={**base, "total_amount": True}, headers=alice_headers).status_code == 422

    # Payer sum mismatch
    assert (
        client.post(
            url,
            json={**base, "payers": [{"user_id": alice["id"], "paid_amount": 900}]},
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Duplicate payer
    assert (
        client.post(
            url,
            json={
                **base,
                "payers": [
                    {"user_id": alice["id"], "paid_amount": 500},
                    {"user_id": alice["id"], "paid_amount": 500},
                ],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Duplicate split participant
    assert (
        client.post(
            url,
            json={
                **base,
                "splits": [{"user_id": alice["id"]}, {"user_id": alice["id"]}],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Percentage not totaling 100%
    assert (
        client.post(
            url,
            json={
                **base,
                "split_type": "percentage",
                "splits": [
                    {"user_id": alice["id"], "percentage": 60},
                    {"user_id": bob["id"], "percentage": 30},
                ],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Percentage with > 2 decimal places
    assert (
        client.post(
            url,
            json={
                **base,
                "split_type": "percentage",
                "splits": [
                    {"user_id": alice["id"], "percentage": "33.333"},
                    {"user_id": bob["id"], "percentage": "66.667"},
                ],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Custom split sum mismatch
    assert (
        client.post(
            url,
            json={
                **base,
                "split_type": "custom",
                "splits": [
                    {"user_id": alice["id"], "owed_amount": 400},
                    {"user_id": bob["id"], "owed_amount": 500},
                ],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Negative custom split amount
    assert (
        client.post(
            url,
            json={
                **base,
                "split_type": "custom",
                "splits": [
                    {"user_id": alice["id"], "owed_amount": 1200},
                    {"user_id": bob["id"], "owed_amount": -200},
                ],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Equal split with unexpected owed_amount
    assert (
        client.post(
            url,
            json={
                **base,
                "splits": [
                    {"user_id": alice["id"], "owed_amount": 500},
                    {"user_id": bob["id"], "owed_amount": 500},
                ],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )

    # Invalid category_id
    assert (
        client.post(
            url,
            json={**base, "category_id": 99999},
            headers=alice_headers,
        ).status_code
        == 404
    )

    # BIGINT overflow guard (MAX_PAISE_AMOUNT = 100_000_000_000_000)
    assert (
        client.post(
            url,
            json={
                **base,
                "total_amount": 10**20,
                "payers": [{"user_id": alice["id"], "paid_amount": 10**20}],
            },
            headers=alice_headers,
        ).status_code
        == 422
    )


def test_membership_and_non_member_access_controls(
    client: TestClient,
    db_session: Session,
) -> None:
    """Enforce group membership for callers, payers, and split participants."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, _ = setup["bob"]
    outsider, outsider_headers = setup["outsider"]
    group_exp_url = f"/api/v1/groups/{group['id']}/expenses"

    # Non-member cannot list or create expenses
    assert client.get(group_exp_url, headers=outsider_headers).status_code == 403
    assert (
        client.post(
            group_exp_url,
            json={
                "description": "Intrusion",
                "total_amount": 1000,
                "expense_date": "2026-12-22",
                "payers": [{"user_id": outsider["id"], "paid_amount": 1000}],
                "split_type": "equal",
                "splits": [{"user_id": outsider["id"]}],
            },
            headers=outsider_headers,
        ).status_code
        == 403
    )

    # Non-member payer rejected
    bad_payer = client.post(
        group_exp_url,
        json={
            "description": "Bad payer",
            "total_amount": 1000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": outsider["id"], "paid_amount": 1000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=alice_headers,
    )
    assert bad_payer.status_code == 400

    # Non-member split participant rejected
    bad_split = client.post(
        group_exp_url,
        json={
            "description": "Bad split",
            "total_amount": 1000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": alice["id"], "paid_amount": 1000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": outsider["id"]}],
        },
        headers=alice_headers,
    )
    assert bad_split.status_code == 400

    # Create valid expense then verify outsider cannot view, update, or delete
    created = client.post(
        group_exp_url,
        json={
            "description": "Valid lunch",
            "total_amount": 1000,
            "expense_date": "2026-12-22",
            "payers": [{"user_id": alice["id"], "paid_amount": 1000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=alice_headers,
    )
    assert created.status_code == 201
    expense_id = created.json()["id"]

    assert client.get(f"/api/v1/expenses/{expense_id}", headers=outsider_headers).status_code == 403
    assert (
        client.patch(
            f"/api/v1/expenses/{expense_id}",
            json={"description": "Hijack"},
            headers=outsider_headers,
        ).status_code
        == 403
    )
    assert client.delete(f"/api/v1/expenses/{expense_id}", headers=outsider_headers).status_code == 403


def test_list_expenses_pagination_and_category_filter(
    client: TestClient,
    db_session: Session,
) -> None:
    """List expenses with pagination metadata and optional category filtering."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, bob_headers = setup["bob"]
    food = setup["food"]
    travel = setup["travel"]
    url = f"/api/v1/groups/{group['id']}/expenses"

    for i in range(1, 6):
        cat_id = food.id if i <= 3 else travel.id
        resp = client.post(
            url,
            json={
                "description": f"Expense {i}",
                "total_amount": i * 1000,
                "category_id": cat_id,
                "expense_date": f"2026-12-0{i}",
                "payers": [{"user_id": alice["id"], "paid_amount": i * 1000}],
                "split_type": "equal",
                "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
            },
            headers=alice_headers,
        )
        assert resp.status_code == 201

    page1 = client.get(f"{url}?page=1&page_size=2", headers=bob_headers)
    assert page1.status_code == 200
    body1 = page1.json()
    assert body1["total"] == 5
    assert body1["page"] == 1
    assert body1["page_size"] == 2
    assert body1["total_pages"] == 3
    assert [item["description"] for item in body1["items"]] == [
        "Expense 5",
        "Expense 4",
    ]

    page3 = client.get(f"{url}?page=3&page_size=2", headers=bob_headers)
    assert page3.status_code == 200
    assert [item["description"] for item in page3.json()["items"]] == ["Expense 1"]

    filtered = client.get(f"{url}?category_id={food.id}", headers=bob_headers)
    assert filtered.status_code == 200
    assert filtered.json()["total"] == 3
    assert all(
        item["category_id"] == food.id for item in filtered.json()["items"]
    )


def test_update_expense_details_payers_splits_and_permissions(
    client: TestClient,
    db_session: Session,
) -> None:
    """Update metadata, payers, and split strategy; enforce creator/admin permissions."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, bob_headers = setup["bob"]
    charlie, charlie_headers = setup["charlie"]
    food = setup["food"]

    # Bob (regular member) creates an expense
    created = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Breakfast",
            "total_amount": 10000,
            "category_id": food.id,
            "expense_date": "2026-12-23",
            "notes": "Initial note",
            "payers": [{"user_id": bob["id"], "paid_amount": 10000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=bob_headers,
    )
    assert created.status_code == 201
    expense_id = created.json()["id"]

    # Charlie (another regular member, not creator) cannot edit
    assert (
        client.patch(
            f"/api/v1/expenses/{expense_id}",
            json={"description": "Tampered"},
            headers=charlie_headers,
        ).status_code
        == 403
    )

    # Empty patch rejected
    assert (
        client.patch(
            f"/api/v1/expenses/{expense_id}",
            json={},
            headers=bob_headers,
        ).status_code
        == 422
    )

    # Changing total_amount alone without matching payers is rejected
    assert (
        client.patch(
            f"/api/v1/expenses/{expense_id}",
            json={"total_amount": 20000},
            headers=bob_headers,
        ).status_code
        == 400
    )

    # Bob (creator) clears notes & category and switches to percentage split with multi-payer
    updated = client.patch(
        f"/api/v1/expenses/{expense_id}",
        json={
            "description": "Brunch",
            "total_amount": 20000,
            "category_id": None,
            "notes": None,
            "payers": [
                {"user_id": alice["id"], "paid_amount": 8000},
                {"user_id": bob["id"], "paid_amount": 12000},
            ],
            "split_type": "percentage",
            "splits": [
                {"user_id": alice["id"], "percentage": 25},
                {"user_id": bob["id"], "percentage": 50},
                {"user_id": charlie["id"], "percentage": 25},
            ],
        },
        headers=bob_headers,
    )
    assert updated.status_code == 200
    data = updated.json()
    assert data["description"] == "Brunch"
    assert data["total_amount"] == 20000
    assert data["category_id"] is None
    assert data["category_name"] is None
    assert data["notes"] is None
    assert data["split_type"] == "percentage"
    assert {p["user_id"]: p["paid_amount"] for p in data["payers"]} == {
        alice["id"]: 8000,
        bob["id"]: 12000,
    }
    assert {s["user_id"]: s["owed_amount"] for s in data["splits"]} == {
        alice["id"]: 5000,
        bob["id"]: 10000,
        charlie["id"]: 5000,
    }

    # Alice (group admin) can also edit Bob's expense
    admin_edit = client.patch(
        f"/api/v1/expenses/{expense_id}",
        json={
            "split_type": "custom",
            "splits": [
                {"user_id": alice["id"], "owed_amount": 7000},
                {"user_id": bob["id"], "owed_amount": 7000},
                {"user_id": charlie["id"], "owed_amount": 6000},
            ],
        },
        headers=alice_headers,
    )
    assert admin_edit.status_code == 200
    assert admin_edit.json()["split_type"] == "custom"
    assert {s["user_id"]: s["owed_amount"] for s in admin_edit.json()["splits"]} == {
        alice["id"]: 7000,
        bob["id"]: 7000,
        charlie["id"]: 6000,
    }

    # Confirm DB has no stale split rows
    db_splits = db_session.scalars(
        select(ExpenseSplit).where(ExpenseSplit.expense_id == expense_id)
    ).all()
    assert len(db_splits) == 3


def test_delete_expense_permissions_and_cascade(
    client: TestClient,
    db_session: Session,
) -> None:
    """Authorized creator/admin can delete expenses and cascade payer/split records."""
    setup = _setup_group_with_members(client, db_session)
    group = setup["group"]
    alice, alice_headers = setup["alice"]
    bob, bob_headers = setup["bob"]
    charlie, charlie_headers = setup["charlie"]

    exp1 = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Snacks",
            "total_amount": 5000,
            "expense_date": "2026-12-23",
            "payers": [{"user_id": bob["id"], "paid_amount": 5000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=bob_headers,
    ).json()

    # Non-creator regular member cannot delete
    assert (
        client.delete(
            f"/api/v1/expenses/{exp1['id']}", headers=charlie_headers
        ).status_code
        == 403
    )

    # Creator (Bob) can delete
    del_resp = client.delete(f"/api/v1/expenses/{exp1['id']}", headers=bob_headers)
    assert del_resp.status_code == 204
    assert db_session.scalar(select(Expense).where(Expense.id == exp1["id"])) is None
    assert (
        db_session.scalars(
            select(ExpensePayer).where(ExpensePayer.expense_id == exp1["id"])
        ).all()
        == []
    )
    assert (
        db_session.scalars(
            select(ExpenseSplit).where(ExpenseSplit.expense_id == exp1["id"])
        ).all()
        == []
    )

    # Admin (Alice) can delete an expense created by Bob
    exp2 = client.post(
        f"/api/v1/groups/{group['id']}/expenses",
        json={
            "description": "Water bottles",
            "total_amount": 2000,
            "expense_date": "2026-12-23",
            "payers": [{"user_id": bob["id"], "paid_amount": 2000}],
            "split_type": "equal",
            "splits": [{"user_id": alice["id"]}, {"user_id": bob["id"]}],
        },
        headers=bob_headers,
    ).json()
    assert (
        client.delete(
            f"/api/v1/expenses/{exp2['id']}", headers=alice_headers
        ).status_code
        == 204
    )
    assert (
        client.delete(
            f"/api/v1/expenses/{exp2['id']}", headers=alice_headers
        ).status_code
        == 404
    )
