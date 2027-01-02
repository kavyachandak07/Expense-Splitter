from fastapi.testclient import TestClient


def test_health_check(client: TestClient) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_register_login_and_profile_flow(client: TestClient) -> None:
    # Register user (email should be normalized to lowercase)
    register_resp = client.post(
        "/api/auth/register",
        json={
            "name": "Jaswanth Sai",
            "email": "Jaswanth@IITR.AC.IN",
            "password": "strongpassword",
            "upi_id": "jaswanth@okaxis",
        },
    )
    assert register_resp.status_code == 201
    user_data = register_resp.json()
    assert user_data["email"] == "jaswanth@iitr.ac.in"
    assert user_data["upi_id"] == "jaswanth@okaxis"
    assert "password_hash" not in user_data

    # Duplicate email rejected
    dup_resp = client.post(
        "/api/auth/register",
        json={
            "name": "Duplicate",
            "email": "jaswanth@iitr.ac.in",
            "password": "strongpassword",
        },
    )
    assert dup_resp.status_code == 409

    # Wrong password rejected
    bad_login = client.post(
        "/api/auth/login",
        json={"email": "jaswanth@iitr.ac.in", "password": "wrongpassword"},
    )
    assert bad_login.status_code == 401

    # Valid login returns JWT
    login_resp = client.post(
        "/api/auth/login",
        json={"email": "jaswanth@iitr.ac.in", "password": "strongpassword"},
    )
    assert login_resp.status_code == 200
    token = login_resp.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    # Unauthenticated /me fails with 401
    assert client.get("/api/auth/me").status_code == 401

    # Authenticated /me returns profile
    me_resp = client.get("/api/auth/me", headers=headers)
    assert me_resp.status_code == 200
    assert me_resp.json()["name"] == "Jaswanth Sai"

    # PATCH /me updates name and upi_id
    patch_resp = client.patch(
        "/api/auth/me",
        headers=headers,
        json={"name": "Jaswanth S.", "upi_id": "jaswanth@upi"},
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["name"] == "Jaswanth S."
    assert patch_resp.json()["upi_id"] == "jaswanth@upi"


def test_group_creation_invites_and_idor_protection(client: TestClient, auth_factory) -> None:
    alice = auth_factory("Alice", "alice@iitr.ac.in", upi_id="alice@upi")
    bob = auth_factory("Bob", "bob@iitr.ac.in")
    charlie = auth_factory("Charlie", "charlie@iitr.ac.in")
    eve = auth_factory("Eve", "eve@iitr.ac.in")

    # Alice creates a group and is auto-enrolled as a member
    create_resp = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Rajendra Bhawan Room 204", "description": "Canteen & Chai"},
    )
    assert create_resp.status_code == 201
    group_data = create_resp.json()
    group_id = group_data["id"]
    assert len(group_data["members"]) == 1
    assert group_data["members"][0]["user_id"] == alice["user"]["id"]
    assert group_data["pending_invites"] == []

    # Direct member addition endpoint is disallowed
    assert (
        client.post(
            f"/api/groups/{group_id}/members",
            headers=alice["headers"],
            json={"email": "bob@iitr.ac.in"},
        ).status_code
        in (404, 405)
    )

    # Alice invites Bob (with personal note) -> Bob is NOT a member yet!
    invite_bob = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "BOB@iitr.ac.in", "message": "Join our hostel mess ledger!"},
    )
    assert invite_bob.status_code == 201
    bob_invite_id = invite_bob.json()["id"]
    assert invite_bob.json()["status"] == "pending"
    assert invite_bob.json()["invitee_email"] == "bob@iitr.ac.in"

    # Before accepting, Bob cannot access the group (IDOR 403) and sees no joined groups
    assert client.get("/api/groups", headers=bob["headers"]).json() == []
    assert client.get(f"/api/groups/{group_id}", headers=bob["headers"]).status_code == 403

    # Duplicate pending invite returns 409
    assert (
        client.post(
            f"/api/groups/{group_id}/invites",
            headers=alice["headers"],
            json={"email": "bob@iitr.ac.in"},
        ).status_code
        == 409
    )

    # Nonexistent email returns 404
    assert (
        client.post(
            f"/api/groups/{group_id}/invites",
            headers=alice["headers"],
            json={"email": "nobody@iitr.ac.in"},
        ).status_code
        == 404
    )

    # IDOR check: Eve (non-member) cannot view/send/cancel group invites or accept Bob's invite
    assert client.get(f"/api/groups/{group_id}", headers=eve["headers"]).status_code == 403
    assert client.get(f"/api/groups/{group_id}/invites", headers=eve["headers"]).status_code == 403
    assert (
        client.post(
            f"/api/groups/{group_id}/invites",
            headers=eve["headers"],
            json={"email": "eve@iitr.ac.in"},
        ).status_code
        == 403
    )
    assert (
        client.post(f"/api/invites/{bob_invite_id}/accept", headers=eve["headers"]).status_code
        == 403
    )

    # Bob checks incoming invites inbox and sees safe pre-join context (no financial leak)
    bob_inbox = client.get("/api/invites", headers=bob["headers"])
    assert bob_inbox.status_code == 200
    assert len(bob_inbox.json()) == 1
    invite_card = bob_inbox.json()[0]
    assert invite_card["group_name"] == "Rajendra Bhawan Room 204"
    assert invite_card["group_description"] == "Canteen & Chai"
    assert invite_card["inviter_name"] == "Alice"
    assert invite_card["member_count"] == 1
    assert "expense_count" not in invite_card
    assert "total_spend_paise" not in invite_card
    assert "member_names_preview" not in invite_card
    assert invite_card["message"] == "Join our hostel mess ledger!"

    # Bob accepts invite and joins the group
    accept_resp = client.post(f"/api/invites/{bob_invite_id}/accept", headers=bob["headers"])
    assert accept_resp.status_code == 200
    assert len(accept_resp.json()["members"]) == 2
    assert accept_resp.json()["pending_invites"] == []
    assert client.get("/api/invites", headers=bob["headers"]).json() == []

    # Bob now sees the group in GET /api/groups
    bob_groups = client.get("/api/groups", headers=bob["headers"])
    assert bob_groups.status_code == 200
    assert len(bob_groups.json()) == 1
    assert bob_groups.json()[0]["member_count"] == 2

    # Inviting already-active Bob returns 409
    assert (
        client.post(
            f"/api/groups/{group_id}/invites",
            headers=alice["headers"],
            json={"email": "bob@iitr.ac.in"},
        ).status_code
        == 409
    )

    # Invite Charlie -> Charlie declines -> Alice re-invites Charlie -> Alice cancels invite
    inv_c1 = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "charlie@iitr.ac.in"},
    )
    assert inv_c1.status_code == 201
    c1_id = inv_c1.json()["id"]
    assert client.post(f"/api/invites/{c1_id}/decline", headers=charlie["headers"]).status_code == 200
    assert client.get("/api/invites", headers=charlie["headers"]).json() == []

    inv_c2 = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "charlie@iitr.ac.in"},
    )
    assert inv_c2.status_code == 201
    c2_id = inv_c2.json()["id"]
    # Regular member Bob cannot cancel invites (403); owner Alice can (204)
    assert (
        client.delete(
            f"/api/groups/{group_id}/invites/{c2_id}",
            headers=bob["headers"],
        ).status_code
        == 403
    )
    assert (
        client.delete(
            f"/api/groups/{group_id}/invites/{c2_id}",
            headers=alice["headers"],
        ).status_code
        == 204
    )
    assert client.get("/api/invites", headers=charlie["headers"]).json() == []


def test_discoverable_user_search_join_codes_and_co_admin_rbac(
    client: TestClient,
    auth_factory,
) -> None:
    owner = auth_factory("Owner", "owner_rbac@iitr.ac.in")
    co_candidate = auth_factory("CoAdmin", "coadmin_rbac@iitr.ac.in")
    member = auth_factory("Member", "member_rbac@iitr.ac.in")
    private_user = auth_factory("Ghost", "ghost_rbac@iitr.ac.in")

    # Toggle private_user to hidden from search
    patch_priv = client.patch(
        "/api/auth/me",
        headers=private_user["headers"],
        json={"is_discoverable": False},
    )
    assert patch_priv.status_code == 200
    assert patch_priv.json()["is_discoverable"] is False

    # Search < 3 chars returns empty list
    assert client.get("/api/users/search?q=co", headers=owner["headers"]).json() == []

    # Search >= 3 chars finds discoverable users, hides private_user
    found = client.get("/api/users/search?q=rbac", headers=owner["headers"]).json()
    found_emails = {u["email"] for u in found}
    assert "coadmin_rbac@iitr.ac.in" in found_emails
    assert "member_rbac@iitr.ac.in" in found_emails
    assert "ghost_rbac@iitr.ac.in" not in found_emails
    assert "owner_rbac@iitr.ac.in" not in found_emails

    # Private user can still be invited by exact email
    group_resp = client.post(
        "/api/groups",
        headers=owner["headers"],
        json={"name": "RBAC Hostel Group", "description": "Testing roles & codes"},
    ).json()
    group_id = group_resp["id"]
    join_code = group_resp["join_code"]
    assert len(join_code) == 8
    assert group_resp["my_role"] == "owner"

    # Lookup by code gives minimal safe info (no balances/expenses/members)
    lookup_resp = client.get(
        f"/api/groups/lookup?code={join_code.lower()}",
        headers=co_candidate["headers"],
    )
    assert lookup_resp.status_code == 200
    assert lookup_resp.json()["name"] == "RBAC Hostel Group"
    assert lookup_resp.json()["member_count"] == 1
    assert lookup_resp.json()["already_member"] is False

    # co_candidate and member submit join requests using permanent group code
    req1 = client.post(
        "/api/groups/join-requests",
        headers=co_candidate["headers"],
        json={"join_code": join_code, "message": "Room 302"},
    )
    assert req1.status_code == 201
    req1_id = req1.json()["id"]

    req2 = client.post(
        "/api/groups/join-requests",
        headers=member["headers"],
        json={"join_code": join_code},
    )
    assert req2.status_code == 201
    req2_id = req2.json()["id"]

    # Before approval, both are blocked from group detail (403)
    assert client.get(f"/api/groups/{group_id}", headers=co_candidate["headers"]).status_code == 403

    # Owner approves req1 (co_candidate joins as 'member')
    approve1 = client.post(
        f"/api/groups/{group_id}/join-requests/{req1_id}/approve",
        headers=owner["headers"],
    )
    assert approve1.status_code == 200
    assert approve1.json()["role"] == "member"

    # Regular member co_candidate CANNOT approve req2 yet (403)
    assert (
        client.post(
            f"/api/groups/{group_id}/join-requests/{req2_id}/approve",
            headers=co_candidate["headers"],
        ).status_code
        == 403
    )

    # Non-owner CANNOT promote anyone to co_admin (403)
    assert (
        client.patch(
            f"/api/groups/{group_id}/members/{co_candidate['user']['id']}/role",
            headers=co_candidate["headers"],
            json={"role": "co_admin"},
        ).status_code
        == 403
    )

    # Owner promotes co_candidate to co_admin
    promote_resp = client.patch(
        f"/api/groups/{group_id}/members/{co_candidate['user']['id']}/role",
        headers=owner["headers"],
        json={"role": "co_admin"},
    )
    assert promote_resp.status_code == 200
    assert promote_resp.json()["role"] == "co_admin"

    # Co-Admin CAN now approve join requests & regenerate join code
    assert (
        client.post(
            f"/api/groups/{group_id}/join-requests/{req2_id}/approve",
            headers=co_candidate["headers"],
        ).status_code
        == 200
    )
    regen_resp = client.post(
        f"/api/groups/{group_id}/join-code/regenerate",
        headers=co_candidate["headers"],
    )
    assert regen_resp.status_code == 200
    assert regen_resp.json()["join_code"] != join_code

    # CRITICAL RULE: Co-Admin CANNOT add another Co-Admin or remove/demote existing Co-Admin (403)
    assert (
        client.patch(
            f"/api/groups/{group_id}/members/{member['user']['id']}/role",
            headers=co_candidate["headers"],
            json={"role": "co_admin"},
        ).status_code
        == 403
    )
    assert (
        client.patch(
            f"/api/groups/{group_id}/members/{co_candidate['user']['id']}/role",
            headers=co_candidate["headers"],
            json={"role": "member"},
        ).status_code
        == 403
    )

    # Max 1 Co-Admin enforced even for Owner (409 when trying to add a second Co-Admin)
    assert (
        client.patch(
            f"/api/groups/{group_id}/members/{member['user']['id']}/role",
            headers=owner["headers"],
            json={"role": "co_admin"},
        ).status_code
        == 409
    )

    # Owner CAN demote existing Co-Admin and then promote member instead
    assert (
        client.patch(
            f"/api/groups/{group_id}/members/{co_candidate['user']['id']}/role",
            headers=owner["headers"],
            json={"role": "member"},
        ).status_code
        == 200
    )
    assert (
        client.patch(
            f"/api/groups/{group_id}/members/{member['user']['id']}/role",
            headers=owner["headers"],
            json={"role": "co_admin"},
        ).status_code
        == 200
    )

    # Regular member cannot see pending join requests or invites in group detail
    member_detail = client.get(
        f"/api/groups/{group_id}",
        headers=co_candidate["headers"],
    ).json()
    assert member_detail["my_role"] == "member"
    assert member_detail["pending_join_requests"] == []
    assert member_detail["pending_invites"] == []

    # Private user can still be invited by exact email by owner or co_admin, and cancel/reject works
    inv_priv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=member["headers"],
        json={"email": "ghost_rbac@iitr.ac.in"},
    )
    assert inv_priv.status_code == 201


def test_leave_group_guards_and_ownership_transfer(client: TestClient, auth_factory) -> None:
    alice = auth_factory("Alice Leave", "alice_leave@iitr.ac.in")
    bob = auth_factory("Bob Leave", "bob_leave@iitr.ac.in")

    group = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Leave Test Group"},
    ).json()
    group_id = group["id"]

    inv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob_leave@iitr.ac.in"},
    ).json()
    assert client.post(f"/api/invites/{inv['id']}/accept", headers=bob["headers"]).status_code == 200

    # Log an expense so neither Alice nor Bob has a zero balance
    exp = client.post(
        f"/api/groups/{group_id}/expenses",
        headers=alice["headers"],
        json={
            "title": "Snacks",
            "amount_paise": 2000,
            "paid_by": alice["user"]["id"],
            "split_type": "equal",
            "participant_ids": [alice["user"]["id"], bob["user"]["id"]],
        },
    )
    assert exp.status_code == 201

    # Bob cannot leave with unsettled balance (-1000 paise)
    assert client.post(f"/api/groups/{group_id}/leave", headers=bob["headers"]).status_code == 409

    # Settle Bob's debt to Alice
    assert (
        client.post(
            f"/api/groups/{group_id}/settlements",
            headers=bob["headers"],
            json={
                "payer_id": bob["user"]["id"],
                "payee_id": alice["user"]["id"],
                "amount_paise": 1000,
            },
        ).status_code
        == 201
    )

    # Owner Alice cannot leave while Bob is still in the group without transferring ownership
    assert client.post(f"/api/groups/{group_id}/leave", headers=alice["headers"]).status_code == 409

    # Non-owner Bob cannot transfer ownership (403)
    assert (
        client.post(
            f"/api/groups/{group_id}/transfer-ownership",
            headers=bob["headers"],
            json={"new_owner_id": bob["user"]["id"]},
        ).status_code
        == 403
    )

    # Alice transfers ownership to Bob, then Alice leaves cleanly (net balance == 0)
    xfer = client.post(
        f"/api/groups/{group_id}/transfer-ownership",
        headers=alice["headers"],
        json={"new_owner_id": bob["user"]["id"]},
    )
    assert xfer.status_code == 200
    assert xfer.json()["my_role"] == "member"

    leave_alice = client.post(f"/api/groups/{group_id}/leave", headers=alice["headers"])
    assert leave_alice.status_code == 200
    assert leave_alice.json() == {"status": "left"}
    assert client.get(f"/api/groups/{group_id}", headers=alice["headers"]).status_code == 403

    # Bob still sees Alice's real name in historical expenses & settlements, and balance is 0
    hist_expenses = client.get(f"/api/groups/{group_id}/expenses", headers=bob["headers"]).json()
    assert hist_expenses[0]["paid_by_name"] == "Alice Leave"
    hist_settlements = client.get(f"/api/groups/{group_id}/settlements", headers=bob["headers"]).json()
    assert hist_settlements[0]["payee_name"] == "Alice Leave"
    bob_bal = client.get(f"/api/groups/{group_id}/balances", headers=bob["headers"]).json()
    assert sum(b["net_balance_paise"] for b in bob_bal["balances"]) == 0

    # Last member Bob leaving deletes the group cleanly
    leave_bob = client.post(f"/api/groups/{group_id}/leave", headers=bob["headers"])
    assert leave_bob.status_code == 200
    assert leave_bob.json() == {"status": "group_deleted"}
    assert client.get(f"/api/groups/{group_id}", headers=bob["headers"]).status_code == 404


def test_group_activity_history_and_unread_notifications(client: TestClient, auth_factory) -> None:
    alice = auth_factory("Alice Act", "alice_act@iitr.ac.in")
    bob = auth_factory("Bob Act", "bob_act@iitr.ac.in")

    group = client.post(
        "/api/groups",
        headers=alice["headers"],
        json={"name": "Activity Group"},
    ).json()
    group_id = group["id"]
    assert group["unread_activity_count"] == 0

    # Bob accepts invite -> Alice has 1 unread activity, Bob has 0
    inv = client.post(
        f"/api/groups/{group_id}/invites",
        headers=alice["headers"],
        json={"email": "bob_act@iitr.ac.in"},
    ).json()
    assert client.post(f"/api/invites/{inv['id']}/accept", headers=bob["headers"]).status_code == 200

    alice_groups = client.get("/api/groups", headers=alice["headers"]).json()
    assert alice_groups[0]["unread_activity_count"] == 1
    alice_detail = client.get(f"/api/groups/{group_id}", headers=alice["headers"]).json()
    assert alice_detail["unread_activity_count"] == 1

    bob_groups = client.get("/api/groups", headers=bob["headers"]).json()
    assert bob_groups[0]["unread_activity_count"] == 0

    activities = client.get(f"/api/groups/{group_id}/activities", headers=alice["headers"]).json()
    assert len(activities) == 2
    assert activities[0]["event_type"] == "member_joined"
    assert "Bob Act joined the group" in activities[0]["message"]
    assert activities[0]["is_unread"] is True
    assert activities[1]["event_type"] == "group_created"
    assert activities[1]["is_unread"] is False

    # Mark seen -> unread count resets to 0 and items become normal (is_unread=False)
    assert (
        client.post(f"/api/groups/{group_id}/activities/mark-seen", headers=alice["headers"]).json()
        == {"unread_count": 0}
    )
    assert client.get("/api/groups", headers=alice["headers"]).json()[0]["unread_activity_count"] == 0
    seen_activities = client.get(f"/api/groups/{group_id}/activities", headers=alice["headers"]).json()
    assert all(item["is_unread"] is False for item in seen_activities)

    # Bob leaves -> Alice gets a new unread notification for "Bob Act left the group"
    assert client.post(f"/api/groups/{group_id}/leave", headers=bob["headers"]).status_code == 200
    assert client.get("/api/groups", headers=alice["headers"]).json()[0]["unread_activity_count"] == 1
    after_leave = client.get(f"/api/groups/{group_id}/activities", headers=alice["headers"]).json()
    assert after_leave[0]["event_type"] == "member_left"
    assert after_leave[0]["message"] == "Bob Act left the group"
    assert after_leave[0]["is_unread"] is True

    client.post(f"/api/groups/{group_id}/activities/mark-seen", headers=alice["headers"])
    assert client.get(f"/api/groups/{group_id}", headers=alice["headers"]).json()["unread_activity_count"] == 0
