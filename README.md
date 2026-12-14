# HostelSplit 💳

**Split shared expenses in IIT Roorkee hostel life**: your room, mess table, trips and club events.
Log who paid, split it equally, by exact amounts or by percentage, see live balances, and get a
**Settle-Up plan** that clears every debt in the fewest possible payments.

> Built for Tinkering Lab IITR Winter Projects 2026. 🚧 Work in progress, see [docs/ROADMAP.md](docs/ROADMAP.md).

## Features (planned)

- Groups for rooms, trips and clubs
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
  tests/         # pytest suite (in-memory SQLite)
docs/
  ROADMAP.md     # day-by-day build plan
  WALKTHROUGH.md # design notes and code walkthrough
```
