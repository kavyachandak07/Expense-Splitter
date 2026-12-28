from datetime import date, datetime
from decimal import Decimal, InvalidOperation

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StrictInt,
    field_validator,
    model_validator,
)

from app.models.expense import SplitType

PERCENTAGE_TOTAL = Decimal("100.00")
# Safe upper bound well below signed MySQL BIGINT max (9,223,372,036,854,775,807).
MAX_PAISE_AMOUNT = 100_000_000_000_000


def _clean_required_description(value: str) -> str:
    cleaned = value.strip()
    if not cleaned:
        raise ValueError("Expense description must not be empty.")
    return cleaned


def _clean_optional_notes(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _parse_percentage(value: object) -> Decimal | None:
    if value is None:
        return None
    if isinstance(value, bool):
        raise ValueError("Percentage must be a number, not a boolean.")
    if not isinstance(value, (int, float, str, Decimal)):
        raise ValueError("Percentage must be a valid decimal number.")

    try:
        dec = Decimal(str(value).strip())
    except InvalidOperation as exc:
        raise ValueError("Percentage must be a valid decimal number.") from exc

    if not dec.is_finite():
        raise ValueError("Percentage must be a finite number.")
    if dec < Decimal("0") or dec > Decimal("100"):
        raise ValueError("Percentage must be between 0 and 100.")

    try:
        normalized = dec.normalize()
        exponent = normalized.as_tuple().exponent
        if isinstance(exponent, int) and exponent < -2:
            raise ValueError("Percentage can have at most 2 decimal places.")
        return dec.quantize(Decimal("0.01"))
    except InvalidOperation as exc:
        raise ValueError("Percentage must be a valid decimal number.") from exc


def _validate_unique_user_ids(user_ids: list[int], label: str) -> None:
    seen: set[int] = set()
    for user_id in user_ids:
        if user_id in seen:
            raise ValueError(f"Duplicate {label} user_id {user_id} is not allowed.")
        seen.add(user_id)


def _validate_splits_for_type(
    split_type: SplitType,
    splits: list["ExpenseSplitInput"],
    total_amount: int | None,
) -> None:
    _validate_unique_user_ids([s.user_id for s in splits], "split participant")

    if split_type == SplitType.EQUAL:
        for s in splits:
            if s.owed_amount is not None:
                raise ValueError(
                    "Do not specify owed_amount for equal splits; amounts are computed automatically."
                )
            if s.percentage is not None:
                raise ValueError(
                    "Do not specify percentage for equal splits; shares are divided equally."
                )
        return

    if split_type == SplitType.PERCENTAGE:
        total_pct = Decimal("0.00")
        for s in splits:
            if s.percentage is None:
                raise ValueError(
                    "Each participant must include a percentage for percentage splits."
                )
            if s.owed_amount is not None:
                raise ValueError(
                    "Do not specify owed_amount for percentage splits; amounts are computed from percentages."
                )
            total_pct += s.percentage
        if total_pct != PERCENTAGE_TOTAL:
            raise ValueError(
                f"Split percentages must total exactly 100% (got {total_pct}%)."
            )
        return

    if split_type == SplitType.CUSTOM:
        total_owed = 0
        for s in splits:
            if s.owed_amount is None:
                raise ValueError(
                    "Each participant must include owed_amount (in paise) for custom splits."
                )
            if s.percentage is not None:
                raise ValueError(
                    "Do not specify percentage for custom splits."
                )
            total_owed += s.owed_amount
        if total_amount is not None and total_owed != total_amount:
            raise ValueError(
                f"Custom split amounts must sum to the expense total ({total_amount} paise; got {total_owed} paise)."
            )


class ExpensePayerInput(BaseModel):
    """Payer contribution toward an expense, in integer paise."""

    user_id: StrictInt = Field(..., gt=0, description="ID of the paying group member.")
    paid_amount: StrictInt = Field(
        ...,
        gt=0,
        le=MAX_PAISE_AMOUNT,
        description="Amount paid by this member in integer paise (must be > 0).",
    )


class ExpenseSplitInput(BaseModel):
    """Participant share specification for an expense."""

    user_id: StrictInt = Field(
        ...,
        gt=0,
        description="ID of the participating group member.",
    )
    owed_amount: StrictInt | None = Field(
        default=None,
        ge=0,
        le=MAX_PAISE_AMOUNT,
        description="Individual owed amount in integer paise (required for custom splits).",
    )
    percentage: Decimal | None = Field(
        default=None,
        description="Percentage share (0-100, up to 2 decimal places; required for percentage splits).",
    )

    @field_validator("percentage", mode="before")
    @classmethod
    def validate_percentage(cls, value: object) -> Decimal | None:
        """Parse and validate exact percentage values with at most 2 decimal places."""
        return _parse_percentage(value)


class ExpenseCreate(BaseModel):
    """Schema for creating a new shared expense inside a group."""

    description: str = Field(..., min_length=1, max_length=255)
    total_amount: StrictInt = Field(
        ...,
        gt=0,
        le=MAX_PAISE_AMOUNT,
        description="Total expense amount in integer paise (must be > 0).",
    )
    category_id: StrictInt | None = Field(
        default=None,
        gt=0,
        description="Optional ID of an expense category.",
    )
    expense_date: date = Field(..., description="Date the expense occurred (YYYY-MM-DD).")
    notes: str | None = Field(
        default=None,
        max_length=5000,
        description="Optional additional notes for the expense.",
    )
    payers: list[ExpensePayerInput] = Field(
        ...,
        min_length=1,
        description="One or more group members who paid for the expense.",
    )
    split_type: SplitType = Field(
        ...,
        description="Split method: 'equal', 'percentage', or 'custom'.",
    )
    splits: list[ExpenseSplitInput] = Field(
        ...,
        min_length=1,
        description="One or more group members sharing the expense.",
    )

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str) -> str:
        """Trim whitespace and reject blank descriptions."""
        return _clean_required_description(value)

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, value: str | None) -> str | None:
        """Normalize optional notes text."""
        return _clean_optional_notes(value)

    @model_validator(mode="after")
    def validate_payers_and_splits(self) -> "ExpenseCreate":
        """Enforce unique participants, payer sum equality, and split-type rules."""
        _validate_unique_user_ids([p.user_id for p in self.payers], "payer")
        total_paid = sum(p.paid_amount for p in self.payers)
        if total_paid != self.total_amount:
            raise ValueError(
                f"Total payer contributions ({total_paid} paise) must equal the expense total ({self.total_amount} paise)."
            )

        _validate_splits_for_type(self.split_type, self.splits, self.total_amount)
        return self


class ExpenseUpdate(BaseModel):
    """Schema for partially updating an expense, its payers, and/or its splits."""

    description: str | None = Field(default=None, min_length=1, max_length=255)
    total_amount: StrictInt | None = Field(
        default=None,
        gt=0,
        le=MAX_PAISE_AMOUNT,
        description="Updated total expense amount in integer paise (must be > 0).",
    )
    category_id: StrictInt | None = Field(
        default=None,
        gt=0,
        description="Updated category ID (pass null to clear).",
    )
    expense_date: date | None = Field(default=None)
    notes: str | None = Field(default=None, max_length=5000)
    payers: list[ExpensePayerInput] | None = Field(default=None, min_length=1)
    split_type: SplitType | None = Field(default=None)
    splits: list[ExpenseSplitInput] | None = Field(default=None, min_length=1)

    @field_validator("description")
    @classmethod
    def validate_description(cls, value: str | None) -> str | None:
        """Trim whitespace and reject blank descriptions when provided."""
        if value is None:
            return None
        return _clean_required_description(value)

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, value: str | None) -> str | None:
        """Normalize optional notes text."""
        return _clean_optional_notes(value)

    @model_validator(mode="after")
    def validate_update_payload(self) -> "ExpenseUpdate":
        """Reject empty updates, explicit nulls on required fields, and invalid duplicates."""
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided for update.")

        non_nullable_fields = (
            "description",
            "total_amount",
            "expense_date",
            "payers",
            "split_type",
            "splits",
        )
        for field_name in non_nullable_fields:
            if field_name in self.model_fields_set and getattr(self, field_name) is None:
                raise ValueError(f"{field_name} cannot be null.")

        if self.payers is not None:
            _validate_unique_user_ids([p.user_id for p in self.payers], "payer")
            if self.total_amount is not None:
                total_paid = sum(p.paid_amount for p in self.payers)
                if total_paid != self.total_amount:
                    raise ValueError(
                        f"Total payer contributions ({total_paid} paise) must equal the expense total ({self.total_amount} paise)."
                    )

        if self.splits is not None:
            _validate_unique_user_ids(
                [s.user_id for s in self.splits], "split participant"
            )
            if self.split_type is not None:
                _validate_splits_for_type(
                    self.split_type, self.splits, self.total_amount
                )

        return self


class ExpenseCategoryResponse(BaseModel):
    """Expense category metadata."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str


class ExpensePayerResponse(BaseModel):
    """Serialized payer record including basic user display info."""

    model_config = ConfigDict(from_attributes=True)

    user_id: int
    name: str
    email: EmailStr
    paid_amount: int


class ExpenseSplitResponse(BaseModel):
    """Serialized split participant record including owed amount in paise."""

    model_config = ConfigDict(from_attributes=True)

    user_id: int
    name: str
    email: EmailStr
    owed_amount: int
    percentage: Decimal | None = None
    split_type: SplitType


class ExpenseResponse(BaseModel):
    """Full expense representation with payers and split allocations."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    group_id: int
    description: str
    total_amount: int
    category_id: int | None
    category_name: str | None
    created_by: int
    created_by_name: str
    expense_date: date
    notes: str | None
    split_type: SplitType
    payers: list[ExpensePayerResponse]
    splits: list[ExpenseSplitResponse]
    created_at: datetime
    updated_at: datetime


class ExpenseListResponse(BaseModel):
    """Paginated list of expenses for a group."""

    items: list[ExpenseResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
