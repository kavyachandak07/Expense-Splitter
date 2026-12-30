# HostelSplit 💳

**Split shared expenses in IIT Roorkee hostel life**: your room, mess table, trips and club events.
Log who paid, split it equally, by exact amounts or by percentage, see live balances, and get a
**Settle-Up plan** that clears every debt in a few payments: at most one fewer than there are people.

**Live app:** https://hostel-split-one.vercel.app (the free server sleeps when idle, so the first request can
take about a minute)

> Built for Tinkering Lab IITR Winter Projects 2026. Build plan: [docs/ROADMAP.md](docs/ROADMAP.md).
> Submitted through pull requests to [kavyachandak07/Expense-Splitter](https://github.com/kavyachandak07/Expense-Splitter).

| Balances and Settle-Up plan | An uneven split | Paying by UPI |
|---|---|---|
| <img src="docs/images/balances.png" alt="What everybody owes, and the three payments that clear it" width="260"> | <img src="docs/images/split.png" alt="The Add Expense form, split by percentages" width="260"> | <img src="docs/images/upi.png" alt="A QR code with the amount filled in" width="260"> |

*The app on a phone, with the demo data from `python -m app.seed`. The people and UPI IDs are made up.*

## Features

- Signup and login: bcrypt password hashing, JWT access tokens
- Groups: create one, list yours, add members by email; only members can see a group
- Expenses: add, list, edit and delete, split equally, by exact amounts or by percentage. Shares always add
  up to the paisa, and only the person who added an expense or paid for it can change it
- Balances: what each member is owed or owes, and who owes whom, worked out live from the expenses
- Settle-Up plan: the largest debtor pays the largest creditor until everyone is at zero (6 debts between
  4 friends become 2 payments)
- Balance cache (optional): with Redis, balances are only added up again after something changed, and the app
  keeps working if Redis is down
- Settlements: the payer or the receiver records a payment, the balances update, and either can undo it
- Paying by UPI: save your UPI ID, and friends get a link that opens their UPI app with the amount filled in, or
  a QR code to scan. HostelSplit moves no money; you record the payment afterwards
- Bill scan (optional, needs a free Gemini API key): take a photo of a bill, check the items that were read, tick who
  shared each one, and tax is shared in proportion. Nothing is saved before you have checked it
- Leave a group once your balance is ₹0; its creator can delete it once everybody is settled up
- Activity: who added, changed or deleted what, and when, also for expenses that are gone
- CSV export: every expense and payment with each member's share, for Excel or Google Sheets
- Security: limits on password guessing, sign-ups and bill scans (429 with the time to wait), bcrypt, and a test that
  checks the permissions of every endpoint
- Made for phones: large buttons, "Try again" where something could not be loaded, and a note while the free server
  wakes up
- Web app: sign up, log in (you stay logged in after a reload), log out; see your groups, create one,
  and add friends to it by email; add, edit and delete expenses with any of the three splits, and see what
  each one means for you; see the balances and the Settle-Up plan, record payments and undo them

**Tried by students:** on 27 December 2026, 4–5 friends used the live app on their phones and laptops to split expenses,
scan a bill and settle up. Their feedback was positive, and they reported no problems.

Our own earlier tests on the live app had already led to improvements: a second Gemini model for when the
first one is busy, protection against saving an expense twice, and a way to leave or delete a group. A useful next step
would be a full month of daily use by one hostel wing, to see which features people miss.

## Strengths and next steps

**What stands out**

- **Exact to the paisa.** Money is stored as whole paise, never as decimals. In a test on the live app, every balance was
  worked out a second way after each of 24 random changes, without a single difference.
- **From a photo to a settled bill.** Scan a bill, tick who shared what, and everybody's share includes their part of the
  tax. The Settle-Up plan then needs only a few payments.
- **Keeps working when something else fails.** If Redis is down, the database answers. If one Gemini model is busy, a
  second one is asked. If the free server is asleep, the app wakes it up and waits.
- **Safe when friends act at the same moment.** Changes to a group take turns, so nobody can leave with ₹0 while a
  friend is adding a dinner with them.
- **More than 600 automated tests**, run on every push.

**What comes next**

- Notifications when a friend adds an expense or records a payment
- Expenses that repeat every month, like Wi-Fi or the mess bill
- Handing a group over to another member, so that its creator can leave too
- More tests of the bill scan with crumpled, faded and handwritten bills

## Architecture

```mermaid
flowchart TD
    browser["Web app in the browser<br>React, TypeScript"]
    upi["UPI app of the payer"]
    subgraph render["API on Render: FastAPI"]
        direction LR
        checks["Checks<br>size, login,<br>group membership"]
        routers["Routers<br>one file per feature"]
        maths["Money maths<br>splits, balances, settle-up<br>in whole paise"]
        checks --> routers <--> maths
    end
    gemini["Google Gemini<br>reads bill photos<br>optional"]
    db[("PostgreSQL<br>on Supabase<br>everything that is saved")]
    redis[("Redis on Upstash<br>finished balances, rate limits<br>optional")]

    browser -- "JSON over HTTPS, with a login token" --> render
    browser -. "link or QR code" .-> upi
    render --> db
    render --> redis
    render --> gemini
```

- **PostgreSQL holds the truth.** Balances are never stored there, only worked out from the expenses and payments, so
  they can't disagree with them.
- **Redis and Gemini are optional.** Without Redis the balances are worked out for every request, and
  the rate limits count in memory. Without Gemini the scan button is hidden.
- **The money maths knows nothing about the web or the database**, so it can be tested with plain numbers.
- **No money passes through HostelSplit.** The UPI link only opens the payer's own app.

Vercel serves the web app as plain files. After a push to `main`, GitHub Actions runs all tests, and Render and Vercel put
the new version online. They don't wait for the tests, so those are run before pushing too.

With 1000 expenses in a group of 10, the balances take about 15 ms and the list of expenses about 0.2 s, measured on a
computer without the network (`python -m tests.measure_speed` in `backend/`).

## Tech stack

FastAPI · SQLAlchemy 2.0 · PostgreSQL · Redis · React + TypeScript + Tailwind · GitHub Actions

## Run the backend locally

```bash
cd backend
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements-dev.txt
cp .env.example .env
alembic upgrade head        # create the tables (run it again after every pull)
python -m app.seed          # optional: demo users, groups and expenses
uvicorn app.main:app --reload
```

Open http://localhost:8000/docs for the interactive API docs.

Click **Authorize** and log in as `aman@example.com` with the password `hostel-demo` (your email goes
in the `username` field), or create your own account with `POST /auth/signup`.

In production, set `ENVIRONMENT=production` and a `JWT_SECRET`; the API refuses to start without it.
See [`.env.example`](backend/.env.example) for every setting.

To use PostgreSQL instead of a local SQLite file, put its URL in `DATABASE_URL`. To keep balances in Redis,
put its URL in `REDIS_URL`; without it the app works the same.

To switch on the bill scan, put a key from [Google AI Studio](https://aistudio.google.com/apikey) in
`GEMINI_API_KEY`. On the free tier Google may use the photos to improve its products, and the app tells people so.

If you ran the app before migrations were added, delete `backend/hostelsplit.db` once. After that,
`alembic upgrade head` brings an existing database up to date without losing anything.

Run the backend tests:

```bash
cd backend && pytest -q                  # on SQLite, no setup needed
TEST_DATABASE_URL=postgresql://USER:PASSWORD@localhost:5432/hostelsplit_test pytest -q   # on PostgreSQL
```

The second command **empties that database** before every test, so it only accepts one whose name ends
in `_test`. GitHub Actions runs both on every push.

## Run the frontend locally

With the backend running on port 8000:

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173
```

The frontend finds the backend through `VITE_API_URL` (default `http://localhost:8000`); copy
[`.env.example`](frontend/.env.example) to `.env.local` to change it.

Check it the way CI does:

```bash
npm run lint && npm run typecheck && npm test && npm run build
```

## Deploy

The API runs on Render ([`render.yaml`](render.yaml)), the web app on Vercel ([`frontend/vercel.json`](frontend/vercel.json)),
the database on Supabase and the cache on Upstash. All have free plans.

1. **Render:** New → Blueprint → this repository. It asks for `DATABASE_URL` (Supabase: Connect → *Session pooler*),
   `REDIS_URL` (Upstash, starts with `rediss://`), `GEMINI_API_KEY`, and `CORS_ORIGINS` (the address of the web app).
2. **Vercel:** import this repository with `frontend` as the root directory, and set `VITE_API_URL` to the address of the
   API. It is built into the page, so deploy again after changing it.

## Project structure

```
backend/
  app/
    main.py      # FastAPI app, CORS, routes
    config.py    # settings from environment variables
    db.py        # database engine + per-request session
    models.py    # tables: users, groups, group_members, expenses, expense_splits, settlements, activities
    schemas.py   # request and response shapes
    security.py  # password hashing and login tokens
    splits.py    # split engine: equal, exact and percentage shares
    balances.py  # balance maths: net balances and who owes whom
    settle_up.py # the Settle-Up plan
    bill_scan.py # reads a photo of a bill with Google's Gemini (optional)
    rate_limit.py # limits on password guessing, sign-ups and scans
    guards.py    # size limit and error replies for every endpoint
    cache.py     # finished balances in Redis (optional)
    activity.py  # writes the group's history
    ledger_csv.py # the CSV export
    seed.py      # demo data for development
    deps.py      # shared dependencies: DB session, logged-in user, group membership check
    routers/     # API endpoints, one file per feature (auth, groups, expenses, settlements, ...)
  migrations/    # Alembic: how the tables are created and changed, step by step
  tests/         # pytest suite (in-memory SQLite, or PostgreSQL)
frontend/
  src/
    api/         # apiRequest (the only fetch), one small function per endpoint, response types
    auth/        # login state: who is logged in, token storage
    components/  # layout, login guard, form building blocks
    group/       # the parts of the group page: balances, settling up, expenses, bill scan, members, history
    pages/       # one file per screen
    upi.ts       # builds the UPI payment link
    money.ts     # rupees as text <-> whole paise
    test/        # fake backend and render helpers for the tests
docs/
  ROADMAP.md     # day-by-day build plan
  WALKTHROUGH.md # design notes and code walkthrough, with a study guide at the top
  DEMO_SCRIPT.md # a two-minute demo: what to click and what to say
  images/        # the screenshots above, and a sample bill for the demo
```

## AI use

I chose this project, set its schedule and deadline, set up the accounts and keys for the live app, tested it on laptop
and phone, organised the test with friends and directed the work. Under my direction, Claude, Anthropic's AI
assistant, contributed most of the code.
