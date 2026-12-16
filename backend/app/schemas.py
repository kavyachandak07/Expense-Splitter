"""Request and response shapes (Pydantic models).

These are separate from the database models on purpose: the API decides exactly which fields
come in and go out, so a password hash can never leak through a response by accident.
"""

from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StringConstraints,
    field_validator,
)

from app.security import MAX_PASSWORD_BYTES


def normalise_email(email: str) -> str:
    """Treat Aman@iitr.ac.in and aman@iitr.ac.in as the same account."""
    return email.strip().lower()


Email = Annotated[EmailStr, AfterValidator(normalise_email)]


def reject_null_character(text: str) -> str:
    """PostgreSQL cannot store the invisible character \\x00 in text, so refuse it up front."""
    if "\x00" in text:
        raise ValueError("Text must not contain null characters")
    return text


# What every typed-in name goes through: trimmed, not empty, storable. Each field adds its own
# maximum length, matching its database column.
Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1),
    AfterValidator(reject_null_character),
]


class UserCreate(BaseModel):
    name: Name = Field(max_length=80)
    email: Email
    password: str = Field(min_length=8)

    @field_validator("password")
    @classmethod
    def _password_fits_bcrypt(cls, password: str) -> str:
        # Counted in bytes, not characters: one emoji or Hindi letter takes 3 to 4 bytes.
        if len(password.encode("utf-8")) > MAX_PASSWORD_BYTES:
            raise ValueError(f"Password must be at most {MAX_PASSWORD_BYTES} bytes long")
        return password


class UserOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)  # lets FastAPI build this from a User row

    id: int
    name: str
    email: str


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GroupCreate(BaseModel):
    name: Name = Field(max_length=100)


class MemberAdd(BaseModel):
    email: Email


class GroupSummary(BaseModel):
    """One row in the "my groups" list."""

    id: int
    name: str
    member_count: int


class GroupDetail(BaseModel):
    """One opened group, with its members."""

    id: int
    name: str
    created_by_id: int
    members: list[UserOut]
