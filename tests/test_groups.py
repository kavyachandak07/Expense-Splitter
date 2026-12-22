
def test_create_join_and_list(client, make_user):
    asha = make_user("asha")
    bala = make_user("bala")

    response = client.post(
        "/api/groups",
        json={"name": "Room 214"},
        headers=asha,
    )
    assert response.status_code == 200

    group = response.json()
    assert "id" in group
    assert len(group["invite_code"]) == 6

    joined = client.post(
        "/api/groups/join",
        json={"code": group["invite_code"]},
        headers=bala,
    )
    assert joined.status_code == 200

    response = client.get("/api/groups", headers=bala)
    assert response.status_code == 200

    groups = response.json()
    assert groups[0]["name"] == "Room 214"
    assert groups[0]["members"] == 2


def test_joining_twice_is_harmless(client, make_user):
    asha = make_user("asha")

    response = client.post(
        "/api/groups",
        json={"name": "Room 214"},
        headers=asha,
    )
    assert response.status_code == 200
    code = response.json()["invite_code"]

    response = client.post(
        "/api/groups/join",
        json={"code": code},
        headers=asha,
    )
    assert response.status_code == 200

    groups = client.get("/api/groups", headers=asha).json()
    assert groups[0]["members"] == 1


def test_wrong_invite_code(client, make_user):
    bala = make_user("bala")

    response = client.post(
        "/api/groups/join",
        json={"code": "ZZZZZZ"},
        headers=bala,
    )
    assert response.status_code == 404


def test_outsider_cannot_open_a_group(client, make_user):
    asha = make_user("asha")
    dev = make_user("dev")

    response = client.post(
        "/api/groups",
        json={"name": "Private"},
        headers=asha,
    )
    assert response.status_code == 200
    group_id = response.json()["id"]

    response = client.get(
        f"/api/groups/{group_id}",
        headers=asha,
    )
    assert response.status_code == 200

    response = client.get(
        f"/api/groups/{group_id}",
        headers=dev,
    )
    assert response.status_code == 403


def test_groups_need_login(client):
    response = client.get("/api/groups")
    assert response.status_code == 401
