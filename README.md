# Expense Splitter (IITR Hostel Edition)

A web app for splitting shared expenses in hostel life: rooms, mess tables, trips and club events.

## Planned features
- Signup and login, groups joined by invite code
- Equal, exact and percentage splits
- Add, edit and delete expenses, with live balances
- Settle-up plan with few transfers, and recording of payments

## Proposed approach
- Backend: FastAPI (Python)
- Frontend: HTML, CSS and JavaScript
- Database: SQLite for development, PostgreSQL when deployed
- Money stored as integer paise to avoid rounding errors

## Plan
1. Setup and a first deployment
2. Split and settle-up logic with tests
3. Accounts, groups and expenses
4. Settlements, mobile layout, testing with friends, demo video
