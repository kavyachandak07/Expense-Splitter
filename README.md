# SplitZy — Every Split, Sorted.

## Project Overview

SplitZy is a full-stack expense-sharing web application designed for IIT Roorkee students and hostel communities. It aims to make managing shared expenses easier across hostel rooms, mess groups, trips, and club events.

Users will be able to create groups, record shared expenses, track individual balances, and settle outstanding dues with minimal transactions.

## Proposed Tech Stack

- **Frontend:** React, TypeScript, Vite
- **Styling:** Tailwind CSS
- **Backend & Database:** Supabase (PostgreSQL)
- **Authentication:** Supabase Auth
- **Deployment:** Vercel

## Proposed Implementation Plan

1. **Authentication:** Implement secure signup, login, and user profile management.
2. **Group Management:** Allow users to create groups, invite registered users, and manage group membership.
3. **Expense Tracking:** Support equal, exact-amount, and percentage-based expense splitting.
4. **Balance Calculation:** Calculate individual and group-wise net balances to show who owes whom.
5. **Smart Settle-Up:** Implement a greedy debt-simplification algorithm to minimize the number of transactions required to settle outstanding balances.
6. **Settlement History:** Allow users to record completed settlements and view their history.
7. **Dashboard & Deployment:** Build a responsive dashboard with expense summaries and analytics, test the application, and deploy it.

## Project Goal

The goal is to build a reliable, user-friendly expense management platform tailored to the shared-living experience of IIT Roorkee students while learning and applying full-stack development concepts.
