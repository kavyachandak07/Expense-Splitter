# Expense Splitter

A full-stack web app for splitting shared expenses among IIT Roorkee hostel friends. Groups can log expenses from canteen orders, trips, or other shared activities, split bills equally or by exact amounts or percentages, and track live balances of who owes whom. Settle-Up suggests an optimized set of transfers to clear outstanding balances and lets members record completed payments.

**Author:** Rudra (IIT Roorkee, ECE)  
**Status:** Initial proposal (subject to refinement as build progresses)

## Scope

- User accounts, groups, and joining a group with an invite code
- Equal, exact-amount, and percentage splits
- Expense history with editing and deletion
- Live balances calculated from recorded expenses and payments
- Suggested settlement transfers (Settle-Up) and recorded repayments
- A mobile-friendly web app deployed online and tested on real hostel expenses

## Approach

React handles forms and displays expenses and balances. FastAPI validates requests, checks group membership, and calculates splits and settlements. PostgreSQL on Supabase stores groups, memberships, expenses, shares, and repayments.

**Design decisions**

1. **Store amounts as integer paise:** Avoids floating-point rounding errors. Leftover paise are allocated by a fixed rule (e.g., member order), so totals always match.
2. **Derive balances rather than storing them:** Balances are computed from expenses, shares, and recorded repayments, so editing or deleting an expense never leaves totals out of sync.
3. **Greedy, heap-based Settle-Up algorithm:** Clears outstanding balances while reducing the number of transfers. Because a greedy approach does not always find the theoretical minimum, this trade-off will be documented.
4. **Backend-enforced authorization:** FastAPI verifies the signed-in user's token and checks group membership on every group request, regardless of what the UI displays.

## Proposed Tech Stack

*This is a proposal and may be adjusted during implementation.*

| Layer | Choice | Reason |
| --- | --- | --- |
| Frontend | React + Vite | Components keep dynamic forms and live balance views manageable, and Vite handles dev and builds. |
| Styling | Plain CSS | Flexbox, Grid, and media queries cover mobile layouts while building on Week 1 without adding a framework. |
| Backend | FastAPI (Python) | Pydantic validates malformed amounts and splits at the API boundary, and auto-generated docs let me test endpoints before the UI is ready. |
| Database | PostgreSQL on Supabase | Relational tables fit groups and expenses naturally, and transactions save an expense and its shares atomically. |
| Authentication | Supabase Auth | Handles signup and login securely; FastAPI verifies the issued token and enforces group authorization. |
| ORM | SQLAlchemy | Maps database tables to Python models and uses parameterized queries. |
| Testing | pytest | Parameterized unit tests cover split types, paise-rounding edge cases, and settlement logic. |
| Deployment (tentative) | Vercel (frontend), Render (backend) | Free tiers suited for hosting the React frontend and FastAPI backend separately; to be confirmed. |

## Roadmap

### Week 1 — Building fundamentals (completed)

- Worked through the Python documentation over 2–3 days (about 4-5 hours/day).
- Spent about 2 hours on Git and GitHub, 8 hours on HTML and CSS, and 1 hour on how the web works.

### Week 2 — Database, backend, and first expense flow

- Design the PostgreSQL schema for users, groups, memberships, expenses, shares, and repayments.
- Set up Supabase Auth and build FastAPI endpoints for creating groups, recording expenses, and reading balances, with group-membership checks on every request.
- Implement and unit-test split and balance calculations, including integer-paise rounding.
- Connect a basic React form to the API so a signed-in member can add an equally split bill and see updated balances.

**Milestone:** A signed-in user can create a group, log an equally split expense from a basic React UI, and see live balances updated from the backend.

### Week 3 — Complete expense and settlement flows

- Finish the login, signup, and group screens, including joining with an invite code.
- Add exact-amount and percentage splits to the form, plus expense history with editing and deletion.
- Implement Settle-Up, connect it to the balance view, and allow members to record completed payments.
- Deploy the frontend and backend with CORS and environment variables configured, and verify the full flow live.

**Milestone:** The complete flow (auth, groups, all three split types, edit/delete, balances, and Settle-Up) works end to end on a live URL.

### Week 4 — Test, polish, and prepare for evaluation

- Test the app with 3–4 hostel friends on real shared expenses; fix mobile layout, navigation, validation feedback, and loading/error/empty states.
- Run a testing and security pass: verify rounding, edit/delete edge cases, cross-group access control, database permissions, input validation, XSS/SQL-injection defenses, and secrets handling.
- Optional stretch features (only if the core is stable): UPI payment links for faster settlements or CSV export for expense history.
- Finalize the `README.md` with setup instructions, screenshots, and brief project notes (tools used, what broke, what I learned), and record a 2-minute demo following a bill from entry to repayment.

**Milestone:** A deployed, tested expense splitter actively used by friends, backed by a clean repository and demo video.

## Deliverables

- A deployed web app with user accounts, groups, and equal, exact-amount, and percentage splits
- A working Settle-Up flow that suggests transfers to clear balances and records completed payments
- A clean GitHub repository with `README.md` (setup instructions, screenshots, and brief project notes) and a 2-minute demo video