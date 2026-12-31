# Expense Splitter

A full-stack web application for splitting shared expenses in IIT-R hostel life—built for hostel rooms, mess tables, group trips, and club events.

## Problem
In hostel life, expenses are shared frequently across different group sizes and multiple payers. Tracking bills manually in group chats or spreadsheets leads to:
- **Unclear balances:** Difficulty knowing who paid what and who owes whom at any moment.
- **Rounding inaccuracies:** Floating-point rupee calculations (`₹100 / 3`) leave missing or extra paise.
- **Excessive transfers:** Settling every bill individually creates redundant back-and-forth payments (e.g., A pays B and B pays C instead of A paying C directly).

## Solution & Goal
Our goal is to build a clean, mobile-friendly web application that makes group expense management effortless and exact:
- **Group & Member Management:** Create dedicated groups for rooms, trips, or events and manage participants.
- **Flexible Expense Splitting:** Log expenses with **Equal**, **Exact**, or **Percentage** splits, plus full expense history with edit and delete support.
- **Live Balance Tracking:** Automatically compute each member's real-time net balance (`total paid - total share`).
- **Optimized Settle-Up Plan:** Simplify group debts into the minimum number of transfers required and record completed settlements.

## Overall Architecture
The application follows a 3-tier client–server architecture:

```text
Client UI (React + Vite)  <-- REST API (JSON + JWT) -->  Express API Server  <-- SQL -->  MySQL Database
```

### 1. Client Layer (`client/`)
- Manages JWT session state, protected routing (`/`, `/groups/:id`, `/login`, `/signup`), and persisted **Light / Dark mode** theme preferences.
- Renders mobile-friendly forms for logging/editing expenses with live split validation, group summary cards (`Total spent`, `Your balance`, `Pending transfers`), per-member balances, and the Settle-Up view.
- Communicates with the backend exclusively through REST endpoints using JSON payloads (`VITE_API_URL` or the Vite `/api` proxy in local dev).

### 2. API & Business Logic Layer (`server/`)
- **Access Control:** Authenticates requests with Bearer JWT tokens (`middleware/auth.js`) and enforces group membership (`utils/groupAccess.js`) across all group, expense, and settlement routes.
- **Integer-Paise Arithmetic:** Converts rupee amounts into integer paise (`100 paise = ₹1`) in `utils/splitCalculator.js` to prevent floating-point drift, distributing remainder paise deterministically on equal or percentage splits.
- **Balance & Settle-Up Engine:** Aggregates each member's net balance across expenses, splits, and recorded settlements in `utils/settleUp.js`, then runs a greedy min-cash-flow matching algorithm (pairing largest debtor with largest creditor) to minimize total transfers.

### 3. Data Layer (`server/schema.sql`)
Persists normalized relational data using parameterized SQL queries across six core tables:
- `users`: `id`, `name`, `email`, `password_hash`, `created_at`
- `groups`: `id`, `name`, `created_by`, `created_at`
- `group_members`: `group_id`, `user_id`, `joined_at`
- `expenses`: `id`, `group_id`, `paid_by`, `description`, `amount_paise`, `split_type` (`EQUAL` | `EXACT` | `PERCENTAGE`), `created_at`
- `splits`: `id`, `expense_id`, `user_id`, `amount_paise`, `percentage`
- `settlements`: `id`, `group_id`, `from_user_id`, `to_user_id`, `amount_paise`, `settled_at`

## Tech Stack
- **Frontend:** React (JavaScript, Vite), React Router, responsive mobile-first CSS with Light/Dark theming
- **Backend:** Node.js, Express
- **Auth & Security:** JSON Web Tokens (JWT), `bcryptjs` password hashing
- **Database:** MySQL (`mysql2/promise` connection pool)

## 4-Week Roadmap & Current Progress

### [Done] Week 1 — Web & Database Basics
- Designed `server/schema.sql` for the `expense_splitter` MySQL database (`users`, `groups`, `group_members`, `expenses`, `splits`, `settlements`).
- Built Express authentication (`/api/auth/signup`, `/api/auth/login`, `/api/auth/me`) using `bcryptjs` and JWT, plus protected group management endpoints (`/api/groups`, `/api/groups/:id`, `/api/groups/:id/members`).
- Built the React + Vite frontend with `LoginPage`, `SignupPage`, `DashboardPage`, and `GroupDetailPage`.

### [Done] Week 2 — Expense Tracking (Core MVP)
- Built `server/utils/splitCalculator.js` with integer-paise arithmetic and deterministic remainder distribution for **Equal**, **Exact**, and **Percentage** splits, covered by unit tests (`server/tests/splitCalculator.test.js`).
- Implemented transactional expense CRUD endpoints (`GET`, `POST`, `PUT`, `DELETE` under `/api/groups/:id/expenses`) in `server/controllers/expenseController.js`.
- Built `ExpenseForm.jsx` (with live split preview/validation and edit mode), `ExpenseList.jsx`, and `client/src/utils/currency.js`.

### [Done] Week 3 — Settle-Up Plan & UI
- Built `server/utils/settleUp.js` to calculate per-member net balances (`paid - owed + settlements_sent - settlements_received`) and run the greedy minimum-transfer Settle-Up algorithm, verified by `server/tests/settleUp.test.js`.
- Added settlement endpoints (`GET /api/groups/:id/settle-up`, `POST /api/groups/:id/settlements`, `DELETE /api/groups/:id/settlements/:settlementId`) in `server/controllers/settlementController.js` and updated `server/config/db.js` for MySQL 8 local public-key retrieval and production `DB_SSL`.
- Built `BalanceSummary.jsx`, `SettleUpCard.jsx` (one-click **Record Settlement**, custom payment form, and **Undo**), group summary stats in `GroupDetailPage.jsx`, mobile-responsive CSS, and a persisted **Light / Dark mode** toggle in `Navbar.jsx`.

### [Next] Week 4 — Testing, Stretch & Demo
- Test edge cases (odd-paise splits, multi-payer expenses, edits/deletions, partial settlements) with 3–4 friends on real bills.
- Deploy database, backend, and frontend live, add final project notes, and record a 2-minute demo video. *(Optional stretch: UPI payment links or CSV export.)*

## Implemented API Endpoints (Weeks 1–3)
| Area | Endpoints | Purpose |
|---|---|---|
| **Health** | `GET /api/health` | Checks API and MySQL connectivity |
| **Auth** | `POST /api/auth/signup`, `POST /api/auth/login`, `GET /api/auth/me` | Register, log in, and fetch current user |
| **Groups** | `GET /api/groups`, `POST /api/groups`, `GET /api/groups/:id`, `POST /api/groups/:id/members` | Create/list groups and add members |
| **Expenses** | `GET/POST /api/groups/:id/expenses`, `PUT/DELETE /api/groups/:id/expenses/:expenseId` | Log, view, edit, and delete split expenses |
| **Settle-Up** | `GET /api/groups/:id/settle-up`, `POST /api/groups/:id/settlements`, `DELETE /api/groups/:id/settlements/:settlementId` | View balances/plan, record & undo settlements |

## Local Setup & Verification (Up to Week 3)
1. **Initialize MySQL database:**
   ```powershell
   mysql -u root -p < server/schema.sql
   ```
2. **Start Backend (`server/`):**
   ```powershell
   cd server
   Copy-Item .env.example .env   # set DB_PASSWORD and JWT_SECRET
   npm install
   npm test                      # runs splitCalculator and settleUp unit tests
   npm run dev                   # starts API on http://localhost:5000
   ```
3. **Start Frontend (`client/`):**
   ```powershell
   cd client
   npm install
   npm run build                 # verifies production bundle in client/dist/
   npm run dev                   # starts React app on http://localhost:5173
   ```
