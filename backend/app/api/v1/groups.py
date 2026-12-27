from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.api.v1.expenses import handle_expense_error
from app.api.v1.settlements import handle_settlement_error
from app.models.settlement import SettlementInitiatedBy, SettlementStatus
from app.models.user import User
from app.schemas.balance import (
    GroupBalancesResponse,
    GroupDebtsResponse,
    MyBalanceResponse,
)
from app.schemas.expense import ExpenseCreate, ExpenseListResponse, ExpenseResponse
from app.schemas.group import (
    GroupCreate,
    GroupDetailResponse,
    GroupMemberAdd,
    GroupMemberResponse,
    GroupSummaryResponse,
    GroupUpdate,
)
from app.schemas.settlement import (
    SettlementCreate,
    SettlementListResponse,
    SettlementResponse,
)
from app.services import (
    balance_service,
    debt_simplification_service,
    email_service,
    expense_service,
    group_service,
    settlement_service,
)
from app.services.balance_service import (
    BalanceGroupNotFoundError,
    BalancePermissionError,
    BalanceServiceError,
)
from app.services.expense_service import ExpenseServiceError
from app.services.settlement_service import SettlementServiceError
from app.services.group_service import (
    DuplicateGroupMemberError,
    GroupAdminRequiredError,
    GroupHasFinancialRecordsError,
    GroupMemberNotFoundError,
    GroupMembershipRequiredError,
    GroupNotFoundError,
    GroupServiceError,
    LastAdminRemovalError,
    TargetUserNotFoundError,
)

router = APIRouter()


def _handle_group_error(exc: GroupServiceError) -> HTTPException:
    if isinstance(
        exc,
        (GroupNotFoundError, TargetUserNotFoundError, GroupMemberNotFoundError),
    ):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, (GroupMembershipRequiredError, GroupAdminRequiredError)):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    if isinstance(exc, (DuplicateGroupMemberError, GroupHasFinancialRecordsError)):
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    if isinstance(exc, LastAdminRemovalError):
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected group operation error.",
    )


@router.post(
    "/",
    response_model=GroupDetailResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new group",
)
def create_group(
    payload: GroupCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Create a group and assign the authenticated creator as admin."""
    return group_service.create_group(db, current_user, payload)


@router.get(
    "/",
    response_model=list[GroupSummaryResponse],
    status_code=status.HTTP_200_OK,
    summary="List authenticated user's groups",
)
def list_groups(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[GroupSummaryResponse]:
    """Return all groups the authenticated user belongs to."""
    return group_service.list_user_groups(db, current_user)


@router.get(
    "/{group_id}",
    response_model=GroupDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Get group details and members",
)
def get_group(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Return group metadata and member list (members only)."""
    try:
        return group_service.get_group_details(db, current_user, group_id)
    except GroupServiceError as exc:
        raise _handle_group_error(exc) from exc


@router.post(
    "/{group_id}/members",
    response_model=GroupMemberResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a registered user to a group",
)
def add_member(
    group_id: int,
    payload: GroupMemberAdd,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupMemberResponse:
    """Add an existing user by email as a group member (admin only)."""
    try:
        return group_service.add_group_member(db, current_user, group_id, payload)
    except GroupServiceError as exc:
        raise _handle_group_error(exc) from exc


@router.delete(
    "/{group_id}/members/{user_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a member from a group",
)
def remove_member(
    group_id: int,
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Remove a member from the group (admin only; cannot remove last admin)."""
    try:
        group_service.remove_group_member(db, current_user, group_id, user_id)
    except GroupServiceError as exc:
        raise _handle_group_error(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch(
    "/{group_id}",
    response_model=GroupDetailResponse,
    status_code=status.HTTP_200_OK,
    summary="Update group details",
)
def update_group(
    group_id: int,
    payload: GroupUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDetailResponse:
    """Update a group's name or description (admin only)."""
    try:
        return group_service.update_group(db, current_user, group_id, payload)
    except GroupServiceError as exc:
        raise _handle_group_error(exc) from exc


@router.delete(
    "/{group_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a group",
)
def delete_group(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete a group with no recorded expenses or settlements (admin only)."""
    try:
        group_service.delete_group(db, current_user, group_id)
    except GroupServiceError as exc:
        raise _handle_group_error(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


def _handle_balance_error(exc: BalanceServiceError) -> HTTPException:
    if isinstance(exc, BalanceGroupNotFoundError):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, BalancePermissionError):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected balance calculation error.",
    )


@router.get(
    "/{group_id}/balances",
    response_model=GroupBalancesResponse,
    status_code=status.HTTP_200_OK,
    tags=["Balances"],
    summary="Calculate net balances for a group",
)
def get_group_balances(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupBalancesResponse:
    """Return dynamically calculated balances including completed settlements (members only)."""
    try:
        return balance_service.get_group_balances(db, current_user, group_id)
    except BalanceServiceError as exc:
        raise _handle_balance_error(exc) from exc


@router.get(
    "/{group_id}/balances/me",
    response_model=MyBalanceResponse,
    status_code=status.HTTP_200_OK,
    tags=["Balances"],
    summary="Get authenticated member's balance in a group",
)
def get_my_group_balance(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MyBalanceResponse:
    """Return the authenticated user's balance summary inside the group."""
    try:
        return balance_service.get_my_group_balance(db, current_user, group_id)
    except BalanceServiceError as exc:
        raise _handle_balance_error(exc) from exc


@router.get(
    "/{group_id}/debts",
    response_model=GroupDebtsResponse,
    status_code=status.HTTP_200_OK,
    tags=["Balances"],
    summary="Get simplified debt suggestions for a group",
)
def get_group_debts(
    group_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> GroupDebtsResponse:
    """Return simplified unpaid payment suggestions computed from final balances."""
    try:
        return debt_simplification_service.get_group_simplified_debts(
            db, current_user, group_id
        )
    except BalanceServiceError as exc:
        raise _handle_balance_error(exc) from exc


@router.post(
    "/{group_id}/settlements",
    response_model=SettlementResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Settlements"],
    summary="Record a settlement payment in a group",
)
def create_group_settlement(
    group_id: int,
    payload: SettlementCreate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Record a pending settlement (payer, receiver, or group admin on either's behalf)."""
    try:
        result = settlement_service.create_settlement(
            db, current_user, group_id, payload
        )
    except SettlementServiceError as exc:
        raise handle_settlement_error(exc) from exc

    if result.initiated_by_role == SettlementInitiatedBy.RECEIVER:
        to_email = str(result.payer_email)
        recipient_name = result.payer_name
    else:
        to_email = str(result.receiver_email)
        recipient_name = result.receiver_name

    background_tasks.add_task(
        email_service.send_settlement_pending_email,
        to_email=to_email,
        recipient_name=recipient_name,
        payer_name=result.payer_name,
        receiver_name=result.receiver_name,
        initiated_by_role=result.initiated_by_role.value,
        group_id=result.group_id,
        group_name=result.group_name,
        amount_paise=result.amount,
        recorded_by_name=result.created_by_name,
        notes=result.notes,
    )
    return result


@router.get(
    "/{group_id}/settlements",
    response_model=SettlementListResponse,
    status_code=status.HTTP_200_OK,
    tags=["Settlements"],
    summary="List settlements in a group",
)
def list_group_settlements(
    group_id: int,
    status_filter: SettlementStatus | None = Query(
        default=None,
        alias="status",
        description="Optional status filter: 'pending', 'completed', or 'cancelled'.",
    ),
    page: int = Query(default=1, ge=1, description="1-based page number."),
    page_size: int = Query(
        default=20,
        ge=1,
        le=100,
        description="Number of settlements per page (max 100).",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementListResponse:
    """Return paginated settlement history for the group (members only)."""
    try:
        return settlement_service.list_group_settlements(
            db,
            current_user,
            group_id,
            status_filter=status_filter,
            page=page,
            page_size=page_size,
        )
    except SettlementServiceError as exc:
        raise handle_settlement_error(exc) from exc


@router.post(
    "/{group_id}/expenses",
    response_model=ExpenseResponse,
    status_code=status.HTTP_201_CREATED,
    tags=["Expenses"],
    summary="Create an expense in a group",
)
def create_group_expense(
    group_id: int,
    payload: ExpenseCreate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Create a shared expense with one or more payers and splits (group members only)."""
    try:
        return expense_service.create_expense(db, current_user, group_id, payload)
    except ExpenseServiceError as exc:
        raise handle_expense_error(exc) from exc


@router.get(
    "/{group_id}/expenses",
    response_model=ExpenseListResponse,
    status_code=status.HTTP_200_OK,
    tags=["Expenses"],
    summary="List expenses in a group",
)
def list_group_expenses(
    group_id: int,
    page: int = Query(default=1, ge=1, description="1-based page number."),
    page_size: int = Query(
        default=20,
        ge=1,
        le=100,
        description="Number of expenses to return per page (max 100).",
    ),
    category_id: int | None = Query(
        default=None,
        gt=0,
        description="Optional category ID to filter expenses.",
    ),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseListResponse:
    """Return a paginated list of expenses belonging to the group (members only)."""
    try:
        return expense_service.list_group_expenses(
            db,
            current_user,
            group_id,
            page=page,
            page_size=page_size,
            category_id=category_id,
        )
    except ExpenseServiceError as exc:
        raise handle_expense_error(exc) from exc
