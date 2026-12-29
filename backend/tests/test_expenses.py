from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

import main

NOW = datetime(2026, 12, 28, 12, 0, tzinfo=timezone.utc)
ALICE = {"id": 1, "name": "Alice", "email": "alice@iitr.ac.in", "created_at": NOW}


class FakeResult:
    def __init__(self, row=None, rows=None):
        self._row = row
        self._rows = rows if rows is not None else []

    def fetchone(self):
        return self._row

    def fetchall(self):
        return self._rows


class FakeCursor:
    def __init__(self, conn, step):
        self._conn = conn
        self._step = step

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def executemany(self, query, seq_of_params):
        rows = list(seq_of_params)
        self._conn.many_calls.append((query, rows))
        if isinstance(self._step, Exception):
            raise self._step


class FakeConn:
    """Minimal context-manager fake for psycopg.Connection with rollback tracking."""

    def __init__(self, steps):
        self._steps = list(steps)
        self.calls: list[tuple[str, tuple]] = []
        self.many_calls: list[tuple[str, list[tuple]]] = []
        self.committed = False
        self.rolled_back = False

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        if exc_type is not None:
            self.rolled_back = True
        else:
            self.committed = True
        return False

    def execute(self, query, params=()):
        self.calls.append((query, params))
        step = self._steps.pop(0)
        if isinstance(step, Exception):
            raise step
        return step

    def cursor(self):
        step = self._steps.pop(0)
        return FakeCursor(self, step)


@pytest.fixture
def client():
    main.app.dependency_overrides[main.get_current_user] = lambda: ALICE
    try:
        yield TestClient(main.app)
    finally:
        main.app.dependency_overrides.clear()


@pytest.fixture
def unauth_client():
    main.app.dependency_overrides.clear()
    return TestClient(main.app)


def make_expense_row(
    expense_id=101,
    group_id=10,
    paid_by=1,
    amount_paise=100,
    split_type="equal",
    description="Mess dinner",
):
    return {
        "id": expense_id,
        "group_id": group_id,
        "paid_by": paid_by,
        "amount_paise": amount_paise,
        "split_type": split_type,
        "description": description,
        "created_at": NOW,
    }


class TestCreateExpense:
    def test_equal_split_creates_expense_and_splits_atomically(
        self, client, monkeypatch
    ):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(rows=[{"user_id": 1}, {"user_id": 2}, {"user_id": 3}]),
                FakeResult(row=make_expense_row()),
                None,  # executemany splits
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.post(
            "/groups/10/expenses",
            json={
                "description": "  Mess dinner  ",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [3, 1, 2],
            },
        )
        assert res.status_code == 201
        body = res.json()
        assert body["description"] == "Mess dinner"
        assert body["splits"] == [
            {"user_id": 1, "amount_paise": 34},
            {"user_id": 2, "amount_paise": 33},
            {"user_id": 3, "amount_paise": 33},
        ]
        assert conn.committed is True
        assert conn.rolled_back is False
        assert conn.many_calls[0][1] == [(101, 1, 34), (101, 2, 33), (101, 3, 33)]

    def test_exact_split_allows_zero_share(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(rows=[{"user_id": 1}, {"user_id": 2}]),
                FakeResult(
                    row=make_expense_row(amount_paise=500, split_type="exact")
                ),
                None,
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.post(
            "/groups/10/expenses",
            json={
                "description": "Chai",
                "amount_paise": 500,
                "paid_by": 1,
                "split_type": "exact",
                "splits": [
                    {"user_id": 2, "value": 0},
                    {"user_id": 1, "value": 500},
                ],
            },
        )
        assert res.status_code == 201
        assert res.json()["splits"] == [
            {"user_id": 1, "amount_paise": 500},
            {"user_id": 2, "amount_paise": 0},
        ]

    def test_percentage_split_uses_largest_remainder(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(rows=[{"user_id": 1}, {"user_id": 2}]),
                FakeResult(
                    row=make_expense_row(amount_paise=1, split_type="percentage")
                ),
                None,
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.post(
            "/groups/10/expenses",
            json={
                "description": "Test bps",
                "amount_paise": 1,
                "paid_by": 1,
                "split_type": "percentage",
                "splits": [
                    {"user_id": 1, "value": 1000},
                    {"user_id": 2, "value": 9000},
                ],
            },
        )
        assert res.status_code == 201
        assert res.json()["splits"] == [
            {"user_id": 1, "amount_paise": 0},
            {"user_id": 2, "amount_paise": 1},
        ]

    def test_rolls_back_when_split_insert_fails(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(rows=[{"user_id": 1}, {"user_id": 2}]),
                FakeResult(row=make_expense_row()),
                RuntimeError("boom"),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        with pytest.raises(RuntimeError, match="boom"):
            client.post(
                "/groups/10/expenses",
                json={
                    "description": "Dinner",
                    "amount_paise": 100,
                    "paid_by": 1,
                    "split_type": "equal",
                    "participant_ids": [1, 2],
                },
            )
        assert conn.rolled_back is True
        assert conn.committed is False

    @pytest.mark.parametrize(
        "payload",
        [
            {
                "description": "   ",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
            {
                "description": "Bad amount",
                "amount_paise": 0,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
            {
                "description": "Float amount",
                "amount_paise": 100.5,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
            {
                "description": "Bool amount",
                "amount_paise": True,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
            {
                "description": "Duplicate participant",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1, 1],
            },
            {
                "description": "Mixed fields",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
                "splits": [{"user_id": 1, "value": 100}],
            },
            {
                "description": "Duplicate exact user",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "exact",
                "splits": [
                    {"user_id": 1, "value": 50},
                    {"user_id": 1, "value": 50},
                ],
            },
            {
                "description": "Wrong exact sum",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "exact",
                "splits": [{"user_id": 1, "value": 90}],
            },
            {
                "description": "Wrong bps sum",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "percentage",
                "splits": [{"user_id": 1, "value": 9999}],
            },
            {
                "description": "Unknown split type",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "shares",
                "participant_ids": [1],
            },
        ],
    )
    def test_rejects_invalid_payloads_before_db(self, client, monkeypatch, payload):
        def fail_if_called():
            raise AssertionError("get_conn should not be called for invalid payload")

        monkeypatch.setattr(main, "get_conn", fail_if_called)
        res = client.post("/groups/10/expenses", json=payload)
        assert res.status_code == 422

    def test_rejects_non_member_caller_with_404(self, client, monkeypatch):
        conn = FakeConn([FakeResult(row=None)])
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.post(
            "/groups/99/expenses",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
        )
        assert res.status_code == 404
        assert res.json()["detail"] == "Group not found"

    def test_rejects_outsider_paid_by_or_participant(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(rows=[{"user_id": 1}]),  # user 9 is missing
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.post(
            "/groups/10/expenses",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 9,
                "split_type": "equal",
                "participant_ids": [1],
            },
        )
        assert res.status_code == 400
        assert "[9]" in res.json()["detail"]

    def test_requires_auth(self, unauth_client):
        res = unauth_client.post(
            "/groups/10/expenses",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
        )
        assert res.status_code == 401


class TestListExpenses:
    def test_returns_expenses_with_grouped_splits_without_n_plus_1(
        self, client, monkeypatch
    ):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(
                    rows=[
                        make_expense_row(expense_id=102, description="Auto"),
                        make_expense_row(expense_id=101, description="Dinner"),
                    ]
                ),
                FakeResult(
                    rows=[
                        {"expense_id": 101, "user_id": 1, "amount_paise": 50},
                        {"expense_id": 101, "user_id": 2, "amount_paise": 50},
                        {"expense_id": 102, "user_id": 1, "amount_paise": 100},
                    ]
                ),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.get("/groups/10/expenses")
        assert res.status_code == 200
        body = res.json()
        assert [e["id"] for e in body] == [102, 101]
        assert body[0]["splits"] == [{"user_id": 1, "amount_paise": 100}]
        assert body[1]["splits"] == [
            {"user_id": 1, "amount_paise": 50},
            {"user_id": 2, "amount_paise": 50},
        ]
        # membership + expenses + all splits (3 queries total)
        assert len(conn.calls) == 3

    def test_empty_group_skips_splits_query(self, client, monkeypatch):
        conn = FakeConn([FakeResult(row={"?column?": 1}), FakeResult(rows=[])])
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.get("/groups/10/expenses")
        assert res.status_code == 200
        assert res.json() == []
        assert len(conn.calls) == 2

    def test_returns_404_for_non_member(self, client, monkeypatch):
        conn = FakeConn([FakeResult(row=None)])
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.get("/groups/99/expenses")
        assert res.status_code == 404

    def test_requires_auth(self, unauth_client):
        res = unauth_client.get("/groups/10/expenses")
        assert res.status_code == 401


class TestUpdateExpense:
    def test_updates_expense_and_replaces_splits_atomically(
        self, client, monkeypatch
    ):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(row={"?column?": 1}),  # expense exists in group
                FakeResult(rows=[{"user_id": 1}, {"user_id": 2}]),
                FakeResult(
                    row=make_expense_row(
                        expense_id=101,
                        paid_by=2,
                        amount_paise=300,
                        split_type="exact",
                        description="Updated dinner",
                    )
                ),
                FakeResult(),  # DELETE old splits
                None,  # executemany new splits
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.put(
            "/groups/10/expenses/101",
            json={
                "description": "Updated dinner",
                "amount_paise": 300,
                "paid_by": 2,
                "split_type": "exact",
                "splits": [
                    {"user_id": 1, "value": 100},
                    {"user_id": 2, "value": 200},
                ],
            },
        )
        assert res.status_code == 200
        body = res.json()
        assert body["description"] == "Updated dinner"
        assert body["paid_by"] == 2
        assert body["splits"] == [
            {"user_id": 1, "amount_paise": 100},
            {"user_id": 2, "amount_paise": 200},
        ]
        assert conn.committed is True
        assert conn.many_calls[0][1] == [(101, 1, 100), (101, 2, 200)]

    def test_returns_404_when_expense_missing_or_wrong_group(
        self, client, monkeypatch
    ):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(row=None),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.put(
            "/groups/10/expenses/999",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
        )
        assert res.status_code == 404
        assert res.json()["detail"] == "Expense not found"
        assert len(conn.calls) == 2

    def test_rejects_outsider_participant_without_updating(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(row={"?column?": 1}),
                FakeResult(rows=[{"user_id": 1}]),  # user 5 not in group
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.put(
            "/groups/10/expenses/101",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1, 5],
            },
        )
        assert res.status_code == 400
        assert len(conn.calls) == 3

    def test_returns_404_for_non_member(self, client, monkeypatch):
        conn = FakeConn([FakeResult(row=None)])
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.put(
            "/groups/99/expenses/101",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
        )
        assert res.status_code == 404

    def test_requires_auth(self, unauth_client):
        res = unauth_client.put(
            "/groups/10/expenses/101",
            json={
                "description": "Dinner",
                "amount_paise": 100,
                "paid_by": 1,
                "split_type": "equal",
                "participant_ids": [1],
            },
        )
        assert res.status_code == 401


class TestDeleteExpense:
    def test_deletes_expense_and_returns_204(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(row={"id": 101}),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.delete("/groups/10/expenses/101")
        assert res.status_code == 204
        assert res.content == b""
        assert conn.calls[1][1] == (101, 10)

    def test_returns_404_when_expense_missing_or_wrong_group(
        self, client, monkeypatch
    ):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(row=None),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.delete("/groups/10/expenses/999")
        assert res.status_code == 404
        assert res.json()["detail"] == "Expense not found"

    def test_returns_404_for_non_member(self, client, monkeypatch):
        conn = FakeConn([FakeResult(row=None)])
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.delete("/groups/99/expenses/101")
        assert res.status_code == 404

    def test_requires_auth(self, unauth_client):
        res = unauth_client.delete("/groups/10/expenses/101")
        assert res.status_code == 401


class TestCorsPreflight:
    @pytest.mark.parametrize("method", ["PUT", "DELETE"])
    def test_allows_put_and_delete_from_vite_origin(self, unauth_client, method):
        res = unauth_client.options(
            "/groups/10/expenses/101",
            headers={
                "Origin": "http://localhost:5173",
                "Access-Control-Request-Method": method,
                "Access-Control-Request-Headers": "Authorization,Content-Type",
            },
        )
        assert res.status_code == 200
        allowed = res.headers.get("access-control-allow-methods", "")
        assert method in allowed
