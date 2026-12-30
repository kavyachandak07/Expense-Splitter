"""Who may call what, checked for every endpoint that exists.

The endpoints are read from the app itself. So a new one that forgets its login or membership check
fails here, even if nobody writes a test for it.
"""

import re

import pytest

from app.main import app

PUBLIC = {
    ("GET", "/health"),
    ("GET", "/features"),
    ("POST", "/auth/signup"),
    ("POST", "/auth/login"),
}


def all_endpoints():
    """("DELETE", "/groups/{group_id}/expenses/{expense_id}"), and so on, for the whole API."""
    for path, methods in app.openapi()["paths"].items():
        for method in methods:
            yield method.upper(), path


PRIVATE = sorted(set(all_endpoints()) - PUBLIC)
IN_A_GROUP = [(method, path) for method, path in PRIVATE if "{group_id}" in path]


def with_real_ids(path):
    return re.sub(r"\{\w+\}", "1", path)


def valid_input(path):
    """Something each endpoint accepts, so that only the missing permission can stop the request."""
    if path.endswith("/bill-scan"):
        return {"files": {"photo": ("bill.jpg", b"\xff\xd8\xff", "image/jpeg")}}
    if path.endswith("/members"):
        return {"json": {"email": "dev@iitr.ac.in"}}
    if "/expenses" in path:
        split = {"type": "equal", "user_ids": [1, 2]}
        return {
            "json": {"description": "Tea", "amount_paise": 100, "paid_by_id": 1, "split": split}
        }
    return {"json": {"from_user_id": 2, "to_user_id": 1, "amount_paise": 100}}


def send(client, method, path, headers=None):
    body = valid_input(path) if method in ("POST", "PUT") else {}
    return client.request(method, with_real_ids(path), headers=headers, **body)


def test_the_list_of_endpoints_is_not_empty():
    assert len(IN_A_GROUP) >= 12
    assert set(all_endpoints()) >= PUBLIC


@pytest.mark.parametrize(("method", "path"), PRIVATE)
def test_without_a_login_the_answer_is_401(client, method, path):
    assert send(client, method, path).status_code == 401


@pytest.mark.parametrize(("method", "path"), IN_A_GROUP)
def test_a_stranger_gets_the_same_404_as_for_a_group_that_does_not_exist(
    client, people, method, path
):
    # An expense and a payment with the id 1, so the 404 isn't only because there is nothing there.
    assert send(client, "POST", "/groups/1/expenses", people["Aman"]).status_code == 201
    assert send(client, "POST", "/groups/1/settlements", people["Aman"]).status_code == 201

    response = send(client, method, path, people["Dev"])
    assert response.status_code == 404
    assert response.json() == {"detail": "Group not found"}
