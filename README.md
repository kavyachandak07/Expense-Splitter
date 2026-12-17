# Expense Splitter (IITR Hostel Edition)

A lightweight, mobile-first full-stack web app for splitting shared expenses across IIT Roorkee hostel rooms, mess tables, canteen runs, trips, and club events. Users can create groups, log expenses with flexible split rules, track live balances, and settle up with the minimum number of transfers.

---

## Proposed Tech Stack

* **Frontend:** React (Vite) + Tailwind CSS
* **Backend:** Node.js + Express (REST API)
* **Database & Auth:** PostgreSQL via Supabase (or MySQL + JWT auth)
* **Deployment:** Vercel (Frontend) + Render (Backend) + Supabase (Database)

---

## Architecture & Core Design

### 1. Database Schema
* `users`: `id`, `name`, `email`, `password_hash`, `upi_id`, `created_at`
* `groups`: `id`, `name`, `created_by`, `created_at`
* `group_members`: `group_id`, `user_id`, `joined_at` *(join table for many-to-many group membership)*
* `expenses`: `id`, `group_id`, `paid_by`, `description`, `amount_paise`, `split_type` (`EQUAL` | `EXACT` | `PERCENT`), `is_settlement`, `created_at`
* `splits`: `id`, `expense_id`, `user_id`, `owed_paise`

### 2. Precision Money Handling
* All monetary values are stored and computed strictly as integers in **paise** (`₹100.50` → `10050`) to avoid floating-point rounding drift.
* Validation guarantees that for every expense, $\sum \text{owed\_paise} = \text{amount\_paise}$. For indivisible equal splits (e.g., ₹100 / 3), the remainder paise are distributed deterministically (1 paisa per person) so group balances always sum to zero.

### 3. Debt Simplification Algorithm (Settle-Up)
* Compute each member's net balance (`total_paid - total_owed`) across the group.
* Partition members with non-zero balances into **creditors** (`net > 0`) and **debtors** (`net < 0`) using two max-heaps (or sorted arrays).
* Greedily match the largest creditor with the largest debtor, transferring `min(credit, debt)` and reinserting any remaining balance until both sets are empty.
* Runs in $O(N \log N)$ time and reduces tangled group debts to at most $N - 1$ transfers.

---

## 4-Week Execution Plan

* **Week 1 — Foundation & Auth:** Initialize repo structure, configure database tables and migrations, implement signup/login, and build group creation + member addition.
* **Week 2 — Core Expense Engine:** Build the Add Expense flow (Equal, Exact, Percentage splits in integer paise), group ledger view, edit/delete expense actions, and live per-member balance calculations.
* **Week 3 — Settle-Up & Mobile UI:** Implement the greedy debt-simplification endpoint, add the "Record Settlement" action (stored as a settlement transaction to preserve ledger history), and polish responsive mobile UX.
* **Week 4 — Testing, Stretch & Deployment:** Test end-to-end with 3–4 hostel friends on real bills, fix edge cases (zero splits, deleted users, negative inputs), deploy live, and record a 2-minute demo video.

### Planned Stretch Goals
* One-tap UPI payment deep links on the Settle-Up screen.
* Export group expense ledger to CSV.

---

## Project Notes (will update later)
* **Tools Used:** TBD
* **What Broke & Fixes:** TBD
* **Key Learnings:** TBD