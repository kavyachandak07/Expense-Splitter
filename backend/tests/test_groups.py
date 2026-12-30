import pytest
from sqlalchemy import func, select

from app.models import Group, GroupMember


def create_group(client, headers, name="Room 214"):
    return client.post("/groups", json={"name": name}, headers=headers)


def add_member(client, headers, group_id, email):
    return client.post(f"/groups/{group_id}/members", json={"email": email}, headers=headers)


def member_names(response):
    return [member["name"] for member in response.json()["members"]]


def count_memberships(db):
    return db.scalar(select(func.count()).select_from(GroupMember))


def test_creator_becomes_the_first_member(client, sign_up):
    aman = sign_up("Aman")
    response = create_group(client, aman)
    assert response.status_code == 201
    assert response.json() == {
        "id": 1,
        "name": "Room 214",
        "created_by_id": 1,
        "members": [{"id": 1, "name": "Aman", "email": "aman@iitr.ac.in", "upi_id": None}],
        "former_members": [],
    }


def test_group_name_is_trimmed(client, sign_up):
    # Trimming happens before the length check, so spaces around a 100-letter name are fine.
    assert create_group(client, sign_up("Riya"), f"  {'x' * 100}  ").status_code == 201
    assert create_group(client, sign_up("Aman"), "  Goa trip  ").json()["name"] == "Goa trip"


@pytest.mark.parametrize("bad_name", ["", "   ", "x" * 101, "Room\x00214", None])
def test_bad_group_name_is_rejected(client, db, sign_up, bad_name):
    assert create_group(client, sign_up("Aman"), bad_name).status_code == 422
    assert db.scalars(select(Group)).all() == []


def test_list_shows_only_my_groups_newest_first_with_member_counts(client, sign_up):
    aman, riya = sign_up("Aman"), sign_up("Riya")
    room = create_group(client, aman, "Room 214").json()["id"]
    create_group(client, aman, "Goa trip")
    create_group(client, riya, "Riya's club")
    add_member(client, aman, room, "riya@iitr.ac.in")

    aman_sees = client.get("/groups", headers=aman).json()
    assert [(g["name"], g["member_count"]) for g in aman_sees] == [("Goa trip", 1), ("Room 214", 2)]

    riya_sees = client.get("/groups", headers=riya).json()
    assert [g["name"] for g in riya_sees] == ["Riya's club", "Room 214"]


def test_list_is_empty_for_a_new_user(client, sign_up):
    response = client.get("/groups", headers=sign_up("Aman"))
    assert response.status_code == 200
    assert response.json() == []


def test_added_member_can_open_the_group(client, sign_up):
    aman, riya = sign_up("Aman"), sign_up("Riya")
    group_id = create_group(client, aman).json()["id"]
    assert client.get(f"/groups/{group_id}", headers=riya).status_code == 404

    added = add_member(client, aman, group_id, "riya@iitr.ac.in")
    assert added.status_code == 201
    assert member_names(added) == ["Aman", "Riya"]

    opened = client.get(f"/groups/{group_id}", headers=riya)
    assert opened.status_code == 200
    assert member_names(opened) == ["Aman", "Riya"]


def test_any_member_can_add_others_not_only_the_creator(client, sign_up):
    aman, riya = sign_up("Aman"), sign_up("Riya")
    sign_up("Karan")
    group_id = create_group(client, aman).json()["id"]
    add_member(client, aman, group_id, "riya@iitr.ac.in")
    response = add_member(client, riya, group_id, "karan@iitr.ac.in")
    assert member_names(response) == ["Aman", "Riya", "Karan"]


def test_member_email_case_and_spaces_are_ignored(client, sign_up):
    aman = sign_up("Aman")
    sign_up("Riya")
    group_id = create_group(client, aman).json()["id"]
    assert add_member(client, aman, group_id, " RIYA@iitr.ac.in ").status_code == 201


@pytest.mark.parametrize("email", ["riya@iitr.ac.in", "RIYA@iitr.ac.in", "aman@iitr.ac.in"])
def test_adding_someone_already_in_the_group_is_a_conflict(client, db, sign_up, email):
    aman = sign_up("Aman")
    sign_up("Riya")
    group_id = create_group(client, aman).json()["id"]
    add_member(client, aman, group_id, "riya@iitr.ac.in")

    assert add_member(client, aman, group_id, email).status_code == 409
    assert count_memberships(db) == 2


def test_adding_an_unknown_email_explains_what_to_do(client, sign_up):
    aman = sign_up("Aman")
    group_id = create_group(client, aman).json()["id"]
    response = add_member(client, aman, group_id, "nobody@iitr.ac.in")
    assert response.status_code == 404
    assert "sign up" in response.json()["detail"]


def test_adding_a_malformed_email_is_rejected(client, sign_up):
    aman = sign_up("Aman")
    group_id = create_group(client, aman).json()["id"]
    assert add_member(client, aman, group_id, "not-an-email").status_code == 422


def test_outsider_cannot_tell_a_real_group_from_a_missing_one(client, sign_up):
    aman, outsider = sign_up("Aman"), sign_up("Karan")
    group_id = create_group(client, aman).json()["id"]
    real = client.get(f"/groups/{group_id}", headers=outsider)
    missing = client.get("/groups/999", headers=outsider)
    assert real.status_code == missing.status_code == 404
    assert real.json() == missing.json()


def test_outsider_cannot_add_themselves(client, db, sign_up):
    aman, outsider = sign_up("Aman"), sign_up("Karan")
    group_id = create_group(client, aman).json()["id"]
    assert add_member(client, outsider, group_id, "karan@iitr.ac.in").status_code == 404
    assert count_memberships(db) == 1


@pytest.mark.parametrize("bad_id", ["0", "-1", "abc", str(2**31), str(2**70)])
def test_impossible_group_id_is_rejected_not_a_crash(client, sign_up, bad_id):
    assert client.get(f"/groups/{bad_id}", headers=sign_up("Aman")).status_code == 422


@pytest.mark.parametrize(
    ("method", "path"),
    [("POST", "/groups"), ("GET", "/groups"), ("GET", "/groups/1"), ("POST", "/groups/1/members")],
)
def test_every_group_endpoint_requires_login(client, method, path):
    assert client.request(method, path, json={}).status_code == 401
