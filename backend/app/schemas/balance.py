from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr


class MemberBalanceResponse(BaseModel):
    """Computed financial position of a user within a group (in integer paise)."""

    model_config = ConfigDict(from_attributes=True)

    user_id: int
    name: str
    email: EmailStr
    is_current_member: bool
    total_paid: int
    total_owed: int
    expense_net_balance: int
    settlements_paid: int
    settlements_received: int
    net_balance: int
    status: Literal["creditor", "debtor", "settled"]


class GroupBalancesResponse(BaseModel):
    """Complete dynamically computed balances for all members of a group."""

    group_id: int
    group_name: str
    total_group_spend: int
    expense_count: int
    completed_settlement_count: int
    pending_settlement_count: int
    balance_sum_check: int
    members: list[MemberBalanceResponse]


class MyBalanceResponse(BaseModel):
    """Authenticated user's balance summary inside a specific group."""

    group_id: int
    group_name: str
    total_group_spend: int
    balance: MemberBalanceResponse


class SuggestedDebtResponse(BaseModel):
    """Suggested unpaid transfer from a debtor to a creditor (integer paise)."""

    from_user_id: int
    from_user_name: str
    from_user_email: EmailStr
    to_user_id: int
    to_user_name: str
    to_user_email: EmailStr
    amount: int
    status: Literal["suggested"] = "suggested"


class GroupDebtsResponse(BaseModel):
    """Simplified debt suggestions derived from final group balances."""

    group_id: int
    group_name: str
    is_settled: bool
    transaction_count: int
    total_outstanding_amount: int
    algorithm: Literal["settled", "exact_dp", "greedy_fallback"] = "exact_dp"
    exact_optimal: bool = True
    note: str = (
        "Suggested payments to settle outstanding balances. "
        "These are unpaid debts, not completed payments."
    )
    suggestions: list[SuggestedDebtResponse]
