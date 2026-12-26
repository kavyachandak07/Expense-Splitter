
import sqlite3
import secrets
import random
import string
from pathlib import Path
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from typing import Dict, List, Literal, Optional

from .settle import net_balances, settle_up
from .splits import SplitError, compute_shares

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import db
from .auth import hash_password, verify_password

app = FastAPI(title="SplitUp")

db.init_db()


# ----------------------------------------------------------------
# Authentication
# ----------------------------------------------------------------

class SignupIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=6, max_length=100)


class LoginIn(BaseModel):
    email: str
    password: str


@app.get("/api/health")
def health():
    return {"status": "ok"}


@app.post("/api/signup")
def signup(body: SignupIn):
    name = body.name.strip()
    email = body.email.strip().lower()

    if not name:
        raise HTTPException(status_code=400, detail="Name cannot be empty")

    if "@" not in email:
        raise HTTPException(status_code=400, detail="Enter a valid email")

    conn = db.connect()
    try:
        existing_user = conn.execute(
            "SELECT 1 FROM users WHERE email = ?", (email,)
        ).fetchone()

        if existing_user:
            raise HTTPException(
                status_code=400,
                detail="That email is already registered",
            )

        hashed_password = hash_password(body.password)

        conn.execute(
            """
            INSERT INTO users (name, email, salt, pw_hash)
            VALUES (?, ?, ?, ?)
            """,
            (name, email, "", hashed_password),
        )
        conn.commit()

    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Could not create account")
    finally:
        conn.close()

    return {"message": "Account created"}


@app.post("/api/login")
def login(body: LoginIn):
    email = body.email.strip().lower()

    conn = db.connect()
    try:
        user = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email,)
        ).fetchone()

        if not user or not verify_password(
            body.password, user["pw_hash"]
        ):
            raise HTTPException(
                status_code=401,
                detail="Wrong email or password",
            )

        token = secrets.token_hex(24)

        conn.execute(
            "INSERT INTO sessions (token, user_id) VALUES (?, ?)",
            (token, user["id"]),
        )
        conn.commit()

    finally:
        conn.close()

    return {"token": token, "name": user["name"]}


def current_user(authorization: Optional[str] = Header(None)):
    if not authorization or not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Please log in")

    token = authorization[7:]

    conn = db.connect()
    try:
        user = conn.execute(
            """
            SELECT u.id, u.name, u.email
            FROM sessions s
            JOIN users u ON u.id = s.user_id
            WHERE s.token = ?
            AND s.created_at > datetime('now', '-30 days')
            """,
            (token,),
        ).fetchone()
    finally:
        conn.close()

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Session expired, please log in again",
        )

    return dict(user)


@app.get("/api/me")
def me(user=Depends(current_user)):
    return user


@app.post("/api/logout")
def logout(authorization: Optional[str] = Header(None)):
    if authorization and authorization.startswith("Bearer "):
        token = authorization[7:]

        conn = db.connect()
        try:
            conn.execute(
                "DELETE FROM sessions WHERE token = ?",
                (token,),
            )
            conn.commit()
        finally:
            conn.close()

    return {"ok": True}


# ----------------------------------------------------------------
# Groups
# ----------------------------------------------------------------

class GroupIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)


class JoinIn(BaseModel):
    code: str


def make_code() -> str:
    """Generate a random 6-character invite code."""
    return "".join(
        random.choices(string.ascii_uppercase + string.digits, k=6)
    )


def require_member(conn, group_id, user_id):
    """Stop (403) if this user is not in this group."""
    row = conn.execute(
        """
        SELECT 1 FROM group_members
        WHERE group_id = ? AND user_id = ?
        """,
        (group_id, user_id),
    ).fetchone()

    if not row:
        raise HTTPException(
            status_code=403,
            detail="You are not a member of this group",
        )


@app.post("/api/groups")
def create_group(body: GroupIn, user=Depends(current_user)):
    name = body.name.strip()

    if not name:
        raise HTTPException(status_code=400, detail="Group name cannot be empty")

    conn = db.connect()
    try:
        code = make_code()

        while conn.execute(
            "SELECT 1 FROM groups WHERE invite_code = ?", (code,)
        ).fetchone():
            code = make_code()

        cur = conn.execute(
            """
            INSERT INTO groups (name, invite_code, created_by)
            VALUES (?, ?, ?)
            """,
            (name, code, user["id"]),
        )

        group_id = cur.lastrowid

        conn.execute(
            """
            INSERT INTO group_members (group_id, user_id)
            VALUES (?, ?)
            """,
            (group_id, user["id"]),
        )

        conn.commit()
    finally:
        conn.close()

    return {"id": group_id, "invite_code": code}


@app.post("/api/groups/join")
def join_group(body: JoinIn, user=Depends(current_user)):
    conn = db.connect()
    try:
        group = conn.execute(
            "SELECT id FROM groups WHERE invite_code = ?",
            (body.code.strip().upper(),),
        ).fetchone()

        if not group:
            raise HTTPException(
                status_code=404,
                detail="No group with that invite code",
            )

        conn.execute(
            """
            INSERT OR IGNORE INTO group_members (group_id, user_id)
            VALUES (?, ?)
            """,
            (group["id"], user["id"]),
        )

        conn.commit()
    finally:
        conn.close()

    return {"id": group["id"]}


@app.get("/api/groups")
def list_groups(user=Depends(current_user)):
    conn = db.connect()
    try:
        rows = conn.execute(
            """
            SELECT g.id, g.name, g.invite_code,
                   (
                       SELECT COUNT(*)
                       FROM group_members m
                       WHERE m.group_id = g.id
                   ) AS members
            FROM groups g
            JOIN group_members gm ON gm.group_id = g.id
            WHERE gm.user_id = ?
            ORDER BY g.id DESC
            """,
            (user["id"],),
        ).fetchall()
    finally:
        conn.close()

    return [dict(row) for row in rows]


@app.get("/api/groups/{group_id}")
def get_group(group_id: int, user=Depends(current_user)):
    conn = db.connect()
    try:
        require_member(conn, group_id, user["id"])

        group = conn.execute(
            "SELECT id, name, invite_code FROM groups WHERE id = ?",
            (group_id,),
        ).fetchone()

        members = conn.execute(
            """
            SELECT u.id, u.name
            FROM users u
            JOIN group_members m ON m.user_id = u.id
            WHERE m.group_id = ?
            ORDER BY u.name
            """,
            (group_id,),
        ).fetchall()
    finally:
        conn.close()

    return {
        **dict(group),
        "members": [dict(member) for member in members],
    }


# ----------------------------------------------------------------
# Expenses
# ----------------------------------------------------------------

class ExpenseIn(BaseModel):
    description: str = Field(min_length=1, max_length=100)
    amount_paise: int = Field(gt=0, le=100_000_000)
    paid_by: int
    split_type: Literal["equal", "exact", "percent"]
    participants: List[int] = []
    values: Optional[Dict[int, int]] = None


def save_expense(conn, group_id, body, expense_id=None):
    member_ids = {
        row["user_id"]
        for row in conn.execute(
            "SELECT user_id FROM group_members WHERE group_id = ?", (group_id,)
        )
    }

    involved = set(body.participants) | set((body.values or {}).keys()) | {body.paid_by}
    if not involved <= member_ids:
        raise HTTPException(400, "Everyone in an expense must be a group member")

    try:
        shares = compute_shares(
            body.split_type, body.amount_paise, body.participants, body.values
        )
    except SplitError as e:
        raise HTTPException(400, str(e))

    if expense_id is None:
        cur = conn.execute(
            """INSERT INTO expenses
               (group_id, description, amount_paise, paid_by, split_type)
               VALUES (?, ?, ?, ?, ?)""",
            (
                group_id,
                body.description.strip(),
                body.amount_paise,
                body.paid_by,
                body.split_type,
            ),
        )
        expense_id = cur.lastrowid
    else:
        conn.execute(
            """UPDATE expenses
               SET description = ?, amount_paise = ?, paid_by = ?, split_type = ?
               WHERE id = ?""",
            (
                body.description.strip(),
                body.amount_paise,
                body.paid_by,
                body.split_type,
                expense_id,
            ),
        )
        conn.execute("DELETE FROM splits WHERE expense_id = ?", (expense_id,))

    typed = body.values if body.split_type != "equal" else {}
    conn.executemany(
        """INSERT INTO splits
           (expense_id, user_id, share_paise, input_value)
           VALUES (?, ?, ?, ?)""",
        [
            (expense_id, uid, share, typed.get(uid))
            for uid, share in shares.items()
        ],
    )
    return expense_id


def expense_group(conn, expense_id, user_id):
    row = conn.execute(
        "SELECT group_id FROM expenses WHERE id = ?", (expense_id,)
    ).fetchone()

    if not row:
        raise HTTPException(404, "Expense not found")

    require_member(conn, row["group_id"], user_id)
    return row["group_id"]


@app.post("/api/groups/{group_id}/expenses")
def add_expense(group_id: int, body: ExpenseIn, user=Depends(current_user)):
    conn = db.connect()
    try:
        require_member(conn, group_id, user["id"])
        expense_id = save_expense(conn, group_id, body)
        conn.commit()
    finally:
        conn.close()

    return {"id": expense_id}


@app.get("/api/groups/{group_id}/expenses")
def list_expenses(group_id: int, user=Depends(current_user)):
    conn = db.connect()
    try:
        require_member(conn, group_id, user["id"])

        expenses = conn.execute(
            """SELECT id, description, amount_paise, paid_by, split_type, created_at
               FROM expenses WHERE group_id = ? ORDER BY id DESC""",
            (group_id,),
        ).fetchall()

        splits = conn.execute(
            """SELECT s.expense_id, s.user_id, s.share_paise
               FROM splits s JOIN expenses e ON e.id = s.expense_id
               WHERE e.group_id = ?""",
            (group_id,),
        ).fetchall()
    finally:
        conn.close()

    shares = {}
    for split in splits:
        shares.setdefault(split["expense_id"], {})[split["user_id"]] = (
            split["share_paise"]
        )

    return [
        {**dict(expense), "shares": shares.get(expense["id"], {})}
        for expense in expenses
    ]


@app.put("/api/expenses/{expense_id}")
def edit_expense(expense_id: int, body: ExpenseIn, user=Depends(current_user)):
    conn = db.connect()
    try:
        group_id = expense_group(conn, expense_id, user["id"])
        save_expense(conn, group_id, body, expense_id)
        conn.commit()
    finally:
        conn.close()

    return {"ok": True}


@app.delete("/api/expenses/{expense_id}")
def delete_expense(expense_id: int, user=Depends(current_user)):
    conn = db.connect()
    try:
        expense_group(conn, expense_id, user["id"])
        conn.execute("DELETE FROM splits WHERE expense_id = ?", (expense_id,))
        conn.execute("DELETE FROM expenses WHERE id = ?", (expense_id,))
        conn.commit()
    finally:
        conn.close()

    return {"ok": True}


# ----------------------------------------------------------------
# Balances, Settle-Up and recording payments
# ----------------------------------------------------------------

@app.get("/api/groups/{group_id}/balances")
def group_balances(group_id: int, user=Depends(current_user)):
    conn = db.connect()
    try:
        require_member(conn, group_id, user["id"])

        members = conn.execute(
            """SELECT u.id, u.name FROM users u
               JOIN group_members m ON m.user_id = u.id
               WHERE m.group_id = ? ORDER BY u.name""",
            (group_id,),
        ).fetchall()

        expenses = conn.execute(
            "SELECT paid_by, amount_paise FROM expenses WHERE group_id = ?",
            (group_id,),
        ).fetchall()

        splits = conn.execute(
            """SELECT s.user_id, s.share_paise
               FROM splits s JOIN expenses e ON e.id = s.expense_id
               WHERE e.group_id = ?""",
            (group_id,),
        ).fetchall()

        settlements = conn.execute(
            """SELECT from_user, to_user, amount_paise
               FROM settlements WHERE group_id = ?""",
            (group_id,),
        ).fetchall()
    finally:
        conn.close()

    net = net_balances(
        [member["id"] for member in members],
        [(expense["paid_by"], expense["amount_paise"]) for expense in expenses],
        [(split["user_id"], split["share_paise"]) for split in splits],
        [
            (payment["from_user"], payment["to_user"], payment["amount_paise"])
            for payment in settlements
        ],
    )

    return {
        "members": [dict(member) for member in members],
        "balances": net,
        "plan": [
            {"from": frm, "to": to, "amount_paise": paise}
            for frm, to, paise in settle_up(net)
        ],
    }


class SettleIn(BaseModel):
    from_user: int
    to_user: int
    amount_paise: int = Field(gt=0)


@app.post("/api/groups/{group_id}/settlements")
def record_settlement(group_id: int, body: SettleIn, user=Depends(current_user)):
    if body.from_user == body.to_user:
        raise HTTPException(400, "You cannot pay yourself")

    conn = db.connect()
    try:
        require_member(conn, group_id, user["id"])
        require_member(conn, group_id, body.from_user)
        require_member(conn, group_id, body.to_user)

        conn.execute(
            """INSERT INTO settlements
               (group_id, from_user, to_user, amount_paise)
               VALUES (?, ?, ?, ?)""",
            (group_id, body.from_user, body.to_user, body.amount_paise),
        )
        conn.commit()
    finally:
        conn.close()

    return {"ok": True}


# ----------------------------------------------------------------
# Frontend (the pages in the static folder)
# ----------------------------------------------------------------

STATIC = Path(__file__).resolve().parent.parent / "static"

app.mount("/static", StaticFiles(directory=STATIC), name="static")


@app.get("/")
def index():
    return FileResponse(STATIC / "index.html")

