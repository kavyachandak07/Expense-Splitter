<div align="center">

# Expense Splitter

**Split hostel, trip and mess bills. See who owes whom. Settle everyone in the fewest payments.**

[**Live app**](https://expense-splitter-dusky-seven.vercel.app) · [**API docs**](https://expense-splitter-4678.onrender.com/docs) · [How it works](#how-it-works) · [Project structure](#project-structure) · [Run it locally](#run-it-locally)

![React 19](https://img.shields.io/badge/React_19-20232A?logo=react&logoColor=61DAFB)
![FastAPI](https://img.shields.io/badge/FastAPI-009688?logo=fastapi&logoColor=white)
![C++20](https://img.shields.io/badge/C%2B%2B20-00599C?logo=cplusplus&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-4169E1?logo=postgresql&logoColor=white)
![Tailwind CSS 4](https://img.shields.io/badge/Tailwind_CSS_4-0F172A?logo=tailwindcss&logoColor=38BDF8)
![Docker](https://img.shields.io/badge/Docker-2496ED?logo=docker&logoColor=white)

<img src="docs/images/workspace.png" alt="Group workspace showing balances, the debt graph, recommended settlements and the expense history" width="900">

</div>

> [!NOTE]
> The API runs on a free tier that sleeps when idle. If the app looks empty at first, give it up to a minute to wake up, then refresh.

## What it does

Four friends go on a trip. testing1 pays for the hotel, testing2 for dinner, testing3 for the cab. Expense Splitter keeps the shared record, works out each person's balance, and tells the group exactly who should pay whom.

- **Three ways to split:** equally, by exact amounts, or by percentage
- **Quick-Add:** type `I paid 540 for dinner, split with testing2, testing2 had extra 60` and review the draft before saving
- **Minimum-payment settlement:** a C++20 solver finds the smallest possible number of payments for up to 16 people with open balances
- **Before and after graph:** see the tangle of debts next to the simplified plan
- **Exact money:** every amount is a whole number of paise, so ₹100 split three ways is 33.34 + 33.33 + 33.33, never 99.99
- **Full ledger:** edit or delete any expense, record settlements, and balances recalculate from the records
- **Light and dark themes**, on desktop and mobile

## See it work

| Expense | Amount | Paid by | Shared by |
| :--- | ---: | :--- | :--- |
| Hotel | ₹4,000 | testing1 | testing1, testing2, testing3, testing4 |
| Dinner | ₹1,800 | testing2 | testing1, testing2, testing3 |
| Cab | ₹600 | testing3 | testing1, testing2, testing3, testing4 |

If everyone repaid each other directly, that would take **5 payments**. The solver needs **3**.

<img src="docs/images/before-after.png" alt="Debt graph before optimisation with five payments, and after with three" width="900">

And with Quick-Add, a sentence becomes a draft you can check:

<img src="docs/images/quick-add.png" alt="Quick-Add turning a sentence into a draft expense with each person's share" width="560">

## How it works

```mermaid
flowchart LR
    UI["React app<br/>Vercel"] -- "JSON over HTTPS" --> API["FastAPI service<br/>Docker on Render"]
    API -- "function call" --> NLP["Sentence parser<br/>Python regex"]
    API -- "stdin / stdout" --> CPP["Settlement solver<br/>C++20 process"]
    API -- "supabase-py" --> DB[("PostgreSQL + Auth<br/>Supabase")]
```

### System layers and boundaries

| Layer | Responsibility | Kept strictly out of this layer |
| :--- | :--- | :--- |
| **React frontend** (`Vercel`) | Renders views, collects form/Quick-Add input, previews shares live, draws the SVG debt graph, manages dark/light theme | Never talks to the database or acts as the source of truth for final split math |
| **FastAPI backend** (`Render · Docker`) | Validates payloads with Pydantic, checks that the payer and participants belong to the group, applies split rules, persists rows, derives net balances, bridges to C++ | Contains no presentation logic |
| **Sentence parser** (`nlp_parser.py`) | Converts natural-language sentences into a structured draft expense using ordered regex rules | Never writes directly to the database; always returns a draft for confirmation |
| **Settlement solver** (`solver.cpp`) | Takes an array of integer paise balances over `stdin` and outputs minimal transfers over `stdout` | Knows nothing about users, groups, HTTP, or SQL |
| **PostgreSQL + Auth** (`Supabase`) | Stores users, groups, memberships, expenses, and per-user splits; handles password hashing via Supabase Auth | Never stores mutable cached balances |

Four core design principles hold the architecture together:

1. **The API is the only door to the data.** The browser never holds a database key.
2. **Balances are derived, never stored.** They are recomputed from the full expense and split ledger on every read, so an edit or delete cannot leave a stale total behind. Every read also checks the zero-sum invariant (`sum(balances) == 0`) and surfaces it in the UI as `₹0.00 Drift`.
3. **A settlement is just another expense.** When a debtor settles up, the backend stores an expense with `is_settlement = true` paid by the debtor with the creditor as the sole participant. One formula handles both bills and repayments, and repayments stay visible in the group's history.
4. **One split output shape.** Equal, Exact, and Percentage splits all normalize to `[{user_id, owed_amount_paise}, ...]`, so storage, balances, and the solver do not depend on how an expense was divided.

### Request and UI sync lifecycle

When you add, edit, delete, or settle an expense:

```mermaid
sequenceDiagram
    participant R as React
    participant F as FastAPI
    participant D as Supabase
    participant S as C++ solver
    R->>F: POST /groups/{id}/expenses (amount in paise)
    F->>F: Validate shape, verify members, compute exact splits
    F->>D: Insert one expense row, then its split rows
    F-->>R: Saved expense
    R->>F: GET /groups/{id}/balances
    F->>D: Read members, then expenses with nested splits
    F->>S: Pipe net balances over stdin
    S-->>F: Minimal transfers over stdout
    F-->>R: Balances, raw vs. optimized graphs, drift check
```

On the frontend, `App.jsx` owns the active session, selected group, member list, theme, and a shared `refreshKey` counter. `BalancesAndGraph` and `ExpenseSection` do not communicate directly—whenever either panel mutates data, it triggers `onDataChange` / `onSettled`, incrementing `refreshKey` so both panels re-fetch fresh server state in parallel.

### The settlement algorithm

For each person, `balance = total paid − total of own shares`. All balances add up to zero.

A set of *k* people whose balances sum to zero can always be settled in *k − 1* payments. So the more separate zero-sum subgroups we can find, the more payments we save:

```text
minimum payments = people with open balances − maximum number of zero-sum subgroups
```

| Situation | Method | Payments | Time |
| :--- | :--- | :--- | :--- |
| Up to 16 open balances | Bitmask dynamic programming over all subsets (`dp[mask]` tracks maximum zero-sum partitions) | Provably minimum | `O(n · 2ⁿ)` |
| More than 16 | Greedy: largest debtor pays largest creditor using two max-heaps (`priority_queue`) | At most *n − 1* | `O(n log n)` |

Greedy alone is not always optimal. For balances `[-1000, -700, 700, 600, 400]` it needs 4 payments because it matches `-1000` with `+700` first and breaks up the cancelling pair. The bitmask DP solver spots that `-700` and `+700` form an independent zero-sum subgroup and settles everyone in 3 payments. That exact case is locked into `test_ledger.py`.

### Interactive SVG debt graph

The debt graph is built directly in `BalancesAndGraph.jsx` with inline SVG and basic trigonometry—no external charting library:

- Members are spaced evenly around a circle starting at `-π/2` (top center) with deterministic colors hashed from each user's UUID (`memberStyle.js`).
- Directed arrows are shortened along their unit vector by the node radius so arrowheads land cleanly on circle edges.
- Rupee pills sit 42% of the way along each arrow (rather than 50%) to minimize label overlap on crossing lines.
- Hovering over any node highlights its incoming and outgoing transfers while dimming unrelated edges, and the **Before / Optimized** toggle lets users compare pairwise IOUs directly against the C++20 solver's output.

<details>
<summary><b>How Python talks to C++</b></summary>

The solver is compiled into a standalone binary (`backend/solver`). `run_cpp_solver` in `main.py` invokes it via `subprocess.run` (with an argument list—no shell—and a 5-second timeout), writes net balances to `stdin`, and parses the transfer plan from `stdout`.

```text
Input                        Output
4                            BITMASK_DP      algorithm used
50000 -50000 20000 -20000    2               number of payments
                             1 0 50000       debtor, creditor, paise
                             3 2 20000
```

People are identified by list index (`0..n-1`), and Python maps indices back to user records. No native Python bindings are needed, and a solver crash cannot take the FastAPI process down.

</details>

<details>
<summary><b>How the split types stay exact</b></summary>

| Type | Rule |
| :--- | :--- |
| Equal | Integer division (`total // n`). Leftover paise (`total % n`) go one each to the first participants deterministically. |
| Exact | Amounts must be non-negative integers and sum to `total_amount_paise` with zero drift. |
| Percentage | Largest Remainder Method: normalize by the actual sum of percentages, round every share down, then distribute leftover paise to the largest fractional remainders. |

</details>

<details>
<summary><b>How Quick-Add parses sentences</b></summary>

`backend/nlp_parser.py` runs a deterministic 4-stage regex pipeline (no external LLM calls—instant, free, and predictable):

1. **Normalize & identify payer:** Strips thousands commas (`1,800` → `1800`), matches `"I paid"`, `"testing2 paid"`, or `"paid by testing2"` (matching longer member names first via `re.escape` and word boundaries), defaulting to the signed-in user.
2. **Extract amount:** Looks for numbers after payment verbs (`paid`, `spent`, `covered`), currency markers (`₹`, `Rs`), or standalone non-percentage numbers.
3. **Extract description:** Captures the phrase after `"for"` up to a clause boundary or falls back to leftover text.
4. **Resolve split mode:** Checks patterns from most specific to least specific—percentages → `"extra"` surcharges (converted into an Exact split) → explicit amounts → Equal split (supporting `"excluding/without"` and comma/conjunction-separated name lists).

| Sentence (typed by testing1) | Result |
| :--- | :--- |
| `Airport cab 650 paid by testing2` | testing2 paid ₹650, shared equally by everyone |
| `I paid 540 for dinner, split with testing2, testing2 had extra 60` | testing1 ₹240, testing2 ₹300 |
| `Paid 1000 for rent, testing2 60%, my share is 40%` | testing2 ₹600, testing1 ₹400 |
| `Paid 1,800 for groceries excluding testing2, testing4` | Split equally among testing1 and testing3 |

</details>

## Project structure

```text
Expense-Splitter/
├── README.md
├── docs/
│   └── images/
│       ├── workspace.png               # Full group workspace screenshot
│       ├── before-after.png            # Raw IOUs vs. C++20 optimized graph comparison
│       └── quick-add.png               # Natural-language Quick-Add draft preview
├── backend/
│   ├── main.py                         # FastAPI app: Pydantic schemas, split engine, member guards,
│   │                                   # balance & pairwise IOU aggregator, solver bridge, 14 API routes
│   ├── nlp_parser.py                   # Rule-based regex parser turning sentences into draft expenses
│   ├── solver.cpp                      # C++20 Bitmask DP (n <= 16) + max-heap Greedy fallback solver
│   ├── test_ledger.py                  # 15 pytest tests: split math, rounding edge cases, DP vs. Greedy, 50 random ledgers
│   ├── test_parser.py                  # 6 pytest tests: thousands separators, comma name lists, exclusions, percentages, names
│   ├── requirements.txt                # Python dependencies (FastAPI, Uvicorn, Pydantic, supabase-py)
│   ├── Dockerfile                      # Linux container image: installs g++, compiles solver.cpp, launches Uvicorn
│   └── .dockerignore                   # Keeps .env, .venv, caches, and local binaries out of Docker builds
└── frontend/
    ├── index.html                      # App entry HTML, title, and custom ₹ SVG favicon
    ├── package.json                    # React 19, Vite, and Tailwind CSS 4 dependencies & scripts
    ├── vite.config.js                  # Vite build and Tailwind plugin configuration
    └── src/
        ├── main.jsx                    # React DOM entry point
        ├── index.css                   # Base styles and editorial off-white light theme override layer
        ├── App.jsx                     # Root state (session, theme, groups, members, refreshKey) and screen routing
        ├── components/
        │   ├── BalancesAndGraph.jsx    # Balance cards, drift badge, interactive SVG debt graph, Mark Settled action
        │   ├── ExpenseSection.jsx      # Manual & Quick-Add forms, live split previews, edit/delete, ledger history
        │   └── SplashScreen.jsx        # Theme-aware opening animation (once per browser session)
        └── utils/
            └── memberStyle.js          # Deterministic UUID-to-color hash and smart initials generator
```

## Data model

```mermaid
erDiagram
    users ||--o{ group_members : joins
    groups ||--o{ group_members : has
    groups ||--o{ expenses : contains
    users ||--o{ expenses : pays
    expenses ||--o{ splits : "divided into"
    users ||--o{ splits : owes
    expenses {
        uuid id PK
        uuid group_id FK
        uuid paid_by FK
        text description
        bigint total_amount_paise
        text split_type
        boolean is_settlement
    }
    splits {
        uuid expense_id FK
        uuid user_id FK
        bigint owed_amount_paise
    }
```

<details>
<summary><b>SQL to create the tables</b></summary>

Reconstructed from the queries in `main.py` and the project plan. Run it in the Supabase SQL editor.

```sql
create table users (
  id         uuid primary key references auth.users(id),
  name       text not null,
  email      text not null unique,
  upi_id     text,
  created_at timestamptz not null default now()
);

create table groups (
  id         uuid primary key default gen_random_uuid(),
  name       text not null,
  created_by uuid not null references users(id),
  created_at timestamptz not null default now()
);

create table group_members (
  group_id  uuid not null references groups(id) on delete cascade,
  user_id   uuid not null references users(id),
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);

create table expenses (
  id                 uuid primary key default gen_random_uuid(),
  group_id           uuid not null references groups(id) on delete cascade,
  paid_by            uuid not null references users(id),
  description        text not null,
  total_amount_paise bigint not null check (total_amount_paise > 0),
  split_type         text not null check (split_type in ('EQUAL','EXACT','PERCENTAGE')),
  is_settlement      boolean not null default false,
  created_at         timestamptz not null default now()
);

create table splits (
  id                uuid primary key default gen_random_uuid(),
  expense_id        uuid not null references expenses(id) on delete cascade,
  user_id           uuid not null references users(id),
  owed_amount_paise bigint not null check (owed_amount_paise >= 0),
  unique (expense_id, user_id)
);

create index on expenses (group_id, created_at desc);
create index on group_members (user_id);
```

</details>

## Run it locally

You need Python 3.12+, Node.js 20.19+ (or 22.12+), a C++20 compiler, and a free [Supabase](https://supabase.com) project with the tables above.

**1. Backend**

```bash
git clone https://github.com/akshanshj-2112/Expense-Splitter.git
cd Expense-Splitter/backend
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
g++ -O3 -std=c++20 solver.cpp -o solver
```

Create `backend/.env`:

```bash
SUPABASE_URL=https://<your-project>.supabase.co
SUPABASE_KEY=<service-role-key>   # server only, never commit or expose this
```

```bash
uvicorn main:app --reload         # http://127.0.0.1:8000/docs
```

**2. Frontend**, in a second terminal

```bash
cd Expense-Splitter/frontend
npm install
npm run dev                       # http://localhost:5173
```

<details>
<summary><b>Something not working?</b></summary>

| You see | Do this |
| :--- | :--- |
| `Missing SUPABASE_URL or SUPABASE_KEY` | Create `backend/.env` as shown above |
| `Exec format error` | Recompile the solver (`g++ -O3 -std=c++20 solver.cpp -o solver`) |
| `Cannot reach backend` | Start Uvicorn on port 8000 |
| A CORS error in the console | Open `localhost:5173`, not `127.0.0.1:5173` |
| You are on Windows | Use WSL or Docker, because the API looks for a file named `solver` |

</details>

### Tests

```bash
cd backend
pip install pytest
pytest -v
```

21 tests cover the three split types, their rejection and rounding rules, the Quick-Add sentence parser (`test_parser.py`), and the C++20 solver (`test_ledger.py`, including 50 random ledgers and a 22-person greedy fallback test). They require the compiled solver binary and placeholder values for the two Supabase environment variables, and run completely offline without touching the database.

## API

Interactive documentation is generated at [`/docs`](https://expense-splitter-4678.onrender.com/docs).

| Method | Path | Purpose |
| :--- | :--- | :--- |
| `POST` | `/auth/signup`, `/auth/login` | Create an account, sign in |
| `POST` | `/groups` | Create a group |
| `GET` | `/groups/{user_id}` | List a user's groups |
| `GET` `POST` | `/groups/{group_id}/members` | List members, add one by email |
| `GET` `POST` | `/groups/{group_id}/expenses` | List expenses, add one |
| `PUT` `DELETE` | `/groups/{group_id}/expenses/{expense_id}` | Edit or delete an expense |
| `POST` | `/groups/{group_id}/expenses/parse` | Turn a sentence into a draft |
| `GET` | `/groups/{group_id}/balances` | Balances, both graphs, statistics |
| `POST` | `/groups/{group_id}/settle` | Record a settlement |

## Deployment

| Part | Host | Root | Environment variables |
| :--- | :--- | :--- | :--- |
| Frontend | Vercel | `frontend` | `VITE_API_URL` |
| Backend | Render (Docker) | `backend` | `SUPABASE_URL`, `SUPABASE_KEY`, `FRONTEND_URL` |

The Docker build compiles `solver.cpp` for Linux inside the container. `VITE_API_URL` is baked into the frontend bundle at build time, so redeploy Vercel after changing it.

## Design decisions

| Decision | Why | What it costs |
| :--- | :--- | :--- |
| Integer paise | Decimal fractions are not exact in floating point | Convert at the edges |
| Balances computed on read | No stored total can go out of date | Work grows with a group's history |
| Exact solver with a greedy fallback | Best answer for real group sizes, bounded time for large ones | Two code paths to test |
| C++ as a separate process | Isolation, simple text interface, independent tests | Process start-up (~2 ms) on each request |
| Regex parser with a confirmation step | Free and predictable, and nothing is saved unseen | Limited phrasing |
| Plain React hooks | Small app, no extra state or routing libraries | `App.jsx` owns screen switching |

## Known limits

This is a learning project. **Please don't put sensitive data in it yet.**

- [ ] **Authorisation:** routes do not yet verify the access token or group membership per request
- [ ] **Atomic writes:** an expense and its splits are saved in two calls rather than a single Postgres transaction
