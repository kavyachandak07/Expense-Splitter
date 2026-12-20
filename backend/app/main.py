from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.activity import router as activity_router
from app.api.v1.balances import group_plan_router
from app.api.v1.balances import router as balances_router
from app.api.v1.expenses import router as expenses_router
from app.api.v1.exports import group_exports_router, me_exports_router
from app.api.v1.friends import router as friends_router
from app.api.v1.groups import invites_router
from app.api.v1.groups import router as groups_router
from app.api.v1.health import router as health_router
from app.api.v1.me import router as me_router
from app.api.v1.mess import router as mess_router
from app.api.v1.notifications import router as notifications_router
from app.api.v1.recurring import router as recurring_router
from app.api.v1.reminders import router as reminders_router
from app.api.v1.settlements import router as settlements_router
from app.core.config import get_settings
from app.core.errors import register_exception_handlers
from app.core.security import SecurityHeadersMiddleware
from app.db.session import engine


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    """Manage async engine lifecycle cleanly on startup and shutdown."""
    yield
    await engine.dispose()


def create_app() -> FastAPI:
    """Build and configure the FastAPI application under /api/v1."""
    settings = get_settings()
    application = FastAPI(
        title=settings.APP_NAME,
        version=settings.APP_VERSION,
        docs_url="/api/v1/docs",
        redoc_url="/api/v1/redoc",
        openapi_url="/api/v1/openapi.json",
        lifespan=lifespan,
    )

    application.add_middleware(SecurityHeadersMiddleware, settings=settings)
    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "Idempotency-Key"],
    )

    register_exception_handlers(application)
    application.include_router(health_router, prefix="/api/v1")
    application.include_router(me_router, prefix="/api/v1")
    application.include_router(groups_router, prefix="/api/v1")
    application.include_router(invites_router, prefix="/api/v1")
    application.include_router(friends_router, prefix="/api/v1")
    application.include_router(expenses_router, prefix="/api/v1")
    application.include_router(balances_router, prefix="/api/v1")
    application.include_router(group_plan_router, prefix="/api/v1")
    application.include_router(settlements_router, prefix="/api/v1")
    application.include_router(activity_router, prefix="/api/v1")
    application.include_router(notifications_router, prefix="/api/v1")
    application.include_router(reminders_router, prefix="/api/v1")
    application.include_router(recurring_router, prefix="/api/v1")
    application.include_router(group_exports_router, prefix="/api/v1")
    application.include_router(me_exports_router, prefix="/api/v1")
    application.include_router(mess_router, prefix="/api/v1")

    return application


app = create_app()
