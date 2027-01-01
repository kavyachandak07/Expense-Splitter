import logging
from collections import defaultdict

import psycopg
from fastapi import Depends, FastAPI, HTTPException, Response, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from db import get_conn
from schemas import (
    ExpenseResponse,
    ExpenseWriteRequest,
    GroupCreateRequest,
    GroupMemberAddRequest,
    GroupMemberResponse,
    GroupResponse,
    LoginRequest,
    MemberBalanceResponse,
    SignupRequest,
    TokenResponse,
    UserResponse,
)
from security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from splitting import split_equal, split_exact, split_percentage

logger = logging.getLogger(__name__)
app = FastAPI()
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)
bearer_scheme = HTTPBearer(auto_error=False)


# ---------- Auth helpers ----------
def unauthorized(detail: str) -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=detail,
        headers={"WWW-Authenticate": "Bearer"},
    )


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
):
    if credentials is None:
        raise unauthorized("Not authenticated")

    try:
        user_id = decode_access_token(credentials.credentials)
    except ValueError:
        raise unauthorized("Invalid or expired token")

    with get_conn() as conn:
        user = conn.execute(
            "SELECT id, name, email, created_at FROM users WHERE id = %s",
            (user_id,),
        ).fetchone()

    if user is None:
        raise unauthorized("Invalid or expired token")

    return user


# ---------- Health ----------
@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/health/db")
def health_db():
    try:
        with get_conn() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1")
                cur.fetchone()
        return {"status": "ok", "db": "connected"}
    except Exception:
        logger.exception("Database health check failed")
        raise HTTPException(status_code=500, detail="Database connection failed")


# ---------- Auth ----------
@app.post(
    "/auth/signup",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def signup(payload: SignupRequest):
    password_hash = hash_password(payload.password)

    try:
        with get_conn() as conn:
            row = conn.execute(
                """
                INSERT INTO users (name, email, password_hash)
                VALUES (%s, %s, %s)
                RETURNING id, name, email, created_at
                """,
                (payload.name, payload.email, password_hash),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        )

    return row


@app.post("/auth/login", response_model=TokenResponse)
def login(payload: LoginRequest):
    with get_conn() as conn:
        user = conn.execute(
            "SELECT id, password_hash FROM users WHERE email = %s",
            (payload.email,),
        ).fetchone()

    # Same message for "no such email" and "wrong password"
    if user is None or not verify_password(payload.password, user["password_hash"]):
        raise unauthorized("Invalid email or password")

    return {"access_token": create_access_token(user["id"]), "token_type": "bearer"}


@app.get("/auth/me", response_model=UserResponse)
def me(current_user: dict = Depends(get_current_user)):
    return current_user


# ---------- Groups ----------
def require_group_member(
    conn: psycopg.Connection,
    group_id: int,
    user_id: int,
) -> None:
    """Ensure user_id belongs to group_id; raise 404 to avoid leaking group IDs."""
    membership = conn.execute(
        """
        SELECT 1
        FROM group_members
        WHERE group_id = %s AND user_id = %s
        """,
        (group_id, user_id),
    ).fetchone()
    if membership is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Group not found",
        )


@app.post(
    "/groups",
    response_model=GroupResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_group(
    payload: GroupCreateRequest,
    current_user: dict = Depends(get_current_user),
):
    with get_conn() as conn:  # one transaction: commit on success, rollback on error
        group = conn.execute(
            """
            INSERT INTO groups (name, created_by)
            VALUES (%s, %s)
            RETURNING id, name, created_by, created_at
            """,
            (payload.name, current_user["id"]),  # created_by comes ONLY from the token
        ).fetchone()

        conn.execute(
            "INSERT INTO group_members (group_id, user_id) VALUES (%s, %s)",
            (group["id"], current_user["id"]),
        )
    return group


@app.get("/groups", response_model=list[GroupResponse])
def list_groups(current_user: dict = Depends(get_current_user)):
    with get_conn() as conn:
        rows = conn.execute(
            """
            SELECT g.id, g.name, g.created_by, g.created_at
            FROM groups g
            JOIN group_members gm ON gm.group_id = g.id
            WHERE gm.user_id = %s
            ORDER BY g.created_at DESC, g.id DESC
            """,
            (current_user["id"],),
        ).fetchall()
    return rows


@app.get(
    "/groups/{group_id}/members",
    response_model=list[GroupMemberResponse],
)
def list_group_members(
    group_id: int,
    current_user: dict = Depends(get_current_user),
):
    with get_conn() as conn:
        require_group_member(conn, group_id, current_user["id"])
        rows = conn.execute(
            """
            SELECT u.id, u.name, u.email, gm.joined_at
            FROM group_members gm
            JOIN users u ON u.id = gm.user_id
            WHERE gm.group_id = %s
            ORDER BY gm.joined_at ASC, u.id ASC
            """,
            (group_id,),
        ).fetchall()
    return rows


@app.post(
    "/groups/{group_id}/members",
    response_model=GroupMemberResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_group_member(
    group_id: int,
    payload: GroupMemberAddRequest,
    current_user: dict = Depends(get_current_user),
):
    try:
        with get_conn() as conn:
            require_group_member(conn, group_id, current_user["id"])

            target_user = conn.execute(
                "SELECT id, name, email FROM users WHERE email = %s",
                (payload.email,),
            ).fetchone()
            if target_user is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="No user found with this email",
                )

            membership = conn.execute(
                """
                INSERT INTO group_members (group_id, user_id)
                VALUES (%s, %s)
                RETURNING joined_at
                """,
                (group_id, target_user["id"]),
            ).fetchone()
    except psycopg.errors.UniqueViolation:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User is already a member of this group",
        )

    return {
        "id": target_user["id"],
        "name": target_user["name"],
        "email": target_user["email"],
        "joined_at": membership["joined_at"],
    }


# ---------- Expenses & Splits ----------
def compute_splits(payload: ExpenseWriteRequest) -> dict[int, int]:
    """Compute validated {user_id: amount_paise} using backend/splitting.py."""
    try:
        if payload.split_type == "equal":
            assert payload.participant_ids is not None
            return split_equal(payload.amount_paise, payload.participant_ids)

        assert payload.splits is not None
        raw_shares = {item.user_id: item.value for item in payload.splits}
        if payload.split_type == "exact":
            return split_exact(payload.amount_paise, raw_shares)
        return split_percentage(payload.amount_paise, raw_shares)
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail=str(exc),
        )


def require_members_in_group(
    conn: psycopg.Connection,
    group_id: int,
    user_ids: set[int],
) -> None:
    """Ensure every user_id in user_ids belongs to group_id."""
    rows = conn.execute(
        """
        SELECT user_id
        FROM group_members
        WHERE group_id = %s AND user_id = ANY(%s)
        """,
        (group_id, sorted(user_ids)),
    ).fetchall()
    found = {row["user_id"] for row in rows}
    missing = sorted(user_ids - found)
    if missing:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Users not in group {group_id}: {missing}",
        )


def insert_splits(
    conn: psycopg.Connection,
    expense_id: int,
    computed_splits: dict[int, int],
) -> list[dict]:
    """Insert computed split rows inside the caller's open transaction."""
    rows = [(expense_id, uid, amount) for uid, amount in computed_splits.items()]
    with conn.cursor() as cur:
        cur.executemany(
            """
            INSERT INTO splits (expense_id, user_id, amount_paise)
            VALUES (%s, %s, %s)
            """,
            rows,
        )
    return [
        {"user_id": uid, "amount_paise": amount}
        for uid, amount in computed_splits.items()
    ]


@app.post(
    "/groups/{group_id}/expenses",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_expense(
    group_id: int,
    payload: ExpenseWriteRequest,
    current_user: dict = Depends(get_current_user),
):
    computed_splits = compute_splits(payload)
    involved_users = set(computed_splits) | {payload.paid_by}

    with get_conn() as conn:  # one transaction for expense + all split rows
        require_group_member(conn, group_id, current_user["id"])
        require_members_in_group(conn, group_id, involved_users)

        expense = conn.execute(
            """
            INSERT INTO expenses (
                group_id, paid_by, amount_paise, split_type, description
            )
            VALUES (%s, %s, %s, %s, %s)
            RETURNING id, group_id, paid_by, amount_paise, split_type, description, created_at
            """,
            (
                group_id,
                payload.paid_by,
                payload.amount_paise,
                payload.split_type,
                payload.description,
            ),
        ).fetchone()
        splits_out = insert_splits(conn, expense["id"], computed_splits)

    return {**expense, "splits": splits_out}


@app.get(
    "/groups/{group_id}/expenses",
    response_model=list[ExpenseResponse],
)
def list_expenses(
    group_id: int,
    current_user: dict = Depends(get_current_user),
):
    with get_conn() as conn:
        require_group_member(conn, group_id, current_user["id"])

        expenses = conn.execute(
            """
            SELECT id, group_id, paid_by, amount_paise, split_type, description, created_at
            FROM expenses
            WHERE group_id = %s
            ORDER BY created_at DESC, id DESC
            """,
            (group_id,),
        ).fetchall()
        if not expenses:
            return []

        split_rows = conn.execute(
            """
            SELECT s.expense_id, s.user_id, s.amount_paise
            FROM splits s
            JOIN expenses e ON e.id = s.expense_id
            WHERE e.group_id = %s
            ORDER BY s.expense_id ASC, s.user_id ASC
            """,
            (group_id,),
        ).fetchall()

    splits_by_expense: dict[int, list[dict]] = defaultdict(list)
    for row in split_rows:
        splits_by_expense[row["expense_id"]].append(
            {"user_id": row["user_id"], "amount_paise": row["amount_paise"]}
        )

    return [
        {**expense, "splits": splits_by_expense[expense["id"]]}
        for expense in expenses
    ]


@app.put(
    "/groups/{group_id}/expenses/{expense_id}",
    response_model=ExpenseResponse,
)
def update_expense(
    group_id: int,
    expense_id: int,
    payload: ExpenseWriteRequest,
    current_user: dict = Depends(get_current_user),
):
    computed_splits = compute_splits(payload)
    involved_users = set(computed_splits) | {payload.paid_by}

    with get_conn() as conn:  # one transaction for update + replace splits
        require_group_member(conn, group_id, current_user["id"])

        existing = conn.execute(
            "SELECT 1 FROM expenses WHERE id = %s AND group_id = %s",
            (expense_id, group_id),
        ).fetchone()
        if existing is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense not found",
            )

        require_members_in_group(conn, group_id, involved_users)

        expense = conn.execute(
            """
            UPDATE expenses
            SET paid_by = %s, amount_paise = %s, split_type = %s, description = %s
            WHERE id = %s AND group_id = %s
            RETURNING id, group_id, paid_by, amount_paise, split_type, description, created_at
            """,
            (
                payload.paid_by,
                payload.amount_paise,
                payload.split_type,
                payload.description,
                expense_id,
                group_id,
            ),
        ).fetchone()
        if expense is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense not found",
            )

        conn.execute("DELETE FROM splits WHERE expense_id = %s", (expense_id,))
        splits_out = insert_splits(conn, expense_id, computed_splits)

    return {**expense, "splits": splits_out}


@app.delete(
    "/groups/{group_id}/expenses/{expense_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_expense(
    group_id: int,
    expense_id: int,
    current_user: dict = Depends(get_current_user),
):
    with get_conn() as conn:
        require_group_member(conn, group_id, current_user["id"])
        deleted = conn.execute(
            "DELETE FROM expenses WHERE id = %s AND group_id = %s RETURNING id",
            (expense_id, group_id),
        ).fetchone()
        if deleted is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Expense not found",
            )

    return Response(status_code=status.HTTP_204_NO_CONTENT)


# ---------- Balances ----------
@app.get(
    "/groups/{group_id}/balances",
    response_model=list[MemberBalanceResponse],
)
def get_group_balances(
    group_id: int,
    current_user: dict = Depends(get_current_user),
):
    with get_conn() as conn:
        require_group_member(conn, group_id, current_user["id"])
        # Aggregate paid and owed in separate CTEs to avoid JOIN fan-out.
        rows = conn.execute(
            """
            WITH paid AS (
                SELECT paid_by AS user_id, SUM(amount_paise)::BIGINT AS total_paid_paise
                FROM expenses
                WHERE group_id = %s
                GROUP BY paid_by
            ),
            owed AS (
                SELECT s.user_id, SUM(s.amount_paise)::BIGINT AS total_owed_paise
                FROM splits s
                JOIN expenses e ON e.id = s.expense_id
                WHERE e.group_id = %s
                GROUP BY s.user_id
            )
            SELECT
                u.id AS user_id,
                u.name,
                u.email,
                COALESCE(p.total_paid_paise, 0) AS total_paid_paise,
                COALESCE(o.total_owed_paise, 0) AS total_owed_paise,
                (COALESCE(p.total_paid_paise, 0) - COALESCE(o.total_owed_paise, 0)) AS net_balance_paise
            FROM group_members gm
            JOIN users u ON u.id = gm.user_id
            LEFT JOIN paid p ON p.user_id = gm.user_id
            LEFT JOIN owed o ON o.user_id = gm.user_id
            WHERE gm.group_id = %s
            ORDER BY net_balance_paise DESC, u.id ASC
            """,
            (group_id, group_id, group_id),
        ).fetchall()

    net_sum = sum(row["net_balance_paise"] for row in rows)
    if net_sum != 0:
        logger.error(
            "Zero-sum invariant violated for group %s: net_sum=%s",
            group_id,
            net_sum,
        )

    return rows
