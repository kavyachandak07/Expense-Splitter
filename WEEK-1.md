# Week 1 • Accounts and groups

## Follow a group from the screen to the database

1. Open [Groups.jsx](client/Groups.jsx). When you press **Create group**, the form collects a name, category and member names. The person creating the group is added automatically.
2. The `request` function in [main.jsx](client/main.jsx) sends this data as JSON to `POST /api/groups`. The browser sends the session cookie with the request.
3. In [app.js](server/app.js), Express checks the session, validates the form, and uses the signed-in account as the group owner. Each person needs a distinct display name within that group.
4. [database.js](server/database.js) saves the group and all its members in one transaction. If one insert fails, the whole group creation is rolled back.
5. Refresh the page. The app calls `GET /api/session` and displays that account’s groups. The data survives a restart because it lives in a database file.

## How login works

[auth.js](server/auth.js) uses a fresh salt and scrypt to hash each password. After a successful login, the browser receives a random token in an HTTP-only cookie. The database holds its hash and a seven-day expiry. Logging out invalidates that session.

For background, see the OWASP guides on [password storage](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html) and [session management](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html).

## A small first exercise

Change the example group name in `client/Groups.jsx` from “Rishikesh weekend” to “Hostel dinner”. With `npm run dev` running, open the group dialog and check the placeholder. Then run `git diff` to see the line you changed.

## Project notes

- The initial plan from [PR #108](https://github.com/kavyachandak07/Expense-Splitter/pull/108) was merged into the mentor’s `jatink2-gif` branch. The local working branch starts from that merge.
- React handles forms, Vite builds the browser files, and Express runs the API. Node’s test runner checks the API. Playwright exercises the forms in Chrome. Codex assisted with setup, implementation and tests.
- The first browser test setup left the temporary server running on Windows. The tests now start their own server on a free port and close it in the same process.
- SQLite is the tested development database. The optional MySQL configuration still needs a live MySQL test.
- When ready for review, push the working branch to `origin` (your fork). The next pull request should target [the mentor’s jatink2-gif branch](https://github.com/kavyachandak07/Expense-Splitter/tree/jatink2-gif).

## Next milestone

Add an expense to a group. Begin with an equal split. For example, ₹100 is 10,000 paise. Split between three people, the shares can be 3,334, 3,333 and 3,333 paise. Verify that they add up to 10,000 before saving the expense and its splits together.
