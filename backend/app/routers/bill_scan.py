"""Scan a bill: a photo goes in, a filled-in form comes out. Nothing is saved here."""

from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, UploadFile, status

from app.bill_scan import (
    BillReader,
    BillScanError,
    NoBillError,
    ScanLimitError,
    get_bill_reader,
    image_type,
)
from app.deps import CurrentUser, DbSession, MemberGroup
from app.rate_limit import SCAN_PER_USER, Limiter
from app.schemas import BillScanOut, Features

router = APIRouter(tags=["bill scan"])

MAX_PHOTO_BYTES = 8 * 1024 * 1024  # the web app shrinks photos first, so they are far below this

OptionalBillReader = Annotated[BillReader | None, Depends(get_bill_reader)]


@router.get("/features")
def read_features(reader: OptionalBillReader) -> Features:
    """What this server can do. The web app hides the buttons for what it can't."""
    return Features(bill_scan=reader is not None)


@router.post("/groups/{group_id}/bill-scan")
def scan_bill(
    photo: UploadFile,
    group: MemberGroup,
    current_user: CurrentUser,
    db: DbSession,
    reader: OptionalBillReader,
    limiter: Limiter,
) -> BillScanOut:
    """Only for members of a group, so that strangers can't use up the free quota."""
    if reader is None:
        raise HTTPException(
            status.HTTP_503_SERVICE_UNAVAILABLE, detail="Bill scan is not set up on this server"
        )
    data = photo.file.read(MAX_PHOTO_BYTES + 1)
    if len(data) > MAX_PHOTO_BYTES:
        raise HTTPException(
            status.HTTP_413_CONTENT_TOO_LARGE, detail="The photo is too large. The limit is 8 MB"
        )
    mime_type = image_type(data)
    if mime_type is None:
        raise HTTPException(
            status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Use a JPEG, PNG or WebP photo"
        )

    limiter.count("scan-user", str(current_user.id), SCAN_PER_USER)  # only what reaches Gemini

    # The membership check is done. Give the database connection back now: Gemini may need many
    # seconds, and there are only a few connections for everybody.
    db.close()
    try:
        return reader.read(data, mime_type)
    except NoBillError as error:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, detail=str(error)) from None
    except ScanLimitError as error:
        raise HTTPException(status.HTTP_429_TOO_MANY_REQUESTS, detail=str(error)) from None
    except BillScanError as error:
        # 502: we are fine, but the service behind us isn't.
        raise HTTPException(status.HTTP_502_BAD_GATEWAY, detail=str(error)) from None
