# Expense Splitter — IITR Hostel Edition

A full-stack expense-sharing application designed for IIT Roorkee hostel life. It aims to simplify shared expenses among roommates, mess groups, friends on trips, and club members.

Users will be able to create groups, record expenses, split bills using equal, exact-amount, or percentage-based splits, track outstanding balances, and generate an optimized Settle-Up plan that minimizes the number of transactions.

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
| Testing | Automated test suite | Planned |
| Version Control | Git, GitHub | In use |

## Architecture

The application follows a client-server architecture.

- **Frontend:** React will provide the user interface and communicate with the backend through REST APIs.
- **Backend:** Express handles API requests. Routes, controllers, services, middleware, and utilities are separated to maintain modularity.
- **Database:** PostgreSQL stores application data.
- **ORM:** Prisma manages database access and schema migrations.
- **Authentication:** Passwords are hashed using Argon2id. JWTs are used for authentication, and email verification is required before login.

## Current Backend Implementation

The backend currently includes:

- Express application initialization and versioned API routing (`/api/v1`).
- Environment configuration and validation.
- PostgreSQL database integration using Prisma.
- Database schema and migrations.
- IIT Roorkee email-domain validation (`@iitr.ac.in`).
- Registration and login validation using Zod.
- Secure password hashing using Argon2id.
- JWT-based access tokens.
- Email verification using one-time, expiring verification tokens.
- SMTP email integration through Nodemailer.
- Development-mode verification links logged to the server console when SMTP is not configured.
- Health-check endpoint and centralized error handling.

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

5. Configure the environment variables in `.env`. Set your PostgreSQL connection string and generate a secure JWT secret of at least 64 characters.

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

### Available Scripts

| Command | Purpose |
|---|---|
| `npm run dev` | Start the development server with automatic restarts |
| `npm run typecheck` | Check TypeScript types without generating JavaScript |
| `npm run build` | Compile TypeScript into JavaScript |
| `npm start` | Run the compiled application |

### Environment Variables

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

| Method | Endpoint | Description |
|---|---|---|
| GET | `/` | Basic API status |
| GET | `/api/v1/health` | Backend health check |
| POST | `/api/v1/auth/register` | Register an IIT Roorkee user |
| POST | `/api/v1/auth/verify-email` | Verify a user's email address |
| POST | `/api/v1/auth/login` | Authenticate a verified user |

## Planned Features

1. **Group Management:** Create groups and manage members.
2. **Expense Management:** Add, edit, and archive shared expenses.
3. **Flexible Splits:** Support equal, exact-amount, and percentage-based splits.
4. **Balance Calculation:** Track how much each member owes or is owed.
5. **Settle-Up:** Use a greedy debt-simplification algorithm to minimize transactions.
6. **Settlement Recording:** Record payments made between group members.
7. **Responsive Interface:** Provide a mobile-friendly experience.

## Implementation Roadmap

- **Backend Foundation:** Express, TypeScript, PostgreSQL, Prisma, and authentication.
- **Group Management:** Group creation, membership, and authorization.
- **Expense Management:** Expense creation, editing, split calculations, and history.
- **Settlement Engine:** Balance calculation and greedy debt simplification.
- **Frontend:** React interface integrated with backend APIs.
- **Testing and Deployment:** Automated tests, realistic hostel expense scenarios, deployment, and documentation.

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
- Accurate group balances and an optimized Settle-Up feature.
- Settlement recording.
- Project documentation and a two-minute demo.

Optional extensions include UPI payment links and CSV export.
