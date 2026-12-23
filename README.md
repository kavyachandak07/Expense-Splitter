# Expense Splitter 

A full-stack web app for splitting shared expenses in IIT-R hostel life—a clean, practical Splitwise made for your room, mess table, trip, or club event. Users can create groups, log expenses with equal, exact amount, or percentage splits, track live balances of who owes whom, and get a Settle-Up plan that minimizes the total number of payments needed.


## Run SplitTab locally

The Week 1 app supports signup, login, logout, private groups and named members. Expense entry and balances are planned for the next milestones.

Use Node.js 24 or newer. From the project folder, run `npm ci` once on a fresh checkout. Then run `npm run dev` and open [SplitTab](http://127.0.0.1:4173). Press Ctrl+C in that terminal to stop the server. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

**Try it out.** Create a test account, start a trip group, and add two friends by name. Log out and log back in. The group and both names should still be there. Adding a name sends no invitations and gives nobody else access.

### Database

- By default, the app creates a local SQLite file at `data/splittab.sqlite`. Git ignores this directory. Use test credentials for this local project.
- To try MySQL 8, create an empty database for this project, copy `.env.example` to `.env`, and set `SPLITTAB_MYSQL_URL` to its connection URL. Restart the server. The app creates the tables in [schema.sql](server/schema.sql). Switching databases does not copy existing accounts or groups.

### Checks

| Command | What it does |
| --- | --- |
| `npm test` | Checks accounts, permissions, data persistence, validation and database constraints with SQLite. |
| `npm run test:browser` | Builds the client and runs the main flow at desktop and phone widths in headless Chrome with an isolated database. |
| `npm run build` followed by `npm start` | Builds the client, then serves it and the API from the same local address. |

See the [Week 1 walkthrough](WEEK-1.md) for the code path and the next task.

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



## My Project Plan - Jatin Kumar

I plan to build a web application that helps friends
manage and split their shared expenses.

### Proposed Tech Stack
- Frontend: React.js
- Backend: Node.js and Express.js
- Database: MySQL

### My Approach
1. Learn the basics of web development.
2. Implement user registration and login.
3. Create groups and add shared expenses.
4. Calculate balances and simplify settlements.
5. Test and deploy the application.

I will build this project step by step while learning
the technologies involved.
