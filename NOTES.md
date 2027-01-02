# Project Notes — Expense Splitter (IITR Hostel Edition)

## Tools Used

- **Version Control:** Git (`2.56.1`), GitHub CLI (`gh 2.106.1`)
- **Database:** PostgreSQL via Supabase (`backend/schema.sql`)
- **Backend:** Python (`3.14.10`), `uv` (`0.13.13`), FastAPI (`0.168.3`), Pydantic (`2.14.4`), `pwdlib[argon2]` (`0.4.2`), `PyJWT` (`2.15.1`), `psycopg[binary]` (`3.3.10`), `python-dotenv` (`1.2.4`), `pytest` (`9.2.0`, dev)
- **Frontend:** React (`19.3.1`, JavaScript), Vite (`8.4.5`), `oxlint` (`1.98.0`), Node.js LTS (`24.22.3`), `npm` (`12.2.3`)

## What Broke & How I Fixed It

- **2026-12-20 (`GET /health/db` failed with `500`):** My Supabase database password had a `@` symbol inside `DATABASE_URL`. In a database link (`postgresql://user:password@host:port/db`), `@` separates the password from the server address, so Psycopg read part of the password as the hostname and failed to connect. **Fix:** URL-encoded special characters in the password inside `backend/.env` (`@` → `%40`), and `/health/db` returned `200`. *(Also added `JWT_EXPIRE_MINUTES=60` to `backend/.env`.)*
- **2026-12-20 (`POST /auth/signup` wiring bugs):** Had three mismatches while connecting files: `main.py` imported `schemas` while the file was named `schema.py`, called `get_connection()` instead of `get_conn()`, and `psycopg.connect(...)` returned tuples instead of dicts so Pydantic couldn't match field names. **Fix:** Renamed to `backend/schemas.py`, called `get_conn()`, added `row_factory=dict_row` in `db.py`, loaded `.env` relative to `db.py` using `Path(__file__).with_name(".env")`, and added `logger.exception(...)` in `health_db`.
- **2026-12-21 (Open flag — slow Supabase latency, ~15–25s per request):** During Week 1 Step 4B browser testing, `POST /auth/signup`, `POST /auth/login`, `GET /auth/me`, and `GET /groups` each took ~15–25s to complete against Supabase. Even without `psycopg_pool`, that is unusually slow—likely an IPv6 fallback timeout, distant Supabase region, or direct-vs-pooler `DATABASE_URL`. **Next step:** Diagnose early in Week 2/3 alongside adding `psycopg_pool`.

## What I Learned

- **2026-12-12 (Web Architecture):** Learned that React code runs in the browser, so anyone can inspect it or modify requests. That's why database credentials and important validations should stay on the backend (FastAPI) instead of the frontend.

- **2026-12-12 (Git Workflow):** Understood the difference between `origin` (my fork) and `upstream` (the original repository). Also learned how to open the initial PR against `main` and target my personal branch (`jaydeeppatel-ai`) for all future PRs.

- **2026-12-17 (PostgreSQL & Schema Design):**
  - Used a separate `group_members` table to handle the many-to-many relationship between users and groups. Added `UNIQUE (group_id, user_id)` to make sure the same user can't join a group more than once.
  - Decided to store money as `BIGINT` in paise instead of using `FLOAT`, since floating-point values can cause rounding issues and `INTEGER` has a smaller storage range. Also used `TIMESTAMPTZ` for timestamps so they are handled with time zone information and stored in UTC.
  - Used `ON DELETE CASCADE` for dependent records like `splits`, `group_members`, and `expenses` when a group is deleted. Avoided cascading deletes on user foreign keys to prevent accidentally deleting financial history.
  - Learned that PostgreSQL automatically creates indexes for primary keys and unique constraints, but not for every foreign key. So I added indexes on `group_members.user_id` and `expenses.group_id` to make lookups more efficient.
  - Understood that SQL `CHECK` constraints can only validate the current row, not data across multiple rows. So checking whether the sum of all splits equals the original expense amount needs to be handled in FastAPI inside a database transaction.

- **2026-12-20 (FastAPI, Auth & Groups):**
  - Used separate Pydantic request and response models (`SignupRequest` vs `UserResponse`) so passwords and hashes are never returned. Used `mode="before"` to strip/lowercase emails and trim group names before validation, and rejected whitespace-only passwords.
  - Hashed passwords with Argon2 (`pwdlib`) instead of storing plaintext or using two-way encryption, and verified with `verify()` (reads the stored salt and compares in constant time).
  - Learned that JWT payloads are Base64URL-encoded (readable by anyone), not encrypted, so only `sub`, `iat`, and `exp` belong in them. Always pin `algorithms=["HS256"]` and `options={"require": ["sub", "iat", "exp"]}` when decoding.
  - Returned the same generic `401` (`"Invalid email or password"`) for both unknown emails and wrong passwords to prevent user enumeration, used `HTTPBearer(auto_error=False)` for consistent `401` responses, and still queried `users` in `get_current_user` in case an account was deleted after token issue.
  - Used Psycopg 3 `%s` parameterized queries with tuples (like `(email,)`) to stop SQL injection, caught `UniqueViolation` instead of `SELECT`-before-`INSERT` to avoid race conditions (`409`), and used `RETURNING` to avoid extra queries.
  - Wrapped `INSERT INTO groups` and `INSERT INTO group_members` in one `with get_conn() as conn:` transaction so they succeed or roll back together. Always took `created_by` from `current_user["id"]` (never the request body), and used `JOIN group_members` in `GET /groups` so every member—not just the creator—sees their groups.

- **2026-12-21 (React, `fetch`, CORS & Session Handling):**
  - Tied form inputs to `useState` and called `e.preventDefault()` on submit to prevent full-page reloads; used `key={group.id}` (not array index) when rendering lists so state stays attached to the right item.
  - Guarded `useEffect` async fetches with `[]`/explicit deps and a `cancelled` cleanup flag so `StrictMode` double-mounts or logging out mid-request can't overwrite newer state with stale responses (noting `cancelled` ignores settled responses rather than aborting the HTTP request like `AbortController`).
  - Checked `res.ok` in `apiFetch` because `fetch()` doesn't reject on `4xx`/`5xx`, attached `error.status` so the UI clears tokens on `401` while keeping the session on `500`/network errors, and formatted both string `detail` (`401`/`409`) and array `detail` (`422` validation errors) cleanly.
  - Configured FastAPI `CORSMiddleware` explicitly for `http://localhost:5173` (with `allow_credentials=False` since we use `Bearer` headers) so browser `OPTIONS` preflight requests succeed.
  - Kept frontend validation (`!trimmedName`, `minLength`, `maxLength`) strictly for UX and avoiding wasted DB round-trips—FastAPI remains the security boundary.

- **2026-12-26 (Week 2 — Integer-Paise Splitting, Group Authorization & `pytest`):**
  - Used `divmod(amount_paise, n)` sorted by `user_id` for deterministic equal splits, and integer basis points (`100% = 10_000`) with the largest-remainder rule (`key=lambda uid: (-remainders[uid], uid)`) for percentage splits so sums always match `amount_paise` with zero floats.
  - Allowed `amount_paise >= 0` on individual splits (valid for `0`-paise/0% participants and tiny equal splits like `2` paise across `3` people) while keeping `> 0` on total expenses; explicitly rejected Python `bool` values since `isinstance(True, int)` is `True`.
  - Separated **authentication** (`get_current_user` via JWT) from **authorization** (`require_group_member` via `group_members`). Returned `404` instead of `403` for non-members so outsiders cannot probe which group IDs exist, and checked membership *before* querying `users` by email so outsiders cannot probe registered accounts.
  - Used `UNIQUE (group_id, user_id)` + `except psycopg.errors.UniqueViolation` (`409`) for race-safe member inserts, explicit `SELECT` columns + `GroupMemberResponse` so `password_hash` can never leak, and `TestClient` with `app.dependency_overrides` + a fake `get_conn` so endpoint tests run locally in milliseconds without waiting on Supabase.

- **2026-12-28 (Week 2 — Expenses CRUD, Atomic Transactions & CORS):**
  - Modeled `exact` and `percentage` splits as `list[ExpenseSplitInput]` (`{user_id, value}`) instead of a JSON object `{ "2": 500 }` so keys stay strictly typed ints and duplicate `user_id`s are rejected instead of silently overwritten. Used Pydantic `StrictInt` so floats (`100.5`) and booleans (`True`) fail with `422`.
  - Validated splits via `splitting.py` *before* opening a DB connection, wrapped expense + `splits` writes (`POST` insert and `PUT` update/delete/re-insert) in one `with get_conn() as conn:` transaction using `executemany` so any failure rolls back both tables cleanly, and relied on `ON DELETE CASCADE` on `splits.expense_id` for `DELETE`.
  - Scoped `PUT` and `DELETE` with `WHERE id = %s AND group_id = %s` (`404` for wrong-group expense IDs), checked `paid_by` and all split participants with `user_id = ANY(%s)` (`400` if anyone is outside the group), avoided N+1 queries in `GET` by fetching all expenses and splits in 2 queries and grouping in Python, and enabled `PUT`/`DELETE` in `CORSMiddleware`.

- **2026-12-31 (Week 2 — Group Balances & SQL CTEs):**
  - Aggregated `paid` (`expenses`) and `owed` (`splits` joined with `expenses`) in two separate CTEs before `LEFT JOIN`ing onto `group_members` + `users` — joining `expenses` and `splits` directly in one `SELECT` causes row fan-out that multiplies `SUM(expenses.amount_paise)` by the number of splits.
  - Cast `SUM(...)::BIGINT` so PostgreSQL returns integer paise instead of `NUMERIC`/`Decimal`, used `COALESCE(..., 0)` so members with no expenses appear with `0 / 0 / 0`, ordered by `net_balance_paise DESC, u.id ASC`, and logged an error if the zero-sum invariant (`sum(net_balance_paise) == 0`) is ever violated.

- **2027-01-02 (Week 2 — React Group Detail, Expenses & Safe Money Parsing):**
  - Parsed rupee (`₹`) and percentage (`%`) text inputs into integer paise/basis points via regex + string splitting in `frontend/src/money.js` instead of `Math.round(parseFloat(x) * 100)` to avoid floating-point rounding bugs.
  - Used a React `key` prop (`edit-${id}` / `new-${nonce}`) on `<ExpenseForm />` so switching between Add and Edit cleanly initializes state without `useEffect` + `setState` syncing bugs.
  - Since PostgreSQL stores computed `splits.amount_paise` (not original percentage bps), editing a `percentage` expense pre-fills its saved rupee shares under `Exact` with a clear hint rather than guessing percentages.
  - Loaded `members`, `expenses`, and `balances` in parallel with `Promise.all` and a `cancelled` cleanup guard, refreshed data from FastAPI after mutations so server-computed splits and balances remain the source of truth, and wrapped `handleLogout`/`handleUnauthorized` in `useCallback` so `GroupDetailView`'s effect deps stay stable.

- **2027-01-02 (Week 3 — Settle-Up Greedy Algorithm):**
  - Modeled debtors (`< 0`) and creditors (`> 0`) with two Python `heapq` min-heaps storing `(-magnitude, user_id)` so the largest debtor always matches the largest creditor in `O(n log n)` time, with ties broken deterministically by smaller `user_id`.
  - Validated strict integer `user_id`s/balances (rejecting `bool`) and the zero-sum invariant (`sum == 0`) up front. Each step settles at least one person completely, guaranteeing at most `k - 1` transfers for `k` non-zero members. (Note: greedy is fast and practical for hostel groups, though finding the absolute global minimum for arbitrary subset-zero cases is NP-hard.)
