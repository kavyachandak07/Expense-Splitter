# HostelSplit — Design Notes & Code Walkthrough

These notes explain *what* each part does and *why* it was designed that way.
Each day's work adds a section. The "Interview questions" at the end of each section
are the questions you should be able to answer from memory.

---

## Day 1 — Skeleton and data model

### The big picture

```
React app (browser)  ──HTTP/JSON──▶  FastAPI backend  ──SQL──▶  PostgreSQL
                                          │
                                          └──▶ Redis (cache, added later)
```

The backend is a **REST API**. The frontend never talks to the database directly; it calls
endpoints like `POST /groups/5/expenses`, and the backend validates, applies business rules,
and writes to the database.

### Files

| File | What it does |
|---|---|
| `app/config.py` | Reads settings (database URL, allowed frontend origins) from environment variables using `pydantic-settings`. The same code runs locally (SQLite) and in production (PostgreSQL) just by changing `DATABASE_URL`. |
| `app/db.py` | Creates the SQLAlchemy **engine** (the connection pool) and `get_db()`, a FastAPI *dependency* that opens one session per request and always closes it in `finally`. |
| `app/models.py` | The tables, written as Python classes (ORM = Object-Relational Mapping). |
| `app/main.py` | Creates the FastAPI `app`, adds CORS (so the React app on another domain may call the API), and a `/health` endpoint used by hosting platforms to check the service is alive. |
| `tests/conftest.py` | Test fixtures: every test gets a brand-new **in-memory SQLite** database, so tests are fast and never affect each other. |

### The data model

```
users ──< group_members >── groups ──< expenses ──< expense_splits >── users
```

- **users**: name, unique email, *hashed* password (never the plain password).
- **groups**: a room, trip or club.
- **group_members**: a *join table*, because the relationship is many-to-many (a user is in many
  groups, a group has many users). Its primary key is the pair `(group_id, user_id)`, so the same
  person can't be added twice.
- **expenses**: who paid, total amount, description, split type.
- **expense_splits**: one row per person per expense, recording that person's **share**.

Why a separate splits table instead of storing "split equally between A, B, C" on the expense?
Because it stores the *result* of the split. Balances then become a simple sum over rows, and
equal, exact and percentage splits all look identical once saved.

### Key design decision: money in integer paise

`0.1 + 0.2 == 0.30000000000000004` in floating point. If money were floats, a group's balances
could end up summing to ₹0.0000001 instead of zero, and "settled" groups would never look settled.
So ₹123.45 is stored as the integer `12345`. Integers add up exactly.

### Database constraints (the database itself enforces the rules)

| Constraint | Rule |
|---|---|
| `ck_expense_amount_positive` | an expense must be more than 0 paise |
| `ck_split_share_non_negative` | nobody's share can be negative |
| `uq_split_expense_user` | a person appears at most once in an expense's splits |
| `users.email UNIQUE` | one account per email |
| `ON DELETE CASCADE` | deleting a group deletes its expenses and their splits |

Why enforce in the database and not only in Python? Because a bug in application code, or a
second service later, can't then write invalid data. The tests in `tests/test_models.py` prove
each constraint actually fires.

### Interview questions for Day 1
1. Why integer paise instead of floats or `Decimal`?
2. Why is `group_members` a separate table? What is its primary key, and why?
3. What does `get_db()` with `yield` do, and why is the `finally` important?
4. What is CORS and why does the backend need it?
5. Why do the tests use in-memory SQLite while production uses PostgreSQL? What is a risk of that?
   *(Answer: small dialect differences. That's why constraints are tested, and why CI on Postgres
   comes later.)*
