# Expense Splitter: IIT-R Hostel Edition

A fast, mobile-friendly web app for splitting shared expenses with roommates, mess-table groups, trips, and club events. Think Splitwise, built for hostel life.

> **Status:** Planning stage. This README describes my proposed approach and will be updated as the project progresses.

## Overview

Users create groups, log expenses with **equal, exact-amount, or percentage** splits, see live balances of who owes whom, and get a **Settle-Up plan** that minimizes the number of payments needed using a greedy debt-simplification algorithm.

## Proposed Tech Stack

| Layer | Choice | Why |
|---|---|---|
| Frontend | React + Vite + Tailwind CSS | Fast dev server, component-based UI, clean mobile-first styling |
| Backend | Python, FastAPI | Simple, fast, auto-generated API docs at `/docs` |
| ORM / Validation | SQLAlchemy + Pydantic | Clean models and request validation |
| Auth | JWT-based auth (bcrypt password hashing) | Self-contained and a good way to learn how auth works |
| Database | SQLite (local dev), PostgreSQL on Supabase (production) | Easy start, real hosted DB for deployment |
| Testing | pytest | Unit tests for split and settle-up logic |
| Hosting | Vercel (frontend), Render (backend), Supabase (database) | All have free tiers |

## Core Features

- User signup and login
- Create groups and add members
- Add expenses with three split types: **Equal**, **Exact**, **Percentage**
- Expense history with edit and delete
- Live per-user balances in each group
- **Settle-Up plan** that reduces many messy debts to a few transfers
- Record settlements as ledger entries
- Mobile-friendly UI

**Optional stretch goals:** UPI payment link (`upi://pay?...`), CSV export.

## Data Model

Five tables (the four core tables plus a join table for membership):

- `users`: id, name, email, password_hash, upi_id (optional)
- `groups`: id, name, created_by
- `group_members`: group_id, user_id
- `expenses`: id, group_id, paid_by, amount_paise, description, split_type, created_at
- `splits`: id, expense_id, user_id, share_paise

Settlements are stored as payments between two users within a group, so balances always come from a single source of truth.

## Design Decisions

1. **Money is stored as integer paise, never floats.** This avoids rounding errors.
2. **Invariant:** for every expense, `sum(splits.share_paise) == expenses.amount_paise`.
3. **Remainder handling:** leftover paise (e.g., ₹100 split 3 ways = 3333 + 3333 + 3334) are distributed so totals are always exact. Percentage splits use the largest-remainder method.
4. **Balances are derived**, not stored: balance = total paid − total owed (adjusted for settlements). All balances in a group must sum to zero.
5. **Split and settle-up logic are pure functions**, written and tested before being connected to the API or UI.

## Settle-Up Algorithm

Greedy debt simplification:

1. Compute the net balance of every member.
2. Separate members into creditors (positive) and debtors (negative).
3. Using two max-heaps, repeatedly match the largest debtor with the largest creditor and transfer `min(debt, credit)`.
4. Push back whoever still has a remainder and repeat until everyone is settled.

This yields at most `n − 1` transfers for `n` members. Finding the true minimum is NP-hard, so greedy is the standard practical approach.

## Planned Project Structure

```
Expense-Splitter/
├── backend/
│   ├── app/
│   │   ├── main.py
│   │   ├── models.py
│   │   ├── schemas.py
│   │   ├── routers/
│   │   └── services/        # split calculation + settle-up (pure functions)
│   ├── tests/
│   └── requirements.txt
├── frontend/
│   ├── src/
│   └── package.json
└── README.md
```

## 4-Week Timeline

**Week 1: Web and Database Basics (Learn)**
- Work through FastAPI and React tutorials
- Design the schema and set up the database
- *Milestone:* signup/login works and a group can be created and saved in the database

**Week 2: Expense Tracking (Core MVP)**
- Add Expense form with Equal, Exact, and Percentage splits
- Expense history with edit and delete
- *Milestone:* adding an expense updates everyone's balance

**Week 3: Settle-Up Algorithm and UX**
- Implement the greedy simplification algorithm with tests
- "Record Settlement" button and mobile-friendly UI
- *Milestone:* complete end-to-end flow

**Week 4: Real-World Testing, Stretch, and Demo**
- Test with 3-4 friends on a real canteen or trip bill and fix edge cases
- Optional: UPI link or CSV export
- Deploy to Vercel + Render + Supabase and record a 2-minute demo video

## Testing Plan

- **Unit tests (pytest):** equal/exact/percentage splits (including remainder cases) and the settle-up algorithm (already settled, single payer with many debtors, circular debts)
- **Invariant checks:** split totals match expense amounts, and group balances sum to zero
- **Real-world test:** a live bill with friends in the hostel

## Deployment Plan

- **Frontend:** Vercel
- **Backend:** Render (free tier; the first request after inactivity may be slow)
- **Database:** Supabase PostgreSQL

## Deliverables

- [ ] Deployed web app with user accounts, groups, and equal/exact/percentage splits
- [ ] Working Settle-Up feature that minimizes transfers
- [ ] GitHub repo with README and a 2-minute demo video

## Running Locally

*Setup instructions will be added once the initial project skeleton is in place.*
