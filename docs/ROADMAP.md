# HostelSplit — Build Roadmap

Target: Tinkering Lab Winter Projects 2026 submission (deadline **4 Jan 2027**).
Two working increments per day (deadline moved earlier). Each day ends with passing tests and a push to `main`.

Status legend: `[x]` done · `[ ]` pending

## Stack

| Layer | Choice | Why |
|---|---|---|
| Backend | FastAPI (Python 3.12+) | Typed, fast, auto-generated API docs at `/docs` |
| ORM | SQLAlchemy 2.0 (typed models) | Industry-standard, works with SQLite (tests) and PostgreSQL (prod) |
| Database | PostgreSQL (Supabase) | Free hosted Postgres |
| Cache | Redis (Upstash) | Cache group balances; invalidate on every write |
| Auth | JWT (access token) + bcrypt password hashing | Stateless, simple to deploy |
| Frontend | React + TypeScript + Vite + Tailwind | Mobile-friendly, fast to build |
| Hosting | Render (API) + Vercel (web) | Free tiers |
| CI | GitHub Actions | Runs tests on every push |

## Core rule: money is stored in integer paise

`₹123.45` is stored as `12345`. Floats are never used for money, so balances in a group always sum to exactly zero.

## Day-by-day plan

### Week 1 — Foundations
- [x] **Day 1 (14 Dec):** Repo setup, FastAPI skeleton, config, database models (Users, Groups, Members, Expenses, Splits), health endpoint, model tests, CI
- [x] **Day 2 (15 Dec):** Auth — signup/login, bcrypt hashing, JWT, `get_current_user` dependency, tests
- [x] **Day 3 (16 Dec):** Groups API — create group, list my groups, add member by email, membership checks, tests
- [x] **Day 4 (17 Dec):** Split engine (pure functions): equal / exact / percentage splits with paise rounding rules, thorough unit tests
- [x] **Day 5 (18 Dec):** Expenses API — add / list / edit / delete expense using the split engine, tests
- [x] **Day 6 (19 Dec):** Balances — per-group net balance per member, "who owes whom" endpoint, tests
- [x] **Day 7 (19 Dec):** Alembic migrations + PostgreSQL config; seed script with demo hostel data

### Week 2 — Settle-up + Frontend
- [x] **Day 8 (20 Dec):** Settle-up algorithm (greedy max-heap debt simplification) + property tests (random ledgers always settle to zero)
- [x] **Day 9 (20 Dec):** Settlements API — record a payment, balances update, tests
- [x] **Day 10 (21 Dec):** Frontend scaffold — Vite + React + TS + Tailwind, API client, login/signup pages
- [x] **Day 11 (21 Dec):** Frontend — groups list, create group, add members
- [x] **Day 12 (22 Dec):** Frontend — group page: expense list + Add Expense form (equal/exact/percent)
- [x] **Day 13 (22 Dec):** Frontend — balances view + Settle-Up plan + Record Settlement
- [x] **Day 14 (23 Dec):** Redis balance cache with invalidation, tests (fakeredis)

### Week 3 — "Tinker Twist" features
- [x] **Day 15 (23 Dec):** UPI deep link (`upi://pay?...`) for each settle-up transfer + QR code
- [x] **Day 16 (24 Dec):** AI bill scan — upload a canteen bill photo, Google Gemini (free tier, model with image input) extracts items/total, pre-fills the expense form. Key read from the `GEMINI_API_KEY` environment variable (never committed); the feature is hidden when the key is missing, and tests mock the API. Decision: item-wise. List every item with its price, let the user tick who shared each one, and save the result as an exact split; tax and other charges are shared in proportion, in whole paise. Splitting only the total stays available, and the user always reviews and can correct the scan before saving
- [x] **Day 17 (24 Dec):** CSV export of group ledger; activity feed. Decision: one CSV per group with every expense and settlement, plus a column for each member's share. No separate monthly summary
- [x] **Day 18 (25 Dec):** Mobile UI polish, empty states, error handling, loading states
- [x] **Day 19 (25 Dec):** Security pass — rate limiting on auth, input validation (including null characters in the login email), authorization tests

### Week 4 — Deploy, real users, demo
- [x] **Day 20 (26 Dec):** Deploy API to Render + DB on Supabase + Redis on Upstash. Live since 24 Dec: https://hostelsplit-api-nuoe.onrender.com (database works). Bill scan works on the live server (25 Dec, with a printed sample bill). Redis connected on 25 Dec, after two fixes (encryption, password)
- [x] **Day 21 (26 Dec):** Deploy frontend to Vercel; end-to-end smoke test on live URLs. Live since 24 Dec: https://hostel-split-one.vercel.app. Tested live with two accounts on 25 Dec: sign-up, group, equal split, balances, settle-up, recording a payment, CSV, and reading a bill. Second live test on 27 Dec by Claude in the browser, with three accounts: 24 random changes with every balance worked out separately, wrong input, permissions, 15 expenses at once, and two scanned bills, one saved with an uneven split
- [x] **Extra (27 Dec):** Leave group, delete group, and "Show older" for long lists of expenses. Found missing during the live test
- [x] **Day 22 (27 Dec):** Real hostel test with 3–4 friends; fix edge cases found. 4–5 friends of Vaibhav tried the live app on phones and laptops. He reports that they liked it and found no problems. Covered: equal and uneven splits, a scanned bill (a sample image, not a paper bill), recording payments, leaving and deleting a group
- [x] **Day 23 (28 Dec):** Fixes from real usage (none needed: Day 22 found no problems); performance check. Measured on a computer, not on the live site: with 1000 expenses the list was 721 kB, now it is sent compressed
- [x] **Day 24 (28 Dec):** README with architecture diagram, screenshots, live link. Keep its sections "Tried by students", "Strengths and next steps" and "AI use" as they are
- [x] **Day 25 (29 Dec):** Demo script + walkthrough doc final pass. The script is docs/DEMO_SCRIPT.md, and a test checks its amounts. The walkthrough has a study guide at the top. The real Gemini read docs/images/sample-bill.png correctly twice on 29 December
- [ ] **Day 26 (30 Dec):** Buffer / final fixes. 30 Dec: logging in works when the browser blocks storage, and a second tab notices when somebody else logs in or out
  - The final pull request (Expense Splitter #178) has been open since 30 Dec and is waiting for review, so from now on only real bugs
    are fixed. The live app was checked after the fixes of 30 Dec.
- [ ] **Day 27 (3 Jan):** Record 2-minute demo video; submit before the 4 Jan deadline
