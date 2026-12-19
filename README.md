# Expense Splitter

A full-stack expense-sharing application for IIT Roorkee hostel roommates, friends, and groups. It currently includes account registration and login, JWT-protected group management, a React/Vite interface, and a MySQL-backed REST API.

## Stack

- Frontend: React, JavaScript, and Vite
- Backend: Node.js, Express, and REST APIs
- Database: MySQL

## Prerequisites

- Node.js 20.19+ or 22.12+ and npm
- MySQL Server 8.0.16 or newer

## Setup

Install dependencies from each application directory:

```sh
cd backend
npm install
```

Copy `backend/.env.example` to `backend/.env`, configure the DB values, and generate a private JWT secret of at least 32 characters. For example, from `backend` in PowerShell:

```powershell
Copy-Item .env.example .env
node -e "console.log(require('node:crypto').randomBytes(48).toString('base64url'))"
```

Put the generated value in `JWT_SECRET`. Do not commit `.env` or share the secret.

```sh
cd ../frontend
npm install
```

## Run

In separate terminals, run the backend and frontend:

```sh
cd backend
npm run dev
```

```sh
cd frontend
npm run dev
```

Vite serves the frontend at `http://localhost:5173`; Express serves the API at `http://localhost:3001`. Check `http://localhost:3001/api/health` for the backend status JSON. `npm start` runs the backend without file watching.

## MySQL setup

Install MySQL Server 8.0.16 or newer, start the MySQL service, and create a local database user (or use an existing account). In `backend`, copy `.env.example` to `.env` and set `DB_HOST`, `DB_PORT`, `DB_USER`, `DB_PASSWORD`, and `DB_NAME` for that account. The password in `.env.example` is only a placeholder. The API starts without DB configuration; its database health endpoint reports `not_configured` until these settings are present.

Initialize the schema from the repository root with the MySQL command-line client (PowerShell):

```powershell
Get-Content -Raw backend/src/config/schema.sql | mysql -u root -p
```

The script creates and selects the `expense_splitter` database. If you set a different `DB_NAME`, change the `CREATE DATABASE` and `USE` statements in the schema file to match. For an existing database created before authentication was added, run the one-time migration:

```powershell
Get-Content -Raw backend/migrations/001_add_password_hash.sql | mysql -u root -p expense_splitter
```

Existing accounts receive a `NULL` password hash from this migration and cannot log in until their passwords are reset through an administrator-managed process. A self-service password reset flow is not included yet.

Then, from `backend`, run `npm run db:check` to test the configured connection. The API database health endpoint is `GET /api/health/database`.

## Authentication and groups

Passwords are bcrypt-hashed; signed HS256 JWTs expire after the configured `JWT_EXPIRES_IN` (default `1h`). Group creation and member addition use transactions. Group details and members are only returned to current group members. To run tests, use `npm test` in `backend`; database-backed integration checks are skipped when MySQL is unavailable.

API routes:

- `POST /api/auth/register` — create an account
- `POST /api/auth/login` — log in and receive a bearer token
- `GET /api/auth/me` — return the authenticated profile
- `POST /api/groups` — create a group; creator becomes an admin member
- `GET /api/groups` — list the caller’s groups
- `GET /api/groups/:groupId` — get a group the caller belongs to
- `GET /api/groups/:groupId/members` — list that group’s members
- `POST /api/groups/:groupId/members` — add an existing user by email

## Database schema

`backend/src/config/schema.sql` defines users, groups, group memberships, expenses, and expense splits, plus a settlement table for future repayment records. It stores amounts as integer paise and uses database constraints to ensure expense payers, split recipients, and settlement participants are members of the associated group. Equal, exact, and percentage split methods are represented; application code must keep each expense's allocated split amounts equal to the expense total and percentage splits totaling 100%.

## Existing product plan

The next product steps are expense tracking, equal/exact/percentage allocations, balance calculation, and settle-up flows. Monetary values should stay in integer paise; balances can later be simplified into a minimal set of settlement transactions.
