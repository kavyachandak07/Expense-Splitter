# SplitIt — 2-Minute Demo Script

**Setup before recording:** Both frontend (`npm run preview`) and backend (`uvicorn app.main:app`) running cleanly, dark theme toggled on desktop (`1440px`) or mobile (`390px`), seeded with `Hostel 4 Mess` and `Goa Trip`.

---

## [0:00 – 0:20] Welcome, Motion & Theme Switch

1. Open `/welcome` showing the **Midnight & Mint** (`#0B1020` / `#4ADE80`) hero card and Indian rupee (`₹`) precision badge.
2. Toggle **System -> Light -> Dark** cleanly via the theme switch to show full WCAG 2.2 AA dual-theme parity.
3. Click **Log in** -> sign in cleanly (mention 6-digit email OTP verification and Google OAuth parity).

## [0:20 – 0:45] Dashboard Overview & Navigation

1. Land on `/dashboard`: highlight live animated balance count-ups (**Overall net balance**, **Owed to you**, **You owe** formatted in Indian digit grouping `₹1,23,456.50`), active group cards, and notification unread badge.
2. Open **Groups** -> click **Goa Trip** (`/groups/:groupId`).

## [0:45 – 1:15] Exact Paise Splits, Multi-Payer & Undo

1. Click **+ Add expense**: enter description (`Cab to Airport`), amount (`₹1,000.01`), switch split tabs (**Equal**, **Exact**, **Percent**, **Shares**) showing exact Largest-Remainder paise distribution down to `₹0.01` with zero rounding drift.
2. Submit cleanly (`Idempotency-Key` protected against double taps), then open Expense Detail (`/expenses/:id`) to show private receipt upload & participant comments, and demonstrate **Delete -> Undo** toast restore.

## [1:15 – 1:40] Simplify Debts & UPI Settle-Up

1. Switch to **Balances** tab on the group: toggle **Simplify debts ON / OFF** to show minimal heap transfers (`<= n - 1` payments) vs mutual pairwise debts.
2. Click **Settle up** -> pick **UPI** (preview `upi://pay` deep link) or **Cash**, submit -> animated check-mark + soft confetti celebration, recorded separately from expenses without mutating splits.
3. Click **Remind** on an unsettled balance (and demonstrate the 24-hour anti-spam cooldown guard).

## [1:40 – 2:00] Mess Mode, Analytics, Exports & Offline PWA

1. Open a **Mess** group (`Hostel 4 Mess`) -> **Mess** tab -> enter attendance days present per student (`31`, `24`, `20`), preview daily share, and click **Finalize monthly mess bill**.
2. Switch to **Totals** -> inspect interactive **Recharts** category & member net-position bar charts, click **Export CSV** and **Export PDF**.
3. Switch browser offline to show the **Offline read cache** banner keeping cached balances & expenses readable, plus the installable **PWA** button.
