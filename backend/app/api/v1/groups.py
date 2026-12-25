from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.orm import Session

from app.api.dependencies import get_current_user, get_db
from app.models.user import User
from app.schemas.group import (
    GroupCreate,
    GroupDetailResponse,
    GroupMemberAdd,
    GroupMemberResponse,
    GroupSummaryResponse,
    GroupUpdate,
)
from app.services import group_service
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
