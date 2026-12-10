# Expense Splitter – Proposed Implementation

## 1. Project Overview

The objective is to develop a full-stack expense-sharing web application designed for hostel rooms, trips, mess groups and other shared activities.

The application will allow users to create groups, record shared expenses, divide costs among members and track outstanding balances. It will also provide an automated settle-up mechanism to minimise the number of transactions required to clear debts.

## 2. Proposed Tech Stack

- **Frontend:** React.js, JavaScript, Tailwind CSS
- **Backend:** Python, FastAPI
- **Database:** SQLite (with scope for PostgreSQL)
- **Version Control:** Git and GitHub
- **Deployment:** Vercel and Render

## 3. Proposed Features

1. **User Authentication:** Allow users to register, log in and manage their accounts.
2. **Group Management:** Create expense groups and add multiple members.
3. **Expense Tracking:** Record expenses, specify who paid and select participating members.
4. **Expense Splitting:** Support three splitting methods:
   - Equal Split
   - Exact Amount Split
   - Percentage Split
5. **Balance Tracking:** Automatically calculate individual net balances and display who owes whom.
6. **Settle-Up System:** Implement a greedy debt-simplification algorithm to minimise the number of transactions.
7. **Expense Management:** Allow users to view, edit and delete recorded expenses.

## 4. Proposed Database Design

The initial database will include the following tables:

- **Users:** Stores user account information.
- **Groups:** Stores group details.
- **GroupMembers:** Maintains the relationship between users and groups.
- **Expenses:** Stores expense details, including the payer and total amount.
- **Splits:** Stores individual members' shares for each expense.
- **Settlements:** Records completed payments between group members.

All monetary values will be stored as integer paise to avoid floating-point rounding errors.

## 5. Four-Week Implementation Plan

### Week 1 – Frontend and Database Foundations
- Design the application interface using Figma.
- Learn React fundamentals and build the basic frontend.
- Design the database schema and establish table relationships.
- Develop the initial login, signup and group creation interfaces.

### Week 2 – Backend and Expense Management
- Develop backend APIs using FastAPI.
- Connect the backend to the database.
- Implement group and expense
