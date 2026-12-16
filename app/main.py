
import sqlite3
import secrets
import hmac
from typing import Optional

from fastapi import Depends, FastAPI, Header, HTTPException
from pydantic import BaseModel, Field

from . import db
from .auth import hash_password, verify_password

app = FastAPI(title="SplitUp")

db.init_db()


class SignupIn(BaseModel):
    name: str = Field(min_length=1, max_length=60)
    email: str = Field(min_length=3, max_length=120)
    password: str = Field(min_length=6, max_length=100)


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

class LoginIn(BaseModel):
    email: str
    password: str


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
                detail="Wrong email or password"
            )

        token = secrets.token_hex(24)
        conn.execute(
            "INSERT INTO sessions (token, user_id) VALUES (?, ?)",
            (token, user["id"])
        )
        conn.commit()
    finally:
        conn.close()

    return {"token": token, "name": user["name"]}

