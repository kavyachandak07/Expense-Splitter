# SplitIt Deployment, Operations & Backup Guide

## 1. Hosting Architecture (Free-Tier Ready)

- **Database, Auth, Storage & Realtime:** Supabase PostgreSQL 17 with 16 public tables, Row Level Security on every table, plus `avatars` (public) and `receipts` (private) Storage buckets.
- **Backend API:** Render Web Service defined in [`render.yaml`](../render.yaml) serving FastAPI `/api/v1/*` with health checks on `/api/v1/health`, HSTS, and strict CORS restricted to `FRONTEND_ORIGIN`.
- **Frontend PWA:** Vercel static + edge deployment defined in [`vercel.json`](../vercel.json), building `frontend/dist` with Workbox SW caching, SPA routing, and strict Content Security Policy headers.

---

## 2. Step-by-Step Deployment Checklist

### A. Supabase (`supabase/migrations/`)

1. Apply all SQL migrations in [`supabase/migrations/`](../supabase/migrations/) in numerical order (`0001` through `0010`).
2. In **Supabase Dashboard -> Authentication -> URL Configuration**:
   - Set **Site URL** to your Vercel domain (`https://splitit-alpha.vercel.app`).
   - Add **Redirect URLs**:
     - `https://splitit-alpha.vercel.app/auth/callback`
     - `https://splitit-alpha.vercel.app/reset-password`
     - Keep `http://localhost:5173/auth/callback` and `http://localhost:5173/reset-password` for local development.
3. Verify **Confirm email** is enabled and **Confirm signup** email template renders `{{ .Token }}` for 6-digit OTP verification.
4. Enable **Leaked Password Protection** in Auth -> Password Security where supported.

### B. Render (Backend API)

1. Connect the repository in Render Dashboard using [`render.yaml`](../render.yaml).
2. Configure secret environment variables (`sync: false`):
   - `DATABASE_URL`: Supabase Postgres pooler URI (`postgresql+asyncpg://...`)
   - `SUPABASE_URL`: `https://<project-ref>.supabase.co`
   - `SUPABASE_SERVICE_ROLE_KEY`: Supabase secret `service_role` key (**backend only — never expose to browser**)
   - `FRONTEND_ORIGIN`: `https://splitit-alpha.vercel.app`
   - Optional: `RESEND_API_KEY` or `SMTP_HOST`/`SMTP_USERNAME`/`SMTP_PASSWORD` for external reminder emails.
3. Optional recurring scheduler: configure a daily UTC (`03:30 UTC` = `09:00 IST`) cron call to `POST https://splitit-api-qbgt.onrender.com/api/v1/internal/cron/recurring-due` with header `X-Cron-Secret: <CRON_SECRET>`.

### C. Vercel (Frontend PWA)

1. Import the repository in Vercel (reads root [`vercel.json`](../vercel.json)).
2. Configure **Environment Variables** (`Production` + `Preview`):
   - `VITE_API_BASE_URL`: `https://splitit-api-qbgt.onrender.com`
   - `VITE_SUPABASE_URL`: `https://<project-ref>.supabase.co`
   - `VITE_SUPABASE_ANON_KEY`: Supabase public `anon` / publishable key
3. Deploy and verify `FRONTEND_ORIGIN` on Render matches the production origin with no trailing slash.

### D. Post-Deploy Smoke & Load Verification

```bash
cd backend
.venv/bin/python scripts/smoke_test.py \
  --api-url https://splitit-api-qbgt.onrender.com \
  --frontend-url https://splitit-alpha.vercel.app \
  --cors-origin https://splitit-alpha.vercel.app

.venv/bin/python scripts/load_check.py \
  --base-url https://splitit-api-qbgt.onrender.com \
  --requests 100 --concurrency 10
```

---

## 3. Backup, Recovery & Disaster Runbook

### Logical Database Backups (`pg_dump`)

Schedule periodic logical dumps before major releases or bulk migrations:

```bash
pg_dump "$DIRECT_DATABASE_URL" \
  --format=custom \
  --schema=public \
  --file="splitit-public-$(date +%Y%m%d).dump"
```

Keep backups encrypted outside git (`gpg -c splitit-public-*.dump`).

### Restoring Safely

1. Verify the target database schema is on matching migration revision (`0001`–`0010`).
2. Restore into a staging project first:
   ```bash
   pg_restore --clean --if-exists --no-owner --dbname="$STAGING_DB_URL" splitit-public-YYYYMMDD.dump
   ```
3. Run `scripts/smoke_test.py` and verify `group_member_balances` and sum-integrity triggers (`sum(expense_payers) == amount_paise`, `sum(expense_splits) == amount_paise`).

### Secret Rotation Checklist

- **Compromised `SUPABASE_SERVICE_ROLE_KEY`:** Rotate immediately in Supabase Project Settings -> API, update Render env var, and redeploy `splitit-api`.
- **Compromised `DATABASE_URL` password:** Reset DB password in Supabase Project Settings -> Database and update Render `DATABASE_URL`.
- **Compromised `CRON_SECRET`:** Regenerate secret in Render env vars and update your cron webhook header.
