from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models.user import User
from app.schemas.expense import (
    ExpenseCategoryResponse,
    ExpenseResponse,
    ExpenseUpdate,
)
from app.services import expense_service
from app.services.expense_service import (
    ExpenseCategoryNotFoundError,
    ExpenseGroupNotFoundError,
    ExpenseNotFoundError,
    ExpensePermissionError,
    ExpenseServiceError,
    ExpenseValidationError,
)

router = APIRouter()


def handle_expense_error(exc: ExpenseServiceError) -> HTTPException:
    """Translate domain expense errors to appropriate HTTP status codes."""
    if isinstance(
        exc,
        (
            ExpenseNotFoundError,
            ExpenseGroupNotFoundError,
            ExpenseCategoryNotFoundError,
        ),
    ):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, ExpensePermissionError):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    if isinstance(exc, ExpenseValidationError):
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected expense operation error.",
    )


@router.get(
    "/categories",
    response_model=list[ExpenseCategoryResponse],
    status_code=status.HTTP_200_OK,
    summary="List available expense categories",
)
def list_expense_categories(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ExpenseCategoryResponse]:
    """Return all expense categories available for tagging shared expenses."""
    return expense_service.list_categories(db)


@router.get(
    "/{expense_id}",
    response_model=ExpenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Get expense details",
)
def get_expense(
    expense_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Return full expense details including payers and splits (group members only)."""
    try:
        return expense_service.get_expense(db, current_user, expense_id)
    except ExpenseServiceError as exc:
        raise handle_expense_error(exc) from exc


@router.patch(
    "/{expense_id}",
    response_model=ExpenseResponse,
    status_code=status.HTTP_200_OK,
    summary="Update an expense",
)
def update_expense(
    expense_id: int,
    payload: ExpenseUpdate,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ExpenseResponse:
    """Update expense metadata, payers, and/or splits (creator or group admin only)."""
    try:
        return expense_service.update_expense(db, current_user, expense_id, payload)
    except ExpenseServiceError as exc:
        raise handle_expense_error(exc) from exc


@router.delete(
    "/{expense_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete an expense",
)
def delete_expense(
    expense_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    """Delete an expense and its payer/split records (creator or group admin only)."""
    try:
        expense_service.delete_expense(db, current_user, expense_id)
    except ExpenseServiceError as exc:
        raise handle_expense_error(exc) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
