from datetime import datetime
from typing import Literal

from pydantic import (
    BaseModel,
    EmailStr,
    Field,
    StrictInt,
    field_validator,
    model_validator,
)


class SignupRequest(BaseModel):
    name: str = Field(max_length=100)
    email: EmailStr
    password: str = Field(min_length=8)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("name must not be empty or whitespace only")
        return value

    # mode="before" runs BEFORE EmailStr validation, so " Alice@IITR.ac.in "
    # becomes "alice@iitr.ac.in" instead of failing with 422
    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()
        return value

    @field_validator("password")
    @classmethod
    def reject_blank_password(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("password must not be blank or whitespace only")
        return value


class UserResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    created_at: datetime


class LoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1)

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()
        return value


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"


class GroupCreateRequest(BaseModel):
    name: str = Field(max_length=100)

    # mode="before" strips first, so the 100-char limit applies to the trimmed name
    @field_validator("name", mode="before")
    @classmethod
    def strip_and_reject_blank(cls, v):
        if isinstance(v, str):
            v = v.strip()
            if not v:
                raise ValueError("name must not be blank")
        return v


class GroupResponse(BaseModel):
    id: int
    name: str
    created_by: int
    created_at: datetime


class GroupMemberAddRequest(BaseModel):
    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value):
        if isinstance(value, str):
            return value.strip().lower()
        return value


class GroupMemberResponse(BaseModel):
    id: int
    name: str
    email: EmailStr
    joined_at: datetime


class ExpenseSplitInput(BaseModel):
    user_id: StrictInt = Field(gt=0)
    value: StrictInt = Field(ge=0)


class ExpenseWriteRequest(BaseModel):
    description: str = Field(max_length=200)
    amount_paise: StrictInt = Field(gt=0)
    paid_by: StrictInt = Field(gt=0)
    split_type: Literal["equal", "exact", "percentage"]
    participant_ids: list[StrictInt] | None = None
    splits: list[ExpenseSplitInput] | None = None

    @field_validator("description", mode="before")
    @classmethod
    def strip_and_reject_blank_description(cls, value):
        if isinstance(value, str):
            value = value.strip()
            if not value:
                raise ValueError("description must not be blank")
        return value

    @model_validator(mode="after")
    def validate_split_fields(self):
        if self.split_type == "equal":
            if self.splits is not None:
                raise ValueError("splits must be omitted when split_type is 'equal'")
            if not self.participant_ids:
                raise ValueError(
                    "participant_ids must be a non-empty list when split_type is 'equal'"
                )
            if any(uid <= 0 for uid in self.participant_ids):
                raise ValueError("participant_ids must contain positive integers")
            if len(set(self.participant_ids)) != len(self.participant_ids):
                raise ValueError("participant_ids must not contain duplicates")
        else:
            if self.participant_ids is not None:
                raise ValueError(
                    "participant_ids must be omitted for 'exact' and 'percentage' splits"
                )
            if not self.splits:
                raise ValueError(
                    "splits must be a non-empty list for 'exact' and 'percentage' splits"
                )
            uids = [item.user_id for item in self.splits]
            if len(set(uids)) != len(uids):
                raise ValueError("splits must not contain duplicate user_ids")
        return self


class ExpenseSplitResponse(BaseModel):
    user_id: int
    amount_paise: int


class ExpenseResponse(BaseModel):
    id: int
    group_id: int
    paid_by: int
    amount_paise: int
    split_type: Literal["equal", "exact", "percentage"]
    description: str
    created_at: datetime
    splits: list[ExpenseSplitResponse]


class MemberBalanceResponse(BaseModel):
    user_id: int
    name: str
    email: EmailStr
    total_paid_paise: int
    total_owed_paise: int
    net_balance_paise: int
