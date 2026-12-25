from types import SimpleNamespace

import pytest
from sqlalchemy import func, select

from app import seed as seed_module
from app.models import Activity, Expense, Settlement, SplitType, User
from app.seed import DEMO_EMAILS, DEMO_PASSWORD, seed


def count(db, model):
    return db.scalar(select(func.count()).select_from(model))


def test_demo_user_can_log_in_and_see_balanced_groups(client, db):
    assert seed(db) is True
    form = {"username": DEMO_EMAILS["Aman"], "password": DEMO_PASSWORD}
    token = client.post("/auth/login", data=form).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    groups = client.get("/groups", headers=headers).json()
    assert [(g["name"], g["member_count"]) for g in groups] == [
        ("Rishikesh trip", 4),
        ("Room 214", 3),
    ]
    for group in groups:
        body = client.get(f"/groups/{group['id']}/balances", headers=headers).json()
        assert sum(member["net_paise"] for member in body["members"]) == 0
        assert body["debts"] != []


def test_demo_data_shows_every_kind_of_split(db):
    seed(db)
    assert set(db.scalars(select(Expense.split_type))) == set(SplitType)


def test_demo_data_includes_a_payment(db):
    seed(db)
    assert count(db, Settlement) == 1


def test_demo_history_has_a_line_for_everything(db):
    seed(db)
    # 2 groups created, 2 + 3 friends added, then the expenses and the payment
    assert count(db, Activity) == 2 + 5 + count(db, Expense) + count(db, Settlement)


def test_seeding_twice_changes_nothing(db):
    seed(db)
    before = count(db, User), count(db, Expense)
    assert seed(db) is False
    assert (count(db, User), count(db, Expense)) == before


def test_seeding_refuses_to_touch_production(monkeypatch):
    def no_database():
        raise AssertionError("must stop before opening the database")

    monkeypatch.setattr(
        seed_module, "get_settings", lambda: SimpleNamespace(environment="production")
    )
    monkeypatch.setattr(seed_module, "SessionLocal", no_database)
    with pytest.raises(SystemExit, match="production"):
        seed_module.main()
