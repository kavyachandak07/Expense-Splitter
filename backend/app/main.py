"""FastAPI application entry point.

Run locally:  alembic upgrade head            (from the backend/ folder; makes the tables)
              uvicorn app.main:app --reload
API docs:     http://localhost:8000/docs
"""

import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.cache import describe_redis, get_redis
from app.config import get_settings
from app.guards import install_guards
from app.routers import activity, auth, balances, bill_scan, expenses, export, groups, settlements

settings = get_settings()


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncIterator[None]:
    """Runs once when the server starts (before yield) and stops (after it)."""
    # uvicorn's own logger, because Python hides info messages of other loggers by default.
    logging.getLogger("uvicorn.error").info(describe_redis(get_redis()))
    yield


app = FastAPI(title=settings.app_name, version="0.1.0", lifespan=lifespan)

# Long replies are sent compressed, and the browser unpacks them by itself. Replies under 1000 bytes
# are not worth it. This has to come before the guards: they pass a reply on in pieces, and in
# pieces its length is unknown, so even the shortest one would be compressed.
app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)
install_guards(app)
# Added after the guards, so it wraps around them. Then a refusal has the CORS headers too, and the
# web app can read the reason.
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(groups.router)
app.include_router(expenses.router)
app.include_router(settlements.router)
app.include_router(balances.router)
app.include_router(bill_scan.router)
app.include_router(activity.router)
app.include_router(export.router)


@app.get("/health", tags=["meta"])
def health() -> dict[str, str]:
    return {"status": "ok", "environment": settings.environment}
