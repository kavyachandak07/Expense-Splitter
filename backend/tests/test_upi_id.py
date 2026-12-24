import pytest
from pydantic import TypeAdapter

from app.schemas import UpiId
from app.seed import DEMO_UPI_IDS


def set_upi_id(client, headers, upi_id):
    return client.put("/auth/me/upi-id", json={"upi_id": upi_id}, headers=headers)


def upi_ids_in_group(client, headers):
    members = client.get("/groups/1", headers=headers).json()["members"]
    return {member["name"]: member["upi_id"] for member in members}


def test_friends_in_the_group_see_it_and_it_changes_only_mine(client, people):
    response = set_upi_id(client, people["Riya"], "riya.k@okaxis")
    assert response.status_code == 200
    assert response.json()["upi_id"] == "riya.k@okaxis"
    assert upi_ids_in_group(client, people["Aman"]) == {
        "Aman": None,
        "Riya": "riya.k@okaxis",
        "Karan": None,
    }


def test_can_be_changed_and_removed(client, people):
    for upi_id in ("riya@ybl", "riya@okaxis", None):
        set_upi_id(client, people["Riya"], upi_id)
        me = client.get("/auth/me", headers=people["Riya"]).json()
        assert me["upi_id"] == upi_id


def test_needs_a_login(client):
    assert set_upi_id(client, {}, "riya@ybl").status_code == 401


@pytest.mark.parametrize("typed", ["riya@ybl", "9876543210@paytm", "a.b-c_d@okhdfcbank"])
def test_real_looking_ids_are_accepted(client, people, typed):
    assert set_upi_id(client, people["Riya"], typed).json()["upi_id"] == typed


def test_spaces_around_it_and_capitals_do_not_matter(client, people):
    response = set_upi_id(client, people["Riya"], "  Riya.K@OkAxis ")
    assert response.json()["upi_id"] == "riya.k@okaxis"


@pytest.mark.parametrize(
    "typed",
    [
        "",
        "riya",
        "@ybl",
        "riya@",
        "riya@ybl@ybl",
        "riya@iitr.ac.in",  # an email address
        "riya k@ybl",
        "riya&am=1@ybl",  # would add an amount to the payment link
        "riya@ybl&am=1",
        "riya@ybl\nx",
        "रिया@ybl",
        "r" * 97 + "@ybl",
    ],
)
def test_anything_else_is_refused(client, people, typed):
    assert set_upi_id(client, people["Riya"], typed).status_code == 422
    assert upi_ids_in_group(client, people["Riya"])["Riya"] is None


def test_demo_ids_follow_the_same_rules():
    for upi_id in DEMO_UPI_IDS.values():
        assert TypeAdapter(UpiId).validate_python(upi_id) == upi_id
