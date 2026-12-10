# SplitMate — Hostel & Trip Expense Splitter

A full-stack Splitwise-style web app built step-by-step across a 4-week roadmap using **Python FastAPI + SQLite + HTML/JS/Tailwind CSS**.

---

## Full Project Plan & Proposed Approach

### 1. Problem Statement & Objectives
Splitting shared hostel, canteen, and trip expenses manually leads to rounding errors, forgotten bills, and tangled chains of IOUs. **SplitMate** solves this by:
1. Storing every transaction in **integer paise** (`₹1 = 100 paise`) so balances always sum strictly to zero.
2. Supporting **Equal**, **Exact**, and **Percentage** splits within persistent friend groups.
3. Running a **greedy debt-simplification algorithm** to minimize the number of settlement transfers.
4. Providing **one-tap UPI payment deep links** (`upi://pay?...`) for instant real-world settlements.

---

### 2. System Architecture & Technical Approach

| Layer | Technology | Purpose & Rationale |
| :--- | :--- | :--- |
| **Backend API** | FastAPI + Pydantic (Python 3.13) | Fast, type-safe REST APIs with automatic Swagger docs (`/docs`) and request validation. |
| **Authentication** | PBKDF2-HMAC-SHA256 + HMAC-SHA256 cookies | Salted password hashing (200k iterations) and signed `HttpOnly` session cookies (`split_session`) + Bearer token support using Python's standard library. |
| **Database** | SQLite (`sqlite3`, PostgreSQL-ready) | Zero-setup relational SQL storage with `PRAGMA foreign_keys = ON` and `CHECK` constraints. |
| **Frontend** | HTML + Vanilla JS + Tailwind CSS (CDN) | Clean, mobile-friendly single-page UI with no Node.js build step required. |
| **Testing** | `pytest` + FastAPI `TestClient` | Isolated temporary SQLite DB per test verifying schema constraints, auth, splits, and debt simplification. |

---

### 3. Database Schema Design

Core tables already initialized in [`app/database.py`](app/database.py):
1. **`users`**: `id`, `name`, `email` (unique), `upi_id` (optional), `password_hash`, `created_at`
2. **`groups`**: `id`, `name`, `description`, `created_by`, `created_at`
3. **`group_members`**: `group_id`, `user_id`, `joined_at` (`PRIMARY KEY (group_id, user_id)`)
4. **`expenses`**: `id`, `group_id`, `paid_by`, `description`, `amount_paise` (`CHECK > 0`), `split_type` (`'equal' | 'exact' | 'percentage'`), `created_at`
5. **`splits`**: `id`, `expense_id`, `user_id`, `amount_paise` (`CHECK >= 0`), `UNIQUE (expense_id, user_id)`

Planned addition for Week 3:
6. **`settlements`**: `id`, `group_id`, `paid_by`, `paid_to`, `amount_paise` (`CHECK > 0`), `note`, `created_at` — records completed payments separately from expenses so expense history remains immutable.

---

### 4. Core Algorithms & Invariants

- **Exact Integer-Paise Splitting (Week 2 Planned)**:
  - **Equal**: `base = total_paise // n`, `rem = total_paise % n`; the first `rem` participants (deterministic user-ID order) receive `base + 1`, guaranteeing `sum(splits) == total_paise`.
  - **Exact**: Validates every share is `>= 0` and `sum(shares_paise) == total_paise`.
  - **Percentage**: Validates percentages sum to `100%` (using basis points `10000` for decimal percentages like `33.33%`), then applies the Largest Remainder Method so integer paise shares sum strictly to `total_paise`.
- **Greedy Debt Simplification (Week 3 Planned)**:
  1. Compute each member's net balance in paise:
     `net = total_paid_expenses - total_owed_splits + settlements_paid - settlements_received`
  2. Partition non-zero members into **creditors** (`net > 0`) and **debtors** (`net < 0`).
  3. Using max-heaps / sorting, greedily match the largest debtor with the largest creditor for `min(debtor_owed, creditor_due)` until all net balances reach `0`.
  4. Reduces up to `N(N-1)/2` pairwise debts into at most `N - 1` transfers in `O(N log N)` time.
- **UPI Deep Link Generation (Week 4 Planned)**:
  - Format: `upi://pay?pa=<creditor_upi_id>&pn=<creditor_name>&am=<amount_in_rupees>&cu=INR&tn=SplitMate+Settlement`

---

### 5. Week-by-Week Roadmap

#### Week 1 — Web & Database Basics *(Done)*
- **Goal**: Accounts, relational schema, and group creation/membership.
- **Implemented Files**:
  - [`app/database.py`](app/database.py) — SQLite connection helper and 4 core tables + `group_members`.
  - [`app/security.py`](app/security.py) — PBKDF2 password hashing and HMAC-signed session tokens.
  - [`app/schemas.py`](app/schemas.py) & [`app/main.py`](app/main.py) — Pydantic schemas and FastAPI entrypoint.
  - [`app/routers/auth.py`](app/routers/auth.py) — `POST /api/auth/signup`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me`.
  - [`app/routers/groups.py`](app/routers/groups.py) — `GET /api/groups`, `POST /api/groups`, `GET /api/groups/{group_id}`, `POST /api/groups/{group_id}/members`.
  - [`static/index.html`](static/index.html) & [`static/app.js`](static/app.js) — Auth tabs, create group form, group list, member roster & invite by email.
  - [`tests/test_week1.py`](tests/test_week1.py) — 4 automated tests passing (`pytest -v`).

#### Week 2 — Expense Tracking & Ledger *(Next)*
- **Goal**: Add/edit/delete group expenses with Equal, Exact, and Percentage splits in integer paise and compute live member balances.
- **Planned Backend**:
  - Split engine module (`app/services/splits.py`) handling equal, exact, and percentage paise distribution.
  - Expense router (`app/routers/expenses.py`):
    - `POST /api/groups/{group_id}/expenses`
    - `GET /api/groups/{group_id}/expenses`
    - `PUT /api/groups/{group_id}/expenses/{expense_id}`
    - `DELETE /api/groups/{group_id}/expenses/{expense_id}`
    - `GET /api/groups/{group_id}/balances`
- **Planned Frontend**:
  - "Add Expense" modal/form (description, amount in `₹`, payer selector, split type tabs, participant checkboxes/inputs with live remaining-amount indicator).
  - Group ledger list showing who paid, each person's share, and edit/delete actions.
  - Per-member net balance summary bar (`Gets back ₹X` / `Owes ₹Y`).
- **Planned Verification**: Unit & API tests for `₹100 ÷ 3` rounding, invalid split rejection (`422`/`400`), edit/delete recalculation, and zero-sum group balance invariants.

#### Week 3 — Settle-Up Algorithm & UX *(Planned)*
- **Goal**: Simplify group debts into minimal transfers and record settlements cleanly.
- **Planned Backend**:
  - Add `settlements` table in `app/database.py`.
  - Debt-simplification service (`app/services/settlements.py`) implementing the greedy creditor/debtor matching algorithm.
  - Settlement router (`app/routers/settlements.py`):
    - `GET /api/groups/{group_id}/settlements/suggested`
    - `POST /api/groups/{group_id}/settlements`
    - `GET /api/groups/{group_id}/settlements`
- **Planned Frontend**:
  - "Settle Up" section displaying simplified transfers (e.g., `Kabir -> Aarav: ₹240.00`) with a one-click **Record Settlement** button.
  - Settlement history log and responsive mobile-first layout polish.
- **Planned Verification**: Automated tests on multi-person debt graphs (e.g., 5–6 messy debts reduced to 2–3 transfers), partial/full settlements, and zero-balance verification.

#### Week 4 — Real Hostel Testing, UPI Links & Deployment *(Planned)*
- **Goal**: Validate with real friends, add UPI deep links, deploy publicly, and record a demo.
- **Planned Features & Tasks**:
  - Profile endpoint to set/update `upi_id` (`PATCH /api/auth/me`) and "Pay via UPI" button generating `upi://pay?...` links on suggested settlements.
  - Real-world testing with 3–4 friends on canteen/trip bills (testing edge cases: excluding a member from an expense, editing bills after partial settlement, mobile viewport checks).
  - Deployment configuration (production `APP_SECRET`, persistent database or PostgreSQL/Supabase option, hosting on Render/Railway + static/frontend docs).
  - Final GitHub polish and 2-minute end-to-end demo video.

---

## Project Structure (Current — Week 1)

```text
├── app/
│   ├── main.py            # FastAPI entrypoint + static file serving
│   ├── database.py        # SQLite connection helper + core SQL schema
│   ├── security.py        # Password hashing + signed session tokens
│   ├── schemas.py         # Pydantic validation models
│   └── routers/
│       ├── auth.py        # /api/auth/* endpoints
│       └── groups.py      # /api/groups/* endpoints
├── static/
│   ├── index.html         # Tailwind CSS UI
│   └── app.js             # Frontend JS calling REST APIs
├── tests/
│   └── test_week1.py      # Automated pytest test suite
├── pytest.ini
└── requirements.txt
```

---

## Running Locally

1. **Start the FastAPI server:**
   ```powershell
   .\.venv\Scripts\uvicorn.exe app.main:app --reload
   ```
2. **Open in your browser:**
   - App UI: `http://127.0.0.1:8000`
   - Interactive API Docs (Swagger): `http://127.0.0.1:8000/docs`
3. **Run the automated tests:**
   ```powershell
   .\.venv\Scripts\pytest.exe -v
   ```
