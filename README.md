# SplitIt — Expense Splitter

**Author:** Digant (`@Digant08`)  
**Track:** Tinkering Lab Winter Project 2026

A mobile-first, installable expense-splitting web application built around Indian Rupees (`₹`) for hostel rooms, mess groups, trips, and everyday 1:1 shared expenses.

## Live Deployments

- **Frontend PWA (Vercel):** [https://splitit-alpha.vercel.app](https://splitit-alpha.vercel.app)
- **Backend API (Render):** [https://splitit-api-qbgt.onrender.com](https://splitit-api-qbgt.onrender.com) (health check: `/api/v1/health`)

## Screenshots

| Dashboard (Desktop · Dark) | Group Balances & Simplify Debts (Desktop · Dark) |
| --- | --- |
| ![Dashboard](docs/screenshots/dashboard-dark-1440.png) | ![Group Balances](docs/screenshots/group-balances-dark-1440.png) |

| UPI Settle-Up Sheet (Mobile · Dark) | Hostel Mess Attendance Mode (Mobile · Light) |
| --- | --- |
| ![UPI Settle-Up Sheet](docs/screenshots/settle-up-sheet-dark-390.png) | ![Mess Attendance Mode](docs/screenshots/mess-mode-light-390.png) |

| Group Spend Analytics (Desktop · Dark) | Recurring Bills Scheduler (Desktop · Dark) |
| --- | --- |
| ![Group Totals Analytics](docs/screenshots/group-totals-charts-dark-1440.png) | ![Recurring Bills](docs/screenshots/recurring-rules-dark-1440.png) |

## Implemented Features

- **Accounts, Auth & Settings:** Email/password signup with 6-digit OTP verification, Google OAuth (`/auth/callback`), OTP-verified password change, System/Light/Dark themes, UPI VPA profile configuration, 5 MB avatar uploads, JSON/CSV personal data export, and account deletion with automatic anonymization when linked to ledger history.
- **Groups, Invites & 1:1 Friends:** Room, trip, mess, and club groups with admin/member roles, archive/unarchive, configurable expiring invite links (`/join/:code`), zero-balance guard before leaving/removal, mutual-friend requests, and direct 1:1 balances.
- **Integer-Paise Expense Engine:** All amounts stored in integer paise (`bigint`, `₹1 = 100 paise`) with largest-remainder split distribution across **Equal**, **Exact**, **Percentage (basis points)**, and **Shares** modes, multi-payer support, private receipt uploads (short-lived signed URLs), participant comments, search/category/date filters, idempotency protection, and soft-delete with toast Undo.
- **Settle-Up Plan & Device-Aware UPI:** Greedy min-cash-flow debt simplification (`<= N - 1` transfers) alongside pairwise view toggle, separate settlement records (`upi` / `cash`) with Undo, `upi://pay` deep links on touch/mobile devices (even when Desktop Site mode is enabled), and scannable UPI QR codes (`QRCodeSVG`) on desktop pointers.
- **Activity, Notifications & Reminders:** Cursor-paginated activity log across group and 1:1 events, notification inbox with unread badge, and 24-hour anti-spam payment reminders (`in_app` + optional Resend/SMTP email + `mailto:` fallback).
- **Hostel Mess Mode, Recurring Bills, Exports & Offline PWA:** Attendance-proportional monthly mess billing (`0..days_in_month`), recurring schedules with IST month-end clamping, Recharts analytics (`Totals`), formula-safe CSV + `fpdf2` PDF group exports, Supabase Realtime invalidation, and Workbox + `idb-keyval` offline read cache.

## Repository Layout

- [`/frontend`](frontend/) — React 18, TypeScript, Vite, Tailwind CSS v4, TanStack Query (`PersistQueryClientProvider`), `vite-plugin-pwa`, Recharts, Vitest, Playwright + Axe.
- [`/backend`](backend/) — Python FastAPI, Pydantic v2, SQLAlchemy 2 async, Alembic, `fpdf2`, Ruff, Mypy, Pytest + Hypothesis.
- [`/supabase`](supabase/) — Versioned PostgreSQL migrations (`0001`–`0010`), RLS policies, Storage bucket policies, `group_member_balances` view/function, `supabase_realtime` publication, and `seed.sql`.
- [`/docs`](docs/) — [`ARCHITECTURE.md`](docs/ARCHITECTURE.md), [`DEPLOYMENT_AND_BACKUP.md`](docs/DEPLOYMENT_AND_BACKUP.md), and 2-minute [`DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md).
- [`/.github/workflows/ci.yml`](.github/workflows/ci.yml) — CI pipeline running `gitleaks`, `ruff`, `mypy`, `pytest`, `pip-audit`, `eslint`, `prettier`, `tsc`, `vitest`, `vite build`, `npm audit`, and Playwright + Axe checks.

## Project Notes (Tools Used, What Broke, What I Learned)

### Tools Used
- **Frontend:** React 18, TypeScript (strict), Vite, Tailwind CSS v4, TanStack Query + `idb-keyval`, `vite-plugin-pwa` (Workbox), `qrcode.react`, Recharts, Framer Motion, React Hook Form + Zod.
- **Backend & DB:** FastAPI, SQLAlchemy 2 (async + `asyncpg`), Alembic, Pydantic v2, PyJWT (`ES256`/`RS256` JWKS verification), `fpdf2`, Supabase PostgreSQL (RLS + Storage + Auth + Realtime).
- **Tooling & Testing:** Ruff, Mypy, Pytest, Hypothesis (property-based money tests), ESLint, Prettier, Vitest, Playwright, `@axe-core/playwright`, Render, Vercel.

### What Broke & How It Was Fixed
1. **Vercel `npm ci` lockfile sync error during initial deploy:** Local package resolution drifted from strict `npm ci` expectations in Vercel's build container; fixed by syncing `package-lock.json` and specifying deterministic `installCommand` / `buildCommand` overrides in [`vercel.json`](vercel.json).
2. **Database `pool_pre_ping` overhead on Supabase pooler connections:** Enabling synchronous pre-ping checks added ~100ms+ network round-trip latency per API call against the Supabase pooler on free-tier hosting; tuned SQLAlchemy async pool settings with `statement_cache_size=0` for PgBouncer compatibility and reduced idle health probes.
3. **Workbox service worker serving stale cached routes & intercepting static probes:** Initial `navigateFallback` config caught `/robots.txt` and masked fresh bundle rollouts; switched to `registerType: 'autoUpdate'` and excluded `/api/` and `/robots.txt` via `navigateFallbackDenylist` in [`vite.config.ts`](frontend/vite.config.ts) with `Cache-Control: no-cache, no-store, must-revalidate` on `sw.js` and `index.html` in [`vercel.json`](vercel.json).
4. **Supabase `reauthenticate` 24-hour nonce skip & Google OAuth cancellation:** Supabase skipped prompting for fresh OTP confirmation if a session had already reauthenticated within 24 hours, and backing out of Google OAuth redirected cleanly without explicit user messaging; enforced an explicit `verifyOtp` step before password changes and handled `error_description` / canceled OAuth state inside [`AuthCallbackPage`](frontend/src/pages/AuthCallbackPage.tsx).
5. **Mobile browsers in "Desktop site" mode losing `upi://pay` links:** Width- or user-agent-based checks misclassified phones requesting desktop viewport as laptops and hid UPI app deep links; replaced them with `(hover: hover) and (pointer: fine)` media matching in [`useIsDesktopDevice`](frontend/src/hooks/useOfflineAndPwa.ts) so touch devices always keep `upi://pay` links while pointer desktops render scannable UPI QR codes.

### What I Learned
- **Never use floats for ledger money:** Representing values as integer `paise` with deterministic largest-remainder allocation makes balances strictly zero-sum across arbitrarily odd totals (verified with Hypothesis property tests).
- **Keep settlements and expenses immutable & separate:** Recording repayments in `settlements` rather than editing expense splits preserves the exact spending audit trail and enables clean one-click Undo restores.
- **Partial unique indexes + soft deletes fit financial UX:** Indexing uniqueness with `WHERE deleted_at IS NULL` lets users leave/rejoin groups, remove/re-add friends, or soft-delete & restore entries without colliding with historical records.

## Local Setup & Verification

Copy `.env.example` to `.env` if connecting to Supabase (local SQLite dev runs out of the box):

```bash
cp .env.example .env
```

### Backend

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install --upgrade pip
.venv/bin/pip install -r requirements-dev.txt
.venv/bin/alembic upgrade head
.venv/bin/uvicorn app.main:app --reload --port 8000
```

Checks:

```bash
cd backend
.venv/bin/ruff check .
.venv/bin/ruff format --check .
.venv/bin/mypy app tests
.venv/bin/pytest -v
```

### Frontend

```bash
cd frontend
npm ci
npm run dev
```

Checks:

```bash
cd frontend
npm run verify      # eslint, prettier, tsc, vitest, vite build
npm run test:e2e    # Playwright E2E + Axe WCAG 2.2 AA
```

## 2-Minute Demo Script

Follow [`docs/DEMO_SCRIPT.md`](docs/DEMO_SCRIPT.md) for the guided 2-minute walkthrough covering auth, exact paise splits, min-cash-flow UPI settlement, hostel mess attendance mode, analytics exports, and offline PWA mode.
