"""Things that would make the app slow without breaking anything, so no other test notices them.

Times are not tested, because they depend on the computer. python -m tests.measure_speed shows them.
"""

import pytest

from app.security import create_access_token
from tests.measure_speed import PAGES, count_queries, make_group, make_people


@pytest.fixture()
def groups(db):
    """The same ten people in a group with 2 expenses and in one with 40."""
    people = make_people(db)
    headers = {"Authorization": f"Bearer {create_access_token(people[0].id)}"}
    return headers, make_group(db, people, 2), make_group(db, people, 40)


@pytest.mark.parametrize("url", PAGES.values(), ids=PAGES.keys())
def test_a_longer_history_needs_no_extra_queries(client, engine, groups, url):
    # One query per expense would be 40 round trips to the database instead of one.
    headers, small, large = groups
    counts = []
    for group in (small, large):
        with count_queries(engine) as statements:
            response = client.get(url.format(id=group.id), headers=headers)
        assert response.status_code == 200
        counts.append(len(statements))
    assert counts[0] == counts[1] > 0


def test_long_replies_are_sent_compressed(client, groups):
    headers, _, large = groups
    url = f"/groups/{large.id}/expenses"
    packed = client.get(url, headers=headers)
    plain = client.get(url, headers=headers | {"Accept-Encoding": "identity"})
    assert packed.headers["content-encoding"] == "gzip"
    assert "content-encoding" not in plain.headers
    assert packed.json() == plain.json()  # the client unpacked it
    assert int(packed.headers["content-length"]) < int(plain.headers["content-length"]) / 5


def test_short_replies_are_not_compressed(client, groups):
    headers, _, _ = groups
    assert "content-encoding" not in client.get("/groups", headers=headers).headers


def test_the_csv_file_survives_compression(client, groups):
    headers, _, large = groups
    response = client.get(f"/groups/{large.id}/export.csv", headers=headers)
    assert response.headers["content-encoding"] == "gzip"
    assert response.text.startswith("\ufeffDate,Type")
    assert len(response.text.splitlines()) == 1 + 40 + 4  # the header, 40 expenses, 4 payments
