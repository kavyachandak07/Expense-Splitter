"""Checks and serves uploaded pictures. They are stored in Postgres."""

from fastapi import HTTPException, Response, UploadFile

MAX_BYTES = 5 * 1024 * 1024


def read_image(upload: UploadFile) -> tuple[bytes, str]:
    """Return (data, content type). The type comes from the file itself, not its name."""
    data = upload.file.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "The picture must be smaller than 5 MB")
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return data, "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return data, "image/jpeg"
    if data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return data, "image/webp"
    raise HTTPException(400, "Use a PNG, JPG or WebP picture")


def image_response(data: bytes | None, content_type: str | None) -> Response:
    if data is None:
        raise HTTPException(404, "No picture")
    return Response(
        data,
        media_type=content_type,
        headers={"Cache-Control": "private, no-cache", "X-Content-Type-Options": "nosniff"},
    )
