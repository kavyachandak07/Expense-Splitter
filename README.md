# Expense Splitter — Project Plan

A full-stack web application designed for IIT Roorkee hostel life (rooms, mess tables, trips, and club events) to track shared expenses, maintain live group balances, and compute a minimal set of settlement transactions.

---

## 1. Proposed Tech Stack

* **Frontend:** React (Vite) + Tailwind CSS (clean, mobile-first UI for quick canteen/trip logging)
* **Backend:** FastAPI (Python) with Pydantic for strict request/response validation and auto-generated OpenAPI docs
* **Database & Auth:** PostgreSQL via Supabase (relational integrity, ACID transactions, and built-in JWT authentication)
* **Deployment:** Vercel (Frontend) + Render (Backend) + Supabase (Database)

---

## 2. System & Database Design

All monetary values will be stored as **64-bit integers in paise** (`1 INR = 100 paise`) rather than floating-point numbers. This guarantees zero rounding drift and ensures that the sum of net balances across any group strictly equals `0`.

### Core Relational Schema
1. **`users`**: `id` (UUID, PK), `name`, `email` (unique), `upi_id` (optional, for stretch goal), `created_at`
2. **`groups`**: `id` (UUID, PK), `name`, `created_by` (FK -> `users.id`), `created_at`
3. **`group_members`**: `group_id` (FK -> `groups.id`), `user_id` (FK -> `users.id`), `joined_at` *(composite PK)*
4. **`expenses`**: `id` (UUID, PK), `group_id` (FK -> `groups.id`), `paid_by` (FK -> `users.id`), `description`, `total_amount_paise` (BIGINT), `split_type` (`EQUAL` | `EXACT` | `PERCENTAGE`), `is_settlement` (BOOLEAN, default `FALSE`), `created_at`
5. **`splits`**: `id` (UUID, PK), `expense_id` (FK -> `expenses.id` ON DELETE CASCADE), `user_id` (FK -> `users.id`), `owed_amount_paise` (BIGINT)

### Key Edge-Case Handling
* **Indivisible Equal Splits:** If ₹100 (10,000 paise) is split 3 ways, each gets `3333` paise and the remaining `1` paisa is deterministically assigned so $\sum \text{splits} \equiv \text{total\_amount\_paise}$.
* **Atomic Writes:** Inserting an expense and its corresponding rows in `splits` will execute inside a single database transaction.
* **Settlements as Ledger Entries:** Recording a settlement creates a special transaction (`is_settlement = TRUE`) rather than mutating historical expenses, preserving a complete audit trail.

---

## 3. Core Algorithm: Greedy Debt Simplification

To minimize the number of transfers required to settle a group:
1. Compute the **net balance** for every member: $\text{net}[u] = \text{total\_paid}[u] - \text{total\_owed}[u]$.
2. Partition non-zero balances into two **max-heaps**:
   * **Creditors** ($\text{net} > 0$)
   * **Debtors** ($\text{net} < 0$, stored by $|\text{net}|$)
3. Repeatedly pop the largest creditor $C$ and largest debtor $D$, settle $\Delta = \min(C, D)$, record the transfer $D \rightarrow C$ of amount $\Delta$, and push any non-zero remainder back into its respective heap.
4. **Complexity:** $O(N \log N)$ time for $N$ group members, guaranteeing at most $N - 1$ transfers.

---

## 4. 4-Week Execution Roadmap

| Week | Focus Area | Key Deliverables |
| :--- | :--- | :--- |
| **Week 1** | **Setup, Auth & Schema** | Initialize FastAPI + React repos, configure Supabase PostgreSQL schema, implement user signup/login (JWT), and build group creation + member addition. |
| **Week 2** | **Core Expense Engine** | Build "Add Expense" API & UI supporting Equal, Exact, and Percentage splits in integer paise; implement group ledger view with edit/delete and live net-balance calculation. |
| **Week 3** | **Settle-Up & Mobile UX** | Implement the heap-based greedy debt-simplification endpoint, add the "Record Settlement" flow, and polish the responsive mobile UI. |
| **Week 4** | **Testing, Stretch & Demo** | Stress-test with 3–4 friends on real hostel/canteen bills, fix edge cases, deploy live (Vercel + Render), add optional UPI deep links (`upi://pay?...`) / CSV export, and record a 2-minute demo video. |

---

## 5. Planned Stretch Goals
* **One-Tap UPI Deep Links:** Generate `upi://pay?pa=<upi_id>&pn=<name>&am=<amount>&cu=INR` links directly on the Settle-Up screen.
* **CSV Ledger Export:** Download a group's full expense history as a `.csv` file.
