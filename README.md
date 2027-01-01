# Expense Splitter · IITR Hostel Edition

[Open the live app](https://expense-splitter-aj.vercel.app/) · [Project notes](PROJECT_NOTES.md)

Split a canteen bill with your mess table, track a weekend trip or settle shared room expenses. Each group has its own ledger. You can pay for a bill even if you aren't taking a share.

![Meera's dashboard with recent expenses and her group balance](docs/screenshots/dashboard.png)

## Demo group

The **Bhawan food club** demo has three members. Meera paid ₹180 for chai and samosas (equal), Kabir paid ₹900 for pizza (exact), and Riya paid ₹200 for an auto ride (percentage). Before any settlements, Meera owes Kabir ₹180 and Riya owes him ₹310.

[Log in with email](https://expense-splitter-aj.vercel.app/login) using any account below.

| Member | Email | Password |
| --- | --- | --- |
| Meera | `user1@example.com` | `123456` |
| Kabir | `user2@example.com` | `123456` |
| Riya | `user3@example.com` | `123456` |

<details>
<summary>Expense details and mobile screens</summary>

![Expense history with the pizza bill split by exact amounts](docs/screenshots/expenses.png)

<img src="docs/screenshots/groups.png" width="320" alt="Group members and balances in dark mode">
<img src="docs/screenshots/mobile.png" width="320" alt="Two suggested payments for the group in dark mode">

</details>

## Split a bill

1. Sign in with Google or email and password. Create a group and share a fresh invite code with each friend. Codes work once and expire after 24 hours.
2. In **Expenses**, choose the group, enter the bill and select who paid. Include only the people sharing the cost.
3. Choose **Equal**, **Exact** or **Percentage**. Exact shares must total the bill and percentages must total 100%.
4. Review **Settlements**. After paying outside the app, the payer can select **Record payment**. This updates the ledger without transferring money.

## Manage the ledger

- Search by description or filter by group and split method. **Export CSV** downloads the matching bills with each member's share.
- Expense creators can edit or delete their bills. Payments stay in the ledger, so correcting a settled bill changes only the outstanding difference.
- Owners can remove members with a zero balance. Former members lose access, and bills involving them become read-only. A fresh invitation lets them rejoin.
- The dashboard keeps balances separate across groups. Visible balances refresh every 30 seconds and when you return to the tab.

### Account deletion

In **Edit profile**, expand **Delete account**. Settle all balances and sign in again if your session is more than ten minutes old. Type `DELETE` and confirm. The app removes the login and display name but keeps shared transactions. Group ownership passes to the longest-standing remaining member.

## Data model and settlement logic

Supabase Auth accounts link to `profiles`. The `group_members` table connects profiles to `groups`. Each bill in `expenses` has one row per participant in `splits`. The `settlements` table records payments separately. Row-level security limits access to group records.

Amounts use integer paise. Splitting ₹100 three ways gives ₹33.34, ₹33.33 and ₹33.33. Percentage splits allocate leftover paise to the largest fractional remainders.

**Net balance** = bills paid - assigned shares + payments sent - payments received. A positive value means the member is owed money.

For up to **16 members with nonzero balances**, the [settlement planner](src/settle.js) finds the largest number of independent sets whose balances each sum to zero. Matching payers and recipients within those sets minimizes transfers. For larger groups, it uses greedy matching without guaranteeing the minimum.

## Run locally

Use Node.js 24 and a fresh Supabase project.

1. Run `npm ci` from the repository root.
2. Run the [SQL migrations](supabase/migrations) once each in filename order in the Supabase SQL Editor.
3. Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` from your project. Keep private keys and database passwords out of the frontend.
4. In Supabase Authentication, allow `http://127.0.0.1:5173/` as a redirect URL.
5. Run `npm run dev -- --host 127.0.0.1 --strictPort` and open [the local app](http://127.0.0.1:5173/).

### Optional Google sign-in

Register the callback URL from Supabase's Google provider settings as an authorized redirect URI for a Google OAuth web client. Enter the client ID and secret in Supabase and enable the provider. For a hosted deployment, set the Supabase Site URL to the deployed origin and allow its redirect URL.

## Tests and production build

```sh
npm test
npm run build
```

The tests run against an in-memory database with simulated user roles. They cover group access, account deletion, split rounding, settlement planning, duplicate payments, edits to settled bills and CSV export. The production build writes to `dist/`.
