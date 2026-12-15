
import sqlite3

from fastapi import FastAPI, HTTPException
from pydantic import BaseModel, Field

from . import db
from .auth import hash_password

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
