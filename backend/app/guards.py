"""Checks and replies that apply to every endpoint. main.py installs them once."""

from fastapi import FastAPI, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse, Response
from starlette.middleware.base import RequestResponseEndpoint

from app.rate_limit import TooManyTries

# A bill photo may have 8 MB (see routers/bill_scan.py), plus a little wrapping around it.
MAX_BODY_BYTES = 9 * 1024 * 1024


async def limit_body_size(request: Request, call_next: RequestResponseEndpoint) -> Response:
    """Refuse a huge request before reading it: the free server has only 512 MB of memory."""
    length = request.headers.get("content-length", "")
    if length.isdecimal() and int(length) > MAX_BODY_BYTES:
        return JSONResponse(
            {"detail": "This is too large to send"}, status.HTTP_413_CONTENT_TOO_LARGE
        )
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"  # never guess that a reply is a script
    return response


async def answer_too_many_tries(_request: Request, error: TooManyTries) -> JSONResponse:
    return JSONResponse(
        {"detail": str(error)},
        status.HTTP_429_TOO_MANY_REQUESTS,
        headers={"Retry-After": str(error.wait_seconds)},
    )


async def answer_invalid_input(_request: Request, error: RequestValidationError) -> JSONResponse:
    """Like FastAPI's own 422 reply, but without repeating the input.

    The input can be a password that was too short, which has no business in a reply. It can also be
    something that can't be written as JSON, and then the error message itself crashed.
    """
    problems = [{key: p[key] for key in ("type", "loc", "msg")} for p in error.errors()]
    return JSONResponse({"detail": problems}, status.HTTP_422_UNPROCESSABLE_CONTENT)


def install_guards(app: FastAPI) -> None:
    app.middleware("http")(limit_body_size)
    app.add_exception_handler(TooManyTries, answer_too_many_tries)
    app.add_exception_handler(RequestValidationError, answer_invalid_input)
