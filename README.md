# HostelSplit 💳

**Split shared expenses in IIT Roorkee hostel life**: your room, mess table, trips and club events.
Log who paid, split it equally, by exact amounts or by percentage, see live balances, and get a
**Settle-Up plan** that clears every debt in the fewest possible payments.

> Built for Tinkering Lab IITR Winter Projects 2026. 🚧 Work in progress, see [docs/ROADMAP.md](docs/ROADMAP.md).

## Working so far

- Signup and login: bcrypt password hashing, JWT access tokens
- Groups: create one, list yours, add members by email; only members can see a group
- Split engine (not in the API yet): equal, exact and percentage splits that always add up to the paisa

## Features (planned)

- Equal / exact / percentage splits, stored in integer **paise** so balances always sum to zero
- Live "who owes whom" balances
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
    deps.py      # shared dependencies: DB session, logged-in user, group membership check
    routers/     # API endpoints, one file per feature (auth.py, groups.py)
  tests/         # pytest suite (in-memory SQLite)
docs/
  ROADMAP.md     # day-by-day build plan
  WALKTHROUGH.md # design notes and code walkthrough
```
