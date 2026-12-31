# Expense Splitter

A full-stack expense-sharing web application built for IIT Roorkee hostel life—roommates, mess tables, group trips, and college outings. Create groups, log shared expenses with equal, exact-amount, or percentage splits (including multiple payers), track live balances, and settle up using a greedy debt-simplification plan.

**Live App:** [https://expense-splitter-eight-livid.vercel.app/](https://expense-splitter-eight-livid.vercel.app/)  
*(Hosted on Render's free tier for the backend, so the first request after 15 minutes of inactivity may take ~1 minute to wake up.)*

## Features

- **Authentication & Security**: User registration and login with `bcryptjs` password hashing, 24-hour JWTs, protected routes, and automatic logout/redirect on `401` responses.
- **Group Management**: Create groups, view group details, and add/remove members (restricted to group creators).
- **Expense Management**: Add, edit, and delete group expenses with:
  - **Equal**, **Exact amount**, and **Percentage** splits (largest-remainder allocation for percentage splits).
  - **Multiple payers** per expense.
  - All monetary amounts stored as **integer paise** (`₹100.50 = 10050`) to eliminate floating-point rounding drift.
- **Balances & Settle-Up**: Live per-member breakdown (total paid, total owed, color-coded net balance), greedy debt-simplification settlement plan, and **Mark as Paid** recording backed by database transactions and row locking.
- **Responsive UI**: Polished indigo/slate interface with custom split-type dropdown, split-type pill badges, compact action buttons, smooth scrolling to the edit form, and mobile/tablet/desktop support.

## Tech Stack

| Layer | Technology |
|---|---|
| Frontend | React 19, JavaScript, Vite, React Router 7, Axios, plain CSS |
| Backend | Node.js, Express 5.3 (CommonJS), `mysql2`, JWT, `bcryptjs`, CORS |
| Database | MySQL (`expense_splitter`, 7 relational tables) |
| Testing | Node.js built-in test runner (`node --test`), Supertest |
| Deployment | Vercel (frontend) · Render (backend) · TiDB Cloud Starter (MySQL-compatible DB) |

## Project Structure

```text
Expense-Splitter/
├── database/
│   └── schema.sql          # MySQL schema (7 tables)
├── frontend/
│   ├── public/favicon.svg
│   ├── index.html
│   ├── vercel.json         # SPA rewrite rules for React Router
│   └── src/
│       ├── components/     # ProtectedRoute
│       ├── context/        # AuthContext, useAuth
│       ├── pages/          # Login, Register, Dashboard, GroupDetails
│       ├── services/       # api.js, groupService, expenseService, balanceSettlementService
│       └── index.css       # Design tokens & consolidated responsive styles
└── server/
    ├── config/db.js        # mysql2 connection pool with optional TLS (DB_SSL)
    ├── controllers/        # auth, group, expense, balance, settlement
    ├── middleware/         # authMiddleware, groupMemberMiddleware
    ├── routes/             # health, auth, group, expense, balance, settlement
    ├── tests/              # 39 integration tests (auth, groups, expenses, balances, health)
    └── server.js
```

## Database Schema

All monetary columns use `BIGINT` to store values in integer paise:

- `users` — accounts (`id`, `name`, `email`, `password`, `created_at`)
- `expense_groups` — groups created by users (`id`, `name`, `created_by`, `created_at`)
- `group_members` — group membership join table (`group_id`, `user_id`, `joined_at`)
- `expenses` — group expenses (`group_id`, `description`, `total_amount`, `split_type`, `created_at`)
- `expense_payers` — payer contributions per expense (`expense_id`, `user_id`, `amount_paid`)
- `expense_splits` — owed shares per expense (`expense_id`, `user_id`, `amount_owed`, `percentage`)
- `settlements` — recorded repayments (`group_id`, `paid_by`, `paid_to`, `amount`, `created_at`)

## API Overview

Base URL (local): `http://localhost:5000/api`  
All routes except `/health`, `/auth/register`, and `/auth/login` require `Authorization: Bearer <token>`.

| Group | Method | Endpoint | Description |
|---|---|---|---|
| Health | GET | `/health` | API and database health check |
| Auth | POST | `/auth/register` | Register a new user |
| Auth | POST | `/auth/login` | Authenticate and receive JWT |
| Groups | POST | `/groups` | Create a group |
| Groups | GET | `/groups` | List authenticated user's groups |
| Groups | GET | `/groups/:groupId` | Get group details and members |
| Groups | POST | `/groups/:groupId/members` | Add member by email (creator only) |
| Groups | DELETE | `/groups/:groupId/members/:userId` | Remove member (creator only) |
| Expenses | POST | `/groups/:groupId/expenses` | Create an expense |
| Expenses | GET | `/groups/:groupId/expenses` | List all group expenses |
| Expenses | GET | `/groups/:groupId/expenses/:expenseId` | Get a single expense |
| Expenses | PUT | `/groups/:groupId/expenses/:expenseId` | Update an expense |
| Expenses | DELETE | `/groups/:groupId/expenses/:expenseId` | Delete an expense |
| Balances | GET | `/groups/:groupId/balances` | Retrieve per-member balances |
| Settlement | GET | `/groups/:groupId/settlement-plan` | Generate simplified settlement plan |
| Settlement | POST | `/groups/:groupId/settlements` | Record a completed settlement |

*Note:* The greedy settlement algorithm simplifies debts by matching largest debtors and creditors. It substantially reduces the number of payments needed in practice, though it does not guarantee the globally minimum count for every possible balance configuration.

## Local Setup

### Prerequisites

- Node.js and npm
- MySQL Server
- Git

### 1. Clone the repository

```bash
git clone https://github.com/manthank06/Expense-Splitter.git
cd Expense-Splitter
```

### 2. Set up the database

Create a MySQL database named `expense_splitter` and run `database/schema.sql`.

### 3. Configure and start the backend

```bash
cd server
npm install
```

Create `server/.env` (see `server/.env.example`):

```env
PORT=5000
DB_HOST=localhost
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=expense_splitter
DB_SSL=false
JWT_SECRET=your_random_secret_string
CORS_ORIGIN=http://localhost:5173
```

Start the server:

```bash
npm start
```

### 4. Configure and start the frontend

In a second terminal from the project root:

```bash
cd frontend
npm install
npm run dev
```

The frontend runs at `http://localhost:5173` and proxies `/api` requests to `http://localhost:5000`.

### Environment Variables (Production)

- **Backend (Render)**: `DB_HOST`, `DB_PORT` (`4000` for TiDB Cloud), `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_SSL=true`, `JWT_SECRET`, `CORS_ORIGIN` (deployed frontend origin, no trailing slash).
- **Frontend (Vercel)**: `VITE_API_URL` (deployed backend URL ending with `/api`).

## Testing & Quality Checks

Run backend integration tests (39 tests across auth, groups, expenses, balances/settlements, and health):

```bash
cd server
npm test
```

Run frontend lint and production build:

```bash
cd frontend
npm run lint
npm run build
```

## Demo & Screenshots

- **Live Demo:** [https://expense-splitter-eight-livid.vercel.app/](https://expense-splitter-eight-livid.vercel.app/)
- **Video Walkthrough:** *(Add your 2-minute demo link here)*
- **Screenshots:** *(Add Login, Dashboard, and Group Details screenshots here)*
