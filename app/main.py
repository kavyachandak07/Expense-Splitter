from contextlib import asynccontextmanager
import sqlite3
from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator

from app.auth import create_access_token, get_current_user, hash_password, verify_password
from app.config import settings
from app.db import get_conn, init_db
from app.expenses import router as expenses_router
from app.groups import router as groups_router
from app.invites import router as invites_router
from app.payments import router as payments_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    init_db()
    yield


app = FastAPI(title="SplitUp", version="0.1.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials="*" not in settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(groups_router)
app.include_router(expenses_router)
app.include_router(payments_router)
app.include_router(invites_router)


class RegisterRequest(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    username: str = Field(min_length=3, max_length=32, pattern=r"^[A-Za-z0-9_]+$")
    password: str = Field(min_length=6, max_length=128)
    email: str | None = Field(default=None, max_length=255)

    @field_validator("name")
    @classmethod
    def name_must_not_be_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Name cannot be empty")
        return stripped

    @field_validator("password")
    @classmethod
    def password_must_not_be_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Password cannot be blank")
        return value

    @field_validator("email")
    @classmethod
    def validate_optional_email(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip().lower()
        if not stripped:
            return None
        if "@" not in stripped or "." not in stripped.split("@", 1)[-1]:
            raise ValueError("Invalid email address")
        return stripped


class LoginRequest(BaseModel):
    username: str = Field(min_length=1, max_length=32)
    password: str = Field(min_length=1, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserResponse(BaseModel):
    id: int
    name: str
    username: str
    email: str | None = None
    created_at: str


@app.get("/health")
def health():
    return {"status": "ok", "env": settings.app_env}


@app.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest):
    username = payload.username.strip().lower()
    email = payload.email.strip().lower() if payload.email and payload.email.strip() else None
    password_hash = hash_password(payload.password)

    with get_conn() as conn:
        existing_user = conn.execute(
            "SELECT id FROM users WHERE lower(username) = ?",
            (username,),
        ).fetchone()
        if existing_user:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Username is already taken",
            )

        if email is not None:
            existing_email = conn.execute(
                "SELECT id FROM users WHERE lower(email) = ?",
                (email,),
            ).fetchone()
            if existing_email:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Email is already registered",
                )

        try:
            cur = conn.execute(
                """
                INSERT INTO users (name, username, email, password_hash)
                VALUES (?, ?, ?, ?)
                """,
                (payload.name.strip(), username, email, password_hash),
            )
        except sqlite3.IntegrityError as exc:
            err = str(exc).lower()
            detail = "Email is already registered" if "email" in err else "Username is already taken"
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=detail,
            ) from exc

        row = conn.execute(
            "SELECT id, name, username, email, created_at FROM users WHERE id = ?",
            (cur.lastrowid,),
        ).fetchone()
        return dict(row)


@app.post("/login", response_model=TokenResponse)
def login(payload: LoginRequest):
    username = payload.username.strip().lower()
    with get_conn() as conn:
        row = conn.execute(
            "SELECT id, password_hash FROM users WHERE lower(username) = ?",
            (username,),
        ).fetchone()
        if row is None or not verify_password(payload.password, row["password_hash"]):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid username or password",
            )
        token = create_access_token(row["id"])
        return {"access_token": token, "token_type": "bearer"}


@app.get("/me", response_model=UserResponse)
def me(current_user: Annotated[dict, Depends(get_current_user)]):
    return current_user


app.mount("/", StaticFiles(directory="static", html=True), name="static")