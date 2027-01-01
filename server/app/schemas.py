import re
from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints, field_validator

USERNAME_RE = re.compile(r"^[A-Za-z0-9_]{3,20}$")

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]


class FromDb(BaseModel):
    model_config = {"from_attributes": True}


# ---- accounts ----
class SignUpIn(BaseModel):
    name: Name
    email: EmailStr
    username: str
    password: str = Field(min_length=8, max_length=72)

    @field_validator("username")
    @classmethod
    def valid_username(cls, v: str) -> str:
        v = v.strip()
        if not USERNAME_RE.match(v):
            raise ValueError("3-20 characters: letters, numbers or underscore")
        return v

    @field_validator("password")
    @classmethod
    def fits_bcrypt(cls, v: str) -> str:
        if len(v.encode()) > 72:  # bcrypt cannot take more than 72 bytes
            raise ValueError("Password is too long")
        return v


class LoginIn(BaseModel):
    identifier: str  # email OR username
    password: str


class ProfileIn(BaseModel):
    name: Name


class Person(FromDb):
    """What other people can see about a user."""

    id: int
    name: str
    username: str
    has_avatar: bool


class UserOut(Person):
    email: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


# ---- groups ----
class GroupIn(BaseModel):
    name: Name
    usernames: list[str] = Field(default=[], max_length=100)


class GroupNameIn(BaseModel):
    name: Name


class MemberIn(BaseModel):
    username: str


class GroupBrief(FromDb):
    id: int
    name: str
    has_image: bool


class GroupListItem(GroupBrief):
    members: list[Person]


class GroupMemberOut(BaseModel):
    user: Person


class GroupDetail(GroupBrief):
    created_by: int
    members: list[GroupMemberOut]
