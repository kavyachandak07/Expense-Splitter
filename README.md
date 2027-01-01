# SplitTab · Expense Splitter

SplitTab helps friends preview how to share a hostel dinner, a flat bill or a weekend trip. Save a private group, try different ways to split a bill and open a UPI app to pay a friend.

**What gets saved?** Accounts, groups and member names persist. Expense previews disappear when you leave the form. SplitTab does not yet keep a bill history, calculate outstanding balances or record settlements.

![SplitTab dashboard showing three sample groups, member search and a Split a bill button on each group](docs/images/groups.png)

| [Create an account](docs/images/signup.png) | [Split a ₹1,500 hotel bill](docs/images/split.png) |
| --- | --- |
| ![Registration with an optional mobile number alongside the Goa illustration](docs/images/signup.png) | ![Equal split preview with three shares of ₹500](docs/images/split.png) |

## Run locally

Install **Node.js 24 or newer**, then run these commands from the repository root.

```sh
npm ci
npm run dev
```

Open [SplitTab on port 4173](http://127.0.0.1:4173/). The default setup uses SQLite and needs no external services. Press **Ctrl+C** to stop the server. If PowerShell blocks `npm.ps1`, use `npm.cmd` in place of `npm`.

### Try the example above

1. Choose **Register**. Enter your name, `demo@example.test` and a password of 8–128 characters. Leave the mobile number blank. Enter the six-digit code from `data/dev-mail/signup.txt`.
2. Create a **Trip** group called **Goa weekend**. Add Aisha and Naman. SplitTab includes you automatically.
3. Select **Split a bill** on the group card. Enter **Hotel stay** and **1500**, then choose who paid. **Equal** shows ₹500 per person.
4. Switch to **Exact** and enter ₹600, ₹500 and ₹400. Try **Percentage** with 40%, 35% and 25%. The preview shows how much is left to allocate or how far the entries exceed the total.
5. Return to the dashboard, log out and sign back in. The group and its members will still be there.

## What works today

- **Private groups.** Add up to 29 friends by name. Only the creator has access. Adding a name sends no invitation. Once you have two groups, search by group name, category or member.
- **Split previews.** Open **Split a bill** from a group card or **Add expense** inside a group. Equal splits use whole paise and assign leftover paise in member order. For example, ₹100 across three people becomes ₹33.34, ₹33.33 and ₹33.33. Exact and Percentage let you enter individual shares and check the total.
- **UPI links and QR codes.** Choose **Pay** beside a friend or **Settle up → Pay via UPI** for a different recipient. Enter the UPI ID and amount. Open the link on a supported phone or select **Show QR code** on a laptop and scan it with your phone. Review the recipient and amount in your UPI app before approving. SplitTab generates the link and QR code locally. It does not verify the UPI ID, store payment details or confirm transfers.

## Account options

**Password** accepts an email address or a linked Indian mobile number with the same password. A mobile number is optional at signup. Select **Use mobile** to sign in with 10 digits, with or without `+91`. To add, replace or remove a number, open **Mobile login** on the dashboard and confirm your current password. Each number can belong to one account. SplitTab checks the format only. It does not send SMS or verify phone ownership.

### Email codes in development

With `npm run dev`, addresses ending in `.test` use a local inbox. The server writes the latest code for each action to a file and sends no external email for these addresses.

| Action | File to open |
| --- | --- |
| **Register** a new account | `data/dev-mail/signup.txt` |
| **Email OTP** for an existing account | `data/dev-mail/login.txt` |
| **Password → Forgot password?** | `data/dev-mail/reset.txt` |

Codes expire after 10 minutes or five wrong attempts. You can request a new code after 60 seconds. Restarting the server clears pending codes. Resetting a password signs out existing sessions.

### Optional services

Copy [.env.example](.env.example) to `.env` in the project root, set the values you need and restart the server. Keep credentials out of Git.

- **Email delivery.** Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` and `SMTP_FROM` for your [SMTP provider](https://nodemailer.com/smtp). With delivery configured, signup requires an email code. Without SMTP, ordinary email and password signup still works. Email OTP and password recovery are then available through the development inbox only.
- **Google sign-in.** Set `GOOGLE_CLIENT_ID` to a [Google web client ID](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid). Add `http://localhost` and `http://localhost:4173` as authorized JavaScript origins. Open [SplitTab on localhost](http://localhost:4173/) and stay on that host throughout sign-in. The server checks the Google ID token and accepts verified Gmail or Google Workspace accounts. To link an existing account, confirm its SplitTab password. Google-only users can set a password through **Forgot password?** with email delivery configured.
- **MySQL 8.** By default, the app creates `data/splittab.sqlite`. To switch databases, set `SPLITTAB_MYSQL_URL` to an empty MySQL database. The app creates the tables in [schema.sql](server/schema.sql). Existing data stays in the original database.

## Local checks

| Command | Coverage |
| --- | --- |
| `npm test` | Account flows, group access, SQLite persistence, input validation and UPI links |
| `npm run test:browser` | Builds the client and runs Playwright at desktop and phone widths using installed Chrome and an isolated SQLite database |
| `npm run build` then `npm start` | Serves the built client and API together on the local server |

The automated tests use a local inbox and a simulated Google provider. They do not exercise live email delivery, live Google sign-in, MySQL or money transfers.

## Four-week project plan

Built by **Jatin Kumar** for the IIT Roorkee Expense Splitter project with React, Vite, Node.js, Express and SQL. See the [initial plan](https://github.com/kavyachandak07/Expense-Splitter/pull/108) and the [Week 1 walkthrough](WEEK-1.md).

| Week | Progress | Scope |
| --- | --- | --- |
| 1 · Accounts and groups | Complete | Design the schema, add signup and login, save private groups and members. |
| 2 · Expenses | In progress | All three previews work. Next, validate and save bills and shares in whole paise, then add history, editing and deletion. |
| 3 · Settlements | Planned | Calculate balances, simplify who pays whom, record settlements and refine the mobile flow. |
| 4 · Testing and demo | Planned | Try real bills with 3–4 friends, fix edge cases, deploy the app and record a two-minute demo. Document tools, problems and lessons learned. CSV export is optional. |

## Contributing

Fork the repository and submit the initial README plan against `main`. Once the maintainers create a branch named after your GitHub username, target that branch for subsequent pull requests. Keep commits small and focused.

For this implementation, [PR #172](https://github.com/kavyachandak07/Expense-Splitter/pull/172) targets `jatink2-gif`.
