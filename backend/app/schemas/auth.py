from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class UserCreate(BaseModel):
    """Schema for registering a new user account."""

    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        """Strip whitespace and ensure name is not blank."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Name must not be empty.")
        return cleaned

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address to lowercase."""
        return str(value).strip().lower()


class UserLogin(BaseModel):
    """Schema for authenticating a user with email and password."""

    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address to lowercase."""
        return str(value).strip().lower()


class UserResponse(BaseModel):
    """Public user profile returned by API endpoints (excludes password_hash)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: EmailStr
    created_at: datetime
    updated_at: datetime


class TokenResponse(BaseModel):
    """JWT access token response returned upon successful authentication."""

    access_token: str
    token_type: str = "bearer"


class ForgotPasswordRequest(BaseModel):
    """Schema for requesting a password reset email."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: EmailStr) -> str:
        """Normalize email address to lowercase."""
        return str(value).strip().lower()


class ResetPasswordRequest(BaseModel):
    """Schema for resetting a password with a valid reset token."""

    token: str = Field(..., min_length=1, max_length=512)
    new_password: str = Field(..., min_length=8, max_length=128)

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: str) -> str:
        """Strip whitespace and ensure token is not blank."""
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Reset token must not be empty.")
        return cleaned


class MessageResponse(BaseModel):
    """Generic message response schema."""

    message: str
