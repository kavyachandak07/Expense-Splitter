<img src="client/client/public/main%20logo.png" width="88" alt="Kharcha Club logo">

# Kharcha Club

**Dosti Apni, Hisaab Apna.**

Split a dinner bill, track shared expenses on a trip, and see who owes whom. Kharcha Club calculates each person's share and helps friends settle balances through UPI.

Built for **IIT Roorkee Tinkering Lab Winter Projects 2026**.

**[Open Kharcha Club (Frontend Deployment)](https://kharcha-club.vercel.app/)** · **[Backend Deployment](https://kharcha-club-api.onrender.com/api/health)**

<!-- After uploading the video, replace VIDEO_URL and remove the comment markers.
[Watch the 2-minute demo](VIDEO_URL)
-->

> The API runs on Render Free. After inactivity, the first request can take a minute or longer while the service starts.

## Preview
<table>
<tr>
<th>Desktop</th>
<th>Mobile installation</th>
</tr>
<tr>
<td width="74%"><img src="screenshots/desktop.jpg" alt="Desktop landing page with a group expense preview and sign-up button"></td>
<td width="26%"><img src="screenshots/phone.jpg" alt="Phone layout with the Install Kharcha Club banner"></td>
</tr>
</table>

## Try a split

1. Sign up with an email address you can access and enter the verification code.
2. Create a group and invite two friends by email.
3. Add a dinner paid by one person and split it equally among all three.
4. Open the balances. Try editing the split or adding a second expense to see how the settlement plan changes.
5. Explore the QR code or payment options. You can review the plan without sending money.

## Features

| Feature | What you can do |
| --- | --- |
| Groups | Create, edit and leave groups. Invite friends by email and manage invitations. |
| Expenses | Split equally, by exact amount or by percentage. Search, edit and delete past expenses. |
| Bill splitter | Assign restaurant items to individual diners and distribute tax and tip equally or in proportion to each person's order. |
| Balances | Compare direct debts with a simplified payment plan. The client connects to the server through Server-Sent Events (SSE). |
| Settlements | Open a UPI app or scan a QR code with the amount filled in. The recipient can confirm or reject a payment. |
| Reports | Explore category totals and monthly spending, download a PDF report or export group expenses as CSV. |
| Profile | Manage your UPI ID, share a personal payment QR, change your name once a week and choose a light, dark or system theme. |
| Email | Verify accounts, recover passwords, receive invitations and opt in or out of monthly balance reminders. |

## Install on a phone

Open the [website](https://kharcha-club.vercel.app/) on your phone. Look for **Install Kharcha Club** on the landing page or in **Profile**.

- **Android** — In Chrome, accept the installation prompt or open the browser menu and choose **Add to Home screen** or **Install app**.
- **iPhone** — In Safari, tap **Share → Add to Home Screen**. Enable **Open as Web App** if shown, then tap **Add**.

The progressive web app (PWA) opens in its own window. Cancelling the prompt leaves the install option available. Installation detection depends on the browser, so Safari may still show the option after installation.

## How balances work

- **Rounding** — The server stores amounts as integer paise. For example, three equal shares of ₹100 are ₹33.34, ₹33.33 and ₹33.33. The shares add up to the original bill.
- **Debt simplification** — The server matches equal debts and credits first. It then uses two max-heaps to pair the largest remaining debtor and creditor, transferring the smaller of the two balances each time. This greedy approach preserves each person's net balance without guaranteeing the fewest possible transfers.
- **Payment confirmation** — Money moves through the user's UPI app. Kharcha Club relies on recipient confirmation and does not verify bank transactions directly. Only confirmed settlements affect the ledger.

## Architecture

```mermaid
flowchart LR
    Web["React web app / PWA on Vercel"] -->|HTTPS requests| API["Express API on Render"]
    API -->|Server-Sent Events| Web
    API -->|Prisma| DB[("Neon PostgreSQL")]
    API -->|Transactional email| Brevo["Brevo"]
    Job["Monthly reminder scheduler"] --> API
    Web -->|Payment link or QR| UPI["External UPI app"]
```

| Layer | Technology |
| --- | --- |
| Frontend | React 18, Vite, React Router, CSS, web app manifest and service worker |
| API | Node.js 24, Express 5, Prisma ORM |
| Data | PostgreSQL hosted on Neon |
| Authentication | bcryptjs, JWT access tokens, rotating refresh cookies and email OTPs |
| Reports and payments | jsPDF, qrcode.react and UPI links |
| Email and scheduling | Brevo HTTP API in production, node-cron for reminders |

### Security

Passwords are hashed with bcrypt. The server stores hashed refresh tokens and OTPs, limits verification attempts and rate-limits authentication routes. Password resets revoke refresh sessions.

Production refresh cookies use `HttpOnly`, `Secure` and `SameSite=None`. The API checks the frontend origin for writes and verifies group membership before returning group data. 

## Run locally

Use **Node.js 24**, npm, Git and a separate PostgreSQL development database. The application lives on the submission branch of the fork.

```bash
git clone --branch feature/25116043-hemant-bansal https://github.com/hb7002/Expense-Splitter.git
cd Expense-Splitter
```
### 1. Configure the backend

Create `server/.env` and fill in the database URL and two secrets. Generate a different value for each secret by running this command twice.

```bash
node -p "require('node:crypto').randomBytes(48).toString('hex')"
```

```dotenv
NODE_ENV=development
PORT=5000
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
CLIENT_URL=http://localhost:5173
SERVER_URL=http://localhost:5000
JWT_ACCESS_SECRET=
OTP_SECRET=
ACCESS_TOKEN_TTL=15m
REFRESH_TOKEN_TTL_DAYS=7
```

### 2. Start the API

Run these commands from the repository root. The migration command applies the committed schema changes to the database selected above.

```bash
cd server
npm ci --include=dev
npx prisma generate
npx prisma migrate deploy
npm run dev
```
Check [local database health](http://localhost:5000/api/health). A successful query returns `{"status":"ok","database":"connected"}`.

### 3. Start the frontend

Open a second terminal at the repository root.

```bash
cd client/client
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173). Vite proxies `/api` to port 5000 by default. To target another backend, set `VITE_API_URL` in `client/client/.env` to its origin without a trailing slash or `/api`. Values prefixed with `VITE_` are public.

## Tests and production build
Run each command from the repository root.
```bash
npm --prefix server test
npm --prefix client/client run build
```
The backend suite covers split calculations, rounding, debt simplification, expense and settlement permissions, request origins, database failure and recovery, and mocked email delivery. The frontend build writes to `client/client/dist`. Test real email delivery and phone installation separately.

## Deployment

| Service | Root directory | Settings |
| --- | --- | --- |
| Vercel | `client/client` | Vite, `npm ci`, `npm run build`, output `dist` |
| Render Free | `server` | Build with `npm ci --include=dev && npx prisma generate && npx prisma migrate deploy`. Start with `node src/server.js`. |

Both services track `feature/25116043-hemant-bansal`. Keep database migrations compatible with the running release because the Render build can update the schema before traffic switches. Use separate databases for previews.

- **Vercel** — Set `VITE_API_URL=https://kharcha-club-api.onrender.com` for production.
- **Render** — Set `NODE_ENV=production`, `CLIENT_URL=https://kharcha-club.vercel.app` and `SERVER_URL=https://kharcha-club-api.onrender.com`. Configure the database, separate production secrets of at least 32 characters each and the Brevo sender credentials. Render supplies `PORT`.
- **Monitoring** — Use `/api/live` for Render's process health check. Use `/api/health` to verify PostgreSQL connectivity. A sleeping free instance can miss scheduled reminder runs.

## Project structure

```text
client/client/
  public/        App icons, manifest and offline service worker
  src/           Pages, components, authentication and API client
server/
  prisma/        Database schema and migrations
  src/           Routes, controllers, services, validators and jobs
  test/          Backend tests
screenshots/     Desktop and mobile previews
```

## Author

**Hemant Bansal** · Enrollment **25116043** · [GitHub @hb7002](https://github.com/hb7002)

IIT Roorkee Tinkering Lab Winter Projects 2026 · [Original project repository](https://github.com/kavyachandak07/Expense-Splitter)
