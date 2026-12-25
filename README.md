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
Client UI  <-- REST API (JSON + JWT) -->  API & Business Logic Server  <-- SQL -->  Relational Database
```

### 1. Client Layer
- Manages user session state and authenticated navigation across dashboards and group pages.
- Renders mobile-friendly forms for logging/editing expenses with live split validation, per-member net balances, and the Settle-Up view.
- Communicates with the backend exclusively through REST endpoints using JSON payloads.

### 2. API & Business Logic Layer
- **Access Control:** Authenticates requests with stateless tokens and enforces group membership on all group, expense, and settlement routes.
- **Integer-Paise Arithmetic:** Converts rupee amounts into integer paise (`100 paise = ₹1`) on the server to prevent floating-point drift, distributing remainder paise deterministically on equal or percentage splits.
- **Balance & Settle-Up Engine:** Aggregates each member's net balance across expenses, splits, and recorded settlements, then runs a greedy min-cash-flow matching algorithm (pairing net debtors with net creditors) to minimize total transfers.

### 3. Data Layer (Database Schema)
Persists normalized relational data using parameterized SQL queries across six core tables:
- `users`: `id`, `name`, `email`, `password_hash`, `created_at`
- `groups`: `id`, `name`, `created_by`, `created_at`
- `group_members`: `group_id`, `user_id`, `joined_at`
- `expenses`: `id`, `group_id`, `paid_by`, `description`, `amount_paise`, `split_type` (`EQUAL` | `EXACT` | `PERCENTAGE`), `created_at`
- `splits`: `id`, `expense_id`, `user_id`, `amount_paise`, `percentage`
- `settlements`: `id`, `group_id`, `from_user_id`, `to_user_id`, `amount_paise`, `settled_at`

## Tech Stack
- **Frontend:** React (JavaScript, Vite), React Router, responsive mobile-first CSS
- **Backend:** Node.js, Express
- **Auth & Security:** JSON Web Tokens (JWT), `bcryptjs` password hashing
- **Database:** MySQL

## 4-Week Roadmap & Current Progress
- **[Done] Week 1 — Web & Database Basics:** Created `server/schema.sql` with all 6 MySQL tables, Express auth (`/api/auth/signup`, `/api/auth/login`, `/api/auth/me`) and group endpoints (`/api/groups`, `/api/groups/:id`, `/api/groups/:id/members`), and the React signup, login, dashboard, and group detail pages.
- **[Done] Week 2 — Expense Tracking (Core MVP):** Implemented integer-paise split calculation with unit tests (`server/utils/splitCalculator.js`), transactional expense CRUD endpoints (`/api/groups/:id/expenses`), and the React Add/Edit Expense form + history UI supporting Equal, Exact, and Percentage splits.
- **[Next] Week 3 — Settle-Up Plan & UI:** Implement net balance calculation and the minimum-transfer Settle-Up algorithm, add the "Record Settlement" action, and polish the responsive, mobile-friendly UI.
- **[Pending] Week 4 — Testing, Stretch & Demo:** Test edge cases (odd-paise splits, multi-payer expenses, edits/deletions) with 3–4 friends on real bills, deploy live, and record a 2-minute demo video. *(Optional stretch: UPI payment links or CSV export.)*

## Local Setup & Verification (Up to Week 2)
1. **Initialize MySQL database:**
   ```powershell
   mysql -u root -p < server/schema.sql
   ```
2. **Start Backend (`server/`):**
   ```powershell
   cd server
   Copy-Item .env.example .env   # set DB_PASSWORD and JWT_SECRET
   npm install
   npm test                      # runs splitCalculator unit tests
   npm run dev                   # starts API on http://localhost:5000
   ```
3. **Start Frontend (`client/`):**
   ```powershell
   cd client
   npm install
   npm run dev                   # starts React app on http://localhost:5173
   ```
