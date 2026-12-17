# HostelSplit — Design Notes & Code Walkthrough

These notes explain *what* each part does and *why* it was designed that way.
Each day's work adds a section. The "Interview questions" at the end of each section
are the questions you should be able to answer from memory.

---

## Day 1 — Skeleton and data model

### The big picture

```
React app (browser)  ──HTTP/JSON──▶  FastAPI backend  ──SQL──▶  PostgreSQL
                                          │
                                          └──▶ Redis (cache, added later)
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
1. Why integer paise instead of floats or `Decimal`?
2. Why is `group_members` a separate table? What is its primary key, and why?
3. What does `get_db()` with `yield` do, and why is the `finally` important?
4. What is CORS and why does the backend need it?
5. Why do the tests use in-memory SQLite while production uses PostgreSQL? What is a risk of that?
   *(Answer: small dialect differences. That's why constraints are tested, and why CI on Postgres
   comes later.)*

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
- Nothing limits repeated login attempts yet. Rate limiting is planned for Day 19.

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
- You can't leave a group or remove someone yet. That has to wait for balances: a person who still
  owes money shouldn't be able to vanish.
- A `\x00` in the *login* email still gives a `500` on PostgreSQL. It is harmless (nothing is leaked
  or saved) and is on the list for Day 19.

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
- 33.33% three times is 99.99%, so it is refused. One person has to take 33.34%. The form on Day 12
  should show how much is left to assign.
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
