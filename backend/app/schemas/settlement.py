from datetime import datetime
import uuid

from pydantic import BaseModel, EmailStr, Field, model_validator

from app.schemas.expense import MAX_AMOUNT_PAISE


class MemberBalanceResponse(BaseModel):
    user_id: uuid.UUID
    name: str
    email: EmailStr
    upi_id: str | None
    net_balance_paise: int


class SimplifiedTransferResponse(BaseModel):
    payer_id: uuid.UUID
    payer_name: str
    payee_id: uuid.UUID
    payee_name: str
    payee_upi_id: str | None
    amount_paise: int


class GroupBalancesResponse(BaseModel):
    group_id: uuid.UUID
    balances: list[MemberBalanceResponse]
    simplified_transfers: list[SimplifiedTransferResponse]


class SettlementCreateRequest(BaseModel):
    payer_id: uuid.UUID
    payee_id: uuid.UUID
    amount_paise: int = Field(gt=0, le=MAX_AMOUNT_PAISE)

    @model_validator(mode="after")
    def validate_distinct_parties(self) -> "SettlementCreateRequest":
        if self.payer_id == self.payee_id:
            raise ValueError("payer_id and payee_id must be distinct")
        return self


class SettlementResponse(BaseModel):
    id: uuid.UUID
    group_id: uuid.UUID
    payer_id: uuid.UUID
    payer_name: str
    payee_id: uuid.UUID
    payee_name: str
    amount_paise: int
    created_at: datetime
