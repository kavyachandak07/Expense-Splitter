# Week 1 Study & Presentation Guide — Backend Schema, JWT Auth & Group APIs

**Project:** IIT-R Hostel Expense Splitter (*"Split the bill, not the friendship."*)

---

## 1. What We Built (Plain English)

In Week 1 (Parts 1.1 and 1.2), we built the complete backend foundation, relational database schema, JWT authentication, and group management APIs.

Here is the exact data flow from **Client Request → FastAPI → SQLite Database**:

1. **Startup & Schema Creation (`app/main.py` → `app/database.py` → `splitwise.db`):**
   - `app/config.py` loads `DATABASE_URL` (default `sqlite:///./splitwise.db`), `SECRET_KEY`, and `ACCESS_TOKEN_EXPIRE_MINUTES` via `pydantic-settings`.
   - On server startup, FastAPI's `lifespan` calls `Base.metadata.create_all(bind=engine)` to create all 5 tables (`users`, `groups`, `group_members`, `expenses`, `expense_splits`).
2. **Signup, Login & Profile (`app/routers/auth.py` → `app/security.py` → `users`):**
   - `POST /auth/signup` normalizes the email to lowercase, rejects duplicates (`409 Conflict`), hashes the password with a random `bcrypt` salt, stores the `User` (including optional `upi_id`), and returns a signed HS256 JWT.
   - `POST /auth/login` verifies the `bcrypt` hash (`401` on mismatch) and returns `{"access_token": ..., "token_type": "bearer", "user": ...}`.
   - `GET /auth/me` and `PATCH /auth/me` use `Depends(get_current_user)` (via `HTTPBearer`) to read/update `name` or `upi_id` without exposing `password_hash`.
3. **Creating, Listing & Joining Groups (`app/routers/groups.py` → `groups` + `group_members`):**
   - `POST /groups` generates a collision-checked 6-character unambiguous `invite_code`, inserts the `Group`, calls `db.flush()` to get `group.id`, and inserts the creator into `group_members` in one atomic transaction.
   - `GET /groups` lists all groups the user belongs to with `member_count`.
   - `GET /groups/{group_id}` returns group info, `invite_code`, and full member list (`404` if missing, `403` if caller is not a member).
   - `POST /groups/join` (via `invite_code`) and `POST /groups/{group_id}/members` (via registered `email`) add members while blocking duplicates (`409 Conflict`).

---

## 2. File-by-File Map

| File | Exact Job |
| :--- | :--- |
| `.gitignore` | Ignores `.env`, `*.db`, `__pycache__/`, `.venv/`, and `GEMINI.md`. |
| `backend/.env.example` | Template for `DATABASE_URL`, `SECRET_KEY`, and `ACCESS_TOKEN_EXPIRE_MINUTES`. |
| `backend/requirements.txt` | Lists `fastapi`, `uvicorn`, `sqlalchemy`, `pydantic-settings`, `PyJWT`, `bcrypt`, `email-validator`, `pytest`, and `httpx`. |
| `backend/app/config.py` | Loads settings from `.env` with local SQLite defaults. |
| `backend/app/database.py` | Creates the SQLAlchemy 2.0 engine, enforces `PRAGMA foreign_keys=ON` for SQLite, and provides `get_db()`. |
| `backend/app/models.py` | SQLAlchemy 2.0 ORM models (`User`, `Group`, `GroupMember`, `Expense`, `ExpenseSplit`) with integer paise & DB constraints. |
| `backend/app/schemas.py` | Pydantic v2 schemas for request validation/normalization and safe JSON responses. |
| `backend/app/security.py` | Direct `bcrypt` hashing/verification, `PyJWT` token creation/decoding, and `get_current_user` dependency. |
| `backend/app/routers/auth.py` | `POST /auth/signup`, `POST /auth/login`, `GET /auth/me`, and `PATCH /auth/me`. |
| `backend/app/routers/groups.py` | `generate_invite_code()`, `POST /groups`, `GET /groups`, `GET /groups/{group_id}`, `POST /groups/join`, and `POST /groups/{group_id}/members`. |
| `backend/app/main.py` | Initializes tables via `lifespan`, configures `CORSMiddleware` for Vite (`5173`), mounts routers, and serves `GET /health`. |
| `backend/tests/test_part1_schema.py` | Verifies `/health`, all 5 SQLite tables/columns, integer paise types, and DB constraints. |
| `backend/tests/test_week1.py` | Automated tests for auth, JWT edge cases, invite code generation, group CRUD, membership permissions, and CORS. |

---

## 3. Concepts I Must Learn

1. **Integer Paise & DB Constraints (`amount_paise > 0`, `owed_paise >= 0`)**
   - Binary floats (`0.1 + 0.2 != 0.3`) cause ledger drift; storing integer paise keeps money exact.
   - Database-level `CheckConstraint` and `UniqueConstraint` protect data integrity even if a bug bypasses route validation.

2. **Stateless JWT Auth (`PyJWT` + `bcrypt` + `HTTPBearer`)**
   - `bcrypt` adds a random per-user salt and intentional slowness so leaked password hashes resist brute-force attacks.
   - A signed JWT carries `sub` (user ID) and `exp` (expiration) in the `Authorization: Bearer <token>` header so the server stays stateless.

3. **Atomic Multi-Table Transactions (`db.flush()` before `db.commit()`)**
   - `db.flush()` sends the `INSERT` for `Group` to populate `group.id` without committing yet, allowing `GroupMember` to insert in the same transaction.
   - If adding the creator membership fails, the entire transaction rolls back so an empty, ownerless group is never saved.

4. **Unambiguous Invite Codes & Collision Handling (`secrets.choice`)**
   - Using `ABCDEFGHJKMNPQRSTUVWXYZ23456789` removes confusing characters (`0/O`, `1/I/L`) for students sharing codes in hostel chats.
   - Checking `Group.invite_code` in a loop guarantees uniqueness even as thousands of groups are created.

5. **CORS & Partial Updates (`CORSMiddleware` + `exclude_unset=True`)**
   - `CORSMiddleware` allows the Vite frontend (`localhost:5173`) to call FastAPI (`localhost:8000`) with `Authorization` headers.
   - `payload.model_dump(exclude_unset=True)` in `PATCH /auth/me` updates only fields the client actually sent without overwriting omitted fields with `None`.

---

## 4. 2-Minute Presentation Script

> "Hi, I'm building the **IIT-R Hostel Expense Splitter**—*'Split the bill, not the friendship.'* In Week 1, I built the complete backend foundation: the relational schema, JWT authentication, and group management APIs.
>
> Starting with data integrity, I designed five SQLAlchemy 2.0 tables: `users` (including an optional `upi_id` ready for Week 3 payment links), `groups` (with a 6-character unique `invite_code`), `group_members` (with `ON DELETE CASCADE` and a composite unique constraint), `expenses`, and `expense_splits`. All monetary columns are stored as **integer paise** with database `CheckConstraint`s so float rounding never breaks balances, and SQLite runs `PRAGMA foreign_keys=ON` so local behavior matches PostgreSQL when we deploy in Week 4.
>
> For authentication in `app/security.py` and `app/routers/auth.py`, I used `bcrypt` directly for salted password hashing and `PyJWT` to issue HS256 Bearer tokens. Users can sign up, log in, view their profile, and update their `name` or `upi_id` via `PATCH /auth/me`.
>
> In `app/routers/groups.py`, creating a group generates a 6-character invite code from an unambiguous alphabet—excluding `0, O, 1, I, L`—and uses `db.flush()` before `db.commit()` so the group and the creator's membership are saved atomically. Friends can join either via `POST /groups/join` with a case-insensitive invite code, or be added by email, with strict `403`, `404`, and `409` permission checks—all verified by an automated `pytest` suite."

---

## 5. Interviewer Cross-Questions

1. **Q: Why did you use `bcrypt` directly instead of `passlib`?**
   - **A:** `passlib` is unmaintained and breaks on Python 3.12+ with newer `bcrypt` versions (`__about__` attribute error). Calling `bcrypt.gensalt()`, `bcrypt.hashpw()`, and `bcrypt.checkpw()` directly is clean, dependency-light, and avoids runtime compatibility issues.

2. **Q: How did you prevent the `member_count` bug in `GET /groups`?**
   - **A:** If you filter by `join(GroupMember).filter(GroupMember.user_id == current_user.id)` and count that joined table, you can accidentally count only the current user (`1`). Instead, I filtered with `Group.memberships.any(GroupMember.user_id == current_user.id)` and eager-loaded `joinedload(Group.memberships)`, so `len(group.memberships)` returns the true total member count in one query.

3. **Q: Why does `PATCH /auth/me` use `payload.model_dump(exclude_unset=True)`?**
   - **A:** Without `exclude_unset=True`, Pydantic includes omitted optional fields as `None`, which would wipe a user's saved `upi_id` whenever they only edit their `name`. With `exclude_unset=True`, only keys present in the JSON request body are updated.

4. **Q: Why did you exclude `0, O, 1, I, L` from `INVITE_CODE_ALPHABET` and use `secrets.choice` instead of `random.choice`?**
   - **A:** Excluding lookalike characters prevents typos when hostel friends type a code from a screenshot or whiteboard. Using `secrets.choice` draws from the OS cryptographic RNG instead of Mersenne Twister (`random`), making invite codes unpredictable so outsiders cannot guess active group codes.

5. **Q: Why do `POST /groups/join` and `POST /groups/{group_id}/members` share `_add_member_and_return`, and why did you return `403` vs `404` vs `409`?**
   - **A:** Sharing `_add_member_and_return` keeps duplicate-membership checks (`409 Conflict`), DB insertion, and relationship expiration (`db.expire`) in one place instead of duplicating logic. Using `403` (not a group member), `404` (missing group, bad invite code, or unregistered email), and `409` (already a member) gives the frontend exact signals for user-friendly alerts.
