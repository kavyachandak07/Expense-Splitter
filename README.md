# Expense Splitter – Proposed Implementation Plan

## 1. Overview

I plan to develop a full-stack expense-sharing application designed for IIT Roorkee students. The application will allow users to create groups, record shared expenses, track individual balances, and settle outstanding debts with minimum transactions.

## 2. Proposed Tech Stack

- **Frontend:** React (JavaScript)
- **Styling:** CSS
- **Backend:** Node.js and Express.js
- **Database:** MySQL
- **API Testing:** Postman
- **Version Control:** Git and GitHub

## 3. Proposed Implementation Approach

### Phase 1: Project Setup and Database Design
- Set up the React frontend and Express backend.
- Establish the connection between the backend and MySQL.
- Design database tables for users, groups, group members, expenses, splits, and settlements.
- Implement user registration and login.
- Implement group creation and member management.

### Phase 2: Expense Management
- Develop the Add Expense functionality.
- Support equal, exact amount, and percentage-based expense splits.
- Store monetary values in integer paise to avoid floating-point precision issues.
- Implement expense history along with edit and delete functionality.

### Phase 3: Balance Calculation and Settlement
- Calculate each member's net balance within a group.
- Implement a Settle-Up algorithm to minimize the number of transactions required.
- Allow users to record completed settlements.
- Update group balances after settlements.

### Phase 4: UI, Testing and Deployment
- Build a clean, intuitive, and responsive user interface.
- Test the application with multiple users and different expense scenarios.
- Handle edge cases involving rounding, unequal splits, and settlements.
- Deploy the application and prepare a demonstration video.

## 4. Expected Deliverables

- A deployed expense-sharing web application.
- User authentication and group management.
- Equal, exact, and percentage-based expense splitting.
- Accurate balance tracking and minimum-transaction settlement.
- Project documentation covering implementation, challenges, and learnings.

## 5. Development Approach

I plan to develop the application incrementally, testing individual components before integrating them. I will maintain small, focused commits and submit subsequent pull requests to my assigned branch as instructed.
