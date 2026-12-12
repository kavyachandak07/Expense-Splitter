# Expense Splitter – Proposed Approach

## Overview
I plan to build a full-stack expense-sharing application designed to simplify expense management among hostel roommates, friends, and groups.

## Proposed Implementation

1. **Frontend:** Use React to build a clean, responsive interface for authentication, group management, expense tracking, and settlements.
2. **Backend:** Use Node.js and Express.js to develop REST APIs for managing users, groups, expenses, and settlements.
3. **Database:** Use MySQL to store user details, group information, expenses, and individual expense splits.
4. **Expense Splitting:** Support equal, exact amount, and percentage-based splitting, storing monetary values in integer paise to avoid rounding errors.
5. **Balance Calculation:** Calculate individual net balances to determine who owes whom within a group.
6. **Settle-Up:** Implement a debt simplification algorithm to minimize the number of transactions required to settle outstanding balances.

## Development Plan
- Understand the existing project structure and finalize the architecture.
- Set up the frontend, backend, and database.
- Implement authentication and group management.
- Develop expense creation and splitting functionality.
- Implement balance calculation and settlement logic.
- Test edge cases and deploy the application.

## Expected Outcome
A responsive and user-friendly application that makes tracking shared expenses and settling debts simple and transparent.