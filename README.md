# Expense Splitter

A full-stack web application to track shared expenses, split bills accurately, and simplify group settlements.

## Tech Stack
- **Frontend:** React (JavaScript)
- **Backend:** Node.js, Express
- **Database:** MySQL

## Proposed Database Schema
- `users`: Stores user account details (name, email, hashed password)
- `groups`: Stores group information and members
- `expenses`: Stores expense details (amount in **integer paise** to avoid rounding errors, payer, description, date)
- `splits`: Stores how each expense is divided among members (Equal, Exact, or Percentage)

## 10-Day Implementation Plan

- **Day 1:** Project setup (React, Express, MySQL connection) and environment config.
- **Day 2:** Design and create the 4 core MySQL tables (`users`, `groups`, `expenses`, `splits`).
- **Day 3:** Build authentication APIs (signup/login) and basic React login/signup pages.
- **Day 4:** Build group creation and member management (API + UI).
- **Day 5:** Implement the "Add Expense" form and backend API supporting **Equal** splits (stored in integer paise).
- **Day 6:** Add support for **Exact** and **Percentage** splits with validation.
- **Day 7:** Build group expense history with edit and delete functionality.
- **Day 8:** Implement **Settle-Up logic** to calculate minimum transfers needed to clear debts.
- **Day 9:** Add the "Record Settlement" button and polish the UI for mobile responsiveness.
- **Day 10:** End-to-end testing with sample bills, bug fixes, deployment, and a short demo.
  
