# Expense Splitter

A full-stack expense-sharing application designed for IIT Roorkee hostel life. The application allows users to create groups, manage members, record shared expenses, calculate individual balances, and settle outstanding amounts.

## 1. Technology Stack

- **Frontend:** React (JavaScript), Vite
- **Backend:** Node.js, Express.js
- **Database:** MySQL
- **Database Driver:** mysql2
- **Authentication:** JSON Web Tokens (JWT), bcrypt
- **API Integration:** Axios
- **Routing:** React Router

## 2. Development Approach

### Phase 1 – Foundation and Authentication

**Status: Completed**

- Established the frontend and backend project structure.
- Designed and implemented the MySQL database schema.
- Implemented user registration and login.
- Implemented password hashing using bcrypt.
- Implemented JWT-based authentication and protected routes.
- Implemented group creation and group listing.
- Implemented group details and member management.
- Integrated authentication and group management with the React frontend.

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
- Environment variables are stored in `.env` files and excluded from version control.

### Group Management API

All group endpoints require authentication.

**Base URL:** `http://localhost:5000/api/groups`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/` | Create a group |
| GET | `/` | Retrieve the user's groups |
| GET | `/:groupId` | Retrieve group details and members |
| POST | `/:groupId/members` | Add a member using their email |
| DELETE | `/:groupId/members/:userId` | Remove a group member |

The group creator is automatically added as a member. Only the creator can add or remove members.

### Phase 2 – Expense Management

**Status: Backend completed; frontend in progress**

#### Backend Implementation

- Implemented expense creation, retrieval, updating, and deletion.
- Support for equal, exact amount, and percentage-based expense splitting.
- Support for multiple payers.
- Validation of payer contributions and individual expense shares.
- Ensured that all expense participants belong to the respective group.
- Monetary values are stored as integer paise to avoid floating-point precision issues.
- Percentage-based splits use remainder allocation to ensure the total allocated amount matches the expense amount.

#### Expense API

**Base URL:** `http://localhost:5000/api/groups/:groupId/expenses`

| Method | Endpoint | Description |
|---|---|---|
| POST | `/` | Create an expense |
| GET | `/` | Retrieve all group expenses |
| GET | `/:expenseId` | Retrieve a specific expense |
| PUT | `/:expenseId` | Update an expense |
| DELETE | `/:expenseId` | Delete an expense |

All expense endpoints require authentication and group membership.

#### Frontend Implementation

- Integrated expense retrieval with the backend.
- Implemented expense listing within the group details page.
- Displayed expense descriptions, amounts, split types, payer names, and participant counts.
- Converted monetary values from paise to rupees for display.

**Remaining work:**
- Frontend expense creation.
- Frontend expense editing and deletion.
- Additional validation and testing of expense splitting through the interface.

### Phase 3 – Balance Calculation and Settlement

**Status: Backend completed; frontend pending**

#### Backend Implementation

- Implemented individual balance calculation within groups.
- Accounted for expenses paid, expenses owed, and recorded settlements.
- Implemented a settlement plan using a greedy debt-matching algorithm.
- Implemented settlement recording with validation.
- Prevented users from recording settlements exceeding their outstanding obligations.
- Used database transactions and row locking to maintain consistency.

#### Balance API

**Base URL:** `http://localhost:5000/api/groups/:groupId`

| Method | Endpoint | Description |
|---|---|---|
| GET | `/balances` | Retrieve individual group balances |
| GET | `/settlement-plan` | Generate a settlement plan |
| POST | `/settlements` | Record a completed settlement |

The settlement algorithm reduces outstanding debts by matching users who owe money with users who are owed money. It does not guarantee the globally minimum number of transactions for every possible balance configuration.

**Remaining work:**
- Integrate balance information into the frontend.
- Display settlement plans.
- Implement settlement recording through the interface.
- Test different balance and settlement scenarios.

### Phase 4 – Frontend Integration and Testing

**Status: In progress**

#### Frontend Implementation

- Established the React frontend using Vite.
- Configured React Router for application navigation.
- Integrated Axios for communication with backend APIs.
- Implemented authentication context for managing login sessions.
- Implemented login and registration pages.
- Implemented protected routes.
- Developed a dashboard displaying the user's groups.
- Implemented group creation.
- Developed group details and member management interfaces.
- Integrated expense listing into the group details page.

#### Testing Completed

- Verified user login and registration integration.
- Verified authentication persistence across page refreshes.
- Verified logout and protected route behaviour.
- Tested group listing and creation.
- Tested group details and member management.
- Verified expense retrieval and display.
- Verified frontend ESLint checks and production builds.

#### Remaining Work

- Complete expense management frontend functionality.
- Integrate balance calculation and settlement features.
- Improve UI responsiveness and error handling.
- Perform end-to-end testing.
- Deploy the application and prepare a demonstration.

## 3. Project Setup

### Prerequisites

- Node.js and npm
- MySQL Server
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/manthank06/Expense-Splitter.git
cd Expense-Splitter
```

### 2. Database Setup

- Create a MySQL database named `expense_splitter`.
- Execute the SQL statements in `database/schema.sql` to create the required tables.

### 3. Backend Setup

Navigate to the server directory:

```bash
cd server
npm install
```

Create a `.env` file using `.env.example` as a reference and configure the database credentials and JWT secret.

Start the backend:

```bash
npm start
```

The backend runs at:

`http://localhost:5000`

### 4. Frontend Setup

Open another terminal and navigate to the frontend directory from the project root:

```bash
cd frontend
npm install
```

Start the frontend development server:

```bash
npm run dev
```

The frontend runs at:

`http://localhost:5173`

The Vite development server is configured to proxy `/api` requests to the backend running on port `5000`.

### 5. Frontend Quality Checks

Run ESLint:

```bash
npm run lint
```

Create a production build:

```bash
npm run build
```

## 4. Additional Goals

- Maintain a modular and maintainable codebase.
- Handle edge cases in expense calculations and settlements.
- Ensure data consistency through appropriate database transactions.
- Implement secure authentication and authorization.
- Maintain clear API documentation.
- Document important implementation decisions and challenges encountered during development.

The project is being developed incrementally, with implementation and testing progressing alongside the original four-week roadmap.