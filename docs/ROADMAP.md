# HostelSplit — Build Roadmap

Target: Tinkering Lab Winter Projects 2026 submission (deadline **10 Jan 2027**).
One working increment per day. Each day ends with passing tests and a push to `main`.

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
- [ ] **Day 5 (18 Dec):** Expenses API — add / list / edit / delete expense using the split engine, tests
- [ ] **Day 6 (19 Dec):** Balances — per-group net balance per member, "who owes whom" endpoint, tests
- [ ] **Day 7 (20 Dec):** Alembic migrations + PostgreSQL config; seed script with demo hostel data

### Week 2 — Settle-up + Frontend
- [ ] **Day 8 (21 Dec):** Settle-up algorithm (greedy max-heap debt simplification) + property tests (random ledgers always settle to zero)
- [ ] **Day 9 (22 Dec):** Settlements API — record a payment, balances update, tests
- [ ] **Day 10 (23 Dec):** Frontend scaffold — Vite + React + TS + Tailwind, API client, login/signup pages
- [ ] **Day 11 (24 Dec):** Frontend — groups list, create group, add members
- [ ] **Day 12 (25 Dec):** Frontend — group page: expense list + Add Expense form (equal/exact/percent)
- [ ] **Day 13 (26 Dec):** Frontend — balances view + Settle-Up plan + Record Settlement
- [ ] **Day 14 (27 Dec):** Redis balance cache with invalidation, tests (fakeredis)

### Week 3 — "Tinker Twist" features
- [ ] **Day 15 (28 Dec):** UPI deep link (`upi://pay?...`) for each settle-up transfer + QR code
- [ ] **Day 16 (29 Dec):** AI bill scan — upload a canteen bill photo, LLM extracts items/total, pre-fills the expense form
- [ ] **Day 17 (30 Dec):** CSV export of group ledger; activity feed
- [ ] **Day 18 (31 Dec):** Mobile UI polish, empty states, error handling, loading states
- [ ] **Day 19 (1 Jan):** Security pass — rate limiting on auth, input validation (including null characters in the login email), authorization tests

### Week 4 — Deploy, real users, demo
- [ ] **Day 20 (2 Jan):** Deploy API to Render + DB on Supabase + Redis on Upstash
- [ ] **Day 21 (3 Jan):** Deploy frontend to Vercel; end-to-end smoke test on live URLs
- [ ] **Day 22 (4 Jan):** Real hostel test with 3–4 friends; fix edge cases found
- [ ] **Day 23 (5 Jan):** Fixes from real usage; performance check
- [ ] **Day 24 (6 Jan):** README with architecture diagram, screenshots, live link
- [ ] **Day 25 (7 Jan):** Demo script + walkthrough doc final pass
- [ ] **Day 26 (8 Jan):** Buffer / final fixes
- [ ] **Day 27 (9 Jan):** Record 2-minute demo video; submit
