"""How long does each page of the app take, and how many questions does it ask the database?

Run from the backend/ folder (not a test: pytest does not collect this file):

    python -m tests.measure_speed
    TEST_DATABASE_URL=postgresql://.../hostelsplit_test python -m tests.measure_speed

The second command EMPTIES that database first, as the tests do. The network is not part of the
numbers: the requests go straight to the app, inside this one process.
"""

import time
from collections.abc import Iterator
from contextlib import contextmanager
from statistics import median

from fastapi.testclient import TestClient
from sqlalchemy import Engine, event
from sqlalchemy.orm import Session

from app.db import Base, get_db
from app.main import app
from app.models import Expense, ExpenseSplit, Group, GroupMember, Settlement, SplitType, User
from app.security import create_access_token
from app.splits import split_equally
from tests.conftest import TEST_DATABASE_URL, make_postgres_engine, make_sqlite_engine

MEMBERS = 10
REPEATS = 20
PAGES = {
    "My groups": "/groups",
    "One group": "/groups/{id}",
    "Balances": "/groups/{id}/balances",
    "Expenses": "/groups/{id}/expenses",
    "Payments": "/groups/{id}/settlements",
    "Activity": "/groups/{id}/activity",
    "CSV export": "/groups/{id}/export.csv",
}


def make_people(db: Session) -> list[User]:
    people = [
        User(name=f"Student {n}", email=f"student{n}@example.com", password_hash="unused")
        for n in range(MEMBERS)
    ]
    db.add_all(people)
    db.commit()
    return people


def make_group(db: Session, people: list[User], expense_count: int) -> Group:
    """Everybody shares every expense, which is the most work a group of this size can be."""
    ids = [person.id for person in people]
    group = Group(name=f"{expense_count} expenses", created_by_id=ids[0])
    group.members = [GroupMember(user_id=id_) for id_ in ids]
    for n in range(expense_count):
        payer, amount = ids[n % len(ids)], 100_00 + n
        shares = split_equally(amount, ids)
        group.expenses.append(
            Expense(
                description=f"Dinner {n}",
                amount_paise=amount,
                paid_by_id=payer,
                created_by_id=payer,
                split_type=SplitType.EQUAL,
                splits=[ExpenseSplit(user_id=i, share_paise=paise) for i, paise in shares.items()],
            )
        )
    db.add(group)
    db.flush()  # gives the group its id
    for n in range(expense_count // 10):
        payer, receiver = ids[n % len(ids)], ids[(n + 1) % len(ids)]
        db.add(
            Settlement(
                group_id=group.id,
                from_user_id=payer,
                to_user_id=receiver,
                amount_paise=50_00,
                created_by_id=payer,
            )
        )
    db.commit()
    return group


@contextmanager
def count_queries(engine: Engine) -> Iterator[list[str]]:
    """Collects every SQL statement that is sent while the block runs."""
    statements: list[str] = []

    def remember(_conn, _cursor, statement, _parameters, _context, _many) -> None:
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", remember)
    try:
        yield statements
    finally:
        event.remove(engine, "before_cursor_execute", remember)


def measure(engine: Engine, client: TestClient, url: str) -> tuple[float, int, float, float]:
    """Milliseconds (the median), number of queries, and kB of the reply: unpacked, and as sent."""
    with count_queries(engine) as statements:
        response = client.get(url)
    response.raise_for_status()
    times = []
    for _ in range(REPEATS):
        start = time.perf_counter()
        client.get(url)
        times.append((time.perf_counter() - start) * 1000)
    sent = int(response.headers["content-length"])
    return median(times), len(statements), len(response.content) / 1000, sent / 1000


def main() -> None:
    engine = make_postgres_engine(TEST_DATABASE_URL) if TEST_DATABASE_URL else make_sqlite_engine()
    Base.metadata.create_all(engine)

    def session_for_request() -> Iterator[Session]:
        with Session(engine, autoflush=False, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_db] = session_for_request
    with Session(engine) as db:
        people = make_people(db)
        headers = {"Authorization": f"Bearer {create_access_token(people[0].id)}"}
        client = TestClient(app, headers=headers)
        print(f"{engine.dialect.name}, {MEMBERS} members, median of {REPEATS} requests\n")
        for expense_count in (50, 1000):
            group = make_group(db, people, expense_count)
            print(f"{expense_count} expenses       time   queries      size      sent")
            for page, url in PAGES.items():
                ms, queries, size, sent = measure(engine, client, url.format(id=group.id))
                print(f"  {page:<12} {ms:7.1f} ms {queries:6} {size:9.1f} kB {sent:6.1f} kB")
            print()


if __name__ == "__main__":
    main()
