# Expense Splitter (SplitUp)

## What I'm building
A web app for splitting shared expenses in hostel life: a room, a mess table, a trip or a club event. Users create groups and add expenses split equally, by exact amounts, or by percentages. The app shows who owes whom and provides a Settle-Up plan to simplify payments.

## Tech stack
- **Backend:** Python with FastAPI
- **Database:** SQLite, with tables for users, groups, expenses and splits, along with any required helper tables
- **Frontend:** HTML, CSS and JavaScript, designed for phone screens
- **Testing:** pytest

## My approach
- **Money as whole paise:** Amounts will be stored as integers (₹1 = 100 paise), avoiding floating-point errors. I will handle rounding carefully so that each expense is split correctly and group balances add up to zero.
- **Settle-Up:** I will use a greedy method with two heaps, repeatedly matching the person who owes the most with the person who is owed the most. The goal is to settle all balances using as few payments as possible.
- **Small steps:** I will build the project through small PRs with clear commits and write tests for the split calculations and Settle-Up logic.
- **Innovation:** After the core features work, I will add one extra feature of my own, such as a copy-summary button for WhatsApp or a UPI payment link.
- **Documentation:** I will keep the README updated as I build, including setup instructions, usage, features and known limitations.

## 4-week plan
- **Week 1:** Project setup, database tables, signup and login, and creating and joining groups
- **Week 2:** Adding, editing and deleting expenses with equal, exact and percentage splits; displaying balances
- **Week 3:** Settle-Up plan, a "Record payment" button and mobile-friendly screens
- **Week 4:** Testing with 3–4 friends using a real bill, fixing bugs, adding my extra feature, deploying the app and recording a 2-minute demo video

## Use of AI tools
I am using Claude (an AI assistant) to help me plan, learn and review. Claude also generated a reference version of this project, which I use to study. I will make sure I understand the code and implement and test each part myself. In every PR, I will disclose what AI helped with, if anything.

## Known Limitations

- Expenses cannot be edited directly in the interface. To correct an expense, delete it and add it again.
