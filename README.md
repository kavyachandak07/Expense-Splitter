# Expense Splitter (IITR Hostel Edition)

In hostel life, we often share expenses for mess orders, trips, and club events. But keeping track of who paid and who owes money becomes confusing in group chats. This app makes it easy to add expenses, split bills equally, by exact amount, or by percentage, and check everyone's balance. It also provides a Settle-Up plan to clear all dues with the minimum number of payments.

## Core flow: create a group, add members, log expenses, view balances, settle up.

## Proposed Tech Stack
- **Frontend:** React (JavaScript)
- **Backend:** FastAPI (Python)
- **Database:** PostgreSQL (Supabase)
- **Planned Hosting:** Vercel (Frontend) + Render (Backend) + Supabase (DB)

I am using React, FastAPI and PostgreSQL because they are easy to understand, beginner-friendly, and suitable for this project. I am using Python in the backend to handle the settle-up algorithm and PostgreSQL to store users, groups, expenses and splits properly. The frontend connects to FastAPI instead of directly connecting to PostgreSQL because database details should not be exposed to users. The backend checks every request, keeps database credentials safe, and makes sure users can only access their own group's data.

## Proposed Architecture & Data Model

### Database Tables

- **Users:** Stores each user's ID, name, email and hashed password.
- **Groups:** Stores group details like group ID, group name and who created the group.
- **Expenses:** Stores each expense's ID, group ID, who paid, total amount in paise, description and date.
- **Splits:** Stores how much each member has to pay for a particular expense.
- **Group Members:** Connects users with groups and keeps track of which members belong to which group.

### Money Representation

I will store all money values in integer paise instead of using decimal or floating-point numbers. This helps avoid calculation and rounding errors and keeps all balances accurate. It also makes sure that the total balance is always equal to zero.

### Settle-Up Plan

The app will use a settle-up algorithm to reduce the number of payments needed between group members. It will match the person who owes the most money with the person who needs to receive the most money and settle their amounts step by step. This helps clear all pending balances using fewer transactions.

## 4-Week Roadmap (12 Dec – 10 Jan)

- [x] **Week 1 (12–18 Dec) — Setup, Database & Login:** Set up the project with React, FastAPI and PostgreSQL. Create the main database tables, implement signup and login, and add the option to create a group and save it in the database.

- [x] **Week 2 (19–25 Dec) — Expenses & Splitting:** Create the Add Expense form with Equal, Exact and Percentage split options using paise. Add expense history, edit and delete features, and show the live balance of each group member.

- [ ] **Week 3 (26 Dec – 1 Jan) — Settle-Up & UI:** Implement the settle-up algorithm to reduce the number of payments. Add the Record Settlement feature and make the app responsive so it works properly on mobile and desktop.

- [ ] **Week 4 (2–8 Jan) — Testing & Final Changes:** Test the app with real hostel and trip expenses with friends, fix bugs, and improve the overall UI. If time allows, add extra features like UPI payment links or CSV export. Deploy the project and record a 2-minute demo video. (9–10 Jan will be kept as buffer days.)

## Setup & Run

### Prerequisites
- Python `3.14+` and [`uv`](https://docs.astral.sh/uv/)
- Node.js LTS (`24+`) and `npm`
- A PostgreSQL database (Supabase)

### 1. Database
Open the Supabase SQL Editor and run [`backend/schema.sql`](backend/schema.sql) to create the 5 tables (`users`, `groups`, `group_members`, `expenses`, `splits`) and indexes.

### 2. Backend (FastAPI)
```bash
cd backend
cp .env.example .env
# Fill in DATABASE_URL (URL-encode special characters like @ as %40) and JWT_SECRET
uv sync
uv run fastapi dev main.py
```
The API runs at `http://localhost:8000` (interactive Swagger docs at `http://localhost:8000/docs`).

### 3. Frontend (React + Vite)
In a separate terminal:
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173` (use `localhost`, not `127.0.0.1`, to match the backend CORS origin).  
By default, the frontend calls `http://localhost:8000`. To point at another backend URL, set `VITE_API_URL` in `frontend/.env`.

### Verification Checks
```bash
cd frontend
npm run lint
npm run build
```

## Live Demo & Video

I will add the deployed project link and demo video here in Week 4.

## Project Notes & Lessons Learned

See [`NOTES.md`](NOTES.md) for the tools used, bugs hit and fixes, and concepts learned along the way, and [`PROGRESS.md`](PROGRESS.md) for week-by-week status.
