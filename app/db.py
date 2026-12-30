import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BASE_DIR / "splitup.db"


def get_db_path() -> Path:
    env_path = os.getenv("SPLITUP_DB_PATH") or os.getenv("DB_PATH")
    return Path(env_path) if env_path else DEFAULT_DB_PATH


def _connect() -> sqlite3.Connection:
    db_path = get_db_path()
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(db_path)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


@contextmanager
def get_conn():
    conn = _connect()
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _migrate_users_table(conn: sqlite3.Connection) -> None:
    cols_info = conn.execute("PRAGMA table_info(users)").fetchall()
    if not cols_info:
        return

    col_names = {row["name"] for row in cols_info}
    email_row = next((row for row in cols_info if row["name"] == "email"), None)
    email_is_not_null = bool(email_row and email_row["notnull"] == 1)
    has_username = "username" in col_names

    if not has_username or email_is_not_null:
        conn.execute("PRAGMA foreign_keys = OFF")
        conn.execute(
            """
            CREATE TABLE users_new (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                username TEXT NOT NULL,
                email TEXT,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )

        if has_username:
            conn.execute(
                """
                INSERT INTO users_new (id, name, username, email, password_hash, created_at)
                SELECT
                    id,
                    name,
                    COALESCE(
                        NULLIF(trim(username), ''),
                        CASE
                            WHEN email IS NOT NULL AND instr(email, '@') > 1
                                THEN lower(substr(email, 1, instr(email, '@') - 1)) || '_' || id
                            ELSE 'user_' || id
                        END
                    ),
                    NULLIF(trim(email), ''),
                    password_hash,
                    created_at
                FROM users
                """
            )
        else:
            conn.execute(
                """
                INSERT INTO users_new (id, name, username, email, password_hash, created_at)
                SELECT
                    id,
                    name,
                    CASE
                        WHEN email IS NOT NULL AND instr(email, '@') > 1
                            THEN lower(substr(email, 1, instr(email, '@') - 1)) || '_' || id
                        ELSE 'user_' || id
                    END,
                    NULLIF(trim(email), ''),
                    password_hash,
                    created_at
                FROM users
                """
            )

        conn.execute("DROP TABLE users")
        conn.execute("ALTER TABLE users_new RENAME TO users")
        conn.execute("PRAGMA foreign_keys = ON")

    conn.execute(
        "CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_lower ON users (lower(username))"
    )
    conn.execute(
        """
        CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email_lower_notnull
        ON users (lower(email))
        WHERE email IS NOT NULL
        """
    )


def _migrate_groups_table(conn: sqlite3.Connection) -> None:
    group_cols = {row["name"] for row in conn.execute("PRAGMA table_info(expense_groups)").fetchall()}
    if group_cols and "created_by" not in group_cols:
        conn.execute("ALTER TABLE expense_groups ADD COLUMN created_by INTEGER REFERENCES users(id)")
        conn.execute(
            """
            UPDATE expense_groups
            SET created_by = (
                SELECT user_id FROM members
                WHERE members.group_id = expense_groups.id
                ORDER BY user_id ASC LIMIT 1
            )
            WHERE created_by IS NULL
            """
        )


def init_db() -> None:
    with get_conn() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                username TEXT NOT NULL,
                email TEXT,
                password_hash TEXT NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS expense_groups (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                invite_code TEXT NOT NULL UNIQUE,
                created_by INTEGER NOT NULL,
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (created_by) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS members (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                joined_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                UNIQUE (group_id, user_id),
                FOREIGN KEY (group_id) REFERENCES expense_groups(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS expenses (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_id INTEGER NOT NULL,
                description TEXT NOT NULL,
                amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
                paid_by INTEGER NOT NULL,
                split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'custom')),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (group_id) REFERENCES expense_groups(id) ON DELETE CASCADE,
                FOREIGN KEY (paid_by) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS splits (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                expense_id INTEGER NOT NULL,
                user_id INTEGER NOT NULL,
                share_paise INTEGER NOT NULL CHECK (share_paise >= 0),
                UNIQUE (expense_id, user_id),
                FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
                FOREIGN KEY (user_id) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS payments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_id INTEGER NOT NULL,
                from_user INTEGER NOT NULL,
                to_user INTEGER NOT NULL,
                amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                CHECK (from_user != to_user),
                FOREIGN KEY (group_id) REFERENCES expense_groups(id) ON DELETE CASCADE,
                FOREIGN KEY (from_user) REFERENCES users(id),
                FOREIGN KEY (to_user) REFERENCES users(id)
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS group_invites (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                group_id INTEGER NOT NULL REFERENCES expense_groups(id) ON DELETE CASCADE,
                invited_by INTEGER NOT NULL REFERENCES users(id),
                invited_user_id INTEGER NOT NULL REFERENCES users(id),
                status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'accepted', 'declined')),
                created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
                responded_at TEXT,
                CHECK (invited_by != invited_user_id)
            )
            """
        )
        conn.execute(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_pending_invite
            ON group_invites (group_id, invited_user_id)
            WHERE status = 'pending'
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_members_user_id ON members (user_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_expenses_group_id ON expenses (group_id)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_payments_group_id ON payments (group_id)")
        conn.execute(
            """
            CREATE INDEX IF NOT EXISTS idx_group_invites_incoming
            ON group_invites (invited_user_id, status)
            """
        )

        _migrate_users_table(conn)
        _migrate_groups_table(conn)