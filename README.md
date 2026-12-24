# Expense Splitter — Backend

Node.js, Express and MySQL backend for an expense-splitting application.

## Features

- Create and list users
- Create groups and manage group members
- Record expenses with equal, exact or percentage splits
- Calculate each group member's net balance
- Generate a greedy debtor-to-creditor settlement plan
- Record and list settlements

## Requirements

- Node.js
- MySQL Server
- A MySQL database named `expense_splitter` with the tables described below

## Setup

1. Open a terminal in this `backend` folder.
2. Install dependencies:

   ```bash
   npm install
   ```

3. Create a `.env` file in this folder. Use `.env.example` as a template and enter your own MySQL password:

   ```env
   PORT=5000
   DB_HOST=localhost
   DB_USER=root
   DB_PASSWORD=your_mysql_password
   DB_NAME=expense_splitter
   ```

4. Start the server:

   ```bash
   node server.js
   ```

   For development with automatic restarts:

   ```bash
   npm run dev
   ```

5. Test `http://localhost:5000/api/health`.

## Database tables

This backend expects these tables:

- `Users`
- `Expense_Groups`
- `Group_Members`
- `Expenses`
- `Expense_Splits`
- `Settlements`

The table names and columns should match the schema created for this project.

## API endpoints

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Check backend and database |
| POST | `/api/users` | Create a user |
| GET | `/api/users` | List users |
| GET | `/api/users/:id` | Get one user |
| POST | `/api/groups` | Create group (creator is added as a member) |
| GET | `/api/groups` | List groups |
| GET | `/api/groups?user_id=1` | List groups for a user |
| GET | `/api/groups/:id` | Get group and members |
| POST | `/api/groups/:id/members` | Add a member |
| GET | `/api/groups/:id/members` | List group members |
| POST | `/api/expenses` | Create an expense |
| GET | `/api/expenses` | List expenses; optional `group_id` |
| GET | `/api/expenses/:id` | Get one expense |
| GET | `/api/settlements/groups/:groupId/balances` | Get balances |
| GET | `/api/settlements/groups/:groupId/plan` | Generate settlement plan |
| POST | `/api/settlements` | Record settlement |
| GET | `/api/settlements` | List settlements; optional `group_id` |

## Expense split request format

Equal split:

```json
{
  "group_id": 1,
  "paid_by": 1,
  "description": "Dinner",
  "amount": 900,
  "split_type": "equal"
}
```

Exact split:

```json
{
  "group_id": 1,
  "paid_by": 1,
  "description": "Dinner",
  "amount": 900,
  "split_type": "exact",
  "splits": [
    { "user_id": 1, "value": 300 },
    { "user_id": 2, "value": 400 },
    { "user_id": 3, "value": 200 }
  ]
}
```

Percentage split:

```json
{
  "group_id": 1,
  "paid_by": 1,
  "description": "Dinner",
  "amount": 900,
  "split_type": "percentage",
  "splits": [
    { "user_id": 1, "value": 50 },
    { "user_id": 2, "value": 30 },
    { "user_id": 3, "value": 20 }
  ]
}
```

## Balance convention

- Positive balance: the member should receive money.
- Negative balance: the member owes money.
- Net balance is calculated from expenses paid, expense shares, settlements sent and settlements received.

The settlement-plan endpoint uses a greedy debtor-creditor matching algorithm. It produces a valid settlement plan, but it is not guaranteed to achieve the global mathematical minimum number of payments for every possible balance configuration.

## Important

- Keep your real `.env` file private; it is excluded by `.gitignore`.
- Do not upload `node_modules` or `.env` to GitHub.
- The backend validates that expense payers and split participants belong to the selected group.
