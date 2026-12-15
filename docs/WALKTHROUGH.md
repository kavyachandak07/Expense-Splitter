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
