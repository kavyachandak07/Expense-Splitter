
def make_group(client, make_user):
    asha = make_user("asha")
    bala = make_user("bala")
    chitra = make_user("chitra")

    group = client.post(
        "/api/groups",
        json={"name": "Room 214"},
        headers=asha,
    ).json()

    for headers in (bala, chitra):
        client.post(
            "/api/groups/join",
            json={"code": group["invite_code"]},
            headers=headers,
        )

    members = client.get(
        f"/api/groups/{group['id']}",
        headers=asha,
    ).json()["members"]

    ids = {m["name"]: m["id"] for m in members}
    return asha, bala, chitra, ids, group["id"]


def test_equal_expense_and_balances(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)
    everyone = [ids["asha"], ids["bala"], ids["chitra"]]

    response = client.post(
        f"/api/groups/{gid}/expenses",
        json={
            "description": "Dinner",
            "amount_paise": 30000,
            "paid_by": ids["asha"],
            "split_type": "equal",
            "participants": everyone,
        },
        headers=asha,
    )
    assert response.status_code == 200

    data = client.get(
        f"/api/groups/{gid}/balances", headers=bala
    ).json()

    balances = {int(k): v for k, v in data["balances"].items()}

    assert balances[ids["asha"]] == 20000
    assert balances[ids["bala"]] == -10000
    assert balances[ids["chitra"]] == -10000
    assert sum(balances.values()) == 0
    assert len(data["plan"]) == 2


def test_exact_and_percent_expenses(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)
    a, b, c = ids["asha"], ids["bala"], ids["chitra"]

    exact = client.post(
        f"/api/groups/{gid}/expenses",
        json={
            "description": "Groceries",
            "amount_paise": 10000,
            "paid_by": a,
            "split_type": "exact",
            "values": {a: 2000, b: 3000, c: 5000},
        },
        headers=asha,
    )
    assert exact.status_code == 200

    percent = client.post(
        f"/api/groups/{gid}/expenses",
        json={
            "description": "Wifi",
            "amount_paise": 1001,
            "paid_by": b,
            "split_type": "percent",
            "values": {a: 3333, b: 3333, c: 3334},
        },
        headers=bala,
    )
    assert percent.status_code == 200

    data = client.get(
        f"/api/groups/{gid}/balances", headers=asha
    ).json()
    assert sum(data["balances"].values()) == 0


def test_bad_splits_are_rejected(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)

    response = client.post(
        f"/api/groups/{gid}/expenses",
        json={
            "description": "Oops",
            "amount_paise": 1000,
            "paid_by": ids["asha"],
            "split_type": "exact",
            "values": {ids["asha"]: 400, ids["bala"]: 500},
        },
        headers=asha,
    )

    assert response.status_code == 400
    assert client.get(
        f"/api/groups/{gid}/expenses", headers=asha
    ).json() == []


def test_cannot_involve_non_members(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)
    dev = make_user("dev")
    dev_id = client.get("/api/me", headers=dev).json()["id"]

    response = client.post(
        f"/api/groups/{gid}/expenses",
        json={
            "description": "Sneaky",
            "amount_paise": 1000,
            "paid_by": ids["asha"],
            "split_type": "equal",
            "participants": [ids["asha"], dev_id],
        },
        headers=asha,
    )
    assert response.status_code == 400


def test_outsider_cannot_touch_expenses(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)
    dev = make_user("dev")

    body = {
        "description": "Dinner",
        "amount_paise": 3000,
        "paid_by": ids["asha"],
        "split_type": "equal",
        "participants": [ids["asha"]],
    }

    expense_id = client.post(
        f"/api/groups/{gid}/expenses",
        json=body,
        headers=asha,
    ).json()["id"]

    assert client.get(
        f"/api/groups/{gid}/expenses", headers=dev
    ).status_code == 403

    assert client.put(
        f"/api/expenses/{expense_id}", json=body, headers=dev
    ).status_code == 403

    assert client.delete(
        f"/api/expenses/{expense_id}", headers=dev
    ).status_code == 403


def test_edit_and_delete_expense(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)

    body = {
        "description": "Dinner",
        "amount_paise": 3000,
        "paid_by": ids["asha"],
        "split_type": "equal",
        "participants": [ids["asha"], ids["bala"]],
    }

    expense_id = client.post(
        f"/api/groups/{gid}/expenses",
        json=body,
        headers=asha,
    ).json()["id"]

    updated = {**body, "description": "Updated dinner"}

    assert client.put(
        f"/api/expenses/{expense_id}", json=updated, headers=asha
    ).status_code == 200

    expenses = client.get(
        f"/api/groups/{gid}/expenses", headers=asha
    ).json()
    assert expenses[0]["description"] == "Updated dinner"

    assert client.delete(
        f"/api/expenses/{expense_id}", headers=asha
    ).status_code == 200

    assert client.get(
        f"/api/groups/{gid}/expenses", headers=asha
    ).json() == []


def test_record_payment_changes_balance(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)
    a, b = ids["asha"], ids["bala"]

    body = {
        "description": "Lunch",
        "amount_paise": 5000,
        "paid_by": a,
        "split_type": "exact",
        "values": {a: 2500, b: 2500},
    }

    client.post(
        f"/api/groups/{gid}/expenses", json=body, headers=asha
    )

    before = client.get(
        f"/api/groups/{gid}/balances", headers=asha
    ).json()
    assert len(before["plan"]) == 1

    paid = client.post(
        f"/api/groups/{gid}/settlements",
        json={"from_user": b, "to_user": a, "amount_paise": 2500},
        headers=bala,
    )
    assert paid.status_code == 200

    after = client.get(
        f"/api/groups/{gid}/balances", headers=asha
    ).json()
    assert after["plan"] == []


def test_settlement_rules(client, make_user):
    asha, bala, chitra, ids, gid = make_group(client, make_user)
    a, b = ids["asha"], ids["bala"]
    url = f"/api/groups/{gid}/settlements"

    assert client.post(
        url,
        json={"from_user": a, "to_user": a, "amount_paise": 100},
        headers=asha,
    ).status_code == 400

    assert client.post(
        url,
        json={"from_user": a, "to_user": b, "amount_paise": 0},
        headers=asha,
    ).status_code == 422

    assert client.post(
        url,
        json={"from_user": a, "to_user": 9999, "amount_paise": 100},
        headers=asha,
    ).status_code == 403
