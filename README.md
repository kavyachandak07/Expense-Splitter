# Expense Splitter 
the below is my 4 weeks plan and tech used.


## Tech Stack
- **Frontend:** React (JavaScript)
- **Backend:** Node.js, Express
- **Database:** supabase(postgreSQL +auth)
  
## Week 1: Basics, database and login
 
this week mainly i will learn the basics.I will go through the basics of the tech's using. Then I'll set up the project and design the four main tables: Users, Groups, Expenses and Splits and a small table to link the users to groups. 
by the end of the week i will complete signup/login and create the groups.
 
## Week 2: Adding expenses
this is the core of the app. I'll build the "Add Expense" form of three split types: equal, exact amounts, and percentage. All money will be stored as paise instead of decimals, so rounding errors doesnot create the problem in the execution of project.
 
i will also add an expense history for each group with edit and delete, and a balance view showing what each person owes or is owed. By the end of the week, adding an expense should update everyone's balance correctly.
 
## Week 3: Settle-up and a cleaner UI

i will learn the implementation of greedy debt simplification algorithm so that there are very less payments happening between the peoples of the group.
 
After that I'll add a "Record Settlement" button and make the UI work properly on a phone. By the end of this week the full flow should work: create a group, add expenses, see the settle-up suggestions, and record payments.
 
## Week 4: Real testing and demo
 
I'll deploy the app and test it with 3 or 4 friends on a real canteen or trip bill, then fix whatever breaks. if it is working well with no problems i will add upi payment option directly from the app.
 
and lastly i will test the app and record it to a 2 minute demo video of the project.

the is my initial 4 weeks working plan.

---

## Local Setup Guide

### 1. Database (Supabase)
1. Create a free project on [Supabase](https://supabase.com/).
2. Open the **SQL Editor** and run [`db/schema.sql`](db/schema.sql) to create all tables and the auth sync trigger.
3. View the schema diagram in [`docs/er-diagram.md`](docs/er-diagram.md).

### 2. Backend (`server/`)
```bash
cd server
npm install
cp .env.example .env   # Fill in SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY
npm run dev            # Starts Express on http://localhost:5000
```

### 3. Frontend (`client/`)
```bash
cd client
npm install
cp .env.example .env   # Fill in VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY
npm run dev            # Starts Vite on http://localhost:5173
```

---

## Progress Tracker
| Week | Focus | Status |
| :--- | :--- | :--- |
| 1 | Web & DB basics, auth, groups | Done (code & docs ready) |
| 2 | Expense tracking, 3 split types | Done (code ready) |
| 3 | Settle-up algorithm, mobile UI | Not started |
| 4 | Testing, stretch, deploy, demo | Not started |