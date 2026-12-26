# Expense Splitter (IIT-R Hostel Edition)

A full-stack web application for splitting shared hostel, mess, trip, and club expenses with automated debt simplification.

## Proposed Tech Stack
- **Frontend:** React (Vite), Tailwind CSS
- **Backend:** Node.js, Express.js, JWT Authentication
- **Database:** MySQL (with Prisma ORM / `mysql2`)
- **Deployment:** Vercel (Frontend), Render (Backend), Aiven/TiDB Cloud (MySQL)

## Planned Database Schema
All monetary values will be stored as **integers in paise** (`BIGINT` / `INT`) to prevent floating-point rounding errors.

- `users` (`id`, `name`, `email`, `password_hash`, `upi_id`, `created_at`)
- `groups` (`id`, `name`, `created_by`, `created_at`)
- `group_members` (`group_id`, `user_id`, `joined_at`)
- `expenses` (`id`, `group_id`, `paid_by`, `title`, `amount_paise`, `split_type`, `created_at`)
- `splits` (`id`, `expense_id`, `user_id`, `owed_paise`)
- `settlements` (`id`, `group_id`, `from_user`, `to_user`, `amount_paise`, `settled_at`)

## Key Engineering Decisions
- **Exact Paise Distribution:** Remainder paise on equal/percentage splits will be deterministically assigned so `SUM(splits.owed_paise)` strictly equals `expenses.amount_paise`.
- **Transactional Integrity:** Creating/editing expenses and recording splits will execute inside SQL transactions to prevent partial writes.
- **Settle-Up Optimization:** Compute each member's net balance (`total_paid - total_owed`) and run a greedy matching algorithm pairing the largest debtor with the largest creditor (`O(N log N)`), minimizing total transfers to at most `N - 1`.

## 4-Week Roadmap
- **Week 1:** Project scaffolding, MySQL schema & migrations, JWT Auth (signup/login), group creation & member invites.
- **Week 2:** Add/Edit/Delete expense flows supporting Equal, Exact, and Percentage splits with strict server-side validation.
- **Week 3:** Live group balances, Settle-Up debt simplification algorithm, "Record Settlement" flow, and responsive mobile-first UI.
- **Week 4:** End-to-end testing with real hostel bills, UPI payment link/QR code integration, live deployment, and 2-minute demo video.

