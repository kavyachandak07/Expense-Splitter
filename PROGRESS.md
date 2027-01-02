# Project Progress — Expense Splitter (IITR Hostel Edition)

- **Current Date:** 2027-01-02
- **Deadline:** 10 January 2027 (8 calendar days remaining; 6 full working days from 3 Jan before 9–10 Jan buffer)
- **Current Week:** Week 2 complete (PRs `#140`, `#159`, `#168`, `#189` merged; Task 5 React UI ready to commit) — moving directly into Week 3 (Settle-Up & Polish)
- **Current Branch:** `week2-expenses-and-splits` (PRs target `upstream/jaydeeppatel-ai`, NEVER `main`)
- **Last Commit:** `e145fa4` (2026-12-31) — `add group balances endpoint` *(PR #189 merged on 2027-01-01; Week 2 React UI changes ready to commit)*

## Done
- [x] Forked `kavyachandak07/Expense-Splitter` and cloned locally
- [x] Merged initial README-only plan PR (#33) into `jaydeeppatel-ai`
- [x] Synced local `jaydeeppatel-ai` branch and branched `week1-db-and-auth`
- [x] Week 1, Step 1: Client–server–DB architecture, HTTP/REST basics, Git workflow
- [x] Week 1, Step 2: Learned relational DB/constraints, passed concept check & explain-back
- [x] Wrote `backend/schema.sql` (5 tables: `users`, `groups`, `group_members`, `expenses`, `splits` + 2 FK indexes)
- [x] Ran `backend/schema.sql` in Supabase SQL Editor and verified all 5 tables exist via FastAPI
- [x] Updated `.gitignore` with Python and local-DB ignore rules (`.venv/`, `__pycache__/`, etc.)
- [x] Initialized `backend/` with `uv` (Python 3.14.10) + installed FastAPI, `pwdlib[argon2]`, `PyJWT`, `psycopg[binary]`, `python-dotenv`; added `backend/.env.example` and local `backend/.env`
- [x] Week 1, Step 3 (3A–3D): Passed 5-question check, built and live-verified `backend/db.py`, `backend/security.py`, `backend/schemas.py`, and arranged `backend/main.py` (`GET /health`, `GET /health/db`, `POST /auth/signup`, `POST /auth/login`, `GET /auth/me`, `POST /groups`, `GET /groups`) + completed explain-backs
- [x] Week 1, Step 4 (4A–4B): Passed React/`fetch`/CORS check, installed Node.js LTS (`24.22.3`) + `npm` (`12.2.3`), scaffolded Vite + React (`19.3.1`) frontend, added `CORSMiddleware` to `backend/main.py` (`http://localhost:5173`), built & trimmed `frontend/src/api.js`, and built `App.jsx`, `AuthForm.jsx`, `GroupsView.jsx`, `App.css`, `index.css`
- [x] Merged PR #90 (`backend/schema.sql`) and PR #110 (FastAPI backend) into `upstream/jaydeeppatel-ai`
- [x] Completed Step 4 code review cleanup (`isValidToken`, `clearSession`, `aria-pressed` toggle, form length hints, removed unused `loading` prop), `oxlint` (0 warnings/errors), live E2E smoke test (+ Supabase cleanup), DevTools invalid-JWT `401` test, and committed/pushed `75e7c02`
- [x] Updated `README.md` (`Setup & Run` + checked off Week 1)
- [x] Merged PR `#124` (Week 1 React UI & docs) into `upstream/jaydeeppatel-ai`; synced local `jaydeeppatel-ai` and branched `week2-expenses-and-splits`
- [x] Week 2, Task 1: Added `backend/splitting.py` (`split_equal`, `split_exact`, `split_percentage` with integer paise & basis points), installed `pytest` dev dependency (+ `pythonpath = ["."]` in `backend/pyproject.toml`), added `backend/tests/test_splitting.py` (44 passed), and merged PR `#140` into `upstream/jaydeeppatel-ai`
- [x] Week 2, Task 2: Added `require_group_member` helper, `GroupMemberAddRequest`/`GroupMemberResponse` schemas (+ tightened spacing/newline nits in `backend/schemas.py`), `GET /groups/{group_id}/members` and `POST /groups/{group_id}/members` in `backend/main.py`, and mocked route tests in `backend/tests/test_group_members.py`; merged via PR `#159`
- [x] Week 2, Task 3: Added `ExpenseSplitInput`, `ExpenseWriteRequest`, `ExpenseSplitResponse`, `ExpenseResponse` schemas in `backend/schemas.py`, `compute_splits`/`require_members_in_group`/`insert_splits` helpers, `POST`/`GET`/`PUT`/`DELETE /groups/{group_id}/expenses` with atomic SQL transactions + `PUT`/`DELETE` CORS in `backend/main.py`, and mocked route tests in `backend/tests/test_expenses.py`; merged via PR `#168`
- [x] Week 2, Task 4: Added `MemberBalanceResponse` schema in `backend/schemas.py`, `GET /groups/{group_id}/balances` (CTE-based paid/owed aggregation + zero-sum log guard) in `backend/main.py`, and mocked route tests in `backend/tests/test_balances.py`; merged via PR `#189`
- [x] Week 2, Task 5: Built Week 2 React UI (`frontend/src/money.js`, `ExpenseForm.jsx`, `GroupDetailView.jsx`, updated `api.js`, `GroupsView.jsx`, `App.jsx`, `App.css`) for group members, Add/Edit/Delete expenses (`equal`/`exact`/`percentage`), expense history, and live balances; checked off Week 2 in `README.md`

## Next
- [ ] Commit, push & open PR for Week 2 Task 5 (React Group Detail, Expenses & Balances UI)
- [ ] Live E2E browser smoke test across signup → group → add member → add/edit/delete expenses → balances (and diagnose slow Supabase latency ~15–25s per request + add `psycopg_pool`)
- [ ] Week 3: Settle-Up algorithm + `pytest` tests, Record Settlement endpoint/UI, responsive mobile polish
- [ ] Week 4: Real hostel expense testing, optional CSV export / UPI links if time allows, deploy (Vercel + Render + Supabase) & 2-min demo video before 9–10 Jan buffer

## Blockers / Pending Setup
- Slow Supabase latency (~15–25s per request) logged in `NOTES.md` for diagnosis alongside live E2E testing
- Untracked local helper files in repo root (`expense_splitter_snapshot.txt`, `make_snapshot.py`) — avoid staging them with feature commits
- *(Security hygiene)* Rotate Supabase DB password when convenient (initial unencoded `@` caused a partial password to show up in a local connection error message)
