# Expense Splitter

A full-stack web app for splitting shared expenses among IIT Roorkee hostel friends. Groups can log expenses from canteen orders, trips, or other shared activities, split bills equally or by exact amounts or percentages, and track who owes whom. Settle-Up suggests a short set of transfers to clear outstanding balances and lets members record completed payments.

**Author:** Rudra (IIT Roorkee, ECE)  
**Status:** In progress. Database and money logic complete; backend API next.

## Scope

- User accounts, groups, and joining a group with an invite code
- Equal, exact-amount, and percentage splits
- Expense history with editing and deletion
- Live balances calculated from recorded expenses and payments
- Suggested settlement transfers (Settle-Up) and recorded repayments
- A mobile-friendly web app deployed online and tested on real hostel expenses

## Architecture

React handles forms and displays expenses and balances. FastAPI validates requests, checks group membership, and calculates splits and settlements. PostgreSQL on Supabase stores users, groups, memberships, expenses, shares, and repayments.

## Design Decisions

### Money

- **Integer paise:** Amounts are stored as whole paise, avoiding floating-point errors. Leftover paise are allocated by a fixed rule, so shares always add up to the bill.
- **Final shares are stored:** Equal, exact, and percentage splits all reduce to a per-person amount, so one balance calculation serves all three.
- **Balances are derived:** They are computed from expenses, shares, and repayments, so no stored total can go out of date.

### Data integrity

- **Group-safe references:** Composite foreign keys ensure the payer, receiver, and everyone sharing a bill belong to the same group. `UNIQUE (expense_id, group_id)` lets shares reference an expense together with its group.
- **Payer and creator are separate:** `payer_id` and `created_by` allow one member to log a bill that another paid.
- **History is preserved:** `left_at` marks departed members, and `deleted_at` soft-deletes expenses and payments.

### Application

- **Greedy, heap-based Settle-Up:** Reduces the number of transfers, though it does not always find the theoretical minimum.
- **Backend-enforced authorization:** FastAPI verifies the signed-in user's token and checks group membership on every group request.

## Tech Stack

| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React + Vite | Components keep dynamic forms and balance views manageable. |
| Styling | Plain CSS | Flexbox, Grid, and media queries cover mobile layouts without a framework. |
| Backend | FastAPI (Python) | Pydantic validates input at the API boundary, and auto-generated docs allow testing before the UI exists. |
| Database | PostgreSQL on Supabase | Relational tables fit groups and expenses, and transactions save an expense and its shares atomically. |
| Authentication | Supabase Auth | Handles signup and login; FastAPI verifies the issued token. |
| ORM | SQLAlchemy (sync) | Maps tables to Python models and uses parameterized queries. |
| Testing | pytest | Parameterized tests suit split types, rounding cases, and settlement logic. |
| Deployment (tentative) | Vercel (frontend), Render (backend) | Free tiers for hosting the two separately. |

## Roadmap

### Week 1: Fundamentals (completed)

- Worked through the Python documentation over 2–3 days (about 4–5 hours/day).
- Spent about 2 hours on Git and GitHub, 8 hours on HTML and CSS, and 1 hour on how the web works.

### Week 2: Database and money logic (completed)

- Learned relational database concepts through CS50 SQL.
- Designed and tuned the PostgreSQL schema.
- Set up Supabase.
- Completed the money logic: splits, integer-paise rounding, and balances.

**Milestone:** A working database and money logic to build the API on.

### Week 3: Backend API

- Connect FastAPI to the database with SQLAlchemy and verify Supabase Auth tokens.
- Build endpoints for groups, invite codes, expenses (create, edit, delete), balances, Settle-Up, and repayments.
- Check group membership on every group request, and block new bills involving members who have left.
- Save each expense and its shares in a single transaction.
- Test with pytest, including invalid input and cross-group access.
- Deploy the backend early to catch configuration problems.

**Milestone:** The complete flow works through the API, with no frontend required.

### Week 4: Frontend and final polish

- Build login, signup, group, expense, balance, and Settle-Up screens.
- Add all three split types, expense history, editing, and deletion.
- Handle loading, error, and empty states, and fix mobile layouts.
- Deploy the frontend, configure CORS and environment variables, and verify the live flow.
- Test with 3–4 hostel friends and fix what they find.
- Add setup instructions, screenshots, project notes, and a 2-minute demo.

**Milestone:** A deployed, tested app that friends can use for real expenses.


## Deliverables

- A deployed web app with accounts, groups, and all three split types
- A working Settle-Up flow that records completed payments
- A clean GitHub repository with setup instructions, screenshots, project notes, and a 2-minute demo video