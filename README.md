# Expense Splitter 

A full-stack web app for splitting shared expenses in IIT-R hostel life—a clean, practical Splitwise made for your room, mess table, trip, or club event. Users can create groups, log expenses with equal, exact amount, or percentage splits, track live balances of who owes whom, and get a Settle-Up plan that minimizes the total number of payments needed.


## Tech Stack
- **Frontend:** React (JavaScript)
- **Backend:** Node.js, Express
- **Database:** MySQL
- Or any other techstack that you may be comfortable with

## 4-Week Roadmap (Learn + Build)
- **Week 1 — Web & Database Basics:** Learn the stack, design the 4 core tables (`users`, `groups`, `expenses`, `splits`), and build basic login/signup + creating a group saved to the database.
- **Week 2 — Expense Tracking (Core MVP):** Build the "Add Expense" form supporting Equal, Exact, and Percentage splits (storing amounts in integer paise to avoid rounding errors), plus group expense history and edit/delete.
- **Week 3 — Settle-Up Plan & UI:** Implement the Settle-Up logic that reduces group debts into the fewest possible transfers, add a "Record Settlement" button, and build a clean, mobile-friendly UI.
- **Week 4 — Testing, Stretch & Demo:** Test with 3–4 friends on real hostel/trip bills, fix edge cases, deploy live, and record a 2-minute demo video. *(Optional stretch: UPI payment links or CSV export.)*

## How to Get Started & Contribute
1. **Fork** this repository to your own GitHub account.
2. Open an **initial Pull Request (PR) against `main`** containing just a `README.md` (with your brief plan/proposed approach—it doesn't need to be final yet).
3. Once your initial PR is submitted, a separate branch named after your **GitHub username** will be created in this repository, and your PR will be redirected to that branch.
4. For all subsequent work, submit PRs targeting **your own branch** (not `main`) with small, clear commits.

## Deliverables
- Deployed web app with user accounts, groups, and equal/exact/percentage splits
- Working Settle-Up flow that minimizes payments and records settlements
- Clean GitHub repository with `README.md`, short project notes (tools used, what broke, what you learned), and a 2-minute demo video

## Proposed Implementation Plan

### 1. Project Approach

I plan to build a full-stack expense-sharing application designed to simplify splitting expenses among friends, hostel roommates, and groups.

Users will be able to create groups, record shared expenses, choose different splitting methods, track individual balances, and settle outstanding debts through an optimised payment plan.

The application will focus on accurate financial calculations, a simple user interface, and reliable expense management.

### 2. Proposed Tech Stack

- **Frontend:** React (JavaScript) for building a responsive and interactive user interface.
- **Backend:** Node.js and Express.js for REST API development and application logic.
- **Database:** MySQL for storing user accounts, groups, expenses, splits, and settlements.
- **Authentication:** JWT for user authentication and bcrypt for password hashing.
- **Styling:** CSS for a clean and mobile-friendly interface.

### 3. Planned Database Design

The application will use a relational database with the following main tables:

- **Users:** Stores user information and authentication details.
- **Groups:** Stores group names and creator information.
- **Group Members:** Maintains the relationship between users and groups.
- **Expenses:** Stores expense details, amount, payer, and group information.
- **Splits:** Stores each member's share of an expense.
- **Settlements:** Records payments made between group members to clear outstanding balances.

All monetary values will be stored as integer paise to avoid floating-point rounding errors.

### 4. Planned Implementation

**Phase 1 — Backend and Database Setup**
- Set up the Node.js and Express.js backend.
- Configure the MySQL database.
- Design and implement the required database tables.
- Implement user registration and login with secure password handling.
- Develop group creation and member management functionality.

**Phase 2 — Expense Management**
- Build an interface to add shared expenses.
- Implement Equal, Exact Amount, and Percentage-based splitting.
- Store individual expense shares in the database.
- Implement expense history with edit and delete functionality.
- Validate expense amounts and split calculations.

**Phase 3 — Balance Calculation and Settle-Up**
- Calculate individual net balances based on expenses and recorded settlements.
- Identify members who owe money and members who are owed money.
- Implement a greedy debt-simplification algorithm to minimise the number of transactions required to settle group balances.
- Add functionality to record settlements and update balances accordingly.

**Phase 4 — Frontend Integration and Testing**
- Build a responsive React interface.
- Create dashboard, group details, expense history, and settle-up views.
- Connect frontend components to backend APIs.
- Test expense calculations, balance updates, and settlement scenarios.
- Improve usability and handle edge cases.

### 5. Expected Outcome

A functional full-stack expense-sharing application where users can create groups, manage shared expenses, split bills using three different methods, track balances, and settle outstanding debts with a minimum number of transactions.

The implementation will prioritise accurate financial calculations, organised backend architecture, a responsive interface, and a smooth user experience.
