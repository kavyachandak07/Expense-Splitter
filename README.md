# HostelSplit — Expense Splitter Proposal

**Contributor:** Vaibhav Sharma (@vaibhavs2-cyber)

A full-stack Splitwise-style app for IIT-R hostel life (rooms, mess tables, trips, club events):
create groups, log expenses with **equal / exact / percentage** splits, see live balances of
who owes whom, and get a **Settle-Up plan** that clears all debts in the fewest payments.

## Proposed approach

- **Money in integer paise.** ₹123.45 is stored as `12345`, so a group's balances always sum to
  exactly zero. Splits that don't divide evenly hand out the leftover paise deterministically.
- **Data model:** `users`, `groups`, `group_members`, `expenses`, `expense_splits`, `settlements`,
  with database constraints (positive amounts, non-negative shares, one split per person per
  expense) and migrations.
- **Split engine** as pure functions (equal / exact / percentage), unit-tested on edge cases.
- **Balances:** net balance per member = paid − owed ± settlements.
- **Settle-Up:** greedy debt simplification with two heaps (largest creditor ↔ largest debtor),
  checked with property tests on random ledgers (every plan settles everything to zero).
- **Auth:** signup/login with bcrypt password hashing and JWT access tokens; every group
  endpoint checks membership.
- **Stretch:** UPI payment links (`upi://pay?...`) with QR codes for each transfer, CSV export,
  and snapping a canteen bill to pre-fill an expense.

## Tech stack

The README allows any stack, so I'm using:

- **Backend:** Python, FastAPI, SQLAlchemy 2.0, Alembic
- **Database:** PostgreSQL (SQLite for tests), with Redis for caching balances
- **Frontend:** React + TypeScript + Vite + Tailwind (mobile-first)
- **Testing / CI:** pytest, Vitest, GitHub Actions
- **Deployment:** Render (API), Vercel (frontend), Supabase (Postgres)

## Plan (4 weeks)

| Week | Work |
|---|---|
| 1 | Data model + migrations, auth, groups API, split engine, expenses API with edit/delete |
| 2 | Balances, Settle-Up algorithm, record settlements, React app: login, groups, add expense |
| 3 | Balances + Settle-Up UI, Redis cache, UPI links, CSV export, mobile polish, security pass |
| 4 | Deploy, test with 3–4 hostel friends on real bills, fix edge cases, README + demo video |

## Deliverables

- Deployed web app with user accounts, groups, and equal/exact/percentage splits
- Working Settle-Up flow that minimizes payments and records settlements
- README, project notes (tools used, what broke, what I learned) and a 2-minute demo video

## AI use

This proposal, and most of the code, tests and documentation for the project, was written by Claude (Anthropic's AI
assistant) at my direction. I chose the project and am responsible for it.
