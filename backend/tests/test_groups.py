from datetime import date

from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.expense import Expense
from app.models.group import Group, GroupMember, GroupRole
from app.models.settlement import Settlement, SettlementStatus

REGISTER_URL = "/api/v1/auth/register"
LOGIN_URL = "/api/v1/auth/login"
GROUPS_URL = "/api/v1/groups/"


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


def test_create_group_success_and_creator_becomes_admin(
    client: TestClient,
    db_session: Session,
) -> None:
    """Creating a group succeeds and assigns the creator as an admin member."""
    user, headers = _create_user_and_headers(client, "Alice", "alice@example.com")

    response = client.post(
        GROUPS_URL,
        json={"name": "  Goa Trip  ", "description": "  Weekend expenses  "},
        headers=headers,
    )

    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "Goa Trip"
    assert data["description"] == "Weekend expenses"
    assert data["created_by"] == user["id"]
    assert data["my_role"] == "admin"
    assert len(data["members"]) == 1
    assert data["members"][0]["user_id"] == user["id"]
    assert data["members"][0]["role"] == "admin"

    membership = db_session.scalar(
        select(GroupMember).where(
            GroupMember.group_id == data["id"],
            GroupMember.user_id == user["id"],
        )
    )
    assert membership is not None
    assert membership.role == GroupRole.ADMIN


def test_groups_require_authentication(client: TestClient) -> None:
    """Unauthenticated requests to group endpoints are rejected with HTTP 401."""
    assert client.post(GROUPS_URL, json={"name": "Test"}).status_code == 401
    assert client.get(GROUPS_URL).status_code == 401
    assert client.get("/api/v1/groups/1").status_code == 401


def test_list_user_groups_returns_only_memberships_with_roles(
    client: TestClient,
) -> None:
    """Listing groups returns only groups the user belongs to, with their role."""
    _, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, bob_headers = _create_user_and_headers(client, "Bob", "bob@example.com")

    g1 = client.post(GROUPS_URL, json={"name": "Alice Group"}, headers=alice_headers).json()
    g2 = client.post(GROUPS_URL, json={"name": "Bob Group"}, headers=bob_headers).json()
    client.post(
        f"/api/v1/groups/{g1['id']}/members",
        json={"email": bob["email"]},
        headers=alice_headers,
    )

    bob_list = client.get(GROUPS_URL, headers=bob_headers)
    assert bob_list.status_code == 200
    items = bob_list.json()
    assert len(items) == 2

    roles_by_group = {item["id"]: item["my_role"] for item in items}
    assert roles_by_group[g1["id"]] == "member"
    assert roles_by_group[g2["id"]] == "admin"

    alice_list = client.get(GROUPS_URL, headers=alice_headers)
    assert alice_list.status_code == 200
    assert [item["id"] for item in alice_list.json()] == [g1["id"]]


def test_get_group_details_for_member_and_reject_non_member(
    client: TestClient,
) -> None:
    """Members can view group details; non-members receive HTTP 403."""
    alice, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, bob_headers = _create_user_and_headers(client, "Bob", "bob@example.com")
    _, charlie_headers = _create_user_and_headers(client, "Charlie", "charlie@example.com")

    group = client.post(GROUPS_URL, json={"name": "Room 101"}, headers=alice_headers).json()
    client.post(
        f"/api/v1/groups/{group['id']}/members",
        json={"email": bob["email"]},
        headers=alice_headers,
    )

    member_resp = client.get(f"/api/v1/groups/{group['id']}", headers=bob_headers)
    assert member_resp.status_code == 200
    detail = member_resp.json()
    assert detail["my_role"] == "member"
    assert {m["user_id"] for m in detail["members"]} == {alice["id"], bob["id"]}

    non_member_resp = client.get(f"/api/v1/groups/{group['id']}", headers=charlie_headers)
    assert non_member_resp.status_code == 403

    missing_resp = client.get("/api/v1/groups/99999", headers=alice_headers)
    assert missing_resp.status_code == 404


def test_add_member_success_duplicate_and_nonexistent_user(
    client: TestClient,
) -> None:
    """Admins can add existing users as `member`; duplicates and unknown users fail."""
    _, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, _ = _create_user_and_headers(client, "Bob", "bob@example.com")

    group = client.post(GROUPS_URL, json={"name": "Mess Table"}, headers=alice_headers).json()

    add_resp = client.post(
        f"/api/v1/groups/{group['id']}/members",
        json={"email": "BOB@Example.com"},
        headers=alice_headers,
    )
    assert add_resp.status_code == 201
    added = add_resp.json()
    assert added["user_id"] == bob["id"]
    assert added["email"] == "bob@example.com"
    assert added["role"] == "member"

    dup_resp = client.post(
        f"/api/v1/groups/{group['id']}/members",
        json={"email": "bob@example.com"},
        headers=alice_headers,
    )
    assert dup_resp.status_code == 409

    missing_user_resp = client.post(
        f"/api/v1/groups/{group['id']}/members",
        json={"email": "nobody@example.com"},
        headers=alice_headers,
    )
    assert missing_user_resp.status_code == 404


def test_non_admin_permission_rejection(client: TestClient) -> None:
    """Non-admin members cannot add/remove members, update, or delete groups."""
    _, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, bob_headers = _create_user_and_headers(client, "Bob", "bob@example.com")
    charlie, _ = _create_user_and_headers(client, "Charlie", "charlie@example.com")

    group = client.post(GROUPS_URL, json={"name": "Club Event"}, headers=alice_headers).json()
    client.post(
        f"/api/v1/groups/{group['id']}/members",
        json={"email": bob["email"]},
        headers=alice_headers,
    )

    assert (
        client.post(
            f"/api/v1/groups/{group['id']}/members",
            json={"email": charlie["email"]},
            headers=bob_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/groups/{group['id']}/members/{bob['id']}",
            headers=bob_headers,
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/v1/groups/{group['id']}",
            json={"name": "Hijacked"},
            headers=bob_headers,
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/v1/groups/{group['id']}",
            headers=bob_headers,
        ).status_code
        == 403
    )


def test_remove_member_success_unrelated_group_and_last_admin_protection(
    client: TestClient,
    db_session: Session,
) -> None:
    """Admins can remove members, cannot remove unrelated users, and cannot remove last admin."""
    alice, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, _ = _create_user_and_headers(client, "Bob", "bob@example.com")
    charlie, charlie_headers = _create_user_and_headers(
        client, "Charlie", "charlie@example.com"
    )

    group = client.post(GROUPS_URL, json={"name": "Trek"}, headers=alice_headers).json()
    other_group = client.post(
        GROUPS_URL, json={"name": "Other"}, headers=charlie_headers
    ).json()

    client.post(
        f"/api/v1/groups/{group['id']}/members",
        json={"email": bob["email"]},
        headers=alice_headers,
    )

    # Unrelated group admin cannot remove members from Alice's group
    unrelated_resp = client.delete(
        f"/api/v1/groups/{group['id']}/members/{bob['id']}",
        headers=charlie_headers,
    )
    assert unrelated_resp.status_code == 403

    # Admin cannot remove a user who belongs only to another group
    cross_group_target_resp = client.delete(
        f"/api/v1/groups/{other_group['id']}/members/{bob['id']}",
        headers=charlie_headers,
    )
    assert cross_group_target_resp.status_code == 404

    # Last admin protection
    last_admin_resp = client.delete(
        f"/api/v1/groups/{group['id']}/members/{alice['id']}",
        headers=alice_headers,
    )
    assert last_admin_resp.status_code == 400

    # Successful member removal
    remove_resp = client.delete(
        f"/api/v1/groups/{group['id']}/members/{bob['id']}",
        headers=alice_headers,
    )
    assert remove_resp.status_code == 204

    remaining = db_session.scalars(
        select(GroupMember).where(GroupMember.group_id == group["id"])
    ).all()
    assert [m.user_id for m in remaining] == [alice["id"]]


def test_update_group_success(client: TestClient) -> None:
    """Admins can partially update group name and description."""
    _, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    group = client.post(
        GROUPS_URL,
        json={"name": "Old Name", "description": "Old Desc"},
        headers=alice_headers,
    ).json()

    rename_resp = client.patch(
        f"/api/v1/groups/{group['id']}",
        json={"name": "New Name"},
        headers=alice_headers,
    )
    assert rename_resp.status_code == 200
    assert rename_resp.json()["name"] == "New Name"
    assert rename_resp.json()["description"] == "Old Desc"

    clear_desc_resp = client.patch(
        f"/api/v1/groups/{group['id']}",
        json={"description": None},
        headers=alice_headers,
    )
    assert clear_desc_resp.status_code == 200
    assert clear_desc_resp.json()["description"] is None


def test_delete_group_empty_and_block_when_financial_records_exist(
    client: TestClient,
    db_session: Session,
) -> None:
    """Empty groups delete cleanly; groups with expenses or settlements are protected."""
    alice, alice_headers = _create_user_and_headers(client, "Alice", "alice@example.com")
    bob, _ = _create_user_and_headers(client, "Bob", "bob@example.com")

    # 1. Empty group (only memberships) deletes cleanly
    empty_group = client.post(
        GROUPS_URL, json={"name": "Empty Group"}, headers=alice_headers
    ).json()
    client.post(
        f"/api/v1/groups/{empty_group['id']}/members",
        json={"email": bob["email"]},
        headers=alice_headers,
    )

    del_empty = client.delete(f"/api/v1/groups/{empty_group['id']}", headers=alice_headers)
    assert del_empty.status_code == 204
    assert db_session.scalar(select(Group).where(Group.id == empty_group["id"])) is None
    assert (
        db_session.scalars(
            select(GroupMember).where(GroupMember.group_id == empty_group["id"])
        ).all()
        == []
    )

    # 2. Group with an Expense cannot be deleted silently
    expense_group = client.post(
        GROUPS_URL, json={"name": "Trip With Expense"}, headers=alice_headers
    ).json()
    db_session.add(
        Expense(
            group_id=expense_group["id"],
            description="Train tickets",
            total_amount=150000,
            created_by=alice["id"],
            expense_date=date(2026, 12, 21),
        )
    )
    db_session.commit()

    del_expense_group = client.delete(
        f"/api/v1/groups/{expense_group['id']}", headers=alice_headers
    )
    assert del_expense_group.status_code == 409
    assert db_session.scalar(select(Group).where(Group.id == expense_group["id"])) is not None
    assert (
        db_session.scalar(select(Expense).where(Expense.group_id == expense_group["id"]))
        is not None
    )

    # 3. Group with a Settlement cannot be deleted silently
    settlement_group = client.post(
        GROUPS_URL, json={"name": "Trip With Settlement"}, headers=alice_headers
    ).json()
    db_session.add(
        Settlement(
            group_id=settlement_group["id"],
            payer_id=bob["id"],
            receiver_id=alice["id"],
            amount=50000,
            status=SettlementStatus.COMPLETED,
        )
    )
    db_session.commit()

    del_settlement_group = client.delete(
        f"/api/v1/groups/{settlement_group['id']}", headers=alice_headers
    )
    assert del_settlement_group.status_code == 409
    assert (
        db_session.scalar(
            select(Settlement).where(Settlement.group_id == settlement_group["id"])
        )
        is not None
    )
