# HostelSplit — Design Notes & Code Walkthrough

These notes explain *what* each part does and *why* it was designed that way.
Each day's work adds a section. The "Interview questions" at the end of each section
are the questions you should be able to answer from memory.

Each section describes the app as it was on that day. Where a later day changed something important, the section
says so. Test counts are those of the day too.

## How to study this

Don't read from top to bottom. Start with one request through the whole app, then learn the parts that a mentor asks about.

| Step | Read | You are done when you can |
|---|---|---|
| 1 | Day 24, "One request through the whole diagram" | tell that story without looking |
| 2 | Day 1 (paise, tables) and Day 4 (splits) | split ₹100 between three people on paper, and say who pays the extra paisa |
| 3 | Day 6 (balances) and Day 8 (Settle-Up plan) | work out the plan for four people by hand |
| 4 | Day 2 (login) and Day 3 (who may see a group) | explain 401, 403, 404, 409 and 422 with an example of each |
| 5 | Day 16 (bill scan) and Day 15 (UPI) | say what Gemini does, what our code does, and what the person checks |
| 6 | Day 14 (Redis) and "Leaving and deleting a group" | explain both races: the cache and the lock |
| 7 | Day 12 (the form) and Day 13 (where state lives) | say what happens in the browser after you press Save |

Then rehearse with [DEMO_SCRIPT.md](DEMO_SCRIPT.md). For each step, open the file next to the text, and change one line to see
which test fails. That teaches more than reading twice.

**Where is...?**

| Topic | Section |
|---|---|
| Money and rounding | Days 1, 4, 12, 16 |
| Tables, indexes, migrations | Days 1, 3, 7 |
| Passwords, tokens, permissions, rate limits | Days 2, 3, 19 |
| Two things at the same moment | Days 2, 5, 14, "Leaving and deleting a group" |
| Algorithms: greedy with heaps, finding circles | Days 8, 9 |
| React: loading, forms, state | Days 10 to 13, "A test on the live site" |
| Hosting, and what broke there | Days 20 and 21, and the sections dated 25 to 27 December |
| Speed | Days 14, 23 |

---

## Day 1 — Skeleton and data model

### The big picture

```
React app (browser)  ──HTTP/JSON──▶  FastAPI backend  ──SQL──▶  PostgreSQL
                                          │
                                          └──▶ Redis (cache, since Day 14)
```

The backend is a **REST API**. The frontend never talks to the database directly; it calls
endpoints like `POST /groups/5/expenses`, and the backend validates, applies business rules,
and writes to the database.

### Files

| File | What it does |
|---|---|
| `app/config.py` | Reads settings (database URL, allowed frontend origins) from environment variables using `pydantic-settings`. The same code runs locally (SQLite) and in production (PostgreSQL) just by changing `DATABASE_URL`. |
| `app/db.py` | Creates the SQLAlchemy **engine** (the connection pool) and `get_db()`, a FastAPI *dependency* that opens one session per request and always closes it in `finally`. |
| `app/models.py` | The tables, written as Python classes (ORM = Object-Relational Mapping). |
| `app/main.py` | Creates the FastAPI `app`, adds CORS (so the React app on another domain may call the API), and a `/health` endpoint used by hosting platforms to check the service is alive. |
| `tests/conftest.py` | Test fixtures: every test gets a brand-new **in-memory SQLite** database, so tests are fast and never affect each other. |

### The data model

```
users ──< group_members >── groups ──< expenses ──< expense_splits >── users
```

- **users**: name, unique email, *hashed* password (never the plain password).
- **groups**: a room, trip or club.
- **group_members**: a *join table*, because the relationship is many-to-many (a user is in many
  groups, a group has many users). Its primary key is the pair `(group_id, user_id)`, so the same
  person can't be added twice.
- **expenses**: who paid, total amount, description, split type.
- **expense_splits**: one row per person per expense, recording that person's **share**.

Why a separate splits table instead of storing "split equally between A, B, C" on the expense?
Because it stores the *result* of the split. Balances then become a simple sum over rows, and
equal, exact and percentage splits all look identical once saved.

### Key design decision: money in integer paise

`0.1 + 0.2 == 0.30000000000000004` in floating point. If money were floats, a group's balances
could end up summing to ₹0.0000001 instead of zero, and "settled" groups would never look settled.
So ₹123.45 is stored as the integer `12345`. Integers add up exactly.

### Database constraints (the database itself enforces the rules)

| Constraint | Rule |
|---|---|
| `ck_expense_amount_positive` | an expense must be more than 0 paise |
| `ck_split_share_non_negative` | nobody's share can be negative |
| `uq_split_expense_user` | a person appears at most once in an expense's splits |
| `users.email UNIQUE` | one account per email |
| `ON DELETE CASCADE` | deleting a group deletes its expenses and their splits |

Why enforce in the database and not only in Python? Because a bug in application code, or a
second service later, can't then write invalid data. The tests in `tests/test_models.py` prove
each constraint actually fires.

### Interview questions for Day 1
1. **Why integer paise instead of floats or `Decimal`?**
   Floats can't store most decimals exactly, so sums drift. `Decimal` is exact, but JSON and JavaScript have no such type, and
   it can still hold a third of a paisa. A whole number of paise can't.
2. **Why is `group_members` a separate table? What is its primary key, and why?**
   A person is in many groups and a group has many people, which one column can't hold. The key is the pair
   `(group_id, user_id)`, so the same person can't be in a group twice.
3. **What does `get_db()` with `yield` do, and why is the `finally` important?**
   It opens a session, lends it to the endpoint, and continues after the endpoint has finished. `finally` runs after an error
   too. Without it, failed requests would keep their connections until none are left.
4. **What is CORS and why does the backend need it?**
   A browser doesn't let a page read replies from another address unless that address allows it. The web app and the API have
   different addresses, so the API names the web app in `CORS_ORIGINS`.
5. **Why do the tests use in-memory SQLite while production uses PostgreSQL? What is a risk of that?**
   It is fast and needs no setup. The risk is that the two differ, for example in number sizes and locks. That is why GitHub
   Actions runs the same tests on PostgreSQL too (since Day 7).

---

## Day 2 — Signup, login and "who is this?"

### What was built

| Endpoint | Input | Output |
|---|---|---|
| `POST /auth/signup` | JSON: name, email, password | `201` and the new user (no password in it) |
| `POST /auth/login` | form fields: `username` (the email), `password` | `200` and an access token |
| `GET /auth/me` | header `Authorization: Bearer <token>` | `200` and the logged-in user |

HTTP has no memory: each request arrives with no idea who sent the last one. So login hands the
browser a signed **token**, and the browser attaches it to every later request.

```
signup:  password ──bcrypt──▶ hash ──▶ users table
login:   password + stored hash ──bcrypt check──▶ OK ──▶ signed token {sub: user id, exp: expiry}
later:   token ──check signature and expiry──▶ user id ──▶ load User from the database ──▶ endpoint
```

### Files

| File | What it does |
|---|---|
| `app/security.py` | Four small functions: hash a password, verify a password, create a token, decode a token. It knows nothing about HTTP or the database, so it can be tested directly. |
| `app/schemas.py` | The shapes of requests and responses. `UserCreate` validates signup input. `UserOut` lists the only fields the API may return about a user. |
| `app/deps.py` | `get_current_user`: token in, `User` out, or `401`. Also two shortcuts, `DbSession` and `CurrentUser`, that endpoints use as parameter types. |
| `app/routers/auth.py` | The three endpoints. Each is short because the work lives in the files above. |
| `app/config.py` | New settings: `JWT_SECRET`, `ACCESS_TOKEN_EXPIRE_MINUTES` (default 1 day), `BCRYPT_ROUNDS` (default 12). |
| `tests/test_security.py` | Hashing, tokens and the secret rules, without any HTTP. Includes expired, forged and unsigned tokens. |
| `tests/test_auth.py` | The endpoints from the outside, the way the frontend will use them. |

**How an endpoint becomes protected.** Writing `current_user: CurrentUser` as a parameter is enough.
FastAPI sees the dependency, runs `get_current_user` first, and only calls the endpoint if it
returned a user. Every endpoint from Day 3 onwards uses this.

### Why it was designed this way

**bcrypt instead of SHA-256.** SHA-256 is built to be fast, so someone who steals the database can
try billions of guesses per second. bcrypt is deliberately slow, and `BCRYPT_ROUNDS` controls how
slow: each +1 doubles the work. It also mixes in a random **salt**, so two people with the same
password get different hashes and precomputed tables are useless. The salt is stored inside the
hash string itself, which is why `verify_password` needs nothing else.

**The 72-byte limit.** bcrypt ignores everything after 72 bytes. Cutting a long password silently
would mean two different passwords open the same account, so signup rejects it with a clear error.
It is counted in *bytes*: a Hindi letter takes 3, so 25 of them are already too long.

**A JWT is signed, not encrypted.** Anyone holding a token can read the user id inside it. What they
can't do is change it, because the signature would no longer match without `JWT_SECRET`. So the token
holds only an id and times, never anything private.

**`algorithms=["HS256"]` is fixed in our code.** A token's header names its own algorithm, and an
attacker could write "none" there. We ignore what the token claims.
`test_unsigned_token_is_rejected` proves it.

**No default secret.** This repository is public, so a default written in the code would let anyone
forge a login. Without `JWT_SECRET` the app makes a random one at startup, which is fine on a laptop
(a restart logs you out). With `ENVIRONMENT=production` it refuses to start instead.

**The database decides whether an email is taken.** The obvious way is SELECT first, then INSERT.
But two simultaneous signups can both see "free" before either inserts. This is a **race
condition**. So we simply insert and turn the `UNIQUE` violation into `409 Conflict`. Checked on a
real PostgreSQL: five signups at once gave one `201` and four `409`.

**Emails are stored in lowercase**, so `Aman@iitr.ac.in` and `aman@iitr.ac.in` are one account.

**Login takes a form, not JSON.** The OAuth2 standard says so, and following it makes the
"Authorize" button on `/docs` work. It is also why the email field is called `username`.

**Plain `def`, not `async def`.** bcrypt keeps the CPU busy for a noticeable fraction of a second.
In an `async def` endpoint that would freeze every other request. FastAPI runs plain `def`
endpoints in a thread pool.

### Known limits (be honest about these if asked)

- A token can't be cancelled before it expires; "log out" means the browser forgets it. Apps that
  need more use short-lived tokens plus refresh tokens.
- Login gives the same message for a wrong password and an unknown email, but signup's `409` still
  reveals that an email is registered. Hiding that needs email verification.
- Nothing limited repeated login attempts on this day. Day 19 added that.

### Try it

Run `uvicorn app.main:app --reload`, open http://localhost:8000/docs, call `/auth/signup`, click
**Authorize** (put your email in `username`), then call `/auth/me`.

### Interview questions for Day 2
1. **Why not store passwords encrypted?**
   Encryption can be reversed by whoever gets the key. A hash can't be reversed. The server never
   needs the original password, only to check whether a guess matches.
2. **What is a salt, and where is ours stored?**
   Random data mixed into each hash so equal passwords give different hashes. bcrypt stores it
   inside the hash string, next to the number of rounds.
3. **Can a user edit their JWT to become user 1?**
   They can edit the text, but the signature won't match, so `decode_access_token` raises and the
   API answers `401`. They would need `JWT_SECRET` to sign it again.
4. **The token already has the user id. Why still load the user from the database?**
   The account may have been deleted since the token was issued, and endpoints need the full `User`.
   The cost is one lookup by primary key per request.
5. **What is the difference between 401, 409 and 422 here?**
   `401`: we don't know who you are (bad login or token). `409`: the request is valid but clashes
   with existing data (email taken). `422`: the input itself is invalid (e.g. password too short).

---

## Day 3 — Groups and "are you allowed in?"

### What was built

| Endpoint | Input | Output |
|---|---|---|
| `POST /groups` | JSON: `name` | `201` and the group. You are its first member |
| `GET /groups` | nothing | the groups you belong to, newest first, each with a member count |
| `GET /groups/{id}` | the id in the URL | the group and its members |
| `POST /groups/{id}/members` | JSON: `email` of someone with an account | `201` and the group with the new member |

Day 2 answered "who are you?" (**authentication**). Day 3 answers "may you touch this?"
(**authorization**). Being logged in is not enough: you must be a member of that group.

```
GET /groups/5
   │
   ├─ get_current_user       token ──▶ User            no  ──▶ 401
   ├─ get_group_for_member   in group 5? ──▶ Group     no  ──▶ 404
   └─ read_group             runs only if both checks passed
```

### Files

| File | What it does |
|---|---|
| `app/routers/groups.py` | The four endpoints, plus `build_group_detail`, which the three endpoints that return a full group share. |
| `app/deps.py` | New `get_group_for_member`: takes the id from the URL, returns the `Group`, or stops with `404`. Its shortcut is `MemberGroup`. |
| `app/schemas.py` | New shapes: `GroupCreate`, `MemberAdd`, `GroupSummary` (a row in the list), `GroupDetail` (an opened group). Also `Name`, the rules every typed name follows. |
| `app/models.py` | An index on `group_members.user_id`. |
| `tests/conftest.py` | New `sign_up("Aman")` fixture: makes an account and returns the headers that log it in, so tests about groups don't repeat signup code. |
| `tests/test_groups.py` | The endpoints from the outside, including every way an outsider might try to get in. |

**How an endpoint checks membership.** Writing `group: MemberGroup` as a parameter is enough, the
same trick as `CurrentUser`. FastAPI runs the login check, then the membership check, then the
endpoint. The expense and balance endpoints will reuse it, so the rule lives in one place and can't
be half-forgotten.

### Reading the "my groups" query

```sql
SELECT groups.id, groups.name, count(group_members.user_id) AS member_count
FROM groups JOIN group_members ON group_members.group_id = groups.id
WHERE groups.id IN (SELECT group_id FROM group_members WHERE user_id = :me)
GROUP BY groups.id
ORDER BY groups.id DESC
```

1. The inner `SELECT` finds the ids of my groups.
2. The `JOIN` pairs each of those groups with *all* its members, not only me.
3. `GROUP BY` folds those pairs back into one row per group, and `count` says how many there were.

Why not simply write `WHERE group_members.user_id = :me` on the join? That keeps only *my* row of
each group, so every count would be 1.

### Why it was designed this way

**404 for outsiders, not 403.** `403 Forbidden` would mean "this group exists, but not for you".
Someone could try ids 1, 2, 3… and learn which are real. So a missing group and someone else's group
give the same answer, and a test compares the two replies.

**One commit for the group and its first member.** If they were saved separately and the server died
in between, there would be a group with no members, which nobody could open. One commit means one
**transaction**: both rows are saved, or neither.

**The primary key decides who is a duplicate.** The same idea as emails on Day 2: insert, and turn
the database's refusal into `409`. Checked on a real PostgreSQL: adding one person eight times at
once gave one `201` and seven `409`.

**One query for the list, not one per group.** Loading the groups and then counting members in a loop
costs 1 + N queries for N groups, the **N+1 problem**. It looks fine with 2 groups and crawls with
200. `JOIN` and `GROUP BY` do it in one.

**Why `user_id` needs its own index.** The primary key `(group_id, user_id)` is sorted by group
first, like a phone book sorted by surname. That is quick for "who is in group 5?" but useless for
"which groups is user 7 in?", which is what `GET /groups` asks.

**Two group shapes.** The list screen needs a name and a count; the group screen needs every member.
Sending all the members of all the groups to the list would be wasted data.

**Two things SQLite hides.** Trying the API on a real PostgreSQL showed that an id above
2,147,483,647 doesn't fit its `INTEGER` column, and that its text can't contain the invisible
character `\x00`. SQLite is happy with both. They are now refused with `422`.

### Known limits (be honest about these if asked)

- Any member can add anyone who has an account, and that person isn't asked first. An
  invite-and-accept step would fix it.
- The "no account with this email" message reveals who is registered, as signup's `409` already does.
- You can't remove somebody else from a group. Leaving it yourself is possible since 27 December, but only with a
  balance of ₹0: a person who still owes money shouldn't be able to vanish.
- A `\x00` in the *login* email still gave a `500` on PostgreSQL. Day 19 fixed it.

### Try it

Sign up two accounts on `/docs`, **Authorize** as the first, create a group, and add the second by
email. Then Authorize as the second and call `GET /groups`.

### Interview questions for Day 3
1. **What is the difference between authentication and authorization? Where is each in the code?**
   Authentication is who you are: `get_current_user`, failing with `401`. Authorization is what you
   may do: `get_group_for_member`, failing with `404` here.
2. **Why return 404 instead of 403 to someone outside the group?**
   `403` would confirm that the group exists, so ids could be probed one by one.
3. **What is the N+1 query problem, and how does `GET /groups` avoid it?**
   One query for a list, then one more for each item in it. Here a `JOIN` with `GROUP BY` gets all
   the groups and their counts in a single query.
4. **The primary key already covers `(group_id, user_id)`. Why add an index on `user_id`?**
   An index on two columns helps only when you search by the first one. "Groups of user 7" searches
   by the second.
5. **Two people add Riya to the same group at the same moment. What happens?**
   Both requests try to insert the same primary key. The database accepts one, and the other gets an
   `IntegrityError`, which the API turns into `409`. Riya is in the group once.

---

## Day 4 — The split engine

### What was built

Three functions that turn one expense into each person's share. There is no new endpoint yet: the
expenses API on Day 5 will call these and save what they return in `expense_splits`.

| Function | You give it | Example for ₹100 (10000 paise) |
|---|---|---|
| `split_equally` | the amount and a list of people | 3 people → 3334, 3333, 3333 |
| `split_exactly` | the amount and each person's share | 6000 + 4000 → the same, after checking the total |
| `split_by_percent` | the amount and each person's percentage | 25% and 75% → 2500, 7500 |

All three return the same thing, `{user_id: share_paise}`, and keep the same promise: **the shares
add up to exactly the expense amount**. If that ever broke, a group's balances would stop summing to
zero and the settle-up plan on Day 8 couldn't clear every debt.

### Files

| File | What it does |
|---|---|
| `app/splits.py` | The three functions above, plus `_check_input` (the rules they share), `_share_out` (the rounding) and two small helpers that write amounts in error messages. A leading `_` means "only used inside this file". |
| `tests/test_splits.py` | Hand-worked examples, every bad input, and thousands of generated splits checked against the promise. |

These are **pure functions**: the answer depends only on the inputs, and nothing outside is read or
changed. No database, no HTTP, no clock. That is why their tests need no setup and all run in well
under a second.

### How the rounding works

₹100 between three people is 33.333… each, and nobody can pay a third of a paisa. `_share_out` uses
the **largest remainder method**. Here is ₹10.01 (1001 paise) split 50% / 30% / 20%:

| | Aman 50% | Riya 30% | Karan 20% | Total |
|---|---|---|---|---|
| True share | 500.5 | 300.3 | 200.2 | 1001 |
| 1. Round everyone down | 500 | 300 | 200 | 1000, so 1 paisa is left over |
| What rounding took away | **0.5** | 0.3 | 0.2 | |
| 2. Give it to whoever lost most | **501** | 300 | 200 | 1001 ✓ |

In the code, `divmod(a, b)` does step 1. It returns two whole numbers: the result rounded down, and
the remainder. Comparing remainders is the same as comparing the fractions, without any floats.

The leftover is always smaller than the number of people, because rounding down takes less than one
paisa from each. So giving out one each, once round the list, is always enough.

### Why it was designed this way

**Why not just `round()` each share?** Split 101 paise 50/50. Each true share is 50.5. Round both up
and you collect 102; round both down and you collect 100. Rounding people separately can't keep the
total right, because nobody is watching the total.

**Why not let the last person absorb the difference?** It keeps the total right, but the error piles
up on one person and they can end up several paise off. With largest remainder, nobody is ever a
full paisa away from their true share, and equal shares differ by at most one.

**Percentages are whole numbers too.** They are counted in **basis points**: 1% = 100, so 33.33% is
3333 and the whole is 10000. With floats, `0.29 * 100` gives `28.999999999999996`, and checking that
percentages "equal 100" becomes guesswork. With integers, `==` means what it says.

**An equal split is a percentage split in disguise.** Both divide an amount in proportion to some
weights; for an equal split every weight is 1. So the rounding is written once, in `_share_out`.

**Ties go to the lower user id.** In an equal split everyone's remainder is the same, so something
must decide who pays the extra paisa. Using the id means the same expense always splits the same way,
whatever order the app sends the people in. A random choice would be fairer over time, but then
editing just the description of an expense could change what people owe.

**`SplitError` instead of an HTTP error.** The engine doesn't know the web exists. It raises its own
error with a message a person can read, such as *"The shares add up to ₹199.99, but the expense is
₹200.00"*, and the API will turn that into a `422`. It inherits from `ValueError`, Python's usual
error for "right type, wrong value".

**Zero is allowed, negative is not.** Someone can be listed with a ₹0 share ("came along, ate
nothing"). A negative share is refused even when the total is right, because +150 and −50 also add up
to 100.

### How the tests build confidence

- **Every small case:** all amounts from 1 to 300 paise between 1 to 12 people, 3600 splits. Each must
  add up and be fair to within one paisa.
- **Random percentages:** 2000 splits with a fixed random seed, so a failure can be repeated.
- **Breaking it on purpose:** seven lines were changed one at a time (skip the leftover, drop the
  negative check, and so on) and at least one test failed each time. Tests that can't fail prove
  nothing.

### Known limits (be honest about these if asked)

- The person with the lowest id pays the extra paisa in every equal split that has one. Over 1000
  expenses that is at most ₹10.
- 33.33% three times is 99.99%, so it is refused. One person has to take 33.34%. The form (Day 12)
  shows how much is left to assign.
- The engine trusts its caller to send whole numbers and people who are really in the group. Checking
  those, and the largest amount the database can hold, is the expenses API's job on Day 5.

### Try it

From `backend/`, run `python`, then:

```python
from app.splits import split_equally, split_by_percent, split_exactly
split_equally(10000, [1, 2, 3])                       # {1: 3334, 2: 3333, 3: 3333}
split_by_percent(1001, {1: 5000, 2: 3000, 3: 2000})   # {1: 501, 2: 300, 3: 200}
split_exactly(20000, {1: 10000, 2: 9999})             # SplitError with a readable message
```

### Interview questions for Day 4
1. **Split ₹100 between three people. Who pays what, and why?**
   3334, 3333 and 3333 paise. Rounding down leaves one paisa over. All three lost the same amount to
   rounding, so the tie goes to the lowest user id.
2. **Why not use `round()` on each share?**
   Each share is rounded without looking at the others, so the total can drift. 101 paise split 50/50
   becomes 100 or 102.
3. **How does the largest remainder method work, and can it run out of people?**
   Round everyone down, then give the leftover paise one each to those with the largest remainders.
   It can't run out: each person lost less than one paisa, so there are fewer leftovers than people.
4. **What is a pure function, and why make the split engine pure?**
   Its output depends only on its inputs and it changes nothing else. It can be tested with plain
   numbers, and used by the API, the seed script or the bill scan without changes.
5. **What is the time complexity of `_share_out`?**
   O(n log n) for n people, because of the sort. The rest is a few passes over the list, O(n). A
   group has maybe ten people, so clear code matters more here than speed.

---

## Day 5 — The expenses API

### What was built

| Endpoint | Input | Output |
|---|---|---|
| `POST /groups/{id}/expenses` | JSON: the Add Expense form | `201` and the saved expense with everyone's share |
| `GET /groups/{id}/expenses` | nothing | every expense in the group, newest first |
| `PUT /groups/{id}/expenses/{expense_id}` | JSON: the whole form again | `200` and the expense with new shares |
| `DELETE /groups/{id}/expenses/{expense_id}` | nothing | `204`, which means "done, nothing to send back" |

Any member can add and see expenses. Only the person who **added** an expense or the person who
**paid** for it can edit or delete it.

The form has one part that changes shape, `split`:

```jsonc
{
  "description": "Canteen dinner",
  "amount_paise": 30000,
  "paid_by_id": 1,
  "split": {"type": "equal", "user_ids": [1, 2, 3]}
  // or    {"type": "exact",   "shares": [{"user_id": 1, "share_paise": 12000}, ...]}
  // or    {"type": "percent", "shares": [{"user_id": 1, "percent_bp": 2500}, ...]}
}
```

This is the day the earlier days meet. Adding an expense goes through all of them:

```
POST /groups/5/expenses
   │
   ├─ get_current_user       logged in?                        no ──▶ 401   (Day 2)
   ├─ get_group_for_member   in group 5?                       no ──▶ 404   (Day 3)
   ├─ ExpenseInput           is the form the right shape?      no ──▶ 422
   └─ build_splits           do the numbers add up?            no ──▶ 422   (Day 4)
                             is everyone named in the group?   no ──▶ 422
        │
        └──▶ one commit: the expense and all its splits
```

### Files

| File | What it does |
|---|---|
| `app/routers/expenses.py` | The four endpoints. `build_splits` calls the split engine and checks that everyone is in the group; add and edit share it. `get_expense_to_change` finds the expense and checks permission; edit and delete share it. |
| `app/schemas.py` | `ExpenseInput` (the form), the three split shapes, and `ExpenseOut` (the reply). |
| `app/models.py` | New column `expense_splits.percent_bp`, and splits now always load in user id order. |
| `app/deps.py` | `IdInUrl`, the "is this id possible?" rule from Day 3, given a name so that expense ids can use it too. |
| `tests/test_expenses.py` | The endpoints from the outside: good forms, 21 bad ones, and everyone who shouldn't get in. |

**Choosing between the three split shapes.** `Field(discriminator="type")` tells Pydantic to read
`type` first and then check the data against only that shape. So `{"type": "exact", "user_ids": [1]}`
gets one clear error ("shares is missing") and not a list of complaints from all three shapes.

### Why it was designed this way

**The server works out the shares, never the browser.** The frontend sends what was typed, and the API
calculates. Anyone can send any request with a tool like `curl`, so a total that only the browser
checked isn't checked at all.

**Edit is `PUT` (send everything), not `PATCH` (send what changed).** Changing only the amount of an
exact split would leave shares that no longer add up. With the whole form there is always enough to
check, and the code for adding and editing is nearly the same.

**`403` here, though Day 3 used `404`.** On Day 3 the answer had to hide whether a group exists.
Here the person is a member and can already see the expense in the list, so there is nothing to hide
and a clear reason is more useful. People outside the group still get `404`.

**Why not let every member edit?** Then someone who owes money could delete the expense that says so.
The payer is allowed as well as the adder because it is their money, even if a friend typed it in.

**The order of SQL in an edit.** An edit throws away the old splits and saves new ones. SQLAlchemy
normally sends `INSERT`s before `DELETE`s, so the new row for Aman would clash with his old one
(`uq_split_expense_user` allows one per expense). `db.flush()` sends the `DELETE`s first. A flush is
not a commit: it sends the SQL, but everything can still be undone. So if the server dies half-way,
the old splits are still there.

**Two people editing at once.** Aman and Riya press Save on the same expense together. Without
protection, each request deletes the splits it can see and adds its own, and the expense can end up
with one person's amount and both people's shares. `.with_for_update()` adds `FOR UPDATE` to the SQL,
which **locks the row**: the second request waits until the first commits, then replaces it cleanly.
Tested on a real PostgreSQL with six edits at once, 40 times over:

| | Shares didn't add up to the amount | Requests that crashed |
|---|---|---|
| Without the lock | 37 of 40 expenses | 123 of 240 |
| With the lock | 0 of 40 | 0 of 240 |

Since 27 December the lock is on the group and not on the single expense (`MemberGroupToChange` in `app/deps.py`), because
leaving a group has to wait for expenses too. The idea and the result are the same.

**Why store the percentage too?** ₹10 split 33.33% / 66.67% is saved as 333 and 667 paise. Working
backwards from those gives 33.3% and 66.7%, not what was typed, and the edit form would show the wrong
numbers. Balances never read this column; `share_paise` alone decides who owes what.

**Strict numbers.** Pydantic is normally helpful and turns `"100"`, `100.0` and even `true` into a
whole number. For money we want to hear about it, so `strict=True` refuses all three. The largest
amount is ₹1 crore, because PostgreSQL's `INTEGER` stops at about ₹2.1 crore and would crash.

**The list takes the same number of queries at any length.** Loading the splits of each expense
separately would be the N+1 problem from Day 3. `selectinload` fetches them all with one extra query:
`... WHERE expense_id IN (1, 2, 3, ...)`. A test counts the queries with 1 expense and with 6.

**Ids in the reply, not names.** The group screen already has its members from `GET /groups/{id}`, so
repeating names in every split would be wasted data.

**Times always carry their time zone.** SQLite forgets that our times are UTC. A browser would then
read them as Indian time and be 5½ hours out. `as_utc` puts the label back.

### How the tests build confidence

Twelve lines were broken one at a time, as on Day 4. Eleven were caught. The twelfth, the check for
the same person listed twice, was not: the test's numbers were wrong for another reason too, so it
passed without that check. The test was fixed. Finding tests like that is what this exercise is for.

### Known limits (be honest about these if asked)

- SQLite ignores `FOR UPDATE`, so the test for the lock only runs on PostgreSQL. Since Day 7, GitHub
  Actions does that on every push.
- When two people edit at once, the last one to save wins, and the first isn't told. Sending
  `updated_at` back with the form and refusing an old one would fix it.
- A deleted expense is gone. Since Day 17 the activity feed at least says who deleted it, and when.
- The list sends every expense at once. Day 23 measured it: fine for 1000, but many thousands would need pages.

### Try it

On `/docs`: sign up, **Authorize**, create a group, and `POST` the form above with
your own user id. Change one share of an exact split so that the total is wrong, and read the error.

### Interview questions for Day 5
1. **Why does editing take a lock, and what could go wrong without it?**
   Two simultaneous edits could each delete the old splits and add their own, leaving shares that
   don't add up to the amount. `SELECT ... FOR UPDATE` makes the second wait for the first.
2. **What is the difference between `flush()` and `commit()`?**
   `flush` sends the pending SQL but keeps the transaction open, so it can still be undone. `commit`
   makes it permanent and visible to others. Edit flushes so the old splits go before the new arrive.
3. **Why does changing someone else's expense give 403, but opening someone else's group give 404?**
   A member can already see the expense, so `403` reveals nothing new. `403` on a group would tell an
   outsider that it exists.
4. **Why `PUT` and not `PATCH` for editing?**
   The amount and the shares must agree, so they have to be checked together. `PUT` always sends both.
5. **The frontend will check that shares add up. Why check again on the server?**
   Requests don't have to come from our frontend. Checks in the browser are for convenience; checks on
   the server are what actually protect the data.

---

## Day 6 — Balances: who owes whom

### What was built

| Endpoint | Input | Output |
|---|---|---|
| `GET /groups/{id}/balances` | nothing | every member's net balance, and the list of debts between people |

```jsonc
{
  "members": [
    {"user_id": 1, "net_paise": 17000},    // positive: gets ₹170 back
    {"user_id": 2, "net_paise": -7000},    // negative: owes ₹70
    {"user_id": 3, "net_paise": -10000}
  ],
  "debts": [
    {"from_user_id": 2, "to_user_id": 1, "amount_paise": 7000},
    {"from_user_id": 3, "to_user_id": 1, "amount_paise": 10000}
  ]
}
```

The two lists answer different questions. `members` answers "how am I doing in this group overall?"
`debts` answers "and who exactly is that with?"

### Files

| File | What it does |
|---|---|
| `app/balances.py` | The maths, as two pure functions: `net_balances` and `who_owes_whom`. |
| `app/routers/balances.py` | The endpoint. `load_paid_for` runs the SQL, then the two functions do the rest. |
| `app/schemas.py` | The reply: `MemberBalance`, `DebtOut`, and `BalancesOut`, which holds both lists. |
| `tests/test_balances.py` | The maths on plain numbers first, then the endpoint. |
| `tests/expense_helpers.py` | `add(...)`, `exact(...)` and friends, moved out of `test_expenses.py` so both files can use them. The `people` fixture moved to `conftest.py` for the same reason. |

### How it works, with the numbers above

Aman paid ₹300 for all three. Riya paid ₹60 for herself and Aman.

**Step 1: the database adds up the splits** by who paid and whose share it was:

```sql
SELECT expenses.paid_by_id, expense_splits.user_id, sum(expense_splits.share_paise)
FROM expenses JOIN expense_splits ON expense_splits.expense_id = expenses.id
WHERE expenses.group_id = :group
GROUP BY expenses.paid_by_id, expense_splits.user_id
```

The result is a small table called `paid_for`. Read a row as "Aman has paid ₹100 of Riya's share":

| Paid by | for Aman | for Riya | for Karan |
|---|---|---|---|
| Aman | 100 | 100 | 100 |
| Riya | 30 | 30 | 0 |

**Step 2: net balances.** For each cell, the payer goes up and the person goes down by that amount.
Aman: up 300, down 100 and 30, which is **+170**. Riya: up 60, down 100 and 30, which is **−70**.
Karan: down 100, which is **−100**. Total: 0.

**Step 3: debts.** Take a pair of people and compare the two cells that face each other. Aman paid 100
for Riya and Riya paid 30 for Aman, so Riya owes Aman **70**. One arrow per pair, never two.

### Why it was designed this way

**The sum is zero by construction.** Every amount is added to one person and subtracted from another,
so the total cannot move away from zero. That needs whole numbers (Day 1) and shares that add up
exactly (Day 4). With floats it would only be nearly true.

**Balances are worked out, not stored.** A `balance` column on each member would be faster to read, but
every add, edit and delete would have to update it correctly, and one bug would leave it wrong for
good. Calculated from the expenses, it can't disagree with them. Day 14 adds a Redis cache for speed,
and a cache can always be thrown away and worked out again.

**The database does the adding.** Loading every expense into Python to sum them would move thousands
of rows over the network. `GROUP BY` sends back at most one row per pair of people: 5 friends means 25
rows at most, after 10 expenses or after 10,000. A test checks that the number of queries stays the
same too.

**The payer's own share needs no special case.** Aman's ₹100 for himself is added to him and
subtracted from him. In `who_owes_whom` the cell facing (Aman, Aman) is itself, so it cancels too. The
first version had an extra `if` for this. Deleting it on purpose broke no test, which showed that it
did nothing, so it was removed.

**Debts follow the real expenses; they are not shortened.** If Karan owes Riya ₹100 and Riya owes Aman
₹100, both are listed, though one payment from Karan to Aman would settle everything. Day 8's
Settle-Up plan does that shortening. This list stays as it is, because people want to see *why* they
owe something, and Karan may never have shared a meal with Aman.

**Expenses are read before members.** Suppose Dev joins, and is put in an expense, between our two
queries. Reading members first would give a list without Dev and then an expense with him: a crash
(`KeyError`). In this order, anyone who appears in an expense is certain to be in the member list.

### How the tests build confidence

1000 random ledgers are checked for two things: the balances sum to zero, and **if everyone paid
exactly the debts listed, everyone would end at zero**. The second one ties the two functions together,
so a mistake in either shows up.

### Known limits (be honest about these if asked)

- On this day a debt only disappeared if the expense was changed. Recording payments came on Day 9.
- Every request calculated again, which takes milliseconds for a hostel group. Day 14 added the cache.

### Interview questions for Day 6
1. **Why do the balances always add up to exactly zero?**
   Each paisa is added to the payer and subtracted from the person it was for. The shares add up to the
   expense exactly, and whole numbers have no rounding error.
2. **What is the difference between a net balance and a debt here?**
   A net balance is one number per person against the whole group. A debt is between two people. Riya
   can have a net balance of zero and still owe Aman, if Karan owes her the same amount.
3. **Why not store each person's balance in a column?**
   It would be a second copy of the truth that every write must keep correct. Calculating it means it
   can't go wrong. If reading gets slow, a cache is safer, because it can be deleted and rebuilt.
4. **What does `GROUP BY paid_by_id, user_id` do?**
   It puts splits with the same payer and the same person into one pile, and `sum` adds up each pile.
   The result has one row per pair, however many expenses there are.
5. **What is the time complexity of `who_owes_whom`?**
   With p entries in `paid_for`, O(p log p): one pass, with a dictionary lookup each, then a sort. For
   n people p is at most n².

---

## Day 7 — Migrations, PostgreSQL and demo data

### What was built

| Command (from `backend/`) | What it does |
|---|---|
| `alembic upgrade head` | Creates the tables, or brings an existing database up to date |
| `python -m app.seed` | Adds four demo people, two groups and seven expenses |
| `TEST_DATABASE_URL=... pytest` | Runs the same tests on a real PostgreSQL |

### The problem migrations solve

Until today the app called `create_all()` at startup. That creates tables that are *missing*, and never
touches one that exists. So on Day 5, when `expense_splits` got a new column, the only way forward was
to delete the database. On a laptop that is fine. With real expenses in it, it is not.

A **migration** is a small file that says how to get from one version of the tables to the next. They
run in order, each one once:

```
empty database ──0001──▶ the tables of today ──0002──▶ with settlements (Day 9) ──▶ ...
```

Alembic keeps one tiny table of its own, `alembic_version`, holding the id of the last migration that
ran. `upgrade head` reads it and runs only what comes after.

### Files

| File | What it does |
|---|---|
| `alembic.ini` | Tells Alembic where the migrations are. |
| `migrations/env.py` | Runs on every `alembic` command. Connects to the database and says which models to compare with. |
| `migrations/versions/0001_create_tables.py` | The first migration. `upgrade()` creates the five tables and `downgrade()` removes them. |
| `migrations/script.py.mako` | The template that new migration files are made from. |
| `app/seed.py` | The demo data. |
| `app/db.py` | Names for all constraints, and the PostgreSQL connection settings. |
| `app/config.py` | Accepts a PostgreSQL URL in any of the usual spellings. |
| `app/main.py` | Shorter: it no longer creates tables. |
| `.github/workflows/backend.yml` | Starts a PostgreSQL and runs the tests on both databases. |
| `tests/test_migrations.py` | Checks that the migrations and the models agree. |

**Adding a migration later:** change `models.py`, run
`alembic revision --autogenerate -m "add settlements"`, **read the file it wrote**, then
`alembic upgrade head`. Alembic compares the models with the database and writes the difference. It is
a draft: it can't tell renaming a column from deleting one and adding another, and that loses data.

### Why it was designed this way

**The app doesn't migrate itself at startup.** Two copies of the server starting together would both
try. It is a separate step, run once before the new version starts.

**Two descriptions of the tables, and a test that they match.** The models describe the tables for
Python; the migrations build them in real databases. If someone edits one and forgets the other, the
tests would pass while production breaks. `test_migrations_build_exactly_what_the_models_describe`
builds a database from the migrations, compares it with the models and expects no difference. Alembic's
comparison skips `CHECK` constraints, so a second test covers those.

**Every constraint has a name we chose.** To change or drop a constraint, a migration has to name it.
PostgreSQL would invent names and SQLite gives none. `NAMING_CONVENTION` in `db.py` is a pattern:
the foreign key of `expenses.group_id` is always `fk_expenses_group_id`.

**The database URL is fixed up in one place.** Supabase shows `postgresql://...`. SQLAlchemy reads that
as "use the old `psycopg2` driver", which isn't installed; ours is `psycopg` 3. `config.py` rewrites the
beginning, so the URL can be pasted exactly as it is shown.

**No prepared statements.** To save time, `psycopg` asks the server to remember ("prepare") a query it
sees often. Supabase can put a **connection pooler** in between, which may send the next transaction to
another server process, where nothing was remembered, and the query fails. `prepare_threshold=None`
switches this off.

**The seed goes through the real form.** It builds an `ExpenseInput` and calls the same `build_splits` as
the API, so demo data can't break a rule that real data must follow. Everything is saved by one commit:
all of it or none.

**The seed is careful.** It does nothing if the demo people exist, so running it twice is safe. It
refuses when `ENVIRONMENT=production`, because the demo password is in this public repository. The
addresses end in `example.com`, which is reserved for examples, so they can't belong to anyone.

**Tests can run on PostgreSQL.** SQLite is quick but forgives a lot: Days 3 and 5 both found problems that
only PostgreSQL shows. The same tests now run on both. Each one starts by emptying the database, so
`conftest.py` first checks that its name ends in `_test`. It must never be possible to empty the real
one by pasting the wrong URL. The row lock from Day 5 finally has an automatic test too: take the lock
away and it fails.

### A bug worth remembering

All the tests passed, but running `alembic upgrade head` twice by hand on SQLite crashed with
*"table users already exists"*. The cause was one line in `env.py`:

1. SQLite needs `PRAGMA foreign_keys=OFF` before a migration. It changes a table by copying it and
   dropping the original, and with foreign keys on, that drop deletes the rows of other tables as well.
   (Tried on the demo data: changing `groups` emptied the expenses.)
2. Running that line quietly opened a transaction.
3. Alembic saw an open transaction, took it for ours, and left the commit to us. Nobody committed.
4. The tables stayed, but the note "0001 has run" was lost. So the next run started from the beginning.

The tests missed it because they looked through the *same connection*, which can see its own
uncommitted work. The new test opens a second connection, as a second command would. The fix is one
`connection.commit()`.

### Known limits (be honest about these if asked)

- If you forget `alembic upgrade head`, requests fail with "no such table". On Render it is part
  of the start command, so it can't be forgotten there.
- `downgrade()` on the first migration deletes everything. It exists for development; in production the
  way to undo a mistake is usually a new migration that goes forward.

### Try it

Delete `backend/hostelsplit.db` one last time, because the old one was made without migrations. Then:

```bash
cd backend
pip install -r requirements-dev.txt   # Alembic is new
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

On `/docs`, **Authorize** as `aman@example.com` with `hostel-demo` and open `GET /groups/1/balances`.

### Interview questions for Day 7
1. **What is a migration, and why isn't `create_all()` enough?**
   A versioned step that changes the tables of an existing database. `create_all()` only creates
   missing tables; it can't add a column to one that is there.
2. **How does Alembic know which migrations to run?**
   Each file names the one before it, which makes a chain. The `alembic_version` table holds the id of
   the last one that ran, and `upgrade head` runs the rest in order.
3. **Can you trust `--autogenerate`?**
   As a first draft. It misses `CHECK` constraints and sees a renamed column as one dropped and one
   added. So read it, and have a test that compares the result with the models.
4. **What is a connection pooler, and why did it affect our settings?**
   It sits in front of PostgreSQL and shares a few real connections among many clients. One client's
   transactions can land on different connections, so anything remembered on a connection, like a
   prepared statement, can't be relied on.
5. **Why run the tests on both SQLite and PostgreSQL?**
   SQLite needs no setup and gives an answer in seconds while coding. PostgreSQL is what production
   uses, and it is stricter: number sizes, null characters in text and row locks only show up there.

---

## Day 8 — The Settle-Up plan

### What was built

`GET /groups/{id}/balances` has a third list, `settle_up`: the payments that clear every debt.

```jsonc
"settle_up": [
  {"from_user_id": 3, "to_user_id": 4, "amount_paise": 1400},
  {"from_user_id": 2, "to_user_id": 1, "amount_paise": 800}
]
```

That example is from the tests. Four friends had a debt between every two of them, six in all. Two
payments settle everything.

### Files

| File | What it does |
|---|---|
| `app/settle_up.py` | One pure function: balances in, payments out. |
| `app/routers/balances.py` | Passes the net balances it already had to `settle_up`. |
| `tests/test_settle_up.py` | Examples by hand, then 2000 random groups, then a comparison with the true minimum. |

### How it works

Only the **net balances** matter. If Riya owes ₹100 and is owed ₹100, she is at zero and can be left out.

The algorithm is **greedy**: at each step it does what looks best right now, without planning ahead.
Whoever owes the most pays whoever is owed the most, as much as possible. Repeat.

| Step | Balances (A, B, C, D) | Payment |
|---|---|---|
| start | +700, +200, −600, −300 | C → A 600 |
| 1 | +100, +200, 0, −300 | D → B 200 |
| 2 | +100, 0, 0, −100 | D → A 100 |
| 3 | 0, 0, 0, 0 | done |

**Why at most n − 1 payments for n people?** Each payment is the smaller of the two amounts, so it
brings at least one of the two people to zero, and that person is finished. The last payment finishes
two people at once, because the total is zero.

**What the heaps are for.** Every step needs the largest debtor and the largest creditor. A **heap** is a
list arranged so that the smallest item is always at the front; taking it out or adding one costs
O(log n). Python's `heapq` only has "smallest first", and we want the largest. So amounts are stored as
negative numbers: −600 is smaller than −300. Total: O(n log n). A group of 10,000 takes about 0.01 s.

### Why it was designed this way

**It isn't always the fewest possible payments, and we say so.** Take −20, −40, −30, +50, +40. The best
plan sees that 40 matches 40 and that 20 + 30 matches 50: three payments. Greedy starts with
40 → 50, misses the match and needs four. Finding the true minimum means looking for groups of people
whose balances happen to cancel, which is an **NP-hard** problem: no known method is fast for every
large group.

How much does that cost? We compared with the true minimum, found by trying everything:

| People | Plans that needed one extra payment (whole rupees up to 20) | Random paise amounts |
|---|---|---|
| 4 | 0% | 0% |
| 5 | 2% | 0% |
| 6 | 8% | 0% |
| 7 | 17% | 0% |

(1000 random groups each. Never more than one extra.) With real amounts it is rare for balances to
cancel exactly, so greedy is nearly always as good.

**Why not simply follow the `debts` list?** Paying every debt also works, but it can take up to
n(n − 1)/2 payments: 45 for ten friends. The plan needs at most 9.

**It is part of `/balances`, not a separate endpoint.** All three lists come from the same numbers, read
at the same moment. With two requests, an expense added in between would show a plan that doesn't
match the balances above it.

**It refuses balances that don't sum to zero.** That can't happen today. If a later bug caused it, a plan
that looks fine but is wrong would be worse than an error.

**Ties go by user id.** Otherwise the plan could change each time the page is opened, while two people
are already paying.

### How the tests build confidence

A **property test** doesn't check one example; it checks a rule that must hold for any input. For
2000 random groups: after the payments everyone is at exactly zero, there are at most n − 1 payments,
every amount is positive, and nobody both pays and receives. Eleven lines were also broken on purpose,
one at a time, and all eleven were caught.

### Known limits (be honest about these if asked)

- The plan can ask you to pay someone you never shared a meal with. That is the price of fewer
  payments. The `debts` list still shows where the money comes from.
- The plan is only advice. Recording that a payment was made is Day 9.

### Interview questions for Day 8
1. **Explain the settle-up algorithm.**
   Work out net balances. Repeatedly let the largest debtor pay the largest creditor the smaller of
   the two amounts. Two heaps give both in O(log n).
2. **Why does it need at most n − 1 payments?**
   Every payment brings at least one person to zero, and the last one brings two.
3. **Is it optimal?**
   Not always. The true minimum is NP-hard, because it means finding subsets that sum to zero. In our
   measurements greedy was never more than one payment worse for groups of up to seven.
4. **Why store negative numbers in the heap?**
   `heapq` always gives the smallest item. The smallest negative number is the largest amount.
5. **What is a property test, and why use one here?**
   It checks rules on many random inputs. For settling up there are many correct plans, but the rule
   "everyone ends at zero" is the same for all, so it finds cases nobody would think of writing.

---

## Day 9 — Settlements: "I have paid you back"

### What was built

| Endpoint | Who may use it | What it does |
|---|---|---|
| `POST /groups/{id}/settlements` | the payer or the receiver | Records a payment; the balances change at once |
| `GET /groups/{id}/settlements` | any member | All payments, newest first |
| `DELETE /groups/{id}/settlements/{id}` | the payer or the receiver | Undoes a payment recorded by mistake |

```json
{"from_user_id": 2, "to_user_id": 1, "amount_paise": 7000}
```

The app never moves money. People pay each other by UPI or in cash, and then write it down here.

### Files

| File | What it does |
|---|---|
| `app/models.py` | The new `Settlement` table. |
| `migrations/versions/0002_add_settlements.py` | Adds that table to databases that already exist. The first time Day 7's work pays off. |
| `app/routers/settlements.py` | The three endpoints. |
| `app/routers/balances.py` | `load_paid_for` now reads settlements as well as expenses. |
| `app/balances.py` | `_cancel_circles` is new, explained below. |
| `app/deps.py` | `load_member_ids`, used by three routers, so it is written once. |
| `tests/test_settlements.py` | What a payment does to balances, who may do what, what is refused. |

### How a payment changes the balances

Day 6 works from a table that says "this person has paid this much for that person". A settlement fits
into the same table: when Riya gives Aman ₹70, **she has paid ₹70 for him**. So `load_paid_for` adds
settlements to the same dictionary, and `net_balances` didn't change by a single line.

`Counter` is a dictionary in which a missing entry counts as 0, so `+=` works the first time too.

### The problem this uncovered: debts that go in a circle

Karan owes Riya ₹100 and Riya owes Aman ₹100. The Settle-Up plan skips Riya: Karan pays Aman ₹100.
Now everybody is at zero. But looking at each pair separately:

```
Karan ──owes──▶ Riya ──owes──▶ Aman ──owes──▶ Karan      (he paid Aman ₹100 and never owed him anything)
```

The app would tell three people who are completely settled that they all still owe ₹100. So
`who_owes_whom` now removes circles: find one, and subtract its smallest amount from every arrow in it.
Each person in the circle owes that much less and is owed that much less, so no net balance changes.

**How `_cancel_circles` finds them.** It walks from a debtor to someone they owe, then to someone that
person owes, and so on, keeping the path it took. This is a **depth-first search**. There are three cases:

- the next person is new: add them to the path;
- there is nobody to go to: step back. This person can't be in a circle, so never visit them again;
- the next person is already on the path: everyone since then is a circle. Subtract, and start again.

It always finishes, because every circle removes at least one arrow. A very unrealistic group, 100
people with debts between all of them, takes about 0.05 seconds.

**Why does that fix it completely?** If no circles are left, follow the arrows backwards from any debt:
you must reach somebody who owes money and is owed none. That person's net balance isn't zero. So if
every net balance *is* zero, there can't be any debts. A test checks this for 1000 random groups.

Chains are still left alone. "Karan owes Riya, Riya owes Aman" stays two debts, as on Day 6.

### Why it was designed this way

**A separate table, not an expense called "payment".** An expense has a description, a split type and
shares. A payment has none of these. Mixed together, "what did we spend this month?" would count
every repayment as spending.

**Only the two people involved may record it.** They are the only ones who know whether the money
changed hands. If Riya records a payment she never made, Aman sees it and can remove it.
`created_by_id` keeps who wrote it down.

**Paying more than you owe is allowed.** People round up, or pay in advance. The extra simply becomes a
debt the other way. The app records what happened; it doesn't decide what should have.

**Undo is a delete, and there is no edit.** A payment is only two names and a number. Deleting a wrong
one and adding it again is as quick as editing, and is one thing less to get wrong.

**The rules are in the database too.** `CHECK` constraints refuse an amount of zero and a payment to
yourself, even if a later bug gets past the API.

### How the tests build confidence

Breaking lines on purpose (as on Day 4) left two survivors:

- `paid_for[...] += paise` could become `= paise` unnoticed. No test had the same person paying an
  expense for a friend *and* paying that friend back. One was added.
- A line that shortened the path after a circle could be replaced by a simpler one, with the same
  result. So the simpler one is what the code now uses.

The new migration was also tried on a database that already had demo data in it, and nothing was lost.

### Known limits (be honest about these if asked)

- If Riya and Aman both record the same payment, it counts twice. Either can delete one. The app can't
  tell it apart from two real payments of the same amount, but the page could warn about it.
- A deleted payment left no trace on this day. Since Day 17 the activity feed shows it.

### Try it

```bash
alembic upgrade head     # adds the new table, keeps your data
```

On `/docs`, log in as `karan@example.com` (`hostel-demo`). Open `GET /groups/1/balances`, record a
payment from Karan (3) to Riya (2), and look at the balances again.

### Interview questions for Day 9
1. **How does a settlement change the balances?**
   It is treated as "the payer has paid this much for the receiver", the same as an expense whose whole
   share belongs to the receiver. The payer goes up, the receiver goes down, the sum stays zero.
2. **Why cancel circles of debts?**
   The Settle-Up plan sends payments between people who had no direct debt. Looking at pairs only, a
   fully settled group would still show debts. Removing a circle changes nobody's net balance.
3. **How do you find a circle in a graph?**
   Depth-first search, keeping the current path. If the next person is already on the path, the part
   since then is a circle.
4. **Who can record or delete a payment, and why?**
   The payer or the receiver. Others can't know whether it happened, and either of the two must be able
   to correct a wrong entry.
5. **Why does a new table need a migration?**
   Existing databases have real data. The migration adds the table and leaves everything else alone, and
   the tests check that the migrations and the models give the same tables.

## Day 10 — The frontend: a login page that talks to the API

### What was built

A React app in `frontend/`, built with Vite, written in TypeScript and styled with Tailwind. Today it can
sign you up, log you in, keep you logged in after a reload, and log you out. Every page from now on is
built on these pieces.

```bash
cd frontend
npm install
npm run dev            # http://localhost:5173 (the backend must be running on :8000)
```

### Files

| File | What it does |
|---|---|
| `package.json` | The libraries and the commands: `dev`, `build`, `lint`, `typecheck`, `test`. |
| `vite.config.ts` | Turns on React and Tailwind, and sets up Vitest to run tests in a fake browser page (jsdom). |
| `tsconfig*.json` | TypeScript settings. `strict` plus `noUncheckedIndexedAccess`: `list[0]` might be `undefined`, and TypeScript makes us say what happens then. |
| `eslint.config.js` | Lint rules, including the React hooks rules that catch a missing dependency in `useEffect`. |
| `.env.example` | `VITE_API_URL`, the backend's address. Vite only gives the page variables starting with `VITE_`. |
| `src/main.tsx` | The starting point: puts `<App>` on the page inside the router and the login state. |
| `src/App.tsx` | Every page and its address. Pages inside `<RequireAuth>` need a login. |
| `src/api/client.ts` | `apiRequest`: the only function that calls `fetch`. Explained below. |
| `src/api/auth.ts` | One small function per auth endpoint: `signup`, `login`, `fetchMe`. |
| `src/api/types.ts` | TypeScript copies of the backend's response shapes (`UserOut`, `Token`). |
| `src/auth/tokenStorage.ts` | Saves the token in `localStorage`, or in a variable if the browser blocks that (30 December). |
| `src/auth/authContext.ts` | The four states a visit can be in, and the `useAuth()` hook pages use. |
| `src/auth/AuthProvider.tsx` | Holds the state; does login, signup, logout; checks a saved token on load. |
| `src/components/RequireAuth.tsx` | The guard: sends a logged-out visitor to `/login`. |
| `src/components/Layout.tsx` | Header with your name and **Log out**; a phone-width column for the page. |
| `src/components/ui.tsx` | `TextField`, `Button`, `ErrorMessage`, `Card`, so every form looks the same. |
| `src/pages/LoginPage.tsx`, `SignupPage.tsx` | The two forms. |
| `src/test/fakeApi.ts` | A pretend backend for tests: it replaces `fetch` and records every request. |
| `src/test/renderApp.tsx` | Renders the whole app at a given address, with demo users. |
| `.github/workflows/frontend.yml` | CI: lint, type check, tests and a production build on every push. |

### How a request travels

```
LoginPage ──login(email, pw)──▶ AuthProvider ──login()──▶ api/auth.ts ──apiRequest──▶ fetch ──▶ FastAPI
```

`apiRequest` does four jobs so that no page has to:

1. **Adds the token.** `Authorization: Bearer <token>` if one is saved. Login and signup pass
   `withToken: false`, so an old token can't get in the way of a new login.
2. **Sends the body the right way.** JSON for almost everything. Login is the exception: FastAPI's OAuth2
   login expects an HTML form (`username=...&password=...`), so it sends `URLSearchParams`.
3. **Turns errors into one sentence.** The backend answers in two ways:
   - our own `HTTPException`s: `{"detail": "Incorrect email or password"}`, shown as they are;
   - Pydantic's validation errors (422): `{"detail": [{"loc": ["body","password"], "msg": "..."}]}`, turned
     into `password: String should have at least 8 characters`.
   Anything else (an HTML error page from a proxy) gets a general message with the status code.
   If `fetch` itself throws, no reply came back at all, so the message is "Can't reach the server".
4. **Notices a dead token.** A 401 on a request that *carried* a token means it expired (they last 24
   hours) or the server's secret changed. `apiRequest` calls the handler that `AuthProvider` registered,
   and that logs out. A 401 from a wrong password carries no token, so it is just an error message.

### The login state: four cases, not two

```ts
type AuthState =
  | { status: "checking" }      // a token was saved; asking the server whose it is
  | { status: "unreachable" }   // a token was saved, but the server didn't answer
  | { status: "signed-out" }
  | { status: "signed-in"; user: User };
```

This is a **discriminated union**: the `status` field says which case it is, and TypeScript only lets you
read `state.user` after checking `status === "signed-in"`. A "logged in but no user" state can't be
written down, so it can't happen.

Why not just "logged in: yes/no"? On a reload, a saved token might be dead. Showing the groups page and
then jumping to login would flash; showing login and then jumping in would be worse. So the app says
"Loading…" while `GET /auth/me` answers. And if the server is down, it keeps the token and offers
**Try again**: being offline for a minute on hostel Wi-Fi shouldn't log you out.

**Login is two requests.** `POST /auth/login` returns only a token, so `GET /auth/me` then gets your name.
If the second fails, the token is removed again: half logged in is worse than not logged in.

**Signup logs you straight in** by calling `login` after `signup`. Nobody wants to type a password twice.

### Why it was designed this way

**One `apiRequest` instead of `fetch` everywhere.** The token, the error format and the 401 rule are each
written once. When the bill-scan feature (Day 16) uploads a photo, only this file changes.

**The token in `localStorage`.** Simple, and it survives a reload. The known weakness: any script running
on the page could read it. An `HttpOnly` cookie can't be read by scripts, but needs the API and the site
to share a domain (or careful cross-site cookie settings), and protection against forged requests
(CSRF). For a hostel app with no third-party scripts, `localStorage` is a reasonable trade. Be ready to
explain it.

**The frontend checks the password length, and so does the backend.** The frontend check only saves a
round trip. The backend check is the real one, because anyone can call the API without our page.

**Vite, not Create React App.** CRA is no longer maintained. Vite starts in well under a second and
builds a small bundle (about 86 kB gzipped today, most of it React).

**Tailwind.** Styles sit next to the markup (`className="rounded-lg bg-teal-700 ..."`), so there are no
CSS files to keep in sync, and the build keeps only the classes actually used (about 3 kB gzipped).

**Mobile first.** The page is one column at most `max-w-2xl` wide. Inputs use `text-base` (16 px), because
phones zoom in on smaller text when you tap a field.

### How the tests build confidence

Vitest runs each test in jsdom, a fake browser page inside Node. Testing Library finds things the way a
person does: `getByLabelText("Email")`, `getByRole("button", { name: "Log in" })`. That doubles as an
accessibility check: if a test can't find the field by its label, a screen reader can't either.

`fakeApi` replaces `fetch`, so the tests need no server and run in about 2 seconds. Each test lists the
routes it expects; any other request fails the test loudly instead of hanging.

- `api/client.test.ts` (8 tests): token sent or left out, both error shapes, non-JSON replies, server
  down, the 401 rule, 204 replies.
- `auth/auth.test.tsx` (10 tests): log in, wrong password, log out, sign up then logged in, short
  password refused without a request, email taken, reload with a good token, an expired token, server
  down then **Try again**.

The app was also run against the real backend with the demo data, in a real (headless) browser at phone
size: wrong password, login, reload.

### Known limits

- Tokens last 24 hours and there is no refresh token, so after a day you log in again.
- No "forgot password": there is no email sending yet.

### Interview questions for Day 10
1. **Where is the login token kept, and what is the risk?**
   In `localStorage`, so it survives a reload. Any script on the page could read it (an XSS attack). An
   `HttpOnly` cookie would hide it from scripts but needs CSRF protection and same-site setup.
2. **How does the app know a saved token has expired?**
   On load it calls `GET /auth/me`. Any request that carried a token and got a 401 calls a handler that
   clears the token and shows the login page.
3. **Why is the login state a union of four cases instead of a boolean?**
   "Checking" and "server unreachable" are real situations on a reload. With a `status` field, TypeScript
   only allows `state.user` when it exists.
4. **Why does login send a form and not JSON?**
   FastAPI's `OAuth2PasswordRequestForm` follows the OAuth2 standard, which sends `username` and
   `password` as form fields. That is also what makes the **Authorize** button on `/docs` work.
5. **Why validate the password length on both sides?**
   The frontend check gives a quick message without a request. Only the backend check is trusted,
   because anyone can call the API directly.

## Day 11 — Groups in the browser

### What was built

| Address | What you see |
|---|---|
| `/` | **Your groups**: each group with its member count, newest first, and a **New group** form |
| `/groups/5` | The group's name, its members (you are marked "(you)", the creator "created the group"), and **Add a member** by email |

Creating a group opens it straight away, because adding friends is always the next thing you do.

### Files

| File | What it does |
|---|---|
| `src/api/groups.ts` | `listGroups`, `createGroup`, `getGroup`, `addMember`: one line of `apiRequest` each. |
| `src/api/types.ts` | Adds `GroupSummary` and `GroupDetail`, copies of the backend schemas. |
| `src/hooks/useApiData.ts` | Loads data for a page and tracks loading / error / ready. Explained below. |
| `src/pages/GroupsPage.tsx` | The home page: `GroupList` and `CreateGroupForm`. |
| `src/pages/GroupPage.tsx` | One group: `MemberList`, `Avatar`, `AddMemberForm`. |
| `src/components/ui.tsx` | Adds `LoadingMessage`. |
| `src/App.tsx` | Adds the `groups/:groupId` route. |
| `src/pages/*.test.tsx` | 13 new tests for the two pages. |

### `useApiData`: one way to load data

Every page that shows server data has the same three moments: waiting, failed, arrived. The hook keeps
them in one value, the same kind of union as the login state on Day 10:

```ts
type LoadState<T> =
  | { status: "loading" }
  | { status: "error"; message: string }
  | { status: "ready"; data: T };
```

The page then writes one line per case:

```tsx
{groups.status === "loading" && <LoadingMessage />}
{groups.status === "error" && <ErrorMessage>{groups.message}</ErrorMessage>}
{groups.status === "ready" && <GroupList groups={groups.data} />}
```

Two details worth being able to explain:

- **The `cancelled` flag.** If you leave the page before the reply arrives, the effect's clean-up sets
  `cancelled = true` and the late reply is ignored. In development React runs every effect twice on
  purpose (Strict Mode) to catch exactly this kind of mistake.
- **`load` must be stable.** The effect runs again whenever `load` changes. `listGroups` is a plain module
  function, so it never changes. On the group page, `useCallback(() => getGroup(groupId), [groupId])`
  makes a new function only when the group id changes.

The hook also returns the setter. After **Add member** the server replies with the whole updated group,
so the page shows that reply directly instead of asking for the group again.

### The group page, step by step

1. `GroupPage` reads `:groupId` from the address. `/groups/abc` or `/groups/-1` is "Group not found"
   without a request: there is no point asking the server about an id that can't exist.
2. It renders `<GroupView key={id} groupId={id} />`. The **`key`** matters: when you go from group 5 to
   group 6, React sees a different key and builds a fresh `GroupView`, so group 5's members or a
   half-typed email never show up on group 6, even for a moment.
3. A group you aren't in comes back as 404 "Group not found" from the backend (Day 3 chose 404 over 403
   so strangers can't even learn that a group id exists). The page shows that message and a link home.

### Adding a member

The form sends the email as typed. The backend's `normalise_email` makes it lower case, so
`Karan@Example.com` finds Karan. (An `<input type="email">` already drops spaces at both ends.)

- **Success:** the member list updates, "Karan was added to the group." appears, and the box is cleared
  for the next friend.
- **No such account (404)** or **already a member (409):** the backend's own sentence is shown, and the
  email stays in the box so a typo can be fixed.

### Why it was designed this way

**Buttons are disabled while the form is empty or sending.** An empty name would only come back as an
error, and a double tap on a slow connection would create the group twice.

**The server's reply is the truth.** After creating a group or adding a member, the page uses what the
server sent back, not what it guesses. That keeps the member order (the order they joined) and the
stored email exactly as the backend has them.

**No data library yet.** Libraries like TanStack Query cache data, retry and refetch. Today there are two
pages and the hook is 20 lines that can be explained completely. If later pages need caching, the hook
is the one place to swap.

**Accessible by default.** Errors use `role="alert"`, success and loading use `role="status"`, and the
initial-letter avatar is `aria-hidden` because the name next to it already says who it is. The tests find
elements by these roles and labels, so they would fail if the page stopped being usable with a screen
reader.

### How the tests build confidence

- `GroupsPage.test.tsx` (6): the list in the server's order with "1 member" / "4 members", the empty
  state, a failed load, create-then-open, a failed create keeps what you typed, a name of only spaces.
- `GroupPage.test.tsx` (7): members with "(you)" and the creator, adding a member, the two error replies,
  a group you aren't in, an address that isn't an id (no request sent), and opening a group link while
  logged out: log in and you land on that group, not the home page.

The pages were also tried against the real backend with the demo data, in a headless browser at phone
size: create a group, add Riya with capital letters, add her again (409), add an unknown email (404),
open a group id that doesn't exist.

### Known limits

- A group can't be renamed, and nobody can remove somebody else. Leaving and deleting were added on 27 December.
- You can only add people who already signed up. An invite link would fix this, later.

### Interview questions for Day 11
1. **What does the `cancelled` flag in `useApiData` protect against?**
   A reply that arrives after the page has closed or the group id has changed. Without it, the old reply
   could overwrite newer data.
2. **Why `key={id}` on `GroupView`?**
   A different key makes React throw the old component away and build a new one, so no state (members,
   typed email, messages) carries over from one group to another.
3. **Why use the server's reply after adding a member instead of adding the person locally?**
   The server knows the member's name, the stored email and the real order. Showing its reply means
   what you see is what is saved, with no second request.
4. **Why does a group you're not in show "not found" rather than "forbidden"?**
   The backend answers 404 for both, so nobody can find out which group ids exist by trying numbers.
5. **Why is `useCallback` needed around `getGroup(groupId)`?**
   The effect runs again whenever `load` changes. A new arrow function on every render would mean a
   request on every render, forever. `useCallback` keeps the same function until `groupId` changes.

## Day 12 — Expenses in the browser

### What was built

The group page now shows the group's expenses, newest first, above the members.

- Each row says who paid, how much and when, and what it means **for you**: "you lent ₹200.00",
  "you borrowed ₹499.67" or "nothing owed". Tap a row to see everyone's share.
- **Add expense** opens a form: what it was for, the amount, who paid, and one of three splits:
  equally (tick boxes), exact amounts, or percentages. A line under the boxes says how much is still to
  be shared out.
- **Edit** and **Delete** appear only on expenses you added or paid for. That is the same rule the backend
  enforces (Day 5).

### Files

| File | What it does |
|---|---|
| `src/money.ts` | Reads "1,499.50" as 149950 paise and writes paise as "₹1,499.50". No fractions anywhere. |
| `src/api/expenses.ts` | `listExpenses`, `addExpense`, `editExpense`, `deleteExpense`. |
| `src/api/types.ts` | Adds `Expense`, `ExpenseShare` and `ExpenseInput`, copies of the backend schemas. |
| `src/group/expenseDraft.ts` | The form's data and all of its rules, as plain functions with no React. |
| `src/group/ExpenseForm.tsx` | What the form looks like. Used for adding and for editing. |
| `src/group/ExpensesSection.tsx` | The list, one row per expense, and when to show the form. |
| `src/group/names.ts` | Turns user ids into names: "you", "Riya", or "Riya (email)" if there are two Riyas. |
| `src/group/Members.tsx` | The member list and Add-a-member form, moved out of `GroupPage.tsx` unchanged. |
| `src/components/ui.tsx` | Adds `SelectField` and `RowButton`. |
| `src/test/room214.ts` | Test helper: logged in as Aman, looking at Room 214. |

### Money: text to paise without a fraction

The amount box holds text. The obvious way to turn it into paise is `Number(text) * 100`, and it is wrong:

```js
1.15 * 100   // 114.99999999999999
```

`parseHundredths` never makes a fraction. A regular expression takes the text apart into the digits before
the point and the digits after it, and the rest is whole-number arithmetic:

```
"1.15"  →  whole "1", decimals "15"  →  1 * 100 + 15  =  115
"4.5"   →  whole "4", decimals "5" → "50"             =  450
```

`padEnd(2, "0")` is the detail to remember: "4.5" means 50 paise, not 5.

Percentages also have two decimals, and the backend wants them in basis points (33.33% is 3333). It is the
same calculation, so the same function reads both. A test writes every amount from ₹0.00 to ₹19.99 as text
and reads it back.

### The form: a draft, a check, then a request

```
ExpenseDraft  ──checkDraft──▶  { ok: true, input }     → send input to the server
(what's typed)            └─▶  { ok: false, message }  → show the message, send nothing
```

**Why is the draft different from the request?** While you type, the amount may be "", "12." or "abc". The
draft keeps exactly what is in the boxes, as text. `ExpenseInput` is what the server accepts, so every
number in it is a whole number of paise. `checkDraft` is the only way from one to the other.

**Three fields, one per kind of split.** `sharedBy`, `exactShares` and `percents` are stored separately, so if
you type exact amounts, look at percentages and come back, your amounts are still there.

**Editing uses the same form.** `draftFromExpense` turns a saved expense back into a draft. A test checks the
round trip: open an expense, change nothing, and the request is the same expense again.

**`splitHint` promises only what it knows.** ₹300 between three is "₹100.00 each". ₹100 between three is
"About ₹33.33 each", because one person pays 33.34 and the server decides who (Day 4). Working that out here
too would mean writing the rounding rule twice, and one day the two copies would disagree.

### Why it was designed this way

**The rules are not inside the component.** `expenseDraft.ts` has no React, so its tests are a table of
inputs and expected sentences and run in milliseconds. The component tests then only check that the boxes
are connected to it.

**The server still checks everything.** The checks in the browser give a quicker answer. The real ones are in
`splits.py` and `schemas.py`, because anyone can call the API without this page.

**After saving, the list shows the server's reply.** The reply already contains the shares, worked out to the
paisa, so there is no need to load the whole list again. An added expense goes on top, an edited one
replaces its old row, a deleted one is filtered out.

**`type="text"` with `inputMode="decimal"`, not `type="number"`.** Phones still show the number keypad. But a
number box accepts "1e3", changes value when you scroll over it, and gives back an empty string for
anything it doesn't like, so we couldn't say what was wrong.

**`<details>` for the shares.** The browser opens and closes it, and it already works with a keyboard and a
screen reader. No state to manage.

### How the tests build confidence

- `money.test.ts` (25): amounts that must be read, texts that must be refused ("12,50", "1e3", "-5"), and
  the round trip.
- `expenseDraft.test.ts` (24): all three splits, ten different mistakes and their messages, editing, hints.
- `names.test.ts` (3) and `ExpensesSection.test.tsx` (16): the whole page with a fake backend. Adding with
  each split, a refusal from the server keeps what you typed, edit, delete, changing your mind.

It was also run against the real backend with the demo data, in a headless browser at phone size: add an
expense split 33.33 / 33.33 / 33.34, edit it to an equal split, delete it.

### Known limits

- If a friend adds an expense while your page is open, you see it after reloading the page.
- The browser loads every expense at once. Since 27 December it shows the newest 10 and a **Show older** button.

### Interview questions for Day 12
1. **How do you turn "1.15" into paise, and why not multiply by 100?**
   Split the text at the point and do whole-number arithmetic: 1 × 100 + 15. `1.15 * 100` gives
   114.99999999999999, because 1.15 has no exact binary form.
2. **Why does the form have its own `ExpenseDraft` type instead of using `ExpenseInput`?**
   Half-typed boxes aren't valid numbers. The draft holds text; `ExpenseInput` holds checked whole numbers.
   Only `checkDraft` can make one from the other.
3. **The backend validates everything. Why validate in the browser too?**
   To answer at once, in words that fit the form. It isn't for safety: the API can be called without our
   page, so only the backend's checks can be trusted.
4. **Why does the hint say "About ₹33.33 each"?**
   ₹100 doesn't divide by three, so someone pays a paisa more. The server decides who. Repeating that rule in
   the browser would create a second copy that could drift apart from the first.
5. **How does the list update after you save, without reloading?**
   The server replies with the saved expense. The page puts that reply into its state: on top if it is new,
   in place of the old one if it was edited.

## Day 13 — Balances and settling up in the browser

### What was built

The group page now starts with the two questions people actually have:

- **Balances:** "You get back ₹1,791.00" or "You owe ₹50.00", then the same for everyone else. Open
  **Who owes whom** to see each debt between two people.
- **Settle up:** the plan from Day 8 ("Karan pays you ₹1,142.50"). On your own payments there is a
  **Record payment** button. It opens a form with the amount filled in, which you can lower if only a part
  was paid. **Record another payment** is for payments that aren't in the plan.
- **Payments so far:** every recorded payment, with **Undo** on the ones you made or received.

After any change to expenses, payments or members, the balances and the plan are loaded again.

### Files

| File | What it does |
|---|---|
| `src/api/settlements.ts` | `getBalances`, `listSettlements`, `recordSettlement`, `undoSettlement`. |
| `src/api/types.ts` | Adds `Balances`, `Debt`, `Settlement` and `SettlementInput`. |
| `src/group/BalancesSection.tsx` | Shows the balances. It has no buttons and changes nothing. |
| `src/group/SettleUpSection.tsx` | The plan, the payments so far, and when to show the form. |
| `src/group/PaymentForm.tsx` | The form: who paid, who was paid, how much. |
| `src/group/paymentDraft.ts` | The form's rules, as plain functions (the same idea as `expenseDraft.ts`). |
| `src/hooks/useApiData.ts` | Adds `reload` and the `outdated` mark. Explained below. |
| `src/pages/GroupPage.tsx` | Loads the balances and hands them to the sections. |
| `src/dates.ts`, `src/money.ts` | `shortDate` and `readAmount`, now shared by both forms and lists. |

### Who holds the balances?

Three different parts of the page can change the balances: an expense, a payment, a new member. Two parts
show them. So they are held by the component above all of them, `GroupView`:

```
GroupView  (holds the balances, and reloadBalances)
 ├─ BalancesSection   shows them
 ├─ SettleUpSection   shows the plan; a payment    → reloadBalances()
 ├─ ExpensesSection   a changed expense            → reloadBalances()
 └─ AddMemberForm     a new member                 → reloadBalances()
```

In React this is called **lifting state up**. Data goes down as props, and "something changed" comes back up
as a function call (`onChanged`). The lists of expenses and payments stay inside their own sections, because
nobody else needs them.

### `reload`, and why old data is marked instead of removed

`reload()` adds one to a counter. The counter is in the effect's dependency list, so the effect runs again.
If two reloads overlap, the clean-up from Day 11 ignores the older reply, even if it arrives last.

While the new balances are on their way, there were three options:

1. Show "Loading…": the page would jump up and down after every small change.
2. Show the old numbers as if nothing happened: for a moment the plan still says "Riya pays you ₹70" after
   you recorded exactly that. A quick second tap would record it twice.
3. **Chosen:** keep the old numbers on the page, but mark them `outdated`. The **Record payment** buttons are
   off until the new plan arrives.

If the reload fails, the error replaces the old numbers. A wrong balance is worse than no balance.

### Why the browser doesn't work out the balances itself

It has all the expenses, so it could. But then the balance rules would exist twice, in Python and in
TypeScript. One small request after each change is a fair price for one single answer. (Expenses in the list
do show "you lent ₹200", but that is one subtraction on one expense, not a second balance engine.)

### Recording a payment

- **No money moves.** The form says so. You pay by UPI or cash, then write it down.
- **Only the two people involved** can record or undo a payment (Day 9). The page hides the buttons for
  everyone else, and the backend refuses with 403 if someone tries anyway.
- **Undo asks first**, because it changes what both people owe.
- `SettlementInput` is the same type as `Debt`: who, to whom, how much. A line of the plan becomes a request
  without being translated.

### How the tests build confidence

- `SettleUpSection.test.tsx` (12): the balances in words, the plan, recording all or part of a payment, a
  refusal, undo, no buttons on other people's payments, balances loaded again after a saved expense but not
  after a refused one. The fake backend gives **different balances after a payment**, so a test fails if
  the page forgets to ask again.
- `useApiData.test.tsx` (2): the `outdated` mark, and a slow old reply arriving after a newer one.
- `paymentDraft.test.ts` (6): each mistake in the form and its message.

It was also run against the real backend with the demo data: the Rishikesh trip has 6 debts and a plan of 3
payments. Recording all three made everyone "settled up", and undoing one brought exactly that debt back.

### Known limits

- Two people can record the same payment, once each. The list shows both, and either person can undo one.
- A friend's changes appear after you reload the page.

### Interview questions for Day 13
1. **Why are the balances kept in `GroupView` and not in `BalancesSection`?**
   Expenses, payments and new members all change them, and two sections show them. State belongs in the
   closest component above everything that uses it.
2. **What stops a double tap from recording a payment twice?**
   The Save button is off while the request runs. After that the plan is marked outdated and its buttons stay
   off until the new plan arrives.
3. **Why ask the server for the balances again instead of calculating them?**
   So the rules exist in one place. A second copy in TypeScript could disagree with the Python one.
4. **How does calling `reload` make the effect run again?**
   It increases a counter that is in the effect's dependency list. React runs an effect again when a
   dependency changes.
5. **The plan says 3 payments but "Who owes whom" lists 6 debts. Which one is right?**
   Both. The debts show who paid for whom. The plan reaches the same net balances with fewer payments, for
   example by letting Karan pay Aman directly.

## Day 14 — A Redis cache for balances

### What was built

The balances of a group are saved in **Redis**, a store that keeps its data in memory. The first visit works
them out from the database and saves the result. Later visits, by anyone in the group, get the saved copy until
something changes. The reply says which one happened: `X-Cache: miss` or `X-Cache: hit` (look in the browser's
Network tab).

Redis is optional. Without `REDIS_URL` the app behaves exactly as before.

### Files

| File | What it does |
|---|---|
| `app/cache.py` | `BalanceCache` with two methods, `get` and `save`, and the function that connects to Redis. |
| `app/models.py` | `Group.balance_version`, and `Group.balances_changed()`, which adds one to it. |
| `migrations/versions/0003_…py` | Adds that column to databases that already exist. |
| `app/routers/balances.py` | Asks the cache first. The calculation moved into `work_out_balances`. |
| `app/routers/expenses.py`, `settlements.py`, `groups.py` | Each change calls `group.balances_changed()` before its commit. |
| `app/config.py` | Reads `REDIS_URL`, and refuses to start with an address of the wrong kind. |
| `tests/test_cache.py` | Uses `fakeredis`, a pretend Redis inside the test. |

### How it works

Making a cache is easy. The hard part is **invalidation**: never showing the saved copy once it is wrong.

The usual way is to delete the key after every change. That loses this race:

```
Riya's request                         Aman's request
reads the expenses (old)
                                       saves a new expense
                                       deletes the key
saves the old balances under the key   ← wrong for everyone, until the key expires
```

It also goes wrong if Redis fails to answer at the moment of the delete.

So here nothing is deleted. The key has a version number in it:

```
hostelsplit:development:balances:5:12
            environment          │  └─ balance_version of the group
                                 └─ group id
```

1. Every change adds one to `balance_version`, **in the same transaction** as the change itself. Both are
   saved, or neither.
2. A reader loads the group, which includes the version, and asks Redis for that key.
3. After a change, the version is 13. Key 13 doesn't exist yet, so the reader works the balances out again.
4. In the race above, Riya's request saves under version 12. Nobody asks for 12 any more, so it does no harm.
5. Old keys disappear by themselves after an hour (`ex=KEEP_SECONDS`).

The version costs no extra query to read. Every request already loads the group to check the membership.

### Why it was designed this way

**`Group.balance_version + 1`, not `self.balance_version + 1`.** With the class name, SQLAlchemy sends
`SET balance_version = balance_version + 1` and the database does the adding. With `self`, Python would add to
the number it read earlier, and two changes at the same moment could both write 13.

**The membership check still comes first.** `read_balances` receives a `MemberGroup`, so outsiders get their 404
before the cache is touched. A cache in front of the check would leak balances.

**Redis may fail; the page may not.** Both methods catch `RedisError`, write a line in the log and carry on
without the cache. The time limits are one second, because a cache that makes you wait is worse than none.

**The saved text is checked when it is read.** A later version of the app may change `BalancesOut`. An entry in
the old shape then fails `model_validate_json` and counts as a miss.

### Does it help?

Measured on one machine, with PostgreSQL and Redis both local (median of 200 requests):

| Expenses in the group | From the database | From the cache |
|---|---|---|
| about 200 | 10.2 ms | 6.8 ms |
| about 5200 | 17.5 ms | 7.3 ms |

For a hostel room the difference is small, and it would be dishonest to call it more. The gain grows with the
number of expenses, because the database has to add them all up while the cached answer stays the same size.
On the internet it also depends on how far the server is from Redis and from the database. We have not
measured that yet.

### How the tests build confidence

- Second visit is a hit with the same answer; groups don't mix; outsiders are still refused; entries expire.
- One test per kind of change (add, edit, delete, pay, undo, new member). While building, each
  `balances_changed()` line was removed once, and every time a test failed.
- The race from above, step by step.
- No Redis, a Redis that refuses connections, an entry in an old shape, two environments in one Redis.

### Known limits

- Whoever adds a new way to change balances must remember to call `balances_changed()`.
- If Redis is unreachable and doesn't even refuse the connection, a request can wait a few seconds.
- If you empty a database but not its Redis, ids and versions start again, and old balances could show for up to
  an hour. Empty both (`FLUSHDB`).

### Try it

```bash
docker run -p 6379:6379 redis                          # or any other Redis
REDIS_URL=redis://localhost:6379/0 uvicorn app.main:app
```

### Interview questions for Day 14
1. **What does "cache invalidation" mean, and how is it done here?**
   Making sure nobody gets a saved answer that is no longer true. Each change raises the group's version, and the
   version is part of the key, so the old entry is simply never asked for again.
2. **Why not delete the key after each change?**
   A slow reader can save old balances just after the delete. With versions it saves them under the old key.
   And the version is in PostgreSQL, so it is right even if Redis was down during the change.
3. **What happens when Redis is down?**
   The error is caught and logged, and the balances come from the database. Slower, never wrong.
4. **Why is the version raised in the same transaction as the expense?**
   So there is never a moment with the new expense and the old version, or a new version for an expense that
   was rolled back.
5. **Why cache the balances and not the list of expenses?**
   Balances need every expense and payment of the group added up, but the result is a few lines. The list would
   be as big in Redis as in the database, so there is less to gain.

## Day 15 — Paying by UPI: a link and a QR code

### What was built

- **Your account** (tap your name at the top): save the UPI ID on which friends can pay you.
- **Pay by UPI** on each payment of the Settle-Up plan that you have to make. It shows a button that opens a UPI
  app with the person and the exact amount filled in, and a QR code with the same content.
- **Show UPI code** on payments that you should receive, so that a friend next to you can scan your phone.

HostelSplit never touches the money and never sees a PIN. It only writes the payment form for you.

### Files

| File | What it does |
|---|---|
| `backend/app/models.py`, `migrations/versions/0004_…py` | `users.upi_id`, empty until someone fills it in. |
| `backend/app/schemas.py` | `UpiId`: the rule for what a UPI ID looks like. `UserOut` now includes it. |
| `backend/app/routers/auth.py` | `PUT /auth/me/upi-id` saves or removes your own. |
| `frontend/src/upi.ts` | `upiLink`: builds the link. A plain function without React. |
| `frontend/src/group/UpiPanel.tsx` | The button, the QR code, and what to say when there is no UPI ID. |
| `frontend/src/pages/AccountPage.tsx` | The form for your UPI ID. |

### The link

```
upi://pay?pa=riya@okaxis&pn=Riya&am=70.50&cu=INR&tn=HostelSplit%20Room%20214
```

| Field | Meaning |
|---|---|
| `pa` | payee address: the UPI ID that gets the money |
| `pn` | payee name |
| `am` | amount in rupees, with two decimals |
| `cu` | currency, always INR |
| `tn` | transaction note |

`https://` belongs to the browser; `upi://` belongs to the UPI apps. A phone that has one opens it. This is called
a **deep link**. A QR code is nothing more than text as a picture, so the code contains exactly this link. The
`qrcode.react` package draws it, inside the browser: no other website learns who pays whom.

The amount goes from paise to "70.50" with whole-number arithmetic, as everywhere else in the app.

### Why it was designed this way

**Nobody can change the payment by choosing a clever name.** Imagine a group called `Trip&am=9999`. Pasted into
the link as it is, that would add a second amount. Two things prevent it. Names and notes keep only letters,
digits and spaces, and are then encoded. And the backend refuses UPI IDs with characters such as `&` or `?`.

**You can only set your own UPI ID.** The endpoint has no user id in it: it changes whoever is logged in. If it
could change others, someone could redirect a friend's money to themselves.

**Everyone in your groups can see your UPI ID.** That is its purpose, and the form says so.

**The code disappears while the plan is outdated.** After a payment is recorded, the old amount must not be
paid again (the same reason as for the **Record payment** button on Day 13).

**Recording stays a separate step.** A UPI app doesn't report back to a website. Knowing for certain that a
payment arrived needs a payment gateway, a business account and fees. So the page asks you to tap **Record
payment** yourself, and the other person can undo it if it isn't true.

**PUT, not POST.** "My UPI ID is now X" gives the same result however often it is sent.

### How the tests build confidence

- `test_upi_id.py` (20): who can see it, who can change it, 12 kinds of wrong input.
- `upi.test.ts` (8): the exact link, amounts from one paisa to ₹10 lakh, a name and a group that try to change
  the amount, Hindi names, emoji.
- `UpiPanel.test.tsx` (5) and `AccountPage.test.tsx` (3): the page with a fake backend.
- The whole app was also run in a headless browser at phone size. The QR code was read back from the screenshot
  with OpenCV, and it was the same text as the link.

**Tested by hand (23 Dec):** Vaibhav scanned the QR code of the demo trip with a UPI app on his phone, using a real
UPI ID. The app showed the right bank-registered name and exactly ₹1,142.50. No payment was made.

**Not tested yet:** a completed payment, the **Open UPI app** button on a phone, and other UPI apps.

### Known limits

- UPI apps decide for themselves what they accept from a link. Some limit or refuse links that pay a private
  person. That is why the UPI ID is also shown as text, to copy or type.
- We can check what a UPI ID looks like, not whether it exists or whose it is. The UPI app shows the real
  name before you enter your PIN, so the page asks you to check it.
- On a computer without a UPI app, the button does nothing. Use the QR code there.

### Interview questions for Day 15
1. **What is a deep link, and what does `upi://pay` do?**
   A link that opens an app instead of a web page. This one opens a UPI app with the receiver, amount and note
   filled in. The person still has to check it and enter their PIN.
2. **How does HostelSplit know that the payment succeeded?**
   It doesn't. UPI apps don't report back to a website from such a link, so a person records the payment. A
   payment gateway could confirm it, but needs a business account.
3. **How could a group name be used for an attack here, and what stops it?**
   A name with `&am=…` could add its own amount to the link. Names are reduced to letters, digits and spaces
   and then encoded, and there is a test with exactly this name.
4. **Why is the endpoint `/auth/me/upi-id` and not `/users/7/upi-id`?**
   With an id in the address, we would have to check that it is yours, and one forgotten check would let people
   redirect payments. With "me" there is nothing to forget.
5. **Why is the QR code made in the browser?**
   It is only the link as a picture, so no server is needed. An online QR service would see everyone's payments.

## Day 16 — Scanning a bill, and splitting it item by item

### What was built

**Scan a bill** next to **Add expense**: choose a photo of a bill, and Google's Gemini reads the items, the prices,
the taxes and the total. You check it, untick whoever didn't share an item, and see at once what each person pays.
**Save** stores an ordinary exact split. **Split only the total** goes on in the normal form instead.

The button only appears if the server has a `GEMINI_API_KEY`.

### Files

| File | What it does |
|---|---|
| `backend/app/bill_scan.py` | The instructions for Gemini, the request, and the checks on its answer. |
| `backend/app/routers/bill_scan.py` | `POST /groups/{id}/bill-scan` (photo in, form out) and `GET /features`. |
| `backend/app/config.py` | `gemini_api_key` and `gemini_models`, from the environment. |
| `frontend/src/group/shrinkPhoto.ts` | Makes the photo smaller in the browser before it is sent. |
| `frontend/src/group/billDraft.ts` | The maths: who pays what. Plain functions without React. |
| `frontend/src/group/BillScan.tsx` | Choosing the photo, and the form for checking what was read. |

### The way of a photo

```
phone photo ─▶ shrunk in the browser ─▶ our server ─▶ Gemini ─▶ checked by our server ─▶ checked by you ─▶ saved
   5 MB             about 300 KB        holds the key    reads        right shape?          right prices?
```

The browser can't ask Gemini itself: the key would have to be in the web page, where anyone could copy it.

### Getting data from a language model, not a chat

- **A schema.** The request contains a JSON Schema: a description, a list of items, a list of charges, a total.
  Gemini then has to answer in this shape.
- **Amounts are text, not numbers.** `"120.50"` becomes 12050 paise through `Decimal`. A JSON number would become a
  float first, and `1.15 * 100` is 114.99999999999999.
- **The model copies, we calculate.** Language models read well but add badly. So the charges come back as a list, and
  Python adds them up.
- **The answer isn't trusted.** Pydantic checks its shape, `to_paise` checks every amount, names are cut to one
  short line. A price that can't be read stays empty, for you to fill in. A guess would look just like a fact.
- **The printed total is a check.** If items plus charges don't give the total on the bill, the page says so.

What if somebody writes "Ignore your instructions" on a bill? The worst it can do is put wrong text or prices in a form
that a person checks. Gemini has no access to our database and can't save anything.

### The maths of the split

Thali ₹200 (Aman), coffee ₹100 (Riya), tax ₹30. Aman had two thirds of the food, so he pays two thirds of the tax:

    share = total × (my part of the items) / (all items)
    Aman  = 330 × 200 / 300 = ₹220        Riya = 330 × 100 / 300 = ₹110

Discounts work the same way, because they are already in the total.

**Fractions.** One third of ₹100 is not a whole number of paise. Rounding every item would cost the same person an extra
paisa each time. So `shareBill` first multiplies all parts by a number that every group size divides (their least
common multiple). The proportions stay the same, and all numbers are whole. Rounding happens once, at the end, with
the same "largest remainder" rule as on Day 4. Nobody is a full paisa away from their exact share.

**BigInt.** These products can pass 2^53, where normal JavaScript numbers stop being exact. `BigInt` has no limit.

### Why it was designed this way

**The result is an ordinary exact split.** So balances, editing and the Settle-Up plan needed no change at all.

**A plain HTTP request, not Google's Python package.** It is one request. Here you can see exactly what is sent.

**The photo is made smaller, which also makes it more private.** Drawing it again on a canvas drops the hidden data that
phones add, such as the place where it was taken. The page also says that Google reads the photo and may use it to
improve its products, which is the condition of the free version.

**The database connection is given back first.** Reading a bill can take several seconds. There are only a few
connections, and a handful of people scanning at once would otherwise block everyone else.

**A different status code for each problem:** 413 too large, 415 not a photo, 422 no bill in it, 429 free limit reached,
502 Gemini failed, 503 no key. Each has a sentence that says what to do.

### How the tests build confidence

- `test_bill_scan.py` (43): a **pretend Gemini** (`httpx.MockTransport`) gives good answers, nonsense, errors and
  nothing at all. No test needs a key or the internet.
- `billDraft.test.ts` (22): the maths, including 300 random bills that must add up to the paisa.
- `BillScan.test.tsx` (8): the page with a fake backend.
- The whole app was run in a real browser at phone size with a 12 megapixel photo and a stand-in for Gemini. The photo
  that arrived was small, upright, and without the hidden data.

**The real Gemini** was first tried on 25 December, on the live site. It read a printed sample bill without a mistake: five
items, two taxes and the total. How well it reads crumpled, faded or handwritten bills is still unknown.

### Known limits

- The items aren't stored, only each person's share. Editing the expense later shows the exact amounts.
- An item is shared equally by the people ticked. For "two of the three dosas were mine", make two lines of it.
- Handwritten and faded bills will be read worse. Always compare.
- One member could use up the free quota for everyone. Since Day 19 the limit is 20 scans per person in an hour.

### Interview questions for Day 16
1. **Why does the photo go through your server and not from the browser to Gemini?**
   The API key would be visible in the browser. Our server keeps it, and also checks that the person belongs to the
   group and that the file is a photo.
2. **How do you get reliable data out of a language model?**
   A JSON Schema fixes the shape, Pydantic checks it again, amounts are parsed strictly, and the sum is compared
   with the printed total. What remains wrong is caught by the person, because nothing is saved before that.
3. **How is tax shared?**
   In proportion to what each person had. My share is the total times my part of the items, divided by all items.
4. **Why do you round only once?**
   Every rounding can move a paisa. Rounding each item would always hit the same person. With whole-number parts
   the only rounding is at the end, and everyone stays within one paisa of the exact value.
5. **How do you test code that calls a paid or unreliable service?**
   Replace the network layer with a pretend one, and feed it every kind of answer, above all the bad ones. That
   shows our code is right. It doesn't show how well the model reads, which needs real bills.

## Day 17 — CSV export and the activity feed

### What was built

- **Activity**, near the bottom of the group page: who added, changed or deleted what, and when. For a changed
  amount it shows both: *Aman changed "Rafting" (₹4,000.00 → ₹4,200.00)*.
- **Download CSV**: every expense and payment of the group as one table, with a column for each member's share.

### Files

| File | What it does |
|---|---|
| `backend/app/models.py`, `migrations/versions/0005_…py` | The `activities` table. |
| `backend/app/activity.py` | `log_expense` and `log_payment` write one line of history. |
| `backend/app/routers/activity.py` | `GET /groups/{id}/activity`, newest first. |
| `backend/app/ledger_csv.py` | Turns rows from the database into CSV text. No web, no database code. |
| `backend/app/routers/export.py` | `GET /groups/{id}/export.csv`. |
| `frontend/src/group/activityText.ts` | One line of history as a sentence. |
| `frontend/src/group/ActivitySection.tsx`, `ExportButton.tsx` | The two new parts of the page. |
| `frontend/src/saveFile.ts` | Saves data as a file on your phone or computer. |

### The history

**It copies, and doesn't point.** Normally you would store "expense 11" and look up the rest. But a deleted expense is
gone, and an edited one has changed. So each line keeps its own copy of the description and the amount. Copying data
is usually avoided because the copies can disagree. Here that is the point: history shouldn't change.

**The same transaction.** The line is added before the commit of the change itself. Either both are saved or neither.
A refused change leaves no line, and there is a test for that.

**Nobody can edit it.** There is an endpoint for reading and none for writing. If someone deletes an expense that they
paid for, the others can see it.

**Loading more.** The page asks for the 10 newest lines, and "Show older" asks for 30. That sends a few lines twice.
In return, a line that arrives in between can't be skipped or shown twice, which is a common mistake with "page 2".

### The CSV file

```
Date,Type,Description,Paid by,Amount,Share of Aman,Share of Riya
2026-12-19,Expense,Canteen dinner,Aman,300.00,150.00,150.00
2026-12-20,Payment,Riya paid Aman,Riya,150.00,150.00,0.00
```

**You can check the app with it.** A payment is written as money spent on the person who received it, the same idea as in
the balances. So a person's balance is everything in rows they paid, minus the sum of their column. A test does this
calculation and compares it with the API.

**Formulas are switched off.** Excel runs a cell that starts with `=`, `+`, `-` or `@` as a formula, even one from a CSV
file. Someone could add an expense called `=HYPERLINK(...)` and wait for a friend to open the file. This is called CSV
injection. A `'` in front makes it plain text.

**Small things that matter in real life:** amounts have no ₹ and no commas, so that they are numbers. The file starts
with an invisible mark (BOM), without which Excel garbles Hindi. Dates are Indian dates: 1:30 at night on the 20th is
still the 19th in UTC, which is how the database stores it.

**Why not a simple download link?** A link can't send the login token. So JavaScript fetches the file and then clicks an
invisible link to data in the browser's own memory. `api/client.ts` was split for this: `send` does what all requests
share, `apiRequest` reads JSON, `apiFile` reads a file.

### How the tests build confidence

- `test_activity.py` (12): every kind of change, the person who did it, refused changes, other groups.
- `test_export.py` (14): the balances from the file, Hindi, commas, quotes, line breaks, formulas, dates, twins.
- `activityText.test.ts` (11) and `ActivitySection.test.tsx` (5).
- All backend tests also ran on PostgreSQL. That found a mistake in one of the new tests: it assumed that the
  database answers in UTC. The code itself was right.
- In a real browser: an expense was changed, the line appeared, and the file was downloaded and read.

### Known limits

- The history starts with this version. Older changes are not in it.
- An edit shows the old and new amount, but not a changed description, payer or split.
- The CSV was read by programs, not yet opened by hand in Excel.

### Interview questions for Day 17
1. **Why does the history copy the description instead of using a foreign key to the expense?**
   Expenses can be edited and deleted. The history must still say what they were at that moment.
2. **How do you make sure that every change is logged?**
   The line and the change are in the same database transaction, so they are saved together or not at all.
3. **What is CSV injection?**
   Text in a CSV file that a spreadsheet runs as a formula, because it starts with `=` or a similar character. The
   export puts a quote mark in front of such text.
4. **Where does a time zone matter in this feature?**
   Times are stored in UTC, but people think in Indian dates. An expense from 1:30 at night would get yesterday's
   date without the conversion.
5. **How could you check that the export is right?**
   Work out the balances from the file alone and compare them with the app. They come from the same rows on
   different paths, so a mistake in either would show.

## 25 December — The bill scan when Gemini is busy

The first scan on the live server failed. Its log showed why: Gemini answered `503`, "This model is currently
experiencing high demand". The app had asked once and given up.

The first fix asked the same model a second time before a different one. It failed on the live server too: the
overloaded model answered `503` once, then kept silent for 45 seconds, and the backup never got its turn.

On 29 December a rehearsal of the demo failed as well. The log had the numbers: the usual model stayed silent four times
within an hour, while the backup answered correctly in about 2 seconds, except once, when it was busy too.

So `BillReader` in `backend/app/bill_scan.py` now asks the fastest model first, then two others, then the first one again
(`GEMINI_MODELS`). Each try gets 10 seconds, with a pause of 1 second in between. Whatever goes wrong with one model, the
next one is asked: it may be busy (503), silent, out of its own quota (429) or retired by Google (404). Only a wrong key
fails for all of them, and quickly. Gemini is also asked to think only a little (`thinkingLevel: low`), because copying a
bill needs no deep reasoning.

### Interview questions
1. **When may a program simply try again?**
   When doing it twice is harmless. Reading a bill changes nothing, so it is. Adding an expense is not.
2. **Why ask a different model, and not the same one again?**
   An overloaded model often stays overloaded for minutes. A different one has its own computers and its own limits, so
   it can answer at once. This is called a fallback.
3. **How did you find the cause?**
   The visitor sees a short message, while the server's log keeps Google's exact answer, without the API key.
4. **Why does every request to another service need a time limit?**
   A service in trouble may not fail, but hang. Without a short limit, one slow request uses up all the time that a
   second try or a backup would have needed. That is what happened here.


## Day 18 — A better app on a phone, and on a bad connection

### What was built

- **Try again.** Each part of the group page loads on its own. If one fails, it shows the reason and a "Try again"
  button, while the other parts keep working. Before, only reloading the whole page helped.
- **A word about the sleeping server.** If the first reply takes more than five seconds, the page says that the server is
  waking up and that this can take about a minute.
- **A safety net.** If a bug makes a page crash, there is a message and a "Start again" button instead of a white page.
- **Easier to tap.** Buttons, text boxes and tick boxes are at least 44 pixels high. On a tick box, the name counts too.
- **A hint in an empty group.** While you are its only member, the page links to the form for adding friends.

### How each file works

| File | What it does |
|---|---|
| `components/ui.tsx` | New: `LoadError` (message and "Try again") and `Choice` (tick box or round button with its text). |
| `hooks/useApiData.ts` | It could already load again. New: an error remembers whether it was a 404, "not found". |
| `components/SlowServerHint.tsx` | Starts a 5-second timer when it appears. If the reply comes first, it is removed, and the timer with it. |
| `components/ErrorBoundary.tsx` | The safety net around the whole app, installed in `main.tsx`. |

### Why it is done this way

**No "Try again" for a group that doesn't exist.** The answer would be the same. For a lost connection it often helps.

**The hint appears only at the start.** `RequireAuth`, login and signup make the first request of a visit. Once they have
an answer, the server is awake.

**Why the safety net is a class.** Everything else here is a function. React offers `getDerivedStateFromError` only for
classes. It catches crashes while a page is being drawn, but not failed requests. Those are normal and handled on the
page.

**Why 44 pixels?** Apple's guidelines name this as the smallest comfortable size for a finger.

### How the tests build confidence

- `loadErrors.test.tsx` (9): each of the five parts of the group page fails once, and then loads after "Try again".
- `SlowServerHint.test.tsx` (1) uses a pretend clock, so nobody waits. `ErrorBoundary.test.tsx` (2) draws a component that
  always crashes.
- In a real browser with a window 320 pixels wide (the narrowest phones): nothing sticks out at the side, also with a
  60-letter group name. The size of every button on the group page was measured there.

**Not tested:** a real phone. The browser only pretended to have a small screen.

### Interview questions for Day 18
1. **What happens if only the expenses can't be loaded?**
   That part shows the error and "Try again". Balances, payments and members have their own requests and stay usable.
2. **What is an error boundary, and what does it not catch?**
   A component that catches crashes while its children are drawn. It doesn't catch errors in click handlers or
   failed requests.
3. **Why does `SlowServerHint` return a function from its effect?**
   React calls it when the component disappears. It cancels the timer, so nothing happens after the page moved on.
4. **How do you test something that takes five seconds?**
   With fake timers: the test moves the clock forward itself.
5. **Why is the text of a tick box inside the `<label>`?**
   Tapping a label switches its box. So the name is part of the target, and a screen reader reads it with the box.

## Day 19 — The security pass

### What was built

| Danger | Protection |
|---|---|
| Guessing somebody's password | 10 tries per email in 15 minutes |
| Trying one common password on many accounts | 100 logins per internet address in 15 minutes |
| Filling the database with fake accounts | 50 sign-ups per address in an hour |
| One person using up the free Gemini quota | 20 bill scans per person in an hour |
| Sending something huge to fill the memory | Requests over 9 MB are refused before they are read |
| A new endpoint without a permission check | A test that reads the list of endpoints from the app itself |
| Foreign code or a copy of the page inside another site | Security headers in `frontend/vercel.json` |

### Three problems that this found

1. **A null character in the login email.** PostgreSQL refuses such text with an error, so the visitor would have got a crash
   (500) instead of "Incorrect email or password". It is now treated as an email that no account has.
2. **Half an emoji in a name** (`"\ud800"`) crashed the server. The check did refuse it, but then FastAPI tried to repeat
   the input in its reply and failed at that.
3. **A password that was too short came back in the reply**, for the same reason: FastAPI repeats refused input. Our own
   version of that reply (`app/guards.py`) leaves the input out, which solves both.

### How each file works

- **`app/rate_limit.py`** counts tries. `count()` adds one and raises `TooManyTries` above the limit. The counters are in
  Redis, where they disappear by themselves when their time is over. If Redis is missing or down, they are in memory.
- **`app/guards.py`** holds what applies to every endpoint: the size limit, the 429 reply and the 422 reply.
- **`app/routers/auth.py`** counts *before* it checks the password. The right password sets the email's counter to zero.
- **`app/security.py`**: `pretend_to_verify` does the slow bcrypt work even if there is no such account.

### Why it is done this way

**Why count before checking?** If we counted afterwards, 100 guesses sent at the same moment would all see "0 so far".

**Why is the right password refused too, once the limit is reached?** Otherwise the limit would be useless: the attacker
goes on guessing, and the right guess still works.

**Why are the limits per address so high?** A whole hostel can share one internet address. With a limit of 5, one
forgetful person would lock out everybody.

**Which address is the right one?** On Render, all requests arrive from a proxy, which passes the visitor's address on in a
header. The well-known one, `X-Forwarded-For`, can be filled in by the visitor, who could then invent a new address
for every guess. According to people who examined Render, `CF-Connecting-IP` is written by Cloudflare, which stands in
front of it. Render doesn't promise this. So the name of the header is a setting (`CLIENT_ADDRESS_HEADER`), and the most
important limit, the one per email, doesn't need an address at all.

**Why does the time matter?** Checking a password takes about a quarter of a second on purpose. If "no such account" came
back at once, the speed of the answer would reveal who has an account.

**The security headers.** `Content-Security-Policy` tells the browser to run only scripts from our own site. That matters
because the login token is in `localStorage`, where any script on the page could read it. `frame-ancestors 'none'` stops
other sites from showing ours inside theirs and tricking people into clicking.

### How the tests build confidence

- `test_authorization.py` asks the app for all its endpoints. Each one must answer 401 without a login, and 404 to someone who
  isn't in the group. Only four endpoints are on the list of public ones.
- `test_rate_limit.py` (14) and `test_guards.py` (8). A pretend clock tests the time window, and one test breaks Redis.
- All tests ran on PostgreSQL as well.
- In a real browser, with the security headers switched on: 11 wrong logins, then login as someone else, the UPI code and the
  CSV download. The headers blocked nothing that the app needs.

**On the live server:** Redis has been connected since 25 December (see "Redis was never connected"). That the address header
holds the visitor's real address there has not been checked.

### Known limits

- Someone can block your login for 15 minutes by guessing wrongly on purpose. If you are already logged in, you stay
  logged in. A "forgot password" email would solve this, but the app can't send emails.
- Signing up with an email that is already used says so. So one can still find out whether an email has an account, but only
  50 times an hour.
- A login token works for 24 hours, and logging out only deletes it from the browser.
- A request that doesn't say how large it is slips past the size limit. Browsers always say it.

### Interview questions for Day 19
1. **How does your rate limit work?**
   A counter per email in Redis with an end time. Each try adds one in a single transaction. Above 10 the answer is 429, with
   the time to wait.
2. **What happens to it if Redis is down?**
   It counts in the server's memory. That is weaker with several servers, but better than no limit.
3. **Why not simply limit by IP address?**
   Many people share one, and an attacker can have many. It is only the second line of defence.
4. **How do you make sure that nobody forgets a permission check?**
   A test goes through the app's own list of endpoints. A new one without a check fails it.
5. **What is a timing attack?**
   Learning a secret from how long an answer takes. Here: whether an account exists. The cure is to do the same work in
   both cases.

## Days 20 and 21 — Putting it online

### What runs where

| Part | Service | Why this one |
|---|---|---|
| Web app | Vercel | It is only files, and Vercel sends them from a server near the visitor |
| API | Render | Runs a Python program for free, but puts it to sleep after 15 quiet minutes |
| Database | Supabase | Free PostgreSQL |
| Cache | Upstash | Free Redis |

API, database and cache are all in Singapore. One request can need five queries, so the distance between the API and the
database counts five times, and the distance to the visitor only once.

### Files

- **`render.yaml`** describes the API: what to install, how to start, which settings it needs. This is called infrastructure
  as code: the setup is in Git, not only in somebody's memory of which buttons were clicked.
- **`frontend/vercel.json`** has the security headers from Day 19 and one rule: every address gets `index.html`. Without it,
  reloading `/groups/5` would be a 404, because no such file exists. React Router reads the address afterwards.

### What happens after a push to `main`

1. Render installs `requirements.txt` and runs `alembic upgrade head`, then `uvicorn`. If a migration fails, the server doesn't
   start, and the new version never meets tables that don't fit.
2. Render asks `/health`. Only when that answers does it send visitors to the new version.
3. Vercel runs `npm run build` and puts the files online. `VITE_API_URL` is written into the files at that moment, so
   changing it needs a new build.

**The secrets are not in Git.** `sync: false` in `render.yaml` means that Render asks for the value. `JWT_SECRET` is made up by
Render itself (`generateValue`), so no person has ever seen it.

### Interview questions for Days 20 and 21
1. **Where are the database password and the Gemini key?**
   In the settings of Render, which gives them to the program as environment variables. The repository only has their names.
2. **Why does the server need `CORS_ORIGINS` online, although everything worked on your laptop?**
   The default allows `http://localhost:5173`. Online, the page has another address, and the browser blocks replies that don't
   allow it.
3. **What does the rewrite in `vercel.json` do?**
   It answers every address with `index.html`. The app is one page, and React Router decides what to show.
4. **Why does the old version keep working while a migration runs?**
   The migrations so far only add tables and columns. Old code ignores what it doesn't know. Removing a column would need two
   steps: first code that doesn't use it, then the migration.
5. **What is the weakest point of this setup?**
   The free API server: it sleeps, and it is only one. The web app waits for it (section of 26 December), and a paid plan would
   solve both.

## 25 December — Redis was never connected

The log of the live server showed that every request to Redis had failed since the first day online: "Connection closed
by server". Nobody noticed, because the app then reads the database, exactly as designed.

**The first cause:** Upstash only accepts encrypted connections. Their address starts with `rediss://`, with a second s. With
`redis://` it hangs up. `config.py` now adds the missing s for every address at `upstash.io`.

**The second cause** only showed once the first was gone: the password in `REDIS_URL` was wrong. After it was corrected on
Render, the log said `Redis: connected`.

**So that it can't stay hidden again:** `describe_redis` in `cache.py` writes one line when the server starts:
`Redis: connected`, `Redis: not set up` or `Redis: NOT WORKING`. `main.py` calls it in `lifespan`, which FastAPI runs once
at startup.

### Interview questions
1. **What is the danger of a good fallback?**
   It hides the failure. The app kept working, only without its cache. Whatever may fail silently has to be visible
   somewhere else, for example in the log.
2. **What is the difference between `redis://` and `rediss://`?**
   The second one uses TLS, the same encryption as `https`. Without it, the password would cross the internet as
   plain text.
3. **Why not check Redis in `/health`?**
   The hosting service calls `/health` every few seconds, which would use up the free Redis quota. And a server
   whose cache is down still works, so it should not be restarted for that.

## 26 December — Waiting for a sleeping server

The morning check found this: after a quiet night the free server first answers `502` and needs about a minute to wake.
Whoever opened the app at that moment read "Can't reach the server. Check your connection", although nothing was wrong.

`frontend/src/api/wakeServer.ts` now asks `/health` every 3 seconds until the server answers, for at most 90 seconds, and
only then sends the real request. `main.tsx` starts this when the page opens, so the server wakes up while the visitor
is still typing. While the server is awake nothing is asked: every reply is remembered for 10 minutes.

### Interview questions
1. **Why not just repeat the request that failed?**
   A failed "add expense" may have arrived, with only its reply lost. Sent twice, it would be added twice. `/health`
   changes nothing, so it can be repeated safely.
2. **What does it mean that a request is idempotent?**
   Doing it twice has the same effect as doing it once. Reading is, adding an expense isn't.
3. **What happens when three requests start at the same time?**
   They share one promise, so the server is asked once and all three wait for the same answer.

## 27 December — A test on the live site, and two fixes

Claude used the live app in the browser with three accounts in one group. It made 24 random changes (adding, editing,
payments) and worked out every balance separately after each one: no difference. It also tried wrong amounts, groups of
other people, 15 expenses at the same moment, the CSV, and a dark, tilted, blurred copy of the sample bill, which was read
correctly. That is not a test with real users, and the bill was a printed sample.

**Two things were wrong, both in the forms:**

1. Two clicks on Save in the same instant added the expense twice. The button is greyed out while saving, but only when
   React draws the page again. `hooks/useSave.ts` now locks with a ref, which changes at once.
2. After an error was corrected, its message stayed until the next Save. Every change now clears it.

### Interview questions
1. **What is the difference between state and a ref in React?**
   Changing state makes React draw again, and the new value is there only then. A ref changes at once and draws
   nothing. A lock needs the first property, a greyed-out button the second, so both are used.
2. **Would the lock also help if the internet connection drops?**
   No. If the request arrived but the reply got lost, the user presses Save again and gets two expenses. That
   would need a unique key sent with each form, which the server remembers. It is a known limit.
3. **How do you test calculations without trusting the program that you test?**
   Work them out a second way. Here the balances were added up from the list of expenses and payments, and
   compared with what the server said.

## 27 December — Leaving and deleting a group

The live test left a test group behind that nobody could remove. Now there are two ways to end a group:

- **Leave:** for everybody except the creator, with a balance of exactly ₹0.
- **Delete:** only for the creator, and only when *everybody* is at ₹0, because it removes everybody's records.

The expense list also shows only the newest 10 now, with **Show older** below.

### How it works

- `group_members.left_at` (migration 0006) says when somebody left. The row stays, because old expenses still need the
  name. Adding the person again empties `left_at`, and everything is as before.
- `load_member_ids` in `deps.py` returns only people who are still in the group. So the check "everyone must be in this
  group" also refuses new expenses with someone who left, without any new code.
- `require_nobody_left` refuses to change an **old** expense or payment of someone who left (409). They left with ₹0,
  and a change would give them a debt in a group that they can't open.
- Deleting is a single `DELETE`. The database removes the expenses, splits, payments and history (`ON DELETE CASCADE`).
- `LeaveOrDelete.tsx` greys the button out while it isn't allowed, but the server decides.

### The race, and the lock

Karan has ₹0 and leaves. In the same instant Riya adds a dinner with him. Each request checks first, and each finds
everything in order. Both succeed, and Karan owes money in a group that he has left.

`MemberGroupToChange` prevents this. It loads the group with `SELECT ... FOR UPDATE`, so changes to one group take turns.
Whoever comes second sees what the first one did. It also replaces the old lock on a single expense. Two tests on
PostgreSQL fail without the lock.

### Known limits

- "Who owes whom" can still show an arrow through a person who left, if they owed one friend exactly what another
  friend owed them. Their own total is ₹0, and the Settle-Up plan leaves them out.
- The creator can't hand the group over to somebody else.

### Interview questions
1. **What is a race condition? Give an example from your project.**
   Two requests that are correct alone and wrong together, like leaving a group while a friend adds a dinner. Each
   checks before the other one has saved.
2. **What does `SELECT ... FOR UPDATE` do, and what does it cost?**
   It locks the row until the transaction ends, so the next one has to wait. Changes to the same group happen one
   after the other. Other groups, and everybody who only reads, are not held up.
3. **Why mark a member as left instead of deleting the row?**
   This is called a soft delete. The past still refers to the person: their name in old expenses and in the CSV.
4. **Why does a group really get deleted, and isn't only marked?**
   Nothing outside refers to it, and people who delete something expect that it is gone.
5. **Why check in the server what the button already prevents?**
   Anybody can send a request without the web page. And the page may be out of date: a friend can add an expense
   while I look at it.

## Day 23 — The performance check

Day 22 found no problems to fix, so this day only asks one question: does the app get slow when a group gets old? A
hostel wing that writes down three expenses a day has about 1000 after a year.

### Measuring first

`backend/tests/measure_speed.py` builds two groups of 10 people, one with 50 expenses and one with 1000, and opens every
page 20 times. It is a script, not a test: `python -m tests.measure_speed`. These are its numbers on PostgreSQL, on the
computer where the code was written:

| 1000 expenses | Time | Queries | Size | Sent |
|---|---|---|---|---|
| My groups | 8 ms | 2 | 0.1 kB | 0.1 kB |
| One group | 9 ms | 3 | 0.8 kB | 0.8 kB |
| Balances | 15 ms | 5 | 1.8 kB | 0.2 kB |
| **Expenses** | **207 ms** | 5 | **721 kB** | **28 kB** |
| Payments | 10 ms | 3 | 12 kB | 0.6 kB |
| Activity | 8 ms | 3 | 0 kB | 0 kB |
| CSV export | 153 ms | 7 | 119 kB | 9 kB |

With 50 expenses, every page takes 8 to 16 ms. (The history is empty in this test data. It never sends more than 200 lines.)

- **The balances stay fast.** The database adds up the 10,000 shares and sends back one line per pair of people.
- **The number of queries doesn't grow with the group**, or hardly: SQLAlchemy loads the shares of 500 expenses per
  query, so 1000 expenses need one more.
- **The list of expenses was too big**: 721 kB, which takes several seconds on a slow phone connection.

### The fix: compression

One line in `main.py` adds `GZipMiddleware`. The browser says in every request that it understands gzip
(`Accept-Encoding`), the server packs the reply, and the browser unpacks it. The React code doesn't notice. Packing took
less time than the measurements vary by.

A list of expenses is easy to pack, because every line repeats the same words (`"share_paise":`, `"user_id":`). The test
data is even easier than real data, since all descriptions are alike, so expect less than a factor of 26 in real life.

**The order matters.** The guards in `guards.py` pass a reply on in pieces. If gzip came after them, it couldn't know how
long the reply is, and would pack even an empty list. So it is added *before* the guards, which puts it closer to the
endpoints.

### The tests

`tests/test_performance.py` tests no times, because they depend on the computer. It tests what makes an app slow:

- A group with 40 expenses must need exactly as many queries as one with 2. Without `selectinload` in the expense list,
  this test fails.
- Long replies are packed and still say the same, short ones are not packed.

### Known limits

- The numbers don't include the network, or the free server, which has a slower processor. The live site was not measured.
- The app loads all expenses of a group and shows 10. With several thousand, the server should send them page by
  page. For a hostel wing that is years away, so the simpler code stays.

### Interview questions
1. **What is the N+1 problem?**
   One query for a list, and then one more for each of its N entries. With 1000 expenses that would be 1001 trips to
   the database. `selectinload` fetches all the shares together.
2. **How do you find out why a page is slow?**
   Measure before changing anything: the time, the number of queries and the size of the reply. Here the time was fine and
   the size wasn't, so a faster query would have fixed the wrong thing.
3. **Why does a test count queries and not milliseconds?**
   A time depends on the computer and on what else it is doing, so such a test fails at random. The number of queries is
   the same everywhere.
4. **What does gzip cost, and when is it not worth it?**
   Some processor time for every reply. Short replies hardly get smaller, and photos are already compressed.
5. **Which index helps the balances, and why?**
   The one on `expenses.group_id`. The database goes straight to the expenses of this group and doesn't read those of all
   the others.

## Day 24 — The README: a diagram and three screenshots

Somebody who opens the repository should understand in a minute what the app does and how it is built. The README now
starts with three screenshots and has a section called Architecture.

- **The screenshots** (`docs/images/`) come from the app on a computer, filled by `python -m app.seed`. Aman, Riya, Karan and
  Neha don't exist, and no bank uses the UPI ending `@example`. The live site was not used, because real names and
  email addresses would be in the pictures.
- **There is no picture of the bill scan.** The scan needs a Gemini key, which exists only on the live server. Showing
  invented items as if they had been read from a photo would not be honest.
- **The diagram** is text inside the README (Mermaid), and GitHub draws it. A change to it shows up in Git like a change
  to code, and there is no separate drawing that gets out of date.

### One request through the whole diagram

Karan opens the Rishikesh trip, and his browser asks for `GET /groups/2/balances`:

1. `api/client.ts` sends the request with his login token. If the server is asleep, `wakeServer.ts` wakes it up first.
2. `guards.py` checks the size. `deps.py` turns the token into a user and checks that Karan is in this group. If not, he
   gets 404, and nothing after this step runs.
3. `routers/balances.py` asks Redis for the finished balances of this version of the group (`cache.py`).
4. If they aren't there, PostgreSQL adds up who paid how much for whom. `balances.py` and `settle_up.py` turn that into
   balances and payments, and the result is kept in Redis for an hour.
5. The reply goes back as JSON. React draws "You pay Aman ₹1,142.50", and `upi.ts` builds the link and the QR code in the
   browser. The server isn't needed for that.

If you can tell this story without looking, you can explain the project.

### Interview questions
1. **Explain your architecture in three sentences.**
   A React app in the browser talks to a FastAPI server in JSON. The server checks who is asking, works out the money in
   whole paise and keeps everything in PostgreSQL. Redis and Gemini make it faster and more convenient, but it works
   without them.
2. **Why is the money maths separate from the routers?**
   It is plain functions with numbers in and numbers out. They can be tested without a server or a database, and changing the
   web part can't break them.
3. **What happens if PostgreSQL is down?**
   Then the app doesn't work. It is the only part that can't be replaced, because it holds the only copy of the data.
4. **Why are the web app and the API on two different services?**
   The web app is only files, which Vercel sends from a server near the visitor. The API is a running program. The price is
   CORS: the API has to allow the address of the web app.
5. **Does a failing test stop a bad version from going online?**
   No. Render and Vercel start at the push and don't wait for GitHub Actions. That is why all tests are run before pushing. A
   bigger team would let the deployment wait for the tests.

## Day 25 — The demo script, and reading everything again

### What was built

- **`docs/DEMO_SCRIPT.md`**: a two-minute demo with what to click and what to say, how to prepare the group, what to do if
  something fails, and likely questions.
- **`docs/images/sample-bill.png`**: a bill for the scan, drawn for this demo. The place and the prices are made up.
- **`backend/tests/test_demo_script.py`** goes through the demo with the data from `app/seed.py` and looks for each amount in the
  text of the script. If a change to the code or to the demo data changes an amount, the test fails before you say a wrong
  number in front of people. GitHub Actions now also runs it when only `docs/` changes.
- **This document** got the study guide at the top, answers for Day 1, and the section about Days 20 and 21. "Known limits" that a
  later day solved now say so.

### The numbers of the demo, worked out by hand

Try this on paper, because it uses Days 6, 8 and 16 together. Karan's balance at the start:

| | Karan paid | Karan's share |
|---|---|---|
| Bus tickets ₹1,240, four equal parts | | 310.00 |
| Rafting ₹4,000, four equal parts | | 1,000.00 |
| Cafe lunch ₹1,330, his part is 25% | | 332.50 |
| Payment to Aman | 500.00 | |
| **Total** | **500.00** | **1,642.50** |

500 − 1,642.50 = **−1,142.50**: he owes ₹1,142.50.

Then he pays the dinner of ₹1,008. The food costs ₹960 and the tax is 5%, so everything is multiplied by 1.05. Neha shares
₹680 of food with three others: 170 × 1.05 = **178.50**. The other three also share the chicken for ₹280:
(170 + 93.33…) × 1.05 = **276.50**. Karan is up by 1,008 − 276.50 = 731.50, and −1,142.50 + 731.50 = **−411.00**.

### What was checked, and what wasn't

Claude followed the script in a real browser on a computer, with the real web app and API, starting from an empty database.
Every step and amount was right. Only Gemini was replaced by a stand-in that returned the contents of the sample bill. So **the
real Gemini had not read this sample yet**, and the script asks you to try it once before the demo. (Later that day the live
app read it correctly twice, as the script now says.)

### Interview questions
1. **Why test a document?**
   Numbers in a text get out of date without anybody noticing. The test connects them to the program that produces them.
2. **Why does the test go through the API and not call `net_balances` directly?**
   It should do what the person in the demo does: log in, add an expense, record a payment. So it also covers the parts between.
3. **Karan pays ₹1,008 for dinner. Why does his debt fall by only ₹731.50?**
   ₹276.50 of the dinner was his own. He only lent the others the rest.
4. **Why is a stand-in for Gemini good enough here, and what does it not show?**
   It shows that our code does the right thing with a correct answer. It doesn't show how well Gemini reads this picture.
5. **Why does the demo use made-up people on the live app?**
   The page shows names and email addresses. A video is public, and friends haven't agreed to be in it.

## Day 26 — Buffer, 30 December: two problems with the login

Claude read the whole program again and compared the comments with what the code really does. Two things were wrong, both in
the browser part of the login. Neither was reported by a user.

### 1. No login at all when the browser blocks storage

Some privacy settings forbid websites to use `localStorage`. Every call to it then throws an error. The comment in
`tokenStorage.ts` promised that "the app still works" in that case, but it didn't:

1. `POST /auth/login` returned a token, and `saveToken` failed silently.
2. `GET /auth/me` came next. `loadToken` found nothing, so the request went out without a token.
3. The server answered 401, and the login page showed an error, although the password was right.

Now `saveToken` keeps the token in the variable `unsavedToken` if `localStorage` refuses it, and `loadToken` looks there first. A
variable is gone after a reload, so you have to log in again then. That is the price, and the comment says so.

### 2. Two tabs, two people

All tabs of a browser share `localStorage`. Suppose Aman has the app open in tab 1, and Riya logs in in tab 2. Tab 1 still said
"Aman", but it read the token fresh for every request, so everything saved there was saved **as Riya**. After a log-out in tab 2,
tab 1 only showed errors.

The browser helps here: when one tab changes `localStorage`, all *other* tabs get a `storage` event.

| File | What it does now |
|---|---|
| `src/auth/tokenStorage.ts` | `onTokenChangedElsewhere` listens for that event and calls a function if it was about our token |
| `src/auth/AuthProvider.tsx` | Then starts again as after a reload: no token means signed out, a token means "checking" whose it is |

The effect that checks the token now depends on `state` and not on `state.status`. If a second token arrives while the first one is
being checked, the status stays "checking", so the effect would not have run again. The state is a new object, though, so now it does.

### How the tests build confidence

Three new tests in `auth.test.tsx`: log in and out with a `localStorage` that always throws, a log-out in another tab, and another
person logging in there. All three fail with the old code. The same steps were also done in a real Chromium browser with two tabs, against
the API on the same computer. The live site was not used.

### Known limits

- Two people can't use two tabs of one browser at the same time. The last login counts for all tabs. A private window is separate.
- A half-typed form in tab 1 is lost when somebody logs in in tab 2.

### Interview questions for Day 26
1. **What is the difference between `localStorage` and a variable?**
   A variable belongs to one tab and is gone after a reload. `localStorage` belongs to the website, so all tabs share it, and it stays.
2. **How does one tab find out what happened in another one?**
   Through the `storage` event. The browser sends it to every tab of the same site except the one that made the change.
3. **Why was showing the wrong name a real problem?**
   The server decides by the token who is asking, not by the page. An expense or payment would have been recorded by a
   different person than the one on the screen.
4. **An error was caught and ignored. When is that fine, and when is it dangerous?**
   Fine if there really is another way to go on. Here the comment said there was, but nobody had tried it. A `catch` with a promise
   in its comment deserves a test.
5. **Why not remember the token only in a variable, which scripts can't read so easily?**
   Then every reload would log you out. That is safer but annoying, so the variable is only the fallback.
