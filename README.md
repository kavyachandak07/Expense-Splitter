# Expense Splitter

A full-stack expense management application that helps users manage shared expenses, track group balances, and settle debts.

## Features

- Create and view expense groups.
- Add and manage group expenses.
- Split expenses equally, by exact amounts, or by percentages.
- Automatically calculate each member's net balance.
- Generate settlement plans showing who owes whom.
- Record settlements and view settlement history.
- Store application data in MySQL.

## Tech Stack

**Frontend:** React, JavaScript, Vite, CSS
**Backend:** Node.js, Express.js
**Database:** MySQL

## Project Structure

```text
Expense-Splitter/
├── backend/
│   ├── config/
│   ├── routes/
│   ├── server.js
│   └── package.json
├── frontend/
│   ├── src/
│   ├── public/
│   └── package.json
├── .env.example
└── README.md
```

## Setup and Installation

### Prerequisites

- Node.js and npm
- MySQL Server

### 1. Clone the repository

```bash
git clone https://github.com/anishkagaur/Expense-Splitter.git
cd Expense-Splitter
```

### 2. Configure the database

Create a MySQL database named `expense_splitter` and create the required tables:

- Users
- Expense_Groups
- Group_Members
- Expenses
- Expense_Splits
- Settlements

### 3. Configure the backend

```bash
cd backend
npm install
```

Create a `.env` file inside the `backend` folder:

```env
PORT=5000
DB_HOST=localhost
DB_USER=root
DB_PASSWORD=your_mysql_password
DB_NAME=expense_splitter
```

Start the backend:

```bash
npm start
```

The backend runs at `http://localhost:5000`.

### 4. Configure the frontend

Open a second terminal:

```bash
cd frontend
npm install
npm run dev
```

Open the local URL displayed by Vite, usually `http://localhost:5173`.

## API Overview

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check backend and database |
| GET, POST | `/api/users` | List and create users |
| GET, POST | `/api/groups` | List and create groups |
| GET, POST | `/api/expenses` | List and create expenses |
| GET | `/api/settlements/groups/:groupId/balances` | Retrieve balances |
| GET | `/api/settlements/groups/:groupId/plan` | Generate settlement plan |
| GET, POST | `/api/settlements` | List and record settlements |

## Expense Splitting

The application supports three splitting methods:

- **Equal:** Divides an expense equally among selected members.
- **Exact:** Assigns specific amounts to individual members.
- **Percentage:** Divides an expense according to specified percentages.

## Settlement Calculation

The application calculates each member's net balance using expenses paid, individual shares, and recorded settlements. It generates a debtor-to-creditor settlement plan using a greedy matching algorithm.

## Security

- Database credentials are stored in a local `.env` file.
- The `.env` file is excluded from Git.
- Do not commit database credentials or other secrets.

## Future Improvements

- User authentication and authorization.
- Expense editing and deletion.
- Persistent navigation state across page refreshes.