from datetime import datetime, timedelta, timezone
from decimal import Decimal

from sqlalchemy.orm import Session

from app.database import Base, SessionLocal, engine
from app.models import Expense, ExpenseSplit, Group, GroupMember, User
from app.routers.groups import generate_invite_code
from app.security import hash_password
from app.services.balances import format_inr, get_group_balances
from app.services.splits import compute_splits

DEMO_PASSWORD = "DemoPass123"

SEED_USERS = [
    {
        "name": "Aarav Sharma",
        "email": "aarav@iitr.ac.in",
        "upi_id": "aarav@oksbi",
    },
    {
        "name": "Ananya Verma",
        "email": "ananya@iitr.ac.in",
        "upi_id": "ananya@okicici",
    },
    {
        "name": "Rohan Gupta",
        "email": "rohan@iitr.ac.in",
        "upi_id": "rohan@ybl",
    },
    {
        "name": "Meera Nair",
        "email": "meera@iitr.ac.in",
        "upi_id": None,
    },
]

SEED_GROUPS = [
    {
        "name": "Wing 2 Mess",
        "description": "Night canteen, extra chai, and mess table bills",
        "category": "Mess / Canteen",
        "creator_email": "aarav@iitr.ac.in",
        "member_emails": [
            "aarav@iitr.ac.in",
            "ananya@iitr.ac.in",
            "rohan@iitr.ac.in",
            "meera@iitr.ac.in",
        ],
    },
    {
        "name": "Room 214 Essentials",
        "description": "Water cans, detergent, and room supplies",
        "category": "Room",
        "creator_email": "ananya@iitr.ac.in",
        "member_emails": ["ananya@iitr.ac.in", "meera@iitr.ac.in"],
    },
    {
        "name": "Rishikesh Weekend Trip",
        "description": "Bus tickets, rafting, and cafe stops",
        "category": "Trip",
        "creator_email": "rohan@iitr.ac.in",
        "member_emails": [
            "rohan@iitr.ac.in",
            "aarav@iitr.ac.in",
            "ananya@iitr.ac.in",
        ],
    },
]

SEED_EXPENSES = [
    {
        "group_name": "Wing 2 Mess",
        "description": "Mess Extra Plate & Milk",
        "paid_by": "aarav@iitr.ac.in",
        "amount_paise": 100000,
        "split_type": "equal",
        "days_ago": 5,
        "participants": [
            {"email": "aarav@iitr.ac.in"},
            {"email": "ananya@iitr.ac.in"},
            {"email": "rohan@iitr.ac.in"},
        ],
    },
    {
        "group_name": "Wing 2 Mess",
        "description": "Night Canteen Snacks",
        "paid_by": "rohan@iitr.ac.in",
        "amount_paise": 54000,
        "split_type": "exact",
        "days_ago": 3,
        "participants": [
            {"email": "aarav@iitr.ac.in", "amount_paise": 18000},
            {"email": "ananya@iitr.ac.in", "amount_paise": 16000},
            {"email": "meera@iitr.ac.in", "amount_paise": 20000},
        ],
    },
    {
        "group_name": "Room 214 Essentials",
        "description": "Water Cans & Supplies",
        "paid_by": "ananya@iitr.ac.in",
        "amount_paise": 36000,
        "split_type": "equal",
        "days_ago": 4,
        "participants": [
            {"email": "ananya@iitr.ac.in"},
            {"email": "meera@iitr.ac.in"},
        ],
    },
    {
        "group_name": "Room 214 Essentials",
        "description": "Shared WiFi Recharge",
        "paid_by": "meera@iitr.ac.in",
        "amount_paise": 99900,
        "split_type": "percentage",
        "days_ago": 2,
        "participants": [
            {"email": "ananya@iitr.ac.in", "percentage": Decimal("60")},
            {"email": "meera@iitr.ac.in", "percentage": Decimal("40")},
        ],
    },
    {
        "group_name": "Rishikesh Weekend Trip",
        "description": "Dehradun-Rishikesh Cab",
        "paid_by": "aarav@iitr.ac.in",
        "amount_paise": 240000,
        "split_type": "equal",
        "days_ago": 3,
        "participants": [
            {"email": "rohan@iitr.ac.in"},
            {"email": "aarav@iitr.ac.in"},
            {"email": "ananya@iitr.ac.in"},
        ],
    },
    {
        "group_name": "Rishikesh Weekend Trip",
        "description": "River Rafting Tickets",
        "paid_by": "rohan@iitr.ac.in",
        "amount_paise": 325000,
        "split_type": "exact",
        "days_ago": 2,
        "participants": [
            {"email": "rohan@iitr.ac.in", "amount_paise": 125000},
            {"email": "aarav@iitr.ac.in", "amount_paise": 100000},
            {"email": "ananya@iitr.ac.in", "amount_paise": 100000},
        ],
    },
    {
        "group_name": "Rishikesh Weekend Trip",
        "description": "Hostel Stay Booking",
        "paid_by": "ananya@iitr.ac.in",
        "amount_paise": 450000,
        "split_type": "percentage",
        "days_ago": 1,
        "participants": [
            {"email": "rohan@iitr.ac.in", "percentage": Decimal("40")},
            {"email": "aarav@iitr.ac.in", "percentage": Decimal("40")},
            {"email": "ananya@iitr.ac.in", "percentage": Decimal("20")},
        ],
    },
]


def seed_data(db: Session) -> None:
    users_by_email: dict[str, User] = {}

    for spec in SEED_USERS:
        user = db.query(User).filter(User.email == spec["email"]).first()
        if user is None:
            user = User(
                name=spec["name"],
                email=spec["email"],
                password_hash=hash_password(DEMO_PASSWORD),
                upi_id=spec["upi_id"],
            )
            db.add(user)
            db.flush()
        users_by_email[user.email] = user

    groups_by_name: dict[str, Group] = {}
    for gspec in SEED_GROUPS:
        group = db.query(Group).filter(Group.name == gspec["name"]).first()
        if group is None:
            creator = users_by_email[gspec["creator_email"]]
            group = Group(
                name=gspec["name"],
                description=gspec["description"],
                category=gspec["category"],
                invite_code=generate_invite_code(db),
                created_by=creator.id,
            )
            db.add(group)
            db.flush()

        for email in gspec["member_emails"]:
            member_user = users_by_email[email]
            exists = (
                db.query(GroupMember)
                .filter(
                    GroupMember.group_id == group.id,
                    GroupMember.user_id == member_user.id,
                )
                .first()
            )
            if exists is None:
                db.add(GroupMember(group_id=group.id, user_id=member_user.id))

        groups_by_name[group.name] = group

    now = datetime.now(timezone.utc)
    for espec in SEED_EXPENSES:
        group = groups_by_name[espec["group_name"]]
        existing_exp = (
            db.query(Expense)
            .filter(
                Expense.group_id == group.id,
                Expense.description == espec["description"],
            )
            .first()
        )
        if existing_exp is not None:
            continue

        payer = users_by_email[espec["paid_by"]]
        split_inputs = []
        for p in espec["participants"]:
            entry = {"user_id": users_by_email[p["email"]].id}
            if "amount_paise" in p:
                entry["amount_paise"] = p["amount_paise"]
            if "percentage" in p:
                entry["percentage"] = p["percentage"]
            split_inputs.append(entry)

        split_pairs = compute_splits(
            espec["amount_paise"], espec["split_type"], split_inputs
        )

        expense = Expense(
            group_id=group.id,
            paid_by_user_id=payer.id,
            created_by=payer.id,
            description=espec["description"],
            amount_paise=espec["amount_paise"],
            split_type=espec["split_type"],
            expense_date=now - timedelta(days=espec["days_ago"]),
        )
        db.add(expense)
        db.flush()

        for user_id, owed_paise in split_pairs:
            db.add(
                ExpenseSplit(
                    expense_id=expense.id,
                    user_id=user_id,
                    owed_paise=owed_paise,
                )
            )

    db.commit()

    print("Demo Users (password for all: DemoPass123):")
    for spec in SEED_USERS:
        upi_label = spec["upi_id"] or "none"
        print(f"  - {spec['email']} ({spec['name']}, UPI: {upi_label})")

    print("\nDemo Groups & Net Balances:")
    for group in groups_by_name.values():
        summary = get_group_balances(db, group.id)
        print(
            f"  - {group.name} [{group.category}] | Invite Code: {group.invite_code} "
            f"| Expenses: {summary['expense_count']} | Total: {format_inr(summary['total_spend_paise'])}"
        )
        for row in summary["balances"]:
            print(f"      {row['name']}: {format_inr(row['net_balance_paise'])}")


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_data(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
