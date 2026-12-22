import re
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

UPI_ID_REGEX = re.compile(r"^[a-zA-Z0-9._-]{2,256}@[a-zA-Z0-9]{2,64}$")
GroupCategory = Literal["Room", "Mess / Canteen", "Trip", "Club", "Other"]


def _normalize_email(value: EmailStr | str) -> str:
    return str(value).strip().lower()


def _clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _validate_upi_id(value: str | None) -> str | None:
    cleaned = _clean_optional_text(value)
    if cleaned is None:
        return None
    if not UPI_ID_REGEX.match(cleaned):
        raise ValueError("Enter a valid UPI ID (e.g. name@oksbi)")
    return cleaned


def _require_non_blank(value: str, field_name: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError(f"{field_name} cannot be blank")
    return cleaned


class HealthResponse(BaseModel):
    status: str


class UserCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)
    upi_id: str | None = Field(default=None, max_length=100)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _require_non_blank(v, "Name")

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: EmailStr) -> str:
        return _normalize_email(v)

    @field_validator("upi_id")
    @classmethod
    def validate_upi_id(cls, v: str | None) -> str | None:
        return _validate_upi_id(v)


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1)

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: EmailStr) -> str:
        return _normalize_email(v)


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=100)
    upi_id: str | None = Field(default=None, max_length=100)

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str | None) -> str | None:
        if v is None:
            return None
        return _require_non_blank(v, "Name")

    @field_validator("upi_id")
    @classmethod
    def validate_upi_id(cls, v: str | None) -> str | None:
        return _validate_upi_id(v)


class UserOut(BaseModel):
    id: int
    name: str
    email: str
    upi_id: str | None
    created_at: datetime

    # Omit password_hash when serializing User ORM rows to JSON.
    model_config = ConfigDict(from_attributes=True)


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserOut


class GroupCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=100)
    description: str | None = Field(default=None, max_length=255)
    category: GroupCategory = "Other"

    @field_validator("name")
    @classmethod
    def validate_name(cls, v: str) -> str:
        return _require_non_blank(v, "Group name")

    @field_validator("description")
    @classmethod
    def validate_description(cls, v: str | None) -> str | None:
        return _clean_optional_text(v)


class JoinGroupRequest(BaseModel):
    invite_code: str = Field(..., max_length=20)

    @field_validator("invite_code")
    @classmethod
    def normalize_invite_code(cls, v: str) -> str:
        cleaned = v.strip().upper()
        if len(cleaned) != 6:
            raise ValueError("Invite code must be 6 characters")
        return cleaned


class AddMemberRequest(BaseModel):
    email: EmailStr

    @field_validator("email")
    @classmethod
    def validate_email(cls, v: EmailStr) -> str:
        return _normalize_email(v)


class GroupMemberOut(BaseModel):
    id: int
    name: str
    email: str
    upi_id: str | None
    joined_at: datetime


class GroupOut(BaseModel):
    id: int
    name: str
    description: str | None
    category: str
    invite_code: str
    created_by: int
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class GroupSummaryOut(GroupOut):
    member_count: int


class GroupDetailOut(GroupOut):
    members: list[GroupMemberOut]


class ExpenseSplitOut(BaseModel):
    id: int
    expense_id: int
    user_id: int
    owed_paise: int

    model_config = ConfigDict(from_attributes=True)


class ExpenseOut(BaseModel):
    id: int
    group_id: int
    paid_by_user_id: int
    description: str
    amount_paise: int
    split_type: str
    created_at: datetime
    splits: list[ExpenseSplitOut] = []

    model_config = ConfigDict(from_attributes=True)
