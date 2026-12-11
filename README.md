# Expense Splitter — IITR Hostel Edition

## Project Overview

A full-stack expense-sharing application designed for IIT Roorkee hostel life. It aims to simplify shared expenses among roommates, mess groups, friends on trips, and club members.

Users will be able to create groups, record expenses, split bills using equal, exact-amount, or percentage-based splits, track outstanding balances, and generate an optimized Settle-Up plan that minimizes the number of transactions.

## Proposed Technology Stack

| Layer | Technology |
|---|---|
| Frontend | React, TypeScript |
| Styling | Tailwind CSS |
| Backend | Java, Spring Boot |
| Database | PostgreSQL |
| ORM | Spring Data JPA, Hibernate |
| Authentication | Spring Security, JWT |
| Testing | Postman, JUnit, Mockito |
| Version Control | Git, GitHub |

## Proposed Architecture

The application will follow a client-server architecture.

- **Frontend:** React will provide the user interface and communicate with the backend through REST APIs.
- **Backend:** Spring Boot will handle API requests, authentication, expense calculations, group management, and settlement logic.
- **Database:** PostgreSQL will persist users, groups, expenses, splits, and settlements.
- **Backend structure:** Controllers, Services, and Repositories will be separated to maintain modularity and clear responsibilities.

## Implementation Roadmap

### Week 1 — Foundation and Database Design
- Understand the project requirements and finalize the application architecture.
- Set up the development environment.
- Design the relational database schema.
- Implement basic user authentication and group management.

### Week 2 — Expense Management
- Implement expense creation, editing, and deletion.
- Support equal, exact-amount, and percentage-based splits.
- Store monetary values as integer paise to avoid floating-point precision issues.
- Implement expense history and group balance calculations.

### Week 3 — Settlement Engine and User Experience
- Implement the greedy debt-simplification algorithm to minimize the number of transactions.
- Add settlement recording functionality.
- Integrate frontend and backend features.
- Build a responsive, mobile-friendly interface.

### Week 4 — Testing and Deployment
- Test APIs using Postman.
- Write backend unit and integration tests using JUnit and Mockito.
- Test with realistic hostel expense scenarios and handle edge cases.
- Deploy the application and prepare project documentation and a short demo.

## Engineering Principles

- Maintain separation of concerns through a modular backend architecture.
- Follow REST API design principles.
- Ensure accurate monetary calculations using integer paise.
- Implement appropriate authentication, authorization, and input validation.
- Write modular, maintainable, and testable code.
- Use meaningful Git commits and small, focused pull requests.
- Document important implementation decisions and lessons learned.

## Expected Deliverables

- A deployed expense-sharing application.
- User accounts and group management.
- Equal, exact-amount, and percentage-based expense splitting.
- Accurate group balances and an optimized Settle-Up feature.
- Settlement recording.
- Project documentation and a two-minute demo video.

Optional extensions include UPI payment links and CSV export.
