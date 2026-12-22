# Expense Splitter

**A full-stack web application for recording shared expenses, computing group balances and recommending settlements.**

Developed by Akshansh Jain using React, FastAPI, C++20 and Supabase (PostgreSQL).

| Component | Address |
| :--- | :--- |
| Web application | [expense-splitter-dusky-seven.vercel.app](https://expense-splitter-dusky-seven.vercel.app) |
| Backend API | [expense-splitter-4678.onrender.com](https://expense-splitter-4678.onrender.com) |

> The backend is hosted on a free tier that suspends idle services. The first request after a period of inactivity may take 30 to 50 seconds.

---

## Contents

1. [Introduction](#1-introduction)
2. [Requirements](#2-requirements)
3. [Technology Stack](#3-technology-stack)
4. [System Architecture](#4-system-architecture)
5. [Project Structure](#5-project-structure)
6. [Core System Design](#6-core-system-design)
7. [Application Workflows](#7-application-workflows)
8. [Domain Logic](#8-domain-logic)
9. [Key Innovations](#9-key-innovations)
10. [Development Methodology](#10-development-methodology)
11. [API Reference](#11-api-reference)
12. [Installation and Configuration](#12-installation-and-configuration)
13. [Testing and Verification](#13-testing-and-verification)
14. [Build and Deployment](#14-build-and-deployment)
15. [Design Decisions](#15-design-decisions)
16. [Limitations and Future Work](#16-limitations-and-future-work)
17. [Glossary](#17-glossary)

---

## 1. Introduction

### 1.1 Problem statement
When a group shares costs, such as on a trip or in a hostel, different members pay different bills. Determining who owes whom becomes difficult as the number of bills increases, and manual calculation is prone to error.

### 1.2 Objective
Expense Splitter provides a shared record of expenses for each group. It calculates every member's balance from that record and recommends a small set of payments that settles all balances.

### 1.3 Scope
The application covers user accounts, groups, expense management, balance calculation and settlement records. It **records** payments; it does not transfer money.

### 1.4 Intended context
The project plan identifies hostel life at IIT Roorkee as the target setting: rooms, mess tables, trips and club events.

---

## 2. Requirements

### 2.1 Functional requirements

| ID | The system shall allow a user to | Status |
| :--- | :--- | :--- |
| FR-01 | Register, sign in and sign out | Implemented |
| FR-02 | Create groups and add registered users by email | Implemented |
| FR-03 | Add, view, edit and delete expenses | Implemented |
| FR-04 | Split an expense equally, by exact amount or by percentage | Implemented |
| FR-05 | Enter an expense as a sentence and review it before saving | Implemented, with [limitations](#16-limitations-and-future-work) |
| FR-06 | View the balance of every group member | Implemented |
| FR-07 | View recommended settlements as a list and a graph | Implemented |
| FR-08 | Record a settlement | Implemented |

### 2.2 Non-functional requirements

| Quality | Approach |
| :--- | :--- |
| Accuracy | Money is stored as integers in paise |
| Performance | Settlement optimisation runs in compiled C++ |
| Maintainability | Interface, API, parser and solver are separate modules |
| Portability | The backend is containerised with Docker |
| Usability | Responsive layout, live previews, light and dark themes |
| Security | Secrets are held on the server; request authorisation is **not yet implemented** |

---

## 3. Technology Stack

### 3.1 Programming languages

| Language | Purpose | Location | Approx. lines |
| :--- | :--- | :--- | ---: |
| JavaScript (JSX) | User interface | `frontend/src/` | 1,900 |
| Python | API, business logic, parser, tests | `backend/*.py` | 1,100 |
| C++20 | Settlement solver | `backend/solver.cpp` | 165 |
| CSS | Tailwind import and light theme | `frontend/src/index.css` | 145 |
| HTML | Application shell | `frontend/index.html` | 13 |
| Dockerfile | Backend build definition | `backend/Dockerfile` | 17 |

### 3.2 Frameworks, libraries and services

| Technology | Role |
| :--- | :--- |
| React 19 | Component-based user interface |
| Vite 8 | Development server and production bundler |
| Tailwind CSS 4 | Utility-class styling |
| Oxlint | Static analysis of frontend code |
| FastAPI | HTTP API framework |
| Uvicorn | Application server |
| Pydantic | Request validation |
| supabase-py | Database and authentication client |
| python-dotenv | Loading of environment variables |
| pytest | Automated testing |
| Supabase | Managed PostgreSQL and authentication |
| Docker | Reproducible backend environment |
| Render | Backend hosting |
| Vercel | Frontend hosting |

---

## 4. System Architecture

### 4.1 Overview
The system follows a **three-tier architecture** (presentation, application and data), with one additional native component for computation.

```mermaid
flowchart TD
    subgraph Presentation["Presentation tier (Vercel)"]
        UI["React single-page application"]
    end
    subgraph Application["Application tier (Docker on Render)"]
        API["FastAPI service"]
        NLP["Parser module"]
        CPP["C++ solver process"]
    end
    subgraph Data["Data tier (Supabase)"]
        AUTH["Authentication service"]
        DB[("PostgreSQL")]
    end
    UI -- "HTTPS, JSON" --> API
    API -- "function call" --> NLP
    API -- "stdin, stdout" --> CPP
    API -- "HTTPS" --> AUTH
    API -- "HTTPS" --> DB
```

### 4.2 Responsibilities

| Component | Responsible for | Not responsible for |
| :--- | :--- | :--- |
| Frontend | Presentation, input handling, previews, graph | Database access |
| API service | Validation, business rules, persistence, orchestration | Presentation |
| Parser | Converting a sentence into a draft expense | Saving data |
| Solver | Converting balances into payments | Users, groups or storage |
| Database | Durable storage and relationships | Balance calculation |

### 4.3 Communication

| Path | Protocol | Format |
| :--- | :--- | :--- |
| Browser to API | HTTPS | JSON |
| API to Supabase | HTTPS | JSON, through `supabase-py` |
| API to parser | Python function call | Text and member list |
| API to solver | Operating system process | Plain text |

### 4.4 Architectural principles
1. **The API is the only path to data.** The browser holds no database credentials.
2. **Balances are derived, not stored.** They are recalculated from expense records on request.
3. **The server is authoritative.** Previews shown in the browser are informative; the server recalculates every value before saving.
4. **Computation is isolated.** The solver has no knowledge of the web or the database.
5. **Configuration is external.** Addresses and secrets come from environment variables.

---

## 5. Project Structure

### 5.1 Directory layout

```text
Expense-Splitter/
├── README.md
├── .gitignore
│
├── backend/
│   ├── main.py                API routes, business logic, solver integration
│   ├── nlp_parser.py          Sentence parser
│   ├── solver.cpp             Settlement solver source
│   ├── solver                 Compiled binary (built on macOS; rebuild locally)
│   ├── test_ledger.py         Automated tests
│   ├── requirements.txt       Python dependencies
│   └── Dockerfile             Container build definition
│
└── frontend/
    ├── index.html             Application shell
    ├── package.json           Scripts and dependencies
    ├── package-lock.json      Locked dependency versions
    ├── vite.config.js         React and Tailwind plugins
    ├── .oxlintrc.json         Lint rules
    ├── public/                Static files
    └── src/
        ├── main.jsx           React entry point
        ├── App.jsx            Session, navigation, groups, theme
        ├── index.css          Global styles and light theme
        ├── components/
        │   ├── SplashScreen.jsx
        │   ├── ExpenseSection.jsx
        │   └── BalancesAndGraph.jsx
        ├── utils/
        │   └── memberStyle.js
        ├── App.css            Unused template file
        └── assets/            Unused template images
```

### 5.2 Module responsibilities

| Module | Responsibility | Depends on |
| :--- | :--- | :--- |
| `main.jsx` | Mounts the React application | `App.jsx` |
| `App.jsx` | Authentication screens, group list, workspace layout, shared state | All components, API |
| `ExpenseSection.jsx` | Expense form, Quick-Add, editing, deletion, history | API, `memberStyle.js` |
| `BalancesAndGraph.jsx` | Balances, debt graph, settlement actions | API, `memberStyle.js` |
| `SplashScreen.jsx` | Opening animation | None |
| `memberStyle.js` | Consistent colour and initials for each member | None |
| `main.py` | HTTP interface and business logic | Parser, solver, Supabase |
| `nlp_parser.py` | `parse_quick_expense` and its helpers | None (standard library only) |
| `solver.cpp` | Settlement computation | None (standard library only) |
| `test_ledger.py` | Verification of split logic and solver | `main.py`, solver |

---

## 6. Core System Design

This section describes how the software operates internally.

### 6.1 Anatomy of a request
The addition of an expense passes through every layer of the system and therefore illustrates the design as a whole.

```mermaid
sequenceDiagram
    participant U as User
    participant R as React component
    participant M as CORS middleware
    participant F as FastAPI route
    participant B as Business logic
    participant D as Supabase
    U->>R: Submit the form
    R->>R: Validate input, convert to paise
    R->>M: POST /groups/{id}/expenses
    M->>F: Origin permitted
    F->>F: Validate body with Pydantic
    F->>B: compute_splits
    B-->>F: Share for each participant
    F->>D: Insert expense row
    F->>D: Insert split rows
    F-->>R: JSON response
    R->>R: Update state, raise refreshKey
    R-->>U: History and balances refresh
```

**Stage 1: input handling (browser).** `handleSaveExpense` prevents the default page reload, checks the description, amount and participants, and builds the request body. The same function handles creation and editing.

```js
const res = await fetch(url, {
  method: isEditing ? "PUT" : "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(payload),
});
```

**Stage 2: origin check.** `CORSMiddleware` permits browser requests only from the local development address and the address in `FRONTEND_URL`.

**Stage 3: routing and validation.** FastAPI selects the handler from the method and path. Pydantic then checks the body against a declared model. A wrongly typed request is rejected with status `422` before any project code runs.

```python
class CreateExpenseRequest(BaseModel):
    description: str
    paid_by: str
    total_amount_paise: int
    split_type: str  # "EQUAL", "EXACT", or "PERCENTAGE"
    participant_ids: list[str] = []
    exact_splits: dict[str, int] | None = None
    percentage_splits: dict[str, float] | None = None
```

**Stage 4: business rules.** `compute_splits` enforces rules that types alone cannot express: the amount must be positive, exact amounts must equal the total, and percentages must total 100. All three split types produce the same output shape:

```python
[{"user_id": "...", "owed_amount_paise": 3334}, ...]
```

This common shape is the central contract of the system. Storage, balances and the history view depend on it and do not need to know which split type produced it.

**Stage 5: persistence.** One row is written to `expenses`, followed by one row per participant to `splits`.

**Stage 6: interface update.** The component adds the returned expense to its list and notifies `App`, which causes both panels to reload from the server.

### 6.2 Backend design
The backend is a single service organised in layers within `main.py`.

| Layer | Contents |
| :--- | :--- |
| Configuration | Environment variables, Supabase client, solver path, CORS |
| Contracts | Pydantic request models |
| Domain functions | `compute_splits`, `run_cpp_solver` |
| Route handlers | Accounts, groups, members, expenses, balances, settlements |

**Fail-fast configuration.** The service refuses to start if the database address or key is absent, so misconfiguration is detected at launch and not at the first request.

**Error handling.** Deliberate errors are raised as `HTTPException` with a specific status code. Handlers that can raise them re-throw them unchanged, and convert unexpected exceptions into status `400`:

```python
except HTTPException:
    raise
except Exception as e:
    raise HTTPException(status_code=400, detail=str(e))
```

**Two database clients.** A long-lived client with administrative rights performs data operations. Sign-in uses a new, temporary client, because signing in on the shared client would replace its administrative session with that of one user.

**Concurrency.** Route handlers are ordinary (synchronous) functions, which FastAPI runs in a thread pool.

### 6.3 Frontend design
The frontend is a single-page application built from function components and React hooks. It uses no router or state management library.

**State ownership.** Each item of state is held by the lowest component that needs it.

| Owner | State held |
| :--- | :--- |
| `App` | Signed-in user, theme, groups, selected group, members, `refreshKey` |
| `ExpenseSection` | Expense history, form fields, Quick-Add draft, expense being edited |
| `BalancesAndGraph` | Balance data, graph mode, highlighted member, settlement in progress |

**Data flow.** Data moves from parent to child through properties. Children report changes to the parent through callback functions.

**Synchronisation.** The two workspace panels do not communicate directly. After any change, `App` increments a counter, and both panels reload when it changes.

```js
// App.jsx
const triggerRefresh = () => setRefreshKey((k) => k + 1);

// BalancesAndGraph.jsx
useEffect(() => {
  fetchBalances();
}, [groupId, refreshKey]);
```

**Navigation.** The visible screen follows from state:

| Condition | Screen |
| :--- | :--- |
| No user | Sign in or sign up |
| User without a selected group | Group list |
| Selected group | Group workspace |

**Persistence in the browser.** The session and theme are kept in `localStorage` and survive a page reload.

**Feedback.** Buttons are disabled while their request is in progress, and failures from the principal actions are shown beside the relevant control.

### 6.4 Data design
Five tables hold all application data.

```mermaid
erDiagram
    users ||--o{ group_members : joins
    groups ||--o{ group_members : has
    users ||--o{ groups : creates
    groups ||--o{ expenses : contains
    users ||--o{ expenses : pays
    expenses ||--o{ splits : "divided into"
    users ||--o{ splits : owes
    users {
        uuid id PK
        text name
        text email
        text upi_id
    }
    groups {
        uuid id PK
        text name
        uuid created_by FK
        timestamptz created_at
    }
    group_members {
        uuid group_id FK
        uuid user_id FK
    }
    expenses {
        uuid id PK
        uuid group_id FK
        uuid paid_by FK
        text description
        bigint total_amount_paise
        text split_type
        boolean is_settlement
        timestamptz created_at
    }
    splits {
        uuid expense_id FK
        uuid user_id FK
        bigint owed_amount_paise
    }
```

| Table | Purpose |
| :--- | :--- |
| `users` | Profile of each registered user; passwords are held by Supabase Auth |
| `groups` | One row per group |
| `group_members` | Many-to-many link between users and groups |
| `expenses` | One row per bill or settlement |
| `splits` | Each participant's share of an expense |

**Related queries.** The API retrieves linked rows in one request, which relies on the foreign keys:

```python
.select("id, paid_by, total_amount_paise, is_settlement, splits(user_id, owed_amount_paise)")
```

**Derived state.** No balance column exists. Editing or deleting an expense therefore requires no correction of stored totals.

**Consistency.** An expense and its splits are currently written in separate operations, not in one transaction. See [section 16](#16-limitations-and-future-work).

<details>
<summary>Schema definition (reconstructed)</summary>

The schema is managed in Supabase and is not part of the repository. The following is reconstructed from the application's queries and the project plan, and should be checked against the live database.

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
```

</details>

### 6.5 Integration of the C++ solver
The solver is a separate executable, not a Python extension. `run_cpp_solver` starts it, writes the balances to its standard input and reads the result from its standard output.

```python
result = subprocess.run(
    [str(SOLVER_PATH)],
    input=stdin_payload,
    text=True,
    capture_output=True,
    timeout=5,
    check=True,
)
```

The interface between the two languages is a small text protocol.

```text
Input                        Output
4                            BITMASK_DP      (algorithm used)
50000 -50000 20000 -20000    2               (number of payments)
                             1 0 50000       (debtor, creditor, paise)
                             3 2 20000
```

People are identified by their position in the list. Python retains the mapping from positions to users and restores the names afterwards.

| Benefit | Cost |
| :--- | :--- |
| No binding code or extension packaging | A new process for each balance request |
| A solver failure cannot corrupt the Python process | Data must be converted to and from text |
| The solver can be compiled and tested independently | The binary must be built for each platform |

### 6.6 Authentication and security

| Concern | Current behaviour |
| :--- | :--- |
| Password storage | Delegated to Supabase Auth |
| Database credentials | Server environment variables only |
| Cross-origin browser access | Restricted by CORS |
| Session | User details and access token stored in `localStorage` |
| **Request authentication** | **Not implemented: routes do not verify the token** |
| **Authorisation** | **Not implemented: group membership is not checked** |

The server uses an administrative key, which bypasses database row-level security. All access control must therefore be enforced by the API, and this remains the most important outstanding work. CORS restricts browsers only and is not a substitute.

---

## 7. Application Workflows

### 7.1 Registration and sign-in
1. The client submits the details to `/auth/signup` or `/auth/login`.
2. On registration, the server creates an account in Supabase Auth, marks the email as confirmed and stores the profile in `users`.
3. On sign-in, a temporary client verifies the password, and the server returns the profile and access token.
4. The browser stores the response and displays the group list.

### 7.2 Group and member management
1. Creating a group inserts the group and records its creator as the first member.
2. To add a member, the server finds the user by email, rejects unknown or duplicate users, and inserts the membership.

### 7.3 Quick-Add

```mermaid
sequenceDiagram
    participant R as ExpenseSection
    participant A as FastAPI
    participant D as Database
    participant P as Parser
    R->>A: POST /expenses/parse with the sentence
    A->>D: Read group members
    A->>P: parse_quick_expense
    P-->>A: Draft expense and notes
    A-->>R: Preview (nothing saved)
    R->>A: POST /expenses on confirmation
    A->>D: Save expense and splits
```

A confirmed draft passes through the same route and validation as a manual entry. The user may instead load the draft into the form for correction.

### 7.4 Balance retrieval

```mermaid
sequenceDiagram
    participant R as BalancesAndGraph
    participant A as FastAPI
    participant D as Database
    participant S as Solver
    R->>A: GET /groups/{id}/balances
    A->>D: Read members, expenses and splits
    A->>A: Compute net balances and direct debts
    A->>S: List of balances
    S-->>A: List of payments
    A->>A: Attach names and statistics
    A-->>R: Balances, both graphs, statistics
```

### 7.5 Settlement
Selecting **Mark Settled** stores an expense flagged `is_settlement`, paid by the debtor, with the creditor as its only participant. Balances are then recalculated by the normal process.

### 7.6 Modification and deletion
- **Edit:** shares are recalculated, the expense is updated and its split rows are replaced.
- **Delete:** split rows are removed, followed by the expense.
- **Settlement records** may be deleted but not edited.

---

## 8. Domain Logic

### 8.1 Representation of money
Binary floating-point numbers cannot represent most decimal fractions exactly. Amounts are therefore converted to integer paise (₹1 = 100 paise) before transmission and stored as integers.

### 8.2 Split strategies

| Type | Rule |
| :--- | :--- |
| Equal | Integer division; remaining paise are assigned one each to the first participants |
| Exact | Supplied amounts must be non-negative and sum to the total |
| Percentage | Largest Remainder Method: shares are rounded down, and remaining paise go to the largest fractions (tolerance of 0.01 on the total) |

### 8.3 Balances
For each member:

```text
balance = total amount paid − total of own shares
```

A positive balance is money to be received; a negative balance is money owed. In a consistent ledger the balances sum to zero, and the interface reports whether this holds.

### 8.4 Settlement optimisation
A group of *n* people with non-zero balances can be settled in at most *n − 1* payments. Each additional subgroup that independently sums to zero saves one payment:

```text
minimum payments = n − maximum number of zero-sum subgroups
```

| Condition | Method | Result | Time |
| :--- | :--- | :--- | :--- |
| All balances zero | None | No payments | – |
| Up to 16 non-zero balances summing to zero | Bitmask dynamic programming | Minimum number of payments | `O(n × 2ⁿ)` |
| Otherwise | Greedy with priority queues | Valid, not necessarily minimal | `O(n log n)` |

The dynamic programme represents each subset of people as a binary number, computes the sum of every subset, finds the largest number of zero-sum subgroups, and settles each subgroup separately.

### 8.5 Worked example

| Expense | Amount | Paid by | Shared by |
| :--- | ---: | :--- | :--- |
| Hotel | ₹4000 | Alice | Alice, Bob, Charlie, Dave |
| Dinner | ₹1800 | Bob | Alice, Bob, Charlie |
| Cab | ₹600 | Charlie | Alice, Bob, Charlie, Dave |

| Member | Paid | Share | Balance |
| :--- | ---: | ---: | ---: |
| Alice | 4000 | 1750 | +2250 |
| Bob | 1800 | 1750 | +50 |
| Charlie | 600 | 1750 | −1150 |
| Dave | 0 | 1150 | −1150 |

Direct repayment requires five transfers. The solver requires three: Dave pays Alice ₹1150, Charlie pays Alice ₹1100 and Charlie pays Bob ₹50.

### 8.6 Sentence parser
The parser is rule-based (regular expressions) and uses no machine-learning model.

```mermaid
flowchart LR
    A["Payer"] --> B["Amount"] --> C["Description"] --> D["Split type"] --> E["Draft"]
```

| Element | Recognised from | Default |
| :--- | :--- | :--- |
| Payer | "Bob paid", "paid by Bob", "I paid" | Current user |
| Amount | Number after paid, spent, covered, ₹, Rs or INR; otherwise the first non-percentage number | Error |
| Description | Words following "for" | Remaining words, or "Quick Expense" |
| Participants | "excluding X", "everyone", "split with X" | All members |

The split type is chosen in order of priority: percentage, extra charge, exact amounts, then equal.

| Verified input (current user: Alice) | Result |
| :--- | :--- |
| `Airport cab 650 paid by Bob` | Bob paid ₹650, shared equally |
| `I paid 540 for Maggi, split with Bob, Bob had extra 60` | Alice ₹240, Bob ₹300 |
| `Paid 1000 for rent, Bob 60%, my share is 40%` | Bob ₹600, Alice ₹400 |
| `Paid 1000 for groceries excluding Dave` | Three shares totalling ₹1000 |

Names in a list must be written without commas, and amounts without thousands separators.

### 8.7 Graph rendering
The debt graph is drawn in SVG without a charting library. Members are placed evenly on a circle, and each payment is drawn as a labelled arrow. The "Before" view shows debts netted only between each pair of people; the "Optimized" view shows the solver's result.

---

## 9. Key Innovations

1. **Polyglot design.** Python manages web requests while a C++20 program performs the combinatorial search.
2. **Minimum-payment settlement.** For up to 16 non-zero balances, the number of payments is provably minimal, with a greedy fallback beyond that.
3. **Settlements as ledger entries.** Repayments reuse the expense model, so no separate balance logic is required and history is preserved.
4. **Offline sentence parsing.** Expenses can be entered in natural phrasing without an external AI service.
5. **Confirmation before persistence.** Parsed drafts are reviewed by the user before they are saved.
6. **Before and after comparison.** The graph makes the effect of optimisation visible.
7. **Ledger integrity indicator.** The interface reports any non-zero total of balances.

---

## 10. Development Methodology

### 10.1 Approach
The project followed **plan-first, incremental development**. A written plan defined the stack, data model, money representation and algorithm before implementation. The system was then built in phases, each adding a working capability on top of the previous one.

```mermaid
flowchart TD
    P0["0. Planning"] --> P1["1. Backend foundation"]
    P1 --> P2["2. User interface foundation"]
    P2 --> P3["3. Expense management"]
    P3 --> P4["4. Settlement engine and visualisation"]
    P4 --> P5["5. Editing and testing"]
    P5 --> P6["6. Deployment"]
    P6 --> P7["7. Refinement"]
```

### 10.2 Phases

| Phase | Objective | Deliverables | Engineering significance |
| :--- | :--- | :--- | :--- |
| 0. Planning | Define the system | Project plan, schema, roadmap | Fixed the key decisions early |
| 1. Backend foundation | Establish server and data access | FastAPI, Supabase connection, accounts, groups | Placed all data access behind the API |
| 2. Interface foundation | Connect a client to the API | React sign-in and group screens | Proved the path from browser to database |
| 3. Expense management | Deliver the primary function | Members, three split types, Quick-Add | Established the common split format |
| 4. Settlement engine | Turn records into actions | C++ solver, balances, graph, settlement, deletion | Added the native component and derived balances |
| 5. Editing and testing | Improve correctness | Expense editing, pytest suite | Verified split logic and solver |
| 6. Deployment | Run outside the development machine | Dockerfile, dependency file, environment variables | Separated configuration from code |
| 7. Refinement | Improve presentation | Documentation, splash screen, themes | Completed the user experience |

### 10.3 Practices observed
- **Version control:** Git, with each major phase recorded in descriptive commits.
- **Separation of concerns:** the parser, solver and interface components are separate files.
- **Testing:** automated tests for the calculations where errors would affect money.
- **Environment-based configuration:** the same source runs locally and in production.

### 10.4 Plan compared with implementation

| Topic | Planned | Implemented |
| :--- | :--- | :--- |
| Technology stack | React, FastAPI, Supabase | As planned |
| Money representation | Integer paise | As planned |
| Settlements | Ledger entries | As planned |
| Settlement algorithm | Greedy with two heaps | Extended: exact dynamic programming with greedy fallback |
| Sentence entry and debt graph | Not planned | Added |
| Atomic writes | Single database transaction | Outstanding |
| Token-based authentication | Supabase JWT | Token issued; verification outstanding |
| UPI links and CSV export | Stretch goals | Not implemented |

---

## 11. API Reference

Local base address: `http://127.0.0.1:8000`. Interactive documentation is generated at `/docs`.

| Method | Path | Purpose |
| :--- | :--- | :--- |
| GET | `/` | Health check |
| POST | `/auth/signup` | Create an account |
| POST | `/auth/login` | Sign in |
| POST | `/groups` | Create a group |
| GET | `/groups/{user_id}` | List a user's groups |
| POST | `/groups/{group_id}/members` | Add a member by email |
| GET | `/groups/{group_id}/members` | List members |
| POST | `/groups/{group_id}/expenses` | Add an expense |
| GET | `/groups/{group_id}/expenses` | List expenses, newest first |
| PUT | `/groups/{group_id}/expenses/{expense_id}` | Edit an expense |
| DELETE | `/groups/{group_id}/expenses/{expense_id}` | Delete an expense |
| POST | `/groups/{group_id}/expenses/parse` | Parse a sentence into a draft |
| GET | `/groups/{group_id}/balances` | Balances, graphs and statistics |
| POST | `/groups/{group_id}/settle` | Record a settlement |

### 11.1 Request bodies

| Route | Fields |
| :--- | :--- |
| Sign up | `name`, `email`, `password` |
| Sign in | `email`, `password` |
| Create group | `name`, `created_by` |
| Add member | `email` |
| Add or edit expense | `description`, `paid_by`, `total_amount_paise`, `split_type`, and one of `participant_ids`, `exact_splits`, `percentage_splits` |
| Parse | `text`, `current_user_id` |
| Settle | `from_user_id`, `to_user_id`, `amount_paise` |

```json
{
  "description": "Dinner",
  "paid_by": "<user-id>",
  "total_amount_paise": 180000,
  "split_type": "EQUAL",
  "participant_ids": ["<user-id>", "<user-id>"]
}
```

### 11.2 Balance response (abridged)

```json
{
  "members": [{ "user_id": "...", "name": "Alice", "net_balance_paise": 50000 }],
  "ledger_verified": true,
  "ledger_drift_paise": 0,
  "algorithm_used": "BITMASK_DP",
  "raw_edges": [],
  "optimal_transfers": [{ "from_name": "Bob", "to_name": "Alice", "amount_paise": 50000 }],
  "stats": { "raw_count": 3, "optimal_count": 1, "saved_count": 2, "reduction_pct": 67 }
}
```

### 11.3 Status codes

| Code | Meaning |
| :--- | :--- |
| 200 | Success |
| 400 | Business rule violated or operation failed |
| 401 | Sign-in failed |
| 404 | Record or user not found |
| 422 | Request body does not match the model |
| 500 | Solver binary missing |

Error responses have the form `{ "detail": "message" }`.

---

## 12. Installation and Configuration

### 12.1 Prerequisites
- Python 3.12 or later
- Node.js 20.19+ or 22.12+
- A C++20 compiler (`g++` or `clang++`)
- A Supabase project with the schema in [section 6.4](#64-data-design)

### 12.2 Backend

```bash
git clone https://github.com/akshanshj-2112/Expense-Splitter.git
cd Expense-Splitter/backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
g++ -O3 -std=c++20 solver.cpp -o solver
```

Create `backend/.env`, then start the server with `uvicorn main:app --reload`.

| Variable | Required | Description |
| :--- | :--- | :--- |
| `SUPABASE_URL` | Yes | Supabase project address |
| `SUPABASE_KEY` | Yes | Service role key; must remain secret |
| `FRONTEND_URL` | Production | Permitted frontend origin |

On Windows, use WSL or Docker, because the server expects an executable named `solver`.

### 12.3 Frontend
In a second terminal:

```bash
cd Expense-Splitter/frontend
npm install
npm run dev
```

Open `http://localhost:5173`. The address `127.0.0.1:5173` is not on the permitted origin list. The optional variable `VITE_API_URL` sets the backend address and defaults to `http://127.0.0.1:8000`.

### 12.4 Troubleshooting

| Symptom | Resolution |
| :--- | :--- |
| `Missing SUPABASE_URL or SUPABASE_KEY` | Check `backend/.env` |
| `Exec format error` | Recompile the solver on the current machine |
| `Cannot reach backend` | Start Uvicorn on port 8000 |
| CORS error | Use `localhost:5173` or set `FRONTEND_URL` |

---

## 13. Testing and Verification

```bash
cd backend
pip install pytest
pytest -v
```

The solver must be compiled and the two Supabase variables must be set, because the tests import `main.py`. The tests do not read or write the database.

| Area | Tests | Verified behaviour |
| :--- | ---: | :--- |
| Equal split | 3 | Even division, remainder allocation, repeated participants |
| Exact split | 2 | Valid input and incorrect total |
| Amount validation | 1 | Zero amount rejected |
| Percentage split | 2 | Largest remainder and incorrect total |
| Solver | 4 | Settled input, improvement over greedy, 50 randomised ledgers, large-group fallback |

All 12 tests pass. API routes, the parser and the frontend do not yet have automated tests.

---

## 14. Build and Deployment

```mermaid
flowchart LR
    G["Git repository"] --> V["Vercel: Vite build"] --> CDN["Static frontend"]
    G --> RD["Render: Docker build"] --> SVC["API and compiled solver"]
```

| Part | Host | Root directory | Variables |
| :--- | :--- | :--- | :--- |
| Frontend | Vercel | `frontend` | `VITE_API_URL` |
| Backend | Render | `backend` | `SUPABASE_URL`, `SUPABASE_KEY`, `FRONTEND_URL` |

The `Dockerfile` performs the following steps:
1. Starts from `python:3.12-slim`.
2. Installs the `g++` compiler.
3. Installs the Python dependencies.
4. Copies the source and compiles the solver for Linux.
5. Starts Uvicorn on the port supplied by the host.

`VITE_API_URL` is embedded at build time, so the frontend must be redeployed after it changes.

---

## 15. Design Decisions

| Decision | Rationale | Trade-off |
| :--- | :--- | :--- |
| Separate frontend and backend | Independent development and hosting | Requires CORS and environment configuration |
| FastAPI | Automatic validation and API documentation | Python is slow for intensive computation |
| Solver as a separate process | Simple integration with C++ | Process start-up on each request |
| Integer paise | Exact arithmetic for stored values | Conversion needed for display |
| Balances computed on request | No stale totals | Cost grows with history |
| Settlements as expenses | One model for all money movement | Settlements appear in expense history |
| Rule-based parser | Predictable and free to operate | Limited range of phrasing |
| React hooks without extra libraries | Small and direct | `App.jsx` grows with each feature |

---

## 16. Limitations and Future Work

This is a portfolio and learning project and should not yet hold sensitive data.

| Priority | Limitation | Proposed remedy |
| :--- | :--- | :--- |
| High | Requests are not authenticated or authorised | Verify the access token and group membership on each route |
| High | Expense and splits are saved separately | Use one database transaction through a Supabase RPC function |
| High | Deletion removes split rows before checking the group | Verify ownership first |
| Medium | Payer and participants are not checked for membership | Validate against `group_members` |
| Medium | Percentages slightly above 100 can produce shares exceeding the total | Apply a stricter check |
| Medium | Parser misreads comma-separated names and amounts such as `1,800` | Revise the patterns and add tests |
| Low | After a simplified settlement, the "Before" view may still show debts | Base the view on current balances |
| Low | A failed first load of balances shows no error message | Render the error before returning |
| Low | Original percentages are not stored | Store them with each split |
| Low | Splash screen appears on every reload | Read the stored flag |
| Low | Compiled binary and unused template files are in the repository | Remove them and update `.gitignore` |

**Possible enhancements:** UPI payment links, CSV export, expense categories and periodic summaries.

---

## 17. Glossary

| Term | Meaning |
| :--- | :--- |
| API | The interface through which the frontend communicates with the server |
| Authentication | Confirming who a user is |
| Authorisation | Confirming what a user may access |
| CORS | Browser rule governing which websites may call a server |
| Middleware | Code that processes every request before it reaches a route |
| Container | A packaged, reproducible environment for running software |
| Dynamic programming | Solving small subproblems and reusing their results |
| Bitmask | A number whose binary digits indicate which items are selected |
| Single-page application | A web application that changes views without reloading the page |
| Paise | One hundredth of a rupee |

<!--
  Links: https://dashboard.render.com/web/srv-dch830bl550s739ce570/deploys/dep-dch881hksfps738rgtfg?r=2026-12-16%4012%3A27%3A54%7E2026-12-16%4012%3A30%3A18
  https://expense-splitter-4678.onrender.com/
-->
