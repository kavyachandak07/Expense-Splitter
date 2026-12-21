
import sqlite3
import secrets
import random
import string

from typing import Optional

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
