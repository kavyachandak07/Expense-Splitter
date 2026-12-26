# Hostel Split

A full-stack expense-splitting web app built for IIT-R hostel life — rooms, mess tables, trips, and club events.

## Tech Stack

- **Frontend:** React (Vite)
- **Backend:** Node.js, Express
- **Database:** MySQL (all amounts stored in **integer paise** to avoid floating-point rounding errors)

## Roadmap Progress

- [x] **Week 1 — Web & Database Basics:** MySQL schema (`users`, `groups`, `group_members`, `expenses`, `splits`), JWT auth (signup/login), group creation & listing.
- [x] **Week 2 — Expense Tracking (Core MVP):** Add/edit/delete group expenses with **Equal**, **Exact**, and **Percentage** splits stored in integer paise, group member management, and expense history.
- [ ] **Week 3 — Settle-Up Plan & UI:** Debt minimization algorithm, "Record Settlement" flow, and mobile-friendly UI polish.
- [ ] **Week 4 — Testing, Stretch & Demo:** Multi-user testing, deployment, and demo video.

## Setup

### 1. Database (MySQL)

Load the schema from `backend/schema.sql`:

```bash
mysql -u root -p < backend/schema.sql
```

### 2. Backend

```bash
cd backend
cp .env.example .env   # fill in your DB credentials and JWT_SECRET
npm install
npm test               # runs unit tests for integer-paise split logic
npm start              # starts server on http://localhost:5000
```

### 3. Frontend

```bash
cd frontend
npm install
npm run dev            # starts Vite dev server
```

Optionally set `VITE_API_URL` if your backend runs on a URL other than `http://localhost:5000/api`.

## API Endpoints (Week 1–2)

- `GET /api/health` — Health check
- `POST /api/auth/signup` — Register user
- `POST /api/auth/login` — Authenticate and receive JWT
- `GET /api/groups` — List groups the current user belongs to
- `POST /api/groups` — Create a group
- `GET /api/groups/:id/members` — List members of a group (members only)
- `POST /api/groups/:id/members` — Add a registered user by email (members only)
- `GET /api/groups/:groupId/expenses` — List expenses and splits for a group (members only)
- `POST /api/groups/:groupId/expenses` — Add an expense with `EQUAL`, `EXACT`, or `PERCENTAGE` split
- `PUT /api/expenses/:id` — Edit an expense and recompute splits
- `DELETE /api/expenses/:id` — Delete an expense
