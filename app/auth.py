"""Signup, login, logout and "who is logged in?".

After login the user's id is kept in a signed cookie. The browser can read it
but cannot change it, because the signature would no longer match.
"""
import re

import bcrypt
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User

router = APIRouter(prefix="/api")


class SignupForm(BaseModel):
    username: str
    name: str
    password: str


class LoginForm(BaseModel):
    username: str
    password: str


def public(user: User) -> dict:
    """The parts of a user that are safe to send to the browser."""
    return {"id": user.id, "username": user.username, "name": user.name}


def current_user(request: Request, session: Session = Depends(get_session)) -> User:
    """Used by every route that needs a logged-in user."""
    user_id = request.session.get("user_id")
    user = session.get(User, user_id) if user_id else None
    if user is None:
        raise HTTPException(401, "Please log in")
    return user


@router.post("/signup", status_code=201)
def signup(form: SignupForm, request: Request, session: Session = Depends(get_session)):
    username = form.username.strip().lower()
    name = form.name.strip()
    if not re.fullmatch(r"[a-z0-9_]{3,20}", username):
        raise HTTPException(400, "Username: 3-20 letters, numbers or _")
    if not 1 <= len(name) <= 40:
        raise HTTPException(400, "Enter your name (up to 40 characters)")
    # bcrypt only uses the first 72 bytes, so longer passwords are refused.
    if len(form.password) < 8 or len(form.password.encode()) > 72:
        raise HTTPException(400, "Password: 8 to 72 characters")

    password_hash = bcrypt.hashpw(form.password.encode(), bcrypt.gensalt()).decode()
    user = User(username=username, name=name, password_hash=password_hash)
    session.add(user)
    try:
        session.commit()
    except IntegrityError:  # the username column is unique
        raise HTTPException(409, "That username is taken")

    request.session["user_id"] = user.id
    return public(user)


@router.post("/login")
def login(form: LoginForm, request: Request, session: Session = Depends(get_session)):
    username = form.username.strip().lower()
    user = session.scalar(select(User).where(User.username == username))
    password = form.password.encode()
    if user is None or len(password) > 72 or not bcrypt.checkpw(password, user.password_hash.encode()):
        # Same message for both, so nobody can find out which usernames exist.
        raise HTTPException(401, "Wrong username or password")
    request.session["user_id"] = user.id
    return public(user)


@router.post("/logout")
def logout(request: Request):
    request.session.clear()
    return {"ok": True}


@router.get("/me")
def me(user: User = Depends(current_user)):
    return public(user)
