# Expense Splitter 

A full-stack web app for splitting shared expenses in IIT-R hostel life—a clean, practical Splitwise made for your room, mess table, trip, or club event. Users can create groups, log expenses with equal, exact amount, or percentage splits, track live balances of who owes whom, and get a Settle-Up plan that minimizes the total number of payments needed.


## Tech Stack
- **Frontend:** React (JavaScript, Vite)
- **Backend:** Node.js, Express
- **Database:** MySQL 8+

## Project Progress
- **Week 1 — Web & Database Basics:** Completed
- **Week 2 — Expense Tracking (Core MVP):** Completed
- **Week 3 — Settle-Up Plan & UI:** In Progress
- **Week 4 — Testing, Stretch & Demo:** Not Started Yet

## 4-Week Roadmap (Learn + Build)
- **Week 1 — Web & Database Basics:** Learn the stack, design the 4 core tables (`users`, `groups`, `expenses`, `splits`), and build basic login/signup + creating a group saved to the database.
- **Week 2 — Expense Tracking (Core MVP):** Build the "Add Expense" form supporting Equal, Exact, and Percentage splits (storing amounts in integer paise to avoid rounding errors), plus group expense history and edit/delete.
- **Week 3 — Settle-Up Plan & UI:** Implement the Settle-Up logic that reduces group debts into the fewest possible transfers, add a "Record Settlement" button, and build a clean, mobile-friendly UI.
- **Week 4 — Testing, Stretch & Demo:** Test with 3–4 friends on real hostel/trip bills, fix edge cases, deploy live, and record a 2-minute demo video. *(Optional stretch: UPI payment links or CSV export.)*

## How to Get Started & Contribute
1. **Fork** this repository to your own GitHub account.
2. Open an **initial Pull Request (PR) against `main`** containing just a `README.md` (with your brief plan/proposed approach—it doesn't need to be final yet).
3. Once your initial PR is submitted, a separate branch named after your **GitHub username** will be created in this repository, and your PR will be redirected to that branch.
4. For all subsequent work, submit PRs targeting **your own branch** (not `main`) with small, clear commits.

## Deliverables
- Deployed web app with user accounts, groups, and equal/exact/percentage splits
- Working Settle-Up flow that minimizes payments and records settlements
- Clean GitHub repository with `README.md`, short project notes (tools used, what broke, what you learned), and a 2-minute demo video

## Development Plan

### Project Understanding

The Expense Splitter is a full-stack web application designed to simplify the management of shared expenses among friends, hostel roommates, and groups travelling together.

The application will allow users to create groups, add expenses, divide costs using different splitting methods, track individual balances, and settle outstanding debts with the minimum possible number of transactions.

### Proposed Tech Stack

- **Frontend:** React.js (JavaScript)
- **Backend:** Node.js and Express.js
- **Database:** MySQL
- **Version Control:** Git and GitHub

The technology stack may be adjusted if required during development.

### Proposed Implementation Approach

The application will be developed incrementally, focusing on core functionality before adding optional features.

The main components will include:

1. **User Authentication:** Registration and login functionality for users.
2. **Group Management:** Creating groups and managing group members.
3. **Expense Management:** Adding, editing, deleting, and viewing group expenses.
4. **Expense Splitting:** Supporting equal, exact-amount, and percentage-based expense splitting.
5. **Balance Calculation:** Maintaining individual balances based on expenses paid and amounts owed.
6. **Settle-Up System:** Implementing an algorithm to minimize the number of transactions required to settle group debts.

All monetary values will be stored in integer paise to avoid floating-point rounding errors.

### 4-Week Development Roadmap

**Week 1 – Web and Database Basics**
- Set up the frontend, backend, and database environment.
- Design the core database tables: `users`, `groups`, `expenses`, and `splits`.
- Implement basic user registration and login.
- Develop group creation and member management functionality.

**Week 2 – Expense Tracking (Core MVP)**
- Implement the Add Expense functionality.
- Support equal, exact-amount, and percentage-based splits.
- Store expense details and individual shares in the database.
- Develop group expense history.
- Implement expense editing and deletion.

**Week 3 – Settle-Up Algorithm and UI**
- Implement the balance calculation system.
- Develop a greedy Settle-Up algorithm to minimize the number of transactions.
- Add a Record Settlement feature to track completed payments.
- Build a clean, responsive, and mobile-friendly user interface.

**Week 4 – Testing, Deployment, and Documentation**
- Test the application with real-world hostel and group expense scenarios.
- Handle edge cases involving rounding, unequal splits, and settlements.
- Fix bugs and improve application performance.
- Deploy the application.
- Update project documentation and prepare a short demonstration.

---

## Implemented Features (Weeks 1 & 2)

### Project Structure
```text
Expense-Splitter/
├── frontend/          # React client (Auth, Dashboard, Group Management, Expense Tracking)
│   └── src/
│       ├── components/  # Navbar, ProtectedRoute, ExpenseForm, ExpenseList
│       ├── pages/       # LoginPage, RegisterPage, DashboardPage, GroupDetailPage
│       ├── context/     # AuthContext
│       ├── services/    # api.js
│       └── utils/       # money.js
├── backend/           # Express REST API (MVC + JWT Auth + MySQL pool)
│   ├── config/          # db.js
│   ├── controllers/     # authController.js, groupController.js, expenseController.js
│   ├── middleware/      # authMiddleware.js, errorHandler.js
│   ├── models/          # userModel.js, groupModel.js, expenseModel.js
│   ├── routes/          # authRoutes.js, groupRoutes.js, expenseRoutes.js
│   ├── utils/           # splitCalculator.js (paise & BigInt split calculations)
│   └── tests/           # week1.test.js, week2.test.js
├── database/
│   └── schema.sql     # Core MySQL schema (users, expense_groups, group_members, expenses, expense_splits, settlements)
└── README.md
```

### Week 1 — Auth, Schema & Group Management
- **Database Schema (`database/schema.sql`)**: Core tables with foreign keys, indexes, and integer `BIGINT` paise columns (`expense_groups` avoids MySQL 8+'s reserved `GROUPS` keyword).
- **Authentication**: `POST /api/auth/register`, `POST /api/auth/login`, `GET /api/auth/me` (`bcryptjs` + JWT).
- **Groups & Members**: `POST /api/groups`, `GET /api/groups`, `GET /api/groups/:id`, `POST /api/groups/:id/members`, `DELETE /api/groups/:id/members/:userId`.

### Week 2 — Expense Tracking & Splitting
- **Expense Creation & Splitting (`POST /api/groups/:id/expenses`)**:
  - Supports **Equal**, **Exact-Amount**, and **Percentage** splits (`EQUAL`, `EXACT`, `PERCENTAGE`).
  - Rejects amounts/percentages with >2 decimal places, validates strict calendar dates (including leap years), and verifies group membership.
  - Stores all monetary amounts in integer paise and percentages in basis points (`100.00% = 10000`), using `BigInt` precision and Largest Remainder rounding so splits always sum to the exact total.
- **Group Expense History (`GET /api/groups/:id/expenses`)**: Chronological history with payer details, split type, and per-member share breakdowns.
- **Expense Retrieval, Editing & Deletion**: `GET /api/expenses/:id`, `PUT /api/expenses/:id`, and `DELETE /api/expenses/:id`.

---

## Setup & Running Locally

### 1. Database Setup
Run `database/schema.sql` in your MySQL instance:
```sql
SOURCE database/schema.sql;
```

### 2. Backend Setup
```bash
cd backend
cp .env.example .env   # Update DB_USER, DB_PASSWORD, DB_NAME, JWT_SECRET
npm install
npm test               # Run unit & API tests
npm run dev            # or: npm start
```
Backend runs on `http://localhost:5000`.

### 3. Frontend Setup
```bash
cd frontend
cp .env.example .env   # Defaults to VITE_API_URL=http://localhost:5000/api
npm install
npm start
```
Frontend runs on `http://localhost:3000`.
