from tests.test_auth import browser, new_name, signup


def logged_in():
    client = browser()
    signup(client, new_name())
    return client


def make_group(client, name="Room 12"):
    group = client.post("/api/groups", json={"name": name}).json()
    return client.get(f"/api/groups/{group['id']}").json()


def test_creator_is_a_member():
    client = logged_in()
    group = make_group(client)
    assert len(group["members"]) == 1
    assert group["id"] in [g["id"] for g in client.get("/api/groups").json()]


def test_friend_joins_with_code():
    owner, friend = logged_in(), logged_in()
    group = make_group(owner)
    code = group["invite_code"].lower()  # codes are not case sensitive
    for _ in range(2):  # joining twice does no harm
        assert friend.post("/api/groups/join", json={"code": code}).status_code == 200
    assert len(friend.get(f"/api/groups/{group['id']}").json()["members"]) == 2


def test_outsider_cannot_see_the_group():
    owner, outsider = logged_in(), logged_in()
    group = make_group(owner)
    assert outsider.get(f"/api/groups/{group['id']}").status_code == 404
    assert outsider.get("/api/groups").json() == []


def test_must_be_logged_in():
    group = make_group(logged_in())
    assert browser().get(f"/api/groups/{group['id']}").status_code == 401
    assert browser().post("/api/groups", json={"name": "x"}).status_code == 401


def test_wrong_code_and_empty_name():
    client = logged_in()
    assert client.post("/api/groups/join", json={"code": "NOPE"}).status_code == 404
    assert client.post("/api/groups", json={"name": "  "}).status_code == 400
