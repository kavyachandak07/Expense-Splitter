from sqlalchemy.orm import Session

from app.database import Base, SessionLocal, engine
from app.models import Group, GroupMember, User
from app.routers.groups import generate_invite_code
from app.security import hash_password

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

    seeded_groups: list[Group] = []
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

        seeded_groups.append(group)

    db.commit()

    print("Demo Users (password for all: DemoPass123):")
    for spec in SEED_USERS:
        upi_label = spec["upi_id"] or "none"
        print(f"  - {spec['email']} ({spec['name']}, UPI: {upi_label})")

    print("\nDemo Groups:")
    for group in seeded_groups:
        print(f"  - {group.name} [{group.category}] | Invite Code: {group.invite_code}")


def main() -> None:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_data(db)
    finally:
        db.close()


if __name__ == "__main__":
    main()
