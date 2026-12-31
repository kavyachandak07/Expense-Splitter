# Expense Splitter 

A full-stack web app for splitting shared expenses in IIT-R hostel life—a clean, practical Splitwise made for your room, mess table, trip, or club event. Users can create groups, log expenses with equal, exact amount, or percentage splits, track live balances of who owes whom, and get a Settle-Up plan that minimizes the total number of payments needed.


## Run SplitTab locally

The local app supports signup, login, private groups, an expense split preview and manual UPI payments. Saved expenses, calculated balances and payment reconciliation are still in progress.

Use Node.js 24 or newer. From the project folder, run `npm ci` once on a fresh checkout. Then run `npm run dev` and open [SplitTab](http://127.0.0.1:4173). Press Ctrl+C in that terminal to stop the server. On Windows, use `npm.cmd` if PowerShell blocks `npm.ps1`.

**Try it out.** Create a test account, start a trip group, and add two friends by name. Log out and log back in. The group and both names should still be there. Adding a name sends no invitations and gives nobody else access.

### Log in by email or mobile

Sign up with your email and password. You can also add an Indian mobile number (10 digits, with or without +91). Choose **Password** to log in with your email, or select **Use mobile** and enter the same password.

Already have an account? Log in with your email, then open **Mobile login** in the dashboard header to add, replace or remove your number. Confirm the change with your current password. Each number can be linked to one account. SplitTab checks the mobile format only. It does not verify phone ownership or send SMS.

### Try email codes locally

Run `npm run dev` and register with a test address such as `demo@example.test`. The development server writes the latest message for each action to a local file in the project folder. No message goes to the internet for these addresses.

| Action | Local test message |
| --- | --- |
| Register a new account | `data/dev-mail/signup.txt` |
| Log out and select **Email OTP** | `data/dev-mail/login.txt` |
| Select **Password** then **Forgot password?** | `data/dev-mail/reset.txt` |

Type the six digits from the matching file. Codes expire after 10 minutes or five wrong attempts. You can request a replacement after 60 seconds. Restarting the server clears pending requests. A password reset signs out all existing sessions. Sign in again with the new password.

### Connect email delivery and Google

Copy [.env.example](.env.example) to `.env` in the project root, fill in the settings you need, then restart the server. Keep credentials out of the client and Git.

- **Email** — Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM` for a sender your provider allows. The [SMTP transport](https://nodemailer.com/smtp) uses STARTTLS on port 587 or TLS on port 465. Configured email signup asks for a code before creating the account. Without SMTP, ordinary password registration and login remain available while email sign-in and recovery require the local test inbox described above.
- **Google** — Create a [Google web client](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Add `http://localhost` and `http://localhost:4173` to its authorized JavaScript origins, set `GOOGLE_CLIENT_ID`, then open [SplitTab on localhost](http://localhost:4173). Use the same host throughout login. No client secret is needed. Without a client ID the Google button explains the missing setup.

SplitTab [checks the Google ID token on the server](https://developers.google.com/identity/gsi/web/guides/verify-google-id-token) and accepts verified Gmail and Google Workspace accounts. When an email matches an existing account, enter its SplitTab password once to link Google. New Google accounts can set a password through **Forgot password?** once email delivery is configured.

### Pay a friend

Open a group and select **Pay** next to a member, or select **Pay via UPI** under **Settle up** to enter a name manually. Enter the recipient's UPI ID and the amount in rupees. On a supported phone, the payment link opens a UPI app. On a laptop, select **Show QR code** and scan it with a UPI app.

Check the recipient and amount in your UPI app before approving. SplitTab generates the link and QR code locally. It does not verify the UPI ID, store payment details, confirm a transfer or change balances.

### Database

- By default, the app creates a local SQLite file at `data/splittab.sqlite`. Git ignores this directory. Use test credentials for this local project.
- To try MySQL 8, create an empty database for this project, copy `.env.example` to `.env`, and set `SPLITTAB_MYSQL_URL` to its connection URL. Restart the server. The app creates the tables in [schema.sql](server/schema.sql). Switching databases does not copy existing accounts or groups.

### Checks

| Command | What it does |
| --- | --- |
| `npm test` | Checks accounts, permissions, SQLite persistence, validation and UPI payment links. |
| `npm run test:browser` | Builds the client and runs the main flow at desktop and phone widths in headless Chrome with an isolated database. |
| `npm run build` followed by `npm start` | Builds the client, then serves it and the API from the same local address. |

See the [Week 1 walkthrough](WEEK-1.md) for the code path and the next task.

## Tech Stack
- **Frontend:** React (JavaScript)
- **Backend:** Node.js, Express
- **Database:** MySQL
- Or any other techstack that you may be comfortable with

## 4-Week Roadmap (Learn + Build)
- **Week 1 — Web & Database Basics:** Learn the stack, design the 4 core tables (`users`, `groups`, `expenses`, `splits`), and build basic login/signup + creating a group saved to the database.
- **Week 2 — Expense Tracking (Core MVP):** Build the "Add Expense" form supporting Equal, Exact, and Percentage splits (storing amounts in integer paise to avoid rounding errors), plus group expense history and edit/delete.
- **Week 3 — Settle-Up Plan & UI:** Implement the Settle-Up logic that reduces group debts into the fewest possible transfers, add a "Record Settlement" button, and build a clean, mobile-friendly UI.
- **Week 4 — Testing, Stretch & Demo:** Test with 3–4 friends on real hostel/trip bills, fix edge cases, deploy live, and record a 2-minute demo video. *(Optional stretch: UPI payment links or CSV export.)*

## How to Get Started & Contribute
1. **Fork** this repository to your own GitHub account.
2. Open an **initial Pull Request (PR) against `main`** containing just a `README.md` (with your brief plan/proposed approach—it doesn't need to be final yet).
3. Once your initial PR is submitted, a separate branch named after your **GitHub username** will be created in this repository, and your PR will be redirected to that branch.
4. For all subsequent work, submit PRs targeting **your own branch** (not `main`) with small, clear commits.

## Deliverables
- Deployed web app with user accounts, groups, and equal/exact/percentage splits
- Working Settle-Up flow that minimizes payments and records settlements
- Clean GitHub repository with `README.md`, short project notes (tools used, what broke, what you learned), and a 2-minute demo video



## My Project Plan - Jatin Kumar

I plan to build a web application that helps friends
manage and split their shared expenses.

### Proposed Tech Stack
- Frontend: React.js
- Backend: Node.js and Express.js
- Database: MySQL

### My Approach
1. Learn the basics of web development.
2. Implement user registration and login.
3. Create groups and add shared expenses.
4. Calculate balances and simplify settlements.
5. Test and deploy the application.

I will build this project step by step while learning
the technologies involved.
