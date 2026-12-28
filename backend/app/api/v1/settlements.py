from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models.settlement import SettlementInitiatedBy, SettlementStatus
from app.models.user import User
from app.schemas.settlement import SettlementResponse, SettlementUpdate
from app.services import email_service, settlement_service
from app.services.settlement_service import (
    SettlementConflictError,
    SettlementGroupNotFoundError,
    SettlementNotFoundError,
    SettlementPermissionError,
    SettlementServiceError,
    SettlementValidationError,
)

router = APIRouter()


def handle_settlement_error(exc: SettlementServiceError) -> HTTPException:
    """Translate domain settlement errors into appropriate HTTP status codes."""
    if isinstance(exc, (SettlementNotFoundError, SettlementGroupNotFoundError)):
        return HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=str(exc))
    if isinstance(exc, SettlementPermissionError):
        return HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail=str(exc))
    if isinstance(exc, SettlementConflictError):
        return HTTPException(status_code=status.HTTP_409_CONFLICT, detail=str(exc))
    if isinstance(exc, SettlementValidationError):
        return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc))
    return HTTPException(
        status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
        detail="Unexpected settlement operation error.",
    )


@router.get(
    "/{settlement_id}",
    response_model=SettlementResponse,
    status_code=status.HTTP_200_OK,
    summary="Get settlement details",
)
def get_settlement(
    settlement_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Return full details for a settlement (members of its group only)."""
    try:
        return settlement_service.get_settlement(db, current_user, settlement_id)
    except SettlementServiceError as exc:
        raise handle_settlement_error(exc) from exc


@router.patch(
    "/{settlement_id}",
    response_model=SettlementResponse,
    status_code=status.HTTP_200_OK,
    summary="Confirm receipt, cancel pending, or update pending settlement notes",
)
def update_settlement(
    settlement_id: int,
    payload: SettlementUpdate,
    background_tasks: BackgroundTasks,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SettlementResponse:
    """Confirm receipt (receiver only), cancel pending (payer/receiver/admin), or update pending notes.

    Settlement records are preserved permanently; pending settlements use the
    cancellation workflow rather than deletion.
    """
    try:
        result = settlement_service.update_settlement(
            db, current_user, settlement_id, payload
        )
    except SettlementServiceError as exc:
        raise handle_settlement_error(exc) from exc

    if payload.status == SettlementStatus.COMPLETED and result.status == SettlementStatus.COMPLETED:
        if result.initiated_by_role == SettlementInitiatedBy.RECEIVER:
            notify_email = str(result.receiver_email)
            notify_name = result.receiver_name
        else:
            notify_email = str(result.payer_email)
            notify_name = result.payer_name
        background_tasks.add_task(
            email_service.send_settlement_confirmed_email,
            to_email=notify_email,
            recipient_name=notify_name,
            confirmer_name=current_user.name,
            payer_name=result.payer_name,
            receiver_name=result.receiver_name,
            group_id=result.group_id,
            group_name=result.group_name,
            amount_paise=result.amount,
        )
    elif payload.status == SettlementStatus.CANCELLED and result.status == SettlementStatus.CANCELLED:
        recipients: list[tuple[str, str]] = []
        if current_user.id != result.payer_id:
            recipients.append((str(result.payer_email), result.payer_name))
        if current_user.id != result.receiver_id:
            recipients.append((str(result.receiver_email), result.receiver_name))
        for to_email, recipient_name in recipients:
            background_tasks.add_task(
                email_service.send_settlement_cancelled_email,
                to_email=to_email,
                recipient_name=recipient_name,
                actor_name=current_user.name,
                payer_name=result.payer_name,
                receiver_name=result.receiver_name,
                group_id=result.group_id,
                group_name=result.group_name,
                amount_paise=result.amount,
                cancellation_reason=result.cancellation_reason,
                notes=result.notes,
            )

    return result
