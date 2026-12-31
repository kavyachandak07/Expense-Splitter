# Expense Splitter

A full-stack web app for splitting shared expenses in IIT-R hostel life—a clean, practical Splitwise made for your room, mess table, trip, or club event. Users can create groups, log expenses with equal, exact amount, or percentage splits, track live balances of who owes whom, and get a Settle-Up plan that minimizes the total number of payments needed.

## Proposed Approach (`premdw-debug`)

My goal is to build a **mobile-first, installable web app (PWA)** tailored for fast hostel bill-splitting with **zero rounding errors** and strong database-level access control.

### Planned Tech Stack
| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React 18 + Vite + TypeScript | Fast dev/build, strict typing on money & split logic |
| Styling | Tailwind CSS v4 | Clean, mobile-first layout designed for 360 px screens |
| Routing & Data | React Router v7 + TanStack Query | Structured routing, caching, immediate failure when offline (`networkMode: 'always'`) |
| Backend & Auth | Supabase (PostgreSQL + Auth + RLS) | Relational integrity, Row Level Security, Google OAuth + email magic link |
| Hosting | Vercel | SPA deep-link rewrites and fast global deploys |
| Testing | Vitest | Unit tests covering split math, balances, settle-up, and pagination |

### Planned Database Schema
All money values will be stored as **integer paise** (`bigint`), never floating-point rupees. Row Level Security (RLS) will be enabled on every table so outsiders and unapproved claims cannot read group data or UPI IDs.

- `profiles` — user display name and optional UPI ID
- `groups` — group metadata, short 8-char join code (no `0/O`, `1/I/L` lookalikes), optional invite expiry
- `members` — confirmed (`user_id`) and unclaimed/pending (`pending_user_id`) members per group
- `expenses` — soft-deletable bills with `amount_paise`, `split_type`, `spent_on`, `category`, `request_key` (idempotency), and `updated_at` (optimistic locking)
- `splits` — per-member `share_paise` summing exactly to the parent expense total
- `settlements` — receiver-confirmed payments (`pending` / `confirmed` / `rejected`) with `request_key`
- `activity` — audit log of group actions and expense edit snapshots

Sensitive writes (saving/editing expenses, joining groups, reviewing claims, recording/confirming settlements, removing members) will go through checked PostgreSQL `SECURITY DEFINER` RPCs.

### Money & Settle-Up Logic
- **Equal split:** Leftover paise distributed deterministically by join order (`created_at`, then `id`).
- **Exact split:** Validated non-negative shares that sum strictly to the expense total.
- **Percentage split:** Up to 2 decimals, validated to sum to 100%, rounded using `BigInt` math and largest-remainder tie-breaking.
- **Balance formula:** `paid − shares + confirmed settlements sent − confirmed settlements received` (always sums to `0` paise per group).
- **Settle-Up modes:**
  - **Greedy:** Match largest debtor with largest creditor (at most $n - 1$ transfers).
  - **Exact:** Bitmask dynamic programming ($O(n \cdot 2^n)$, up to 15 non-zero balances, falling back to Greedy above 15) to partition into the maximum number of zero-sum subgroups.
- **Demo check (`+6, +4, -4, -3, -3`):** Greedy produces 4 transfers; Exact produces 3.

### Planned Features & Roadmap
- **Week 1 — Auth, Groups & Schema:** Supabase schema + RLS migrations, Google / email magic link sign-in, create/join groups via WhatsApp invite link or 8-char code with optional expiry.
- **Week 2 — Core Expense Tracking:** Add/edit/soft-delete expenses (equal, exact, percentage), `request_key` retry safety, concurrent edit conflict protection, live balances, and edit history.
- **Week 3 — Settle-Up, Audit & PWA:** Greedy vs. Exact toggle, UPI deep link (`upi://pay`) with QR code and copy-ID fallbacks, receiver confirmation workflow, "Why this balance?" breakdown, Activity log, and installable PWA shell.
- **Week 4 — Testing, Deploy & Submission:** Security verification with an outsider account, Android/iPhone 360 px testing, real testing with 4+ hostel friends (30+ expenses), Vercel deployment, updated documentation, and 2-minute demo video.
