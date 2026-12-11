# IIT-R Hostel Expense Splitter

**Status:** Planning / Blueprint phase (no application code written yet)

A lightweight, mobile-first Splitwise-style web app planned for IIT Roorkee hostel life—tracking shared bills for room expenses, Bhawan mess/canteen runs, trips, and club events.

I am building this as a 4-week learning project to pick up full-stack web development from scratch (frontend, backend APIs, relational database design, and deployment) while making something my friends and I can actually use.

---

## Problem & Goal

When 4–5 friends split food, travel, or room bills over a semester or a weekend trip, keeping track of who paid what in WhatsApp messages or notes quickly turns into a mess. 

The goal is a fast web app where a group can:
1. Log shared bills with **Equal**, **Exact-amount**, or **Percentage** splits.
2. See live net balances for each member (`total paid - total share owed`).
3. Generate a **Settle-Up plan** that reduces overlapping debts down to the minimum number of transfers.
4. Record settlements once someone pays back.

---

## Planned Tech Stack

| Layer | Planned Choice | Reason |
| :--- | :--- | :--- |
| Frontend | React (Vite) + Tailwind CSS | Component-based UI with fast local builds and mobile-first styling. |
| Backend | Python + FastAPI | Clean syntax, built-in request validation (Pydantic), and auto-generated API docs. |
| Database | SQLite + SQLAlchemy (local) -> PostgreSQL / Supabase (deploy) | Zero setup locally in Week 1, with an ORM layer so migrating to Postgres in Week 4 stays straightforward. |
| Auth | JWT + salted password hashing (`bcrypt`) | Stateless authentication between the React frontend and FastAPI backend. |

---

## Planned Architecture & Design Notes

### 1. Relational Schema (4 Core Tables + Join Table)
- **Users:** Account details (`id`, `name`, `email`, password hash).
- **Groups:** Shared ledgers such as *"Bhawan Mess"* or *"Rishikesh Trip"*.
- **GroupMembers:** Join table linking `Users` and `Groups` (many-to-many) with a unique constraint per `(group_id, user_id)`.
- **Expenses:** Individual bills (`group_id`, `paid_by_user_id`, `amount_paise`, `split_type`, `description`).
- **Splits:** Each participant's share for an expense (`expense_id`, `user_id`, `owed_paise`).

### 2. Integer Paise Instead of Floats
All monetary values will be stored as **integer paise** (for example, `₹100.50` stored as `10050`) rather than floating-point numbers. Binary floats introduce tiny rounding errors (`0.1 + 0.2 != 0.3`), which can cause group ledgers not to balance to zero. Remainder paise from uneven equal splits will be assigned deterministically so `sum(splits) == expense total` always holds.

### 3. Greedy Debt Simplification
Instead of making 4 people send 6 separate payments, the Settle-Up feature will compute each person's net balance and use a greedy algorithm (sorting/heaps matching the largest debtor with the largest creditor) to minimize the number of transactions needed to zero out the group.

---

## 4-Week Roadmap

- **Week 1 — Web & Database Basics (Up Next / In Progress)**
  - Set up the `/frontend` and `/backend` project structure.
  - Define the `Users`, `Groups`, `GroupMembers`, `Expenses`, and `Splits` tables in SQLAlchemy.
  - Build JWT-based signup/login and a dashboard to create groups and add members by email.
- **Week 2 — Expense Tracking (Planned)**
  - Build the "Add Expense" flow supporting Equal, Exact, and Percentage splits in integer paise.
  - Add group expense history (view, edit, delete) and live balance calculations.
- **Week 3 — Settle-Up Algorithm & UX (Planned)**
  - Implement the greedy debt-simplification algorithm to minimize cash flow.
  - Add a "Record Settlement" flow and polish the mobile UI.
- **Week 4 — Hostel Testing, Stretch Goals & Deployment (Planned)**
  - Test with 3–4 friends on real canteen/trip bills and fix edge-case bugs.
  - Optional stretch: `upi://pay?...` payment links or CSV export.
  - Deploy live (Vercel + Render/Supabase) and record a 2-minute demo video.

---

## Planned Repository Layout

```text
.
├── backend/    # (Planned) FastAPI app, SQLAlchemy models, auth & group/expense routes
├── frontend/   # (Planned) React + Vite + Tailwind CSS client
└── docs/       # (Planned) Weekly study notes and architecture write-ups
```

Setup instructions and local run commands will be added here once Week 1 scaffolding is in place.
