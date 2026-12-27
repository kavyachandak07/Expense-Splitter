from datetime import datetime

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    StrictInt,
    field_validator,
    model_validator,
)

from app.models.settlement import SettlementInitiatedBy, SettlementStatus
from app.schemas.expense import MAX_PAISE_AMOUNT


def _clean_optional_notes(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class SettlementCreate(BaseModel):
    """Schema for recording a new settlement payment between two group members."""

    payer_id: StrictInt = Field(
        ...,
        gt=0,
        description="User ID of the member making the payment (debtor).",
    )
    receiver_id: StrictInt = Field(
        ...,
        gt=0,
        description="User ID of the member receiving the payment (creditor).",
    )
    amount: StrictInt = Field(
        ...,
        gt=0,
        le=MAX_PAISE_AMOUNT,
        description="Payment amount in integer paise (must be > 0).",
    )
    status: SettlementStatus = Field(
        default=SettlementStatus.PENDING,
        description="Initial status. Must be 'pending' until the counterparty confirms.",
    )
    initiated_by_role: SettlementInitiatedBy | None = Field(
        default=None,
        description=(
            "Perspective initiating the record ('payer' or 'receiver'). "
            "Derived authoritatively from the authenticated user and participant IDs "
            "when initiated by payer or receiver (contradictory values are rejected). "
            "Required when a group admin initiates on behalf of two other members."
        ),
    )
    settled_at: datetime | None = Field(
        default=None,
        description="Cannot be provided on creation; set automatically upon confirmation.",
    )
    notes: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional payment reference or note.",
    )

    @field_validator("notes")
    @classmethod
    def validate_notes(cls, value: str | None) -> str | None:
        """Normalize optional notes text."""
        return _clean_optional_notes(value)

    @model_validator(mode="after")
    def validate_create_rules(self) -> "SettlementCreate":
        """Enforce distinct users and mandatory pending status on creation."""
        if self.payer_id == self.receiver_id:
            raise ValueError("Payer and receiver must be different users.")
        if self.status != SettlementStatus.PENDING:
            raise ValueError(
                "All new settlements must start in 'pending' status until the receiver confirms receipt."
            )
        if self.settled_at is not None:
            raise ValueError("settled_at cannot be set for a pending settlement.")
        return self


class SettlementUpdate(BaseModel):
    """Schema for confirming receipt, cancelling a pending settlement, or updating notes."""

    status: SettlementStatus | None = Field(
        default=None,
        description="Target settlement status ('completed' or 'cancelled').",
    )
    settled_at: datetime | None = Field(
        default=None,
        description="Optional payment timestamp when the receiver confirms receipt.",
    )
    notes: str | None = Field(
        default=None,
        max_length=2000,
        description="Updated optional payment note (pass null to clear).",
    )
    cancellation_reason: str | None = Field(
        default=None,
        max_length=2000,
        description="Optional reason when cancelling a pending settlement.",
    )

    @field_validator("notes", "cancellation_reason")
    @classmethod
    def validate_optional_text(cls, value: str | None) -> str | None:
        """Normalize optional text fields."""
        return _clean_optional_notes(value)

    @model_validator(mode="after")
    def validate_update_payload(self) -> "SettlementUpdate":
        """Reject empty updates, null status, and misplaced cancellation reasons."""
        if not self.model_fields_set:
            raise ValueError("At least one field must be provided for update.")
        if "status" in self.model_fields_set and self.status is None:
            raise ValueError("status cannot be null.")
        if (
            "cancellation_reason" in self.model_fields_set
            and self.cancellation_reason is not None
            and self.status != SettlementStatus.CANCELLED
        ):
            raise ValueError(
                "cancellation_reason can only be provided when cancelling a settlement."
            )
        return self


class SettlementResponse(BaseModel):
    """Serialized settlement record including participant display information."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    group_id: int
    group_name: str
    payer_id: int
    payer_name: str
    payer_email: EmailStr
    receiver_id: int
    receiver_name: str
    receiver_email: EmailStr
    amount: int
    status: SettlementStatus
    initiated_by_role: SettlementInitiatedBy
    expected_confirmer_id: int
    settled_at: datetime | None
    confirmed_by: int | None
    confirmed_by_name: str | None
    confirmed_at: datetime | None
    cancelled_by: int | None
    cancelled_by_name: str | None
    cancelled_at: datetime | None
    cancellation_reason: str | None
    notes: str | None
    created_by: int | None
    created_by_name: str | None
    created_at: datetime
    updated_at: datetime


class SettlementListResponse(BaseModel):
    """Paginated list of settlements for a group."""

    items: list[SettlementResponse]
    total: int
    page: int
    page_size: int
    total_pages: int
