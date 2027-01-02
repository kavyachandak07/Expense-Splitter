from datetime import datetime
from typing import Literal
import uuid

from pydantic import BaseModel, Field, field_validator

SplitType = Literal["equal", "exact", "percentage"]
MAX_AMOUNT_PAISE = 100_000_000_000_000  # ₹10^12 cap well inside signed 64-bit BIGINT


class ExpenseSplitInput(BaseModel):
    user_id: uuid.UUID
    amount_paise: int | None = Field(default=None, ge=0, le=MAX_AMOUNT_PAISE)
    percentage_bps: int | None = Field(default=None, ge=0, le=10_000)


class ExpenseCreateRequest(BaseModel):
    title: str = Field(min_length=1, max_length=200)
    amount_paise: int = Field(gt=0, le=MAX_AMOUNT_PAISE)
    paid_by: uuid.UUID
    split_type: SplitType
    participant_ids: list[uuid.UUID] | None = None
    splits: list[ExpenseSplitInput] | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Expense title cannot be blank")
        return cleaned


class ExpenseUpdateRequest(ExpenseCreateRequest):
    """Schema for full atomic replacement of an expense and its splits."""


class ExpenseSplitResponse(BaseModel):
    user_id: uuid.UUID
    user_name: str
    amount_paise: int
    percentage_bps: int | None


class ExpenseResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    paid_by: uuid.UUID
    paid_by_name: str
    title: str
    amount_paise: int
    split_type: SplitType
    is_locked: bool = False
    lock_reason: str | None = None
    created_at: datetime
    updated_at: datetime
    splits: list[ExpenseSplitResponse]
