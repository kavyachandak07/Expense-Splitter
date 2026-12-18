import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import Expense, ExpenseSplit, Group, GroupMember, SplitType, User


def make_user(db, name: str) -> User:
    user = User(name=name, email=f"{name.lower()}@iitr.ac.in", password_hash="x")
    db.add(user)
    db.flush()
    return user


def make_group_with(db, *users: User) -> Group:
    group = Group(name="Room 214", created_by_id=users[0].id)
    group.members = [GroupMember(user_id=u.id) for u in users]
    db.add(group)
    db.flush()
    return group


def test_expense_with_equal_splits_sums_to_amount(db):
    aman, riya, karan = (make_user(db, n) for n in ("Aman", "Riya", "Karan"))
    group = make_group_with(db, aman, riya, karan)

    # ₹300 canteen bill paid by Aman, split equally: 10000 paise each.
    expense = Expense(
        group_id=group.id,
        paid_by_id=aman.id,
        created_by_id=aman.id,
        description="Canteen dinner",
        amount_paise=30000,
        split_type=SplitType.EQUAL,
        splits=[ExpenseSplit(user_id=u.id, share_paise=10000) for u in (aman, riya, karan)],
    )
    db.add(expense)
    db.commit()

    saved = db.scalars(select(Expense)).one()
    assert saved.split_type is SplitType.EQUAL
    assert sum(s.share_paise for s in saved.splits) == saved.amount_paise
    assert len(saved.group.members) == 3


def test_expense_amount_must_be_positive(db):
    aman = make_user(db, "Aman")
    group = make_group_with(db, aman)
    db.add(
        Expense(
            group_id=group.id,
            paid_by_id=aman.id,
            created_by_id=aman.id,
            description="Bad",
            amount_paise=0,
            split_type=SplitType.EXACT,
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()


def test_user_cannot_have_two_splits_on_same_expense(db):
    aman = make_user(db, "Aman")
    group = make_group_with(db, aman)
    expense = Expense(
        group_id=group.id,
        paid_by_id=aman.id,
        created_by_id=aman.id,
        description="Chai",
        amount_paise=2000,
        split_type=SplitType.EXACT,
        splits=[
            ExpenseSplit(user_id=aman.id, share_paise=1000),
            ExpenseSplit(user_id=aman.id, share_paise=1000),
        ],
    )
    db.add(expense)
    with pytest.raises(IntegrityError):
        db.commit()


def test_split_percentage_must_be_between_0_and_100(db):
    aman = make_user(db, "Aman")
    group = make_group_with(db, aman)
    db.add(
        Expense(
            group_id=group.id,
            paid_by_id=aman.id,
            created_by_id=aman.id,
            description="Chai",
            amount_paise=2000,
            split_type=SplitType.PERCENT,
            splits=[ExpenseSplit(user_id=aman.id, share_paise=2000, percent_bp=10001)],
        )
    )
    with pytest.raises(IntegrityError):
        db.commit()


def test_email_is_unique(db):
    make_user(db, "Aman")
    db.add(User(name="Aman 2", email="aman@iitr.ac.in", password_hash="y"))
    with pytest.raises(IntegrityError):
        db.commit()


def test_deleting_group_removes_its_expenses_and_splits(db):
    aman, riya = make_user(db, "Aman"), make_user(db, "Riya")
    group = make_group_with(db, aman, riya)
    db.add(
        Expense(
            group_id=group.id,
            paid_by_id=aman.id,
            created_by_id=aman.id,
            description="Auto to station",
            amount_paise=15000,
            split_type=SplitType.EQUAL,
            splits=[ExpenseSplit(user_id=u.id, share_paise=7500) for u in (aman, riya)],
        )
    )
    db.commit()

    db.delete(group)
    db.commit()

    assert db.scalars(select(Expense)).all() == []
    assert db.scalars(select(ExpenseSplit)).all() == []
