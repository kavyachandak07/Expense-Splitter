# HostelSplit 💳

**Split shared expenses in IIT Roorkee hostel life**: your room, mess table, trips and club events.
Log who paid, split it equally, by exact amounts or by percentage, see live balances, and get a
**Settle-Up plan** that clears every debt in the fewest possible payments.

> Built for Tinkering Lab IITR Winter Projects 2026. 🚧 Work in progress, see [docs/ROADMAP.md](docs/ROADMAP.md).

## Working so far

- Signup and login: bcrypt password hashing, JWT access tokens
- Groups: create one, list yours, add members by email; only members can see a group
- Expenses: add, list, edit and delete, split equally, by exact amounts or by percentage. Shares always add
  up to the paisa, and only the person who added an expense or paid for it can change it
- Balances: what each member is owed or owes, and who owes whom, worked out live from the expenses

## Features (planned)

- Settle-Up: greedy debt simplification (e.g. 6 messy debts → 2–3 transfers)
- UPI payment links for each transfer
- Snap a canteen bill → AI pre-fills the expense
- CSV export

## Tech stack

FastAPI · SQLAlchemy 2.0 · PostgreSQL · Redis · React + TypeScript + Tailwind · GitHub Actions

## Run the backend locally

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
uvicorn app.main:app --reload
```

Open http://localhost:8000/docs for the interactive API docs.

Create an account with `POST /auth/signup`, then click **Authorize** (your email goes in the
`username` field) to call the endpoints that need a login.

In production, set `ENVIRONMENT=production` and a `JWT_SECRET`; the API refuses to start without it.
See [`.env.example`](backend/.env.example) for every setting.

Tables are created on startup but never altered. If you pull a change to `models.py`, delete
`backend/hostelsplit.db` to start fresh (proper migrations arrive on Day 7).

Run the tests:

```bash
cd backend && pytest -q
```

## Project structure

```
backend/
  app/
    main.py      # FastAPI app, CORS, routes
    config.py    # settings from environment variables
    db.py        # database engine + per-request session
    models.py    # tables: users, groups, group_members, expenses, expense_splits
    schemas.py   # request and response shapes
    security.py  # password hashing and login tokens
    splits.py    # split engine: equal, exact and percentage shares
    balances.py  # balance maths: net balances and who owes whom
    deps.py      # shared dependencies: DB session, logged-in user, group membership check
    routers/     # API endpoints, one file per feature (auth, groups, expenses, balances)
  tests/         # pytest suite (in-memory SQLite)
docs/
  ROADMAP.md     # day-by-day build plan
  WALKTHROUGH.md # design notes and code walkthrough
```
