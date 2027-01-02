# Expense Splitter · Project notes

## Tools used

- React, React Router and Tailwind CSS for the interface, with Vite for development and builds.
- Supabase Auth for sign-in and PostgreSQL for the shared ledger and access rules.
- The Node.js test runner and PGlite for testing database changes locally. Vercel hosted the version tested with friends.

## What broke and what we learned

### A settled member could not leave

Removing a member failed even when their balance was zero. Old bills and payments still referenced the membership row. Marking that row inactive lets us revoke access without losing the history. We also had to prevent later edits from creating a new debt for someone who had left.

### A corrected bill still needed to credit an earlier payment

Two roommates split a ₹500 dinner and one paid the other ₹250. When the bill changed to ₹600, the new share was ₹300, but only ₹50 remained due. Keeping payments separate from bills made it possible to recalculate the difference. We added a test for both directions, including a price reduction that leaves a refund due.

### A confirmation link worked on the laptop but failed on a phone

The link pointed to a local address. On the phone, that address pointed back to the phone itself. Testing on a second device showed why the deployed site needs its own redirect URL.

### Several sign-ups hit the email limit

Creating multiple accounts in quick succession exhausted the confirmation email quota. Google sign-in gave testers another way to join. The demo currently skips email verification for password sign-ups. Wider use would require restoring verification and testing email delivery under load.

### Running the same migration twice

PostgreSQL reported that the `revision` column already existed. We checked that the `edit_expense` and `delete_expense` functions were present and tested both actions in the app. The migration had already run. Checking the database first helped us avoid changing a working table.

### Two tabs showed the same pending payment

We opened the same settlement in two tabs, recorded it in one and tried again in the other. The second attempt left the balance at zero. This test showed why the database checks the latest balances before saving a payment. A payment ID also prevents a retry of the same request from creating a second entry.
