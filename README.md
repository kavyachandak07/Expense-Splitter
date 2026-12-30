# SplitUp (`Expense-Splitter`)

A mobile-first expense-sharing web app for Indian college students (hostel, mess, canteen, and trip groups). Create groups, invite friends by username (or invite code), split bills using **integer paise** (never floats), and get a minimized **Settle-Up** plan using a max-heap algorithm.

## Tech Stack
- **Backend:** Python 3.12, FastAPI, Uvicorn
- **Auth:** `PyJWT` (HS256 bearer tokens), `pwdlib[argon2]` (Argon2 password hashing)
- **Database:** SQLite (`sqlite3`, `splitup.db`) with foreign keys and automatic schema initialization
- **Frontend:** Plain HTML, CSS, and vanilla JavaScript in `static/` (mobile-first, 380px friendly)
- **Tests:** `pytest` + `httpx` (`TestClient` with an isolated temp SQLite database)

## Project Layout
- `app/main.py` — FastAPI app, `lifespan` startup, CORS, `/health`, `/register`, `/login`, `/me`, static mount
- `app/config.py` — Environment-based settings (`APP_ENV`, `JWT_SECRET_KEY` / `JWT_SECRET`, `ACCESS_TOKEN_EXPIRE_MINUTES`, `DB_PATH`, `CORS_ORIGINS`)
- `app/db.py` — Context-managed SQLite helper (`get_conn()`), `init_db()`, migrations, and indexes
- `app/auth.py` — Password hashing and JWT token helpers
- `app/groups.py` — Create/list/join groups and list members
- `app/invites.py` — Leader-only username invites, incoming list, accept/decline
- `app/expenses.py` — Equal (remainder to first members via `divmod`) and custom splits in integer paise
- `app/payments.py` — Record/list payments, net balances `(paid - owed) + (settled_out - settled_in)`, and `GET /groups/{id}/settle-up` (max-heap)
- `static/` — `index.html`, `home.html`, `group.html`, `app.js`, `style.css`
- `tests/` — Automated pytest suite (uses an isolated temp DB via `tests/conftest.py`)
- `scripts/cleanup_smoke.py` — Optional dry-run/apply script to remove local smoke-test rows

## Local Setup (Windows PowerShell)
```powershell
python -m venv venv
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
Copy-Item .env.example .env
```

Generate a strong 32+ byte JWT secret and set it in your environment (or deployment secrets):
```powershell
$env:JWT_SECRET_KEY = python -c "import secrets; print(secrets.token_urlsafe(32))"
```

> **Note:** `app/config.py` reads process environment variables directly (it does not require `python-dotenv`). In production (`APP_ENV=production`), startup fails fast if `JWT_SECRET_KEY` is missing or shorter than 32 bytes.

## Run the App
```powershell
.\venv\Scripts\python.exe -m uvicorn app.main:app --reload
```
- Web UI: `http://127.0.0.1:8000`
- API docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`

## Run Tests
```powershell
.\venv\Scripts\python.exe -m pytest -v
```
Tests automatically run against a temporary SQLite database (configured in `tests/conftest.py`), so your local `splitup.db` is never modified or wiped.

> **Known upstream warning:** Starlette 1.10+ logs a `StarletteDeprecationWarning` when `TestClient` is used with `httpx` instead of `httpx2`. All tests pass cleanly regardless.

## Clean Up Smoke-Test Rows (Optional)
Preview first (dry run — makes no changes):
```powershell
.\venv\Scripts\python.exe scripts\cleanup_smoke.py
```
Delete the matched smoke-test rows (`smoke_user`, `smoke_user_2`, group `46`):
```powershell
.\venv\Scripts\python.exe scripts\cleanup_smoke.py --apply
```

## Key Environment Variables
See `.env.example`:
- `APP_ENV` (`development` or `production`)
- `JWT_SECRET_KEY` (required >=32 bytes in production; `JWT_SECRET` is also accepted as an alias)
- `ACCESS_TOKEN_EXPIRE_MINUTES` (default `1440` = 24 hours)
- `DB_PATH` (default `splitup.db`; `SPLITUP_DB_PATH` overrides it for tests)
- `CORS_ORIGINS` (comma-separated origins, default `http://127.0.0.1:8000,http://localhost:8000` in dev)
