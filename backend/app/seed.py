"""Fill a development database with demo hostel data.

Run from the backend/ folder, after `alembic upgrade head`:

    python -m app.seed
"""

import sys
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.activity import log_expense, log_payment
from app.config import get_settings
from app.db import SessionLocal
from app.models import (
    Activity,
    ActivityKind,
    Expense,
    Group,
    GroupMember,
    Settlement,
    User,
    utcnow,
)
from app.routers.expenses import build_splits
from app.schemas import (
    EqualSplit,
    ExactShare,
    ExactSplit,
    ExpenseInput,
    PercentShare,
    PercentSplit,
)
from app.security import hash_password

# example.com is reserved for examples, so these can never be a real person's address.
DEMO_EMAILS = {name: f"{name.lower()}@example.com" for name in ("Aman", "Riya", "Karan", "Neha")}
DEMO_PASSWORD = "hostel-demo"
# No bank uses the ending "@example", so a payment to these fails. Neha has none, to show that case.
DEMO_UPI_IDS = {name: f"{name.lower()}.demo@example" for name in ("Aman", "Riya", "Karan")}


def seed(db: Session) -> bool:
    """Add the demo data. Returns False, changing nothing, if it is already there."""
    if db.scalar(select(User.id).where(User.email.in_(DEMO_EMAILS.values())).limit(1)):
        return False

    password_hash = hash_password(DEMO_PASSWORD)
    people = [
        User(name=name, email=email, password_hash=password_hash, upi_id=DEMO_UPI_IDS.get(name))
        for name, email in DEMO_EMAILS.items()
    ]
    db.add_all(people)
    db.flush()  # sends the INSERTs, so that everybody has an id to use below
    aman, riya, karan, neha = people

    room = _add_group(db, "Room 214", aman, riya, karan)
    _add_expense(db, room, 9, aman, "Canteen dinner", 300_00, _equally(aman, riya, karan))
    _add_expense(db, room, 7, riya, "Room heater", 1499_00, _equally(aman, riya, karan))
    _add_expense(
        db,
        room,
        4,
        karan,
        "Amazon order",
        875_50,
        _exactly((aman, 250_00), (riya, 425_50), (karan, 200_00)),
    )
    # ₹100 does not divide by three. Somebody pays one paisa more (see app/splits.py).
    _add_expense(db, room, 1, aman, "Chai and samosa", 100_00, _equally(aman, riya, karan))

    trip = _add_group(db, "Rishikesh trip", neha, aman, riya, karan)
    _add_expense(db, trip, 6, neha, "Bus tickets", 1240_00, _equally(aman, riya, karan, neha))
    _add_expense(db, trip, 5, aman, "Rafting", 4000_00, _equally(aman, riya, karan, neha))
    _add_expense(
        db,
        trip,
        5,
        riya,
        "Cafe lunch",
        1330_00,
        # In basis points: 3000 is 30%.
        _by_percent((aman, 3000), (riya, 2000), (karan, 2500), (neha, 2500)),
    )
    payment = Settlement(
        group_id=trip.id,
        from_user_id=karan.id,
        to_user_id=aman.id,
        amount_paise=500_00,
        created_by_id=karan.id,
        created_at=utcnow() - timedelta(days=3),
    )
    db.add(payment)
    log_payment(db, ActivityKind.PAYMENT_RECORDED, karan, payment).created_at = payment.created_at

    db.commit()  # one commit at the very end: all of the demo data, or none of it
    return True


def _add_group(db: Session, name: str, *members: User) -> Group:
    """The first person named is the one who created the group."""
    when = utcnow() - timedelta(days=10)  # before the first expense
    creator, *friends = members
    group = Group(
        name=name,
        created_by_id=creator.id,
        created_at=when,
        members=[GroupMember(user_id=user.id) for user in members],
    )
    db.add(group)
    db.flush()
    history = {"group_id": group.id, "actor_id": creator.id, "created_at": when}
    db.add(Activity(**history, kind=ActivityKind.GROUP_CREATED))
    for friend in friends:
        db.add(Activity(**history, kind=ActivityKind.MEMBER_ADDED, person_id=friend.id))
    return group


def _add_expense(
    db: Session,
    group: Group,
    days_ago: int,
    paid_by: User,
    description: str,
    amount_paise: int,
    split: EqualSplit | ExactSplit | PercentSplit,
) -> None:
    """Goes through the same form and the same checks as a real request."""
    form = ExpenseInput(
        description=description, amount_paise=amount_paise, paid_by_id=paid_by.id, split=split
    )
    when = utcnow() - timedelta(days=days_ago)
    expense = Expense(
        group_id=group.id,
        created_by_id=paid_by.id,
        paid_by_id=paid_by.id,
        description=form.description,
        amount_paise=form.amount_paise,
        split_type=split.type,
        splits=build_splits(db, group, form),
        created_at=when,
        updated_at=when,
    )
    db.add(expense)
    log_expense(db, ActivityKind.EXPENSE_ADDED, paid_by, expense).created_at = when


def _equally(*users: User) -> EqualSplit:
    return EqualSplit(type="equal", user_ids=[user.id for user in users])


def _exactly(*shares: tuple[User, int]) -> ExactSplit:
    return ExactSplit(
        type="exact", shares=[ExactShare(user_id=u.id, share_paise=paise) for u, paise in shares]
    )


def _by_percent(*shares: tuple[User, int]) -> PercentSplit:
    return PercentSplit(
        type="percent", shares=[PercentShare(user_id=u.id, percent_bp=bp) for u, bp in shares]
    )


def main() -> None:
    if get_settings().environment == "production":
        sys.exit("Not adding demo accounts to production: their password is public.")
    with SessionLocal() as db:
        added = seed(db)
    print("Demo data added." if added else "Demo data is already there, nothing changed.")
    print(f"Log in as {', '.join(DEMO_EMAILS.values())} with the password: {DEMO_PASSWORD}")


if __name__ == "__main__":
    main()
