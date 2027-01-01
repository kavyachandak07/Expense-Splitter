# Expense Splitter · IITR Hostel Edition

[Open the deployed app](https://expense-splitter-aj.vercel.app/)

A hostel group can share a bill even when one person pays and only some members participate. The payer and the participants are selected independently.

## Try a shared bill

Start with two members and no outstanding balance. Aarti pays ₹501 for dinner. Select both members and split equally. Each share is ₹250.50, so the second member owes Aarti ₹250.50. If the second member then pays ₹100 for a shared auto ride, Aarti's share of the ride is ₹50. The group now needs one payment of ₹200.50 to settle both expenses.

The payer records a settlement after paying outside the app. Recording it updates the group ledger and payment history. The app does not move money.

Use **Export CSV** in Expense history to download the filtered bills. Each row includes the payer, total, split method and individual shares.

## Run locally

The frontend uses React, React Router, Vite and Tailwind CSS. Supabase provides authentication and PostgreSQL. The production build is hosted on Vercel.

- Install Node.js 24 and run `npm ci` from the repository root.
- In a fresh Supabase project, run the SQL files in [supabase/migrations](supabase/migrations) once each in filename order. The later functions depend on the earlier tables and policies.
- Copy `.env.example` to `.env.local`. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` using that project's URL and browser publishable key. Keep database passwords and privileged keys out of the frontend.
- In Supabase Authentication, allow `http://127.0.0.1:5173/` as a redirect URL. Use the deployed origin for the Site URL when hosting the app.
- Google sign-in is optional. Register the callback URL shown by Supabase in the Google OAuth web client, then enter the client ID and secret in the Supabase Google provider settings. The button appears when the provider is enabled.
- Run `npm run dev -- --host 127.0.0.1 --strictPort` and open [the local app](http://127.0.0.1:5173/).

## Checks

```sh
npm test
npm run build
```

The database tests use an in-memory PostgreSQL instance through PGlite with simulated Supabase roles. They cover group access, invitations, expense validation, edits, deletion and settlement recording. The settlement tests check that suggested payments clear the balances and that the input stays unchanged.

## Testing with friends

The app was tested with friends. Separate checks with test accounts covered balance updates in a second browser session, duplicate settlement attempts and access after leaving a group.

## What broke and what we learned

- **Removing settled members.** A zero balance still left expenses and payments pointing to the membership record. Deleting it failed. Marking the membership inactive preserves those links while revoking access. Bills involving former participants become read-only so edits cannot recreate a debt after someone leaves.
- **Sign-up during testing.** Several registrations in quick succession hit the confirmation email limit. Google sign-in gives testers another way to join. Email confirmation is currently off for testing, so password signup does not verify email ownership. Before wider use, enable confirmation and test delivery with a dedicated email provider.
- **Opening a confirmation link on a phone.** The link led to an unreachable page even though login worked on the laptop. The redirect used a local address, so the phone tried to reach itself. For cross-device testing, the redirect needs to point to the deployed app.
- **Running a migration twice.** PostgreSQL reported that the `revision` column already existed. We checked that `edit_expense` and `delete_expense` were present, then tested both actions in the app. Checking what had already run saved us from rebuilding the table.
- **Editing a bill after settlement.** Two roommates split a ₹500 dinner equally. After one paid the other ₹250, the bill was corrected to ₹600. Recalculating from the updated shares alone would charge the roommate ₹300 again. Keeping payments separate from expenses lets the balance calculation credit the ₹250 already paid, leaving only ₹50 due.

## Implementation notes

- **Rounding.** ₹100 split three ways leaves one paisa after division. Equal splits give the first selected member ₹33.34 and the other two ₹33.33 each. Percentage splits distribute leftover paise by largest fractional remainder. Exact shares must add up to the bill.
- **Balances.** Within each group, a member's balance is expenses paid minus their shares, plus repayments sent minus repayments received. A positive balance means the member should receive money. The dashboard keeps debts in different groups separate. Visible balance views refresh every 30 seconds and on returning to the tab.
- **Payment count.** For up to 16 members with nonzero balances, the planner finds the largest number of independent zero-sum subsets. A subset of k members can settle in at most k − 1 payments. Larger groups use a faster matching method that may require extra payments.
- **Stale records.** An expense can change while another tab still displays an older version. Edits and deletions check a revision number. Recording a payment checks both current balances and uses a payment ID to avoid recording the same request twice.
