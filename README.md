# Expense Splitter (IITR Hostel Edition)
A web app to split shared hostel expenses among roommates, mess tables and trip groups.
## Planned features
- Sign up and log in
- Create groups and add members
- Add expenses with equal, exact or percentage splits
- Edit and delete expenses, and see live balances
- Settle-Up plan that reduces the number of payments, and record settlements
## Tech stack
- React (Vite) for the frontend
- Supabase (PostgreSQL and Auth) for the database and login
## Approach
- Store money as integer paise and distribute any leftover paise
- Tables: users, groups, group_members, expenses, splits, settlements
## Timeline
- Week 1: setup, login, groups
- Week 2: expenses and balances
- Week 3: Settle-Up and UI
- Week 4: testing, deployment, demo
