"""Signup, login and "who am I" endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.deps import CurrentUser, DbSession
from app.models import User
from app.schemas import Token, UpiIdUpdate, UserCreate, UserOut, normalise_email
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["auth"])

# These are plain `def` functions, not `async def`: bcrypt is deliberately slow, and FastAPI runs
# plain functions in a thread pool, so one login does not freeze every other request.


@router.post("/signup", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def signup(data: UserCreate, db: DbSession) -> User:
    user = User(name=data.name, email=data.email, password_hash=hash_password(data.password))
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # The UNIQUE constraint on email decides. Checking with a SELECT first would leave a gap
        # in which two simultaneous signups could both see the email as free.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists",
        ) from None
    return user


@router.post("/login", response_model=Token)
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession) -> Token:
    """Exchange email + password for a token. The OAuth2 form calls the email `username`."""
    user = db.scalar(select(User).where(User.email == normalise_email(form.username)))
    if user is None or not verify_password(form.password, user.password_hash):
        # Same answer for both cases, so it does not say which part was wrong.
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect email or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    return Token(access_token=create_access_token(user.id))


@router.get("/me", response_model=UserOut)
def read_me(current_user: CurrentUser) -> User:
    return current_user


@router.put("/me/upi-id", response_model=UserOut)
def set_my_upi_id(data: UpiIdUpdate, current_user: CurrentUser, db: DbSession) -> User:
    """Only ever changes the logged-in person, so nobody can redirect somebody else's money."""
    current_user.upi_id = data.upi_id
    db.commit()
    return current_user
