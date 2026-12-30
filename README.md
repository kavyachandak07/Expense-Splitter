# Expense Splitter — IITR Hostel Edition

## Project Overview

A full-stack expense-sharing application designed around everyday IIT Roorkee hostel life. The goal is to build a simple, reliable alternative to Splitwise for managing shared expenses within rooms, mess tables, trips, and club events.

Users will be able to create groups, record expenses, choose how expenses are divided, track individual balances, and generate simplified settlement plans to minimize the number of transactions required.

## Proposed Tech Stack

- **Frontend:** React (JavaScript)
- **Backend:** Python, Django REST Framework
- **Database:** PostgreSQL
- **Authentication:** Django authentication with API-based authentication
- **Version Control:** Git and GitHub

## Proposed Implementation Approach

### 1. User Authentication and Group Management
- Implement user registration, login, and logout.
- Allow users to create and manage expense groups.
- Support adding existing users to groups.
- Restrict access to group information to its members.

### 2. Expense Management
- Allow group members to add, edit, and delete expenses.
- Maintain an expense history for each group.
- Support three types of expense splitting:
  - **Equal Split:** Divide an expense equally among selected members.
  - **Exact Split:** Assign specific amounts to individual members.
  - **Percentage Split:** Divide an expense according to specified percentages.
- Store monetary values as integer paise to avoid floating-point precision errors.

### 3. Balance Calculation and Settlement
- Calculate individual balances based on expenses and their corresponding splits.
- Display who owes whom and how much.
- Implement a greedy debt-simplification algorithm to consolidate outstanding balances into fewer transactions.
- Allow users to record settlements and update group balances accordingly.

### 4. User Interface
- Build a clean, intuitive, and responsive interface.
- Provide dedicated views for groups, expense history, individual balances, and settlement suggestions.
- Ensure the application works comfortably on both desktop and mobile devices.

## Database Design

The initial database structure will include:

- **Users:** User accounts and authentication details.
- **Groups:** Expense-sharing groups.
- **Group Members:** Relationships between users and groups.
- **Expenses:** Expense details, payer, amount, and group.
- **Splits:** Individual shares of each expense.
- **Settlements:** Recorded payments between group members.

The schema will be refined as implementation progresses.

## Testing and Validation

- Verify that expense splits always sum to the original expense amount.
- Test equal, exact, and percentage-based splitting, including rounding edge cases.
- Validate balance calculations across multiple expenses and settlements.
- Test settlement suggestions with groups of different sizes.
- Verify authentication and group-level access restrictions.
- Test the application with real-world hostel expense scenarios.

## Optional Enhancements

- Generate UPI payment links for suggested settlements.
- Export group expense history as CSV.
- Improve expense filtering and reporting.

## Deliverables

- A deployed application with user authentication and group management.
- Expense tracking with equal, exact, and percentage-based splits.
- Accurate group balances and a working settlement-simplification feature.
- A GitHub repository with documentation and a short demonstration video.