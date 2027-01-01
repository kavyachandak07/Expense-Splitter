import logging
from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

import main

NOW = datetime(2026, 12, 31, 12, 0, tzinfo=timezone.utc)
ALICE = {"id": 1, "name": "Alice", "email": "alice@iitr.ac.in", "created_at": NOW}


class FakeResult:
    def __init__(self, row=None, rows=None):
        self._row = row
        self._rows = rows if rows is not None else []

    def fetchone(self):
        return self._row

    def fetchall(self):
        return self._rows


class FakeConn:
    """Minimal context-manager fake for psycopg.Connection.execute()."""

    def __init__(self, steps):
        self._steps = list(steps)
        self.calls: list[tuple[str, tuple]] = []

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False

    def execute(self, query, params=()):
        self.calls.append((query, params))
        step = self._steps.pop(0)
        if isinstance(step, Exception):
            raise step
        return step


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


class TestGetGroupBalances:
    def test_returns_ordered_zero_sum_balances_without_password_hash(
        self, client, monkeypatch, caplog
    ):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(
                    rows=[
                        {
                            "user_id": 1,
                            "name": "Alice",
                            "email": "alice@iitr.ac.in",
                            "total_paid_paise": 900,
                            "total_owed_paise": 300,
                            "net_balance_paise": 600,
                            "password_hash": "should-never-leak",
                        },
                        {
                            "user_id": 2,
                            "name": "Bob",
                            "email": "bob@iitr.ac.in",
                            "total_paid_paise": 0,
                            "total_owed_paise": 300,
                            "net_balance_paise": -300,
                        },
                        {
                            "user_id": 3,
                            "name": "Charlie",
                            "email": "charlie@iitr.ac.in",
                            "total_paid_paise": 0,
                            "total_owed_paise": 300,
                            "net_balance_paise": -300,
                        },
                    ]
                ),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        with caplog.at_level(logging.ERROR):
            res = client.get("/groups/10/balances")

        assert res.status_code == 200
        body = res.json()
        assert [row["user_id"] for row in body] == [1, 2, 3]
        assert sum(row["net_balance_paise"] for row in body) == 0
        assert all("password_hash" not in row for row in body)
        assert conn.calls[0][1] == (10, 1)
        assert conn.calls[1][1] == (10, 10, 10)
        assert len(conn.calls) == 2
        assert caplog.records == []

    def test_member_with_no_expenses_returns_zeros(self, client, monkeypatch):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(
                    rows=[
                        {
                            "user_id": 1,
                            "name": "Alice",
                            "email": "alice@iitr.ac.in",
                            "total_paid_paise": 0,
                            "total_owed_paise": 0,
                            "net_balance_paise": 0,
                        }
                    ]
                ),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.get("/groups/10/balances")
        assert res.status_code == 200
        assert res.json() == [
            {
                "user_id": 1,
                "name": "Alice",
                "email": "alice@iitr.ac.in",
                "total_paid_paise": 0,
                "total_owed_paise": 0,
                "net_balance_paise": 0,
            }
        ]

    def test_logs_error_when_net_sum_is_nonzero(self, client, monkeypatch, caplog):
        conn = FakeConn(
            [
                FakeResult(row={"?column?": 1}),
                FakeResult(
                    rows=[
                        {
                            "user_id": 1,
                            "name": "Alice",
                            "email": "alice@iitr.ac.in",
                            "total_paid_paise": 600,
                            "total_owed_paise": 0,
                            "net_balance_paise": 600,
                        },
                        {
                            "user_id": 2,
                            "name": "Bob",
                            "email": "bob@iitr.ac.in",
                            "total_paid_paise": 0,
                            "total_owed_paise": 200,
                            "net_balance_paise": -200,
                        },
                    ]
                ),
            ]
        )
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        with caplog.at_level(logging.ERROR):
            res = client.get("/groups/10/balances")

        assert res.status_code == 200
        assert any("Zero-sum invariant violated" in rec.message for rec in caplog.records)

    def test_returns_404_for_non_member(self, client, monkeypatch):
        conn = FakeConn([FakeResult(row=None)])
        monkeypatch.setattr(main, "get_conn", lambda: conn)

        res = client.get("/groups/99/balances")
        assert res.status_code == 404
        assert res.json()["detail"] == "Group not found"
        assert len(conn.calls) == 1

    def test_requires_auth(self, unauth_client):
        res = unauth_client.get("/groups/10/balances")
        assert res.status_code == 401
