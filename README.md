# IIT-R Hostel Expense Splitter

**Tagline:** Split the bill, not the friendship.

**Status:** Week 2 complete (Auth, Groups, Expense Tracking & Live Balances).

A fast, mobile-first Splitwise web app built for IIT Roorkee hostel life—tracking shared bills across Bhawan rooms, mess/canteen tables, weekend trips, and club events.

---

## Implemented Features

### Week 1 — Accounts & Groups
- **JWT Auth & Profile:** Signup, login, session persistence (`GET /auth/me`), and `PATCH /auth/me` to update display name or UPI ID.
- **UPI ID Validation:** Shared client and Pydantic regex validation (`name@bankhandle`).
- **Groups & Categories:** Create groups (`Room`, `Mess / Canteen`, `Trip`, `Club`, `Other`), filter on the dashboard, copy 6-character invite codes or `/join/:code` links with `sessionStorage` auto-fill, reset codes (creator-only), and leave groups.

### Week 2 — Expense Tracking & Live Balances
- **Equal, Exact & Percentage Splits:** Pure integer-paise split calculator (`Decimal` + Largest Remainder Method for percentages, deterministic `+1` paisa remainder allocation for equal splits).
- **Expense CRUD & Live Preview:** Add, edit, expand, and delete group expenses with real-time split previews and atomic database updates.
- **Live Net Balances:** SQL `GROUP BY` aggregations powering `GET /groups/{group_id}/balances`, dashboard summary cards (`GET /balances/summary`), and per-group balance badges.
- **Leave-Group Balance Guard:** Blocks leaving a group when your net balance is non-zero while preserving historical records if a settled member leaves.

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

*Note:* If you already had an older `backend/splitwise.db` from Week 1 before the Week 2 `expenses` columns were added, delete `backend/splitwise.db` first and then run `.\.venv\Scripts\python.exe seed.py`.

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

Running `seed.py` creates 4 sample accounts (all using password `DemoPass123`) and 3 seeded groups (`Wing 2 Mess`, `Room 214 Essentials`, `Rishikesh Weekend Trip`) with 7 sample expenses across all three split types:

| Name | Email | Password | UPI ID |
| :--- | :--- | :--- | :--- |
| Aarav Sharma | `aarav@iitr.ac.in` | `DemoPass123` | `aarav@oksbi` |
| Ananya Verma | `ananya@iitr.ac.in` | `DemoPass123` | `ananya@okicici` |
| Rohan Gupta | `rohan@iitr.ac.in` | `DemoPass123` | `rohan@ybl` |
| Meera Nair | `meera@iitr.ac.in` | `DemoPass123` | *(none — demonstrates "No UPI yet")* |

---

## Roadmap

- **Coming in Week 3:** minimum-transfer settle-up plan, recorded settlements, and `upi://pay` deep links.
- **Week 4:** real hostel testing, edge-case fixes, CSV export, and cloud deployment.
