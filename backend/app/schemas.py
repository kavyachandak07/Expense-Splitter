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


class UserCreate(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=80)]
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
