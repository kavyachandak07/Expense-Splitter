# IIT-R Hostel Expense Splitter

**Tagline:** Split the bill, not the friendship.

**Status:** Week 1 complete (Auth, Groups, Invite Links & Schema). Expenses and settlements are coming in Week 2 and Week 3.

A fast, mobile-first Splitwise web app built for IIT Roorkee hostel life—tracking shared bills across Bhawan rooms, mess/canteen tables, weekend trips, and club events.

---

## What Works in Week 1

- **JWT Auth & Profile:** Signup, login, session persistence (`GET /auth/me`), and `PATCH /auth/me` to update display name or UPI ID.
- **UPI ID Validation:** Shared client and Pydantic regex validation (`name@bankhandle`) with clear inline error feedback.
- **Groups & Categories:** Create groups under `Room`, `Mess / Canteen`, `Trip`, `Club`, or `Other`, and filter them on the dashboard.
- **Invite Codes & Shareable Links:** Collision-checked 6-character codes (excluding ambiguous `0/O/1/I/L`), one-click **Copy link** (`/join/:code`) with `sessionStorage` auto-fill, creator-only **Reset code**, and **Leave group** rules.
- **Relational Schema & SQLite FK Enforcement:** `users`, `groups`, `group_members`, `expenses`, and `expense_splits` in SQLAlchemy 2.0 with integer paise columns, `CHECK` constraints, and `PRAGMA foreign_keys=ON` for cascade deletes.

---

## Tech Stack

- **Frontend:** React, Vite, Tailwind CSS, React Router, Lucide icons
- **Backend:** Python, FastAPI, SQLAlchemy 2.0, Pydantic v2, `bcrypt`, `PyJWT`
- **Database:** SQLite locally (`backend/splitwise.db`), structured to swap to PostgreSQL / Supabase in Week 4

---

## Local Setup & Run Commands

### 1. Backend (`http://127.0.0.1:8000`)

Open a PowerShell terminal in `backend/`:

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\pip.exe install -r requirements.txt
Copy-Item .env.example .env -ErrorAction SilentlyContinue
.\.venv\Scripts\python.exe seed.py
.\.venv\Scripts\python.exe -m uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```

Run backend tests:

```powershell
.\.venv\Scripts\python.exe -m pytest -v
```

API docs are available at `http://127.0.0.1:8000/docs`.

### 2. Frontend (`http://localhost:5173`)

Open a second PowerShell terminal in `frontend/`:

```powershell
cd frontend
Copy-Item .env.example .env -ErrorAction SilentlyContinue
npm install
npm run dev
```

*Note for Windows PowerShell:* If `npm` fails because `npm.ps1` is blocked by execution policy, use `npm.cmd install` and `npm.cmd run dev` instead.

---

## Demo Credentials (`seed.py`)

Running `seed.py` creates 4 sample accounts (all using password `DemoPass123`) and 3 sample groups (`Wing 2 Mess`, `Room 214 Essentials`, `Rishikesh Weekend Trip`):

| Name | Email | Password | UPI ID |
| :--- | :--- | :--- | :--- |
| Aarav Sharma | `aarav@iitr.ac.in` | `DemoPass123` | `aarav@oksbi` |
| Ananya Verma | `ananya@iitr.ac.in` | `DemoPass123` | `ananya@okicici` |
| Rohan Gupta | `rohan@iitr.ac.in` | `DemoPass123` | `rohan@ybl` |
| Meera Nair | `meera@iitr.ac.in` | `DemoPass123` | *(none — demonstrates "No UPI yet")* |

---

## Coming in Week 2

- Logging expenses with **Equal**, **Exact**, and **Percentage** splits stored in integer paise, plus expense history (edit/delete) and live per-member net balance calculations.
