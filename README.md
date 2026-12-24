# Expense Splitter — IITR Hostel Edition

A full-stack expense-sharing application designed for IIT Roorkee hostel life. It helps roommates, friends, mess groups, and club members manage shared expenses without manually calculating who owes whom.

Users can create groups, record expenses, split bills using equal, exact-amount, or percentage-based splits, track balances, and generate settlement suggestions using a greedy debt-simplification algorithm.

All monetary calculations use integer paise to avoid floating-point precision errors.

## Technology Stack

| Layer | Technology | Status |
|---|---|---|
| Frontend | React, TypeScript, Vite | Planned |
| Styling | Tailwind CSS | Planned |
| Backend | Node.js, Express, TypeScript | Implemented |
| Database | PostgreSQL | Configured |
| ORM | Prisma | Implemented |
| Authentication | Argon2id, JWT, email verification | Implemented |
| Input Validation | Zod | Implemented |
| Email Service | Nodemailer (SMTP) | Implemented; SMTP configuration required |
| Unit Testing | Vitest | Implemented |
| API Integration Testing | Supertest | Planned |
| Version Control | Git, GitHub | In use |

## Architecture

The application follows a client-server architecture.

- **Frontend:** React will provide the user interface and communicate with the backend through REST APIs.
- **Backend:** Express handles API requests. Routes, controllers, services, middleware, validators, and utilities are separated for modularity.
- **Database:** PostgreSQL stores users, groups, expenses, splits, settlements, and audit records.
- **ORM:** Prisma manages database access and schema migrations.
- **Authentication:** Passwords are hashed using Argon2id. JWTs authenticate users, and email verification is required before login.

## Current Backend Implementation

### Authentication
- IIT Roorkee email-domain validation.
- User registration and login.
- Argon2id password hashing.
- JWT-based access tokens.
- One-time, expiring email verification tokens.
- SMTP email integration through Nodemailer.
- Development-mode verification links logged to the server console when SMTP is not configured.

### Group Management
- Create groups.
- List groups belonging to the authenticated user.
- Retrieve group details.
- Add verified IIT Roorkee users to groups.
- Role-based group membership, including ADMIN and MEMBER.

### Expense Management
- Create and retrieve group expenses.
- Edit expenses with authorization checks.
- Archive expenses instead of permanently deleting them.
- Maintain expense audit logs for creation, updates, and archiving.
- Validate group membership of payers and participants.

### Flexible Expense Splitting
Three split methods are supported:

- **Equal:** Distributes the amount equally, including leftover paise.
- **Exact:** Accepts explicitly specified amounts for each participant.
- **Percentage:** Calculates shares from percentages totalling 100%.

Percentage rounding uses a largest-remainder allocation method to ensure that calculated shares add up to the original expense amount.

### Balances and Settlements
- Calculate each member's total paid, total owed, and net balance.
- Generate settlement suggestions using a greedy debt-simplification algorithm.
- Record payments between group members.
- Validate settlement participants and amounts against group balances.

The greedy algorithm provides a simplified set of suggested transfers but does not guarantee the globally minimum number of transactions in every possible case.

## Repository Structure

```text
Expense-Splitter/
├── server/
│   ├── prisma/
│   │   ├── migrations/
│   │   └── schema.prisma
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── lib/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── utils/
│   │   ├── validators/
│   │   ├── app.ts
│   │   └── index.ts
│   ├── tests/
│   ├── .env.example
│   ├── package.json
│   └── tsconfig.json
└── client/                 # Planned
```

## Getting Started

### Prerequisites

- Node.js
- npm
- PostgreSQL
- Git

### Backend Setup

1. Clone the repository and switch to the development branch:

   ```bash
   git clone <repository-url>
   cd Expense-Splitter
   git checkout The-Dark-Kode
   ```

2. Navigate to the backend:

   ```bash
   cd server
   ```

3. Install dependencies:

   ```bash
   npm install
   ```

4. Create your local environment file:

   ```powershell
   Copy-Item .env.example .env
   ```

5. Configure the environment variables in `.env`, including your PostgreSQL connection string and a secure JWT secret.

6. Ensure PostgreSQL is running and the database specified in `DATABASE_URL` exists.

7. Generate the Prisma client and apply database migrations:

   ```bash
   npx prisma generate
   npx prisma migrate deploy
   ```

8. Start the development server:

   ```bash
   npm run dev
   ```

The server runs at `http://localhost:3000` when configured with the default port.

## Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server with automatic restarts |
| `npm run typecheck` | Check TypeScript types without generating JavaScript |
| `npm run build` | Compile TypeScript into JavaScript |
| `npm start` | Run the compiled application |
| `npm test` | Run the Vitest unit test suite |

## Environment Variables

The backend uses a `.env` file for local configuration.

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL connection string |
| `PORT` | Backend server port |
| `NODE_ENV` | Application environment |
| `JWT_SECRET` | Secret used to sign JWTs |
| `JWT_EXPIRES_IN` | Access-token expiration duration |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP server port |
| `SMTP_USER` | SMTP username |
| `SMTP_PASSWORD` | SMTP password |
| `EMAIL_FROM` | Sender email address |
| `APP_BASE_URL` | Frontend base URL used in verification links |

Do not commit `.env` files, passwords, tokens, or other secrets. Use `.env.example` as the configuration template.

SMTP credentials are required for actual email delivery. In development, the verification link is logged to the server console when SMTP is not configured.

## API Endpoints

All versioned API endpoints use the `/api/v1` prefix.

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Basic API status |
| GET | `/api/v1/health` | Backend health check |
| POST | `/api/v1/auth/register` | Register an IIT Roorkee user |
| POST | `/api/v1/auth/verify-email` | Verify a user's email address |
| POST | `/api/v1/auth/login` | Authenticate a verified user |
| POST | `/api/v1/groups` | Create a group |
| GET | `/api/v1/groups` | List the user's groups |
| GET | `/api/v1/groups/:groupId` | Retrieve group details |
| POST | `/api/v1/groups/:groupId/members` | Add a group member |
| POST | `/api/v1/groups/:groupId/expenses` | Create an expense |
| GET | `/api/v1/groups/:groupId/expenses` | Retrieve group expenses |
| PUT | `/api/v1/groups/:groupId/expenses/:expenseId` | Update an expense |
| DELETE | `/api/v1/groups/:groupId/expenses/:expenseId` | Archive an expense |
| GET | `/api/v1/groups/:groupId/balances` | Retrieve group balances |
| GET | `/api/v1/groups/:groupId/settlements/suggestions` | Generate settlement suggestions |
| POST | `/api/v1/groups/:groupId/settlements` | Record a settlement |

Protected endpoints require a valid JWT access token.

## Testing

The backend currently includes a Vitest unit test suite for expense-splitting calculations.

Run the tests using:

```bash
npm test
```

The current test suite covers equal, exact, and percentage-based calculations, including rounding and validation edge cases.

API and service-level integration testing remains planned.

## Planned Features and Next Steps

- React and TypeScript frontend.
- Responsive, mobile-friendly user interface.
- Frontend integration with backend APIs.
- API and service-level integration tests.
- Realistic testing with hostel groups and expenses.
- Deployment of the application.

Optional extensions include UPI payment links and CSV export.

## Engineering Principles

- Maintain separation of concerns through a modular architecture.
- Follow REST API design principles.
- Store monetary values as integer paise to avoid floating-point precision issues.
- Implement authentication, authorization, and input validation.
- Keep business logic separate from route handlers.
- Write modular, maintainable, and testable code.
- Use meaningful Git commits and small, focused pull requests.
- Document important implementation decisions and lessons learned.

## Expected Deliverables

- A deployed expense-sharing application.
- IIT Roorkee user accounts and group management.
- Equal, exact-amount, and percentage-based expense splitting.
- Accurate group balances and settlement suggestions.
- Settlement recording.
- Project documentation and a two-minute demo video.