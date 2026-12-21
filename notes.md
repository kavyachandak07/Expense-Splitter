# Project Notes

## Dec 11–12
- **Built:** FastAPI project setup, GitHub workflow (fork + PRs), net-balance calculation
- **Issue:** Balance update applied credit and debit to the same participant, netting every balance to zero
- **Resolution:** Debit the debtor and credit the creditor; used `dict.get()` within an assignment
- **Learned:** Integer paise for currency, Git branching and pull requests, `.gitignore`
- **Next:** Greedy settlement algorithm, database fundamentals

## Dec 14
- **Built:** Greedy settle-up algorithm using heaps (6 debts reduced to 3 transfers); SQLModel schema for all 6 tables
- **Issue:** Used a set `{}` instead of a tuple `()` in the heap; incorrect foreign key reference and SQLite URL
- **Resolution:** Switched to tuples; corrected `"user.id"` and `sqlite:///`
- **Learned:** Max-heap via negated values, primary and foreign keys, ORM table definitions
- **Next:** User authentication

## Dec 16–17
- **Built:** Authentication (bcrypt, JWT), group and membership endpoints, input validation
- **Issue:** Membership check compared `group_id` to itself, so it was always true and blocked valid additions
- **Resolution:** Compared against `Membership.group_id`; covered the case with tests
- **Learned:** Password hashing with salts, token-based auth, SQL joins, HTTP 401/403/404 semantics
- **Next:** Expense API with equal, exact and percentage splits

## Dec 18
- **Built:** Split logic (equal, exact, percentage) with 21 pytest tests; expense create, list, edit and delete endpoints
- **Issue:** Duplicate-participant check raised `ValueError` outside the `try` block, causing a 500 instead of a 400
- **Resolution:** Moved the check inside the `try` so it is converted to an HTTP 400
- **Learned:** Integer rounding with leftover allocation, pytest and `pytest.raises`, try/except scope, deleting child rows before parents
- **Next:** Balances and settle-up endpoint

## Dec 21
- **Built:** Balances computed from the ledger, settle-up and record-settlement endpoints, CORS setup
- **Issue:** Settlement member check was always true due to operator precedence
- **Resolution:** Checked both users explicitly: `a not in members or b not in members`
- **Learned:** Ledger-derived state, operator precedence, `dict.items()`, CORS
- **Next:** React frontend