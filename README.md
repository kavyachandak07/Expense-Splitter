## Proposed Implementation Plan

I plan to develop this project as a full-stack expense-sharing application for IITR hostel life

### 1. Technology Stack (Default)
- Frontend: React (JavaScript)
- Backend: Node.js and Express.js
- Database: MySQL

### 2. Development Approach

**Phase 1 – Foundation and Authentication**
- Understand the application architecture and establish the frontend and backend structure.
- Design the database schema for users, groups, expenses, and splits.
- Implement user registration and login.
- Implement group creation and member management.

### Authentication API

The backend provides user registration and login using password hashing and JSON Web Tokens (JWT).

**Base URL:** `http://localhost:5000/api/auth`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/register` | Register a new user |
| POST | `/login` | Authenticate an existing user |

#### 1. User Registration

**Request body:**

```json
{
    "name": "Test User",
    "email": "test@example.com",
    "password": "Test@12345"
}
```

**Successful response (`201 Created`):**

```json
{
    "success": true,
    "message": "User registered successfully",
    "user": {
        "id": 1,
        "name": "Test User",
        "email": "test@example.com"
    }
}
```

#### 2. User Login

**Request body:**

```json
{
    "email": "test@example.com",
    "password": "Test@12345"
}
```

**Successful response (`200 OK`):**

Returns a JWT token along with the authenticated user's details.

#### Security

- Passwords are hashed using bcrypt before being stored.
- JWT tokens are generated upon successful login.
- Tokens expire after 24 hours.
- Protected routes use authentication middleware to verify JWT tokens.
- Environment variables are stored in `.env` and excluded from version control.

**Phase 2 – Expense Management**
- Develop functionality to add, edit, and delete expenses.
- Support equal, exact amount, and percentage-based expense splitting.
- Store monetary values in integer paise to avoid floating-point precision issues.
- Display expense history for each group.

**Phase 3 – Balance Calculation and Settlement**
- Implement logic to calculate individual balances within a group.
- Develop a settlement algorithm that minimizes the number of transactions required to clear outstanding debts.
- Allow users to record completed settlements.

**Phase 4 – Frontend Integration and Testing**
- Build a clean and responsive user interface.
- Integrate frontend components with backend APIs.
- Test expense splitting, balance calculations, and settlement scenarios.
- Deploy the application and prepare a demonstration.

### 3. Additional Goals
- Maintain a modular and maintainable codebase.
- Handle edge cases in expense calculations and settlements.
- Document important implementation decisions and challenges encountered during development.

I intend to follow the proposed four-week roadmap while adapting the implementation as I become more familiar with the technologies and project requirements.