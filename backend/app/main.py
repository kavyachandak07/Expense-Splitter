import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import DEFAULT_DEV_JWT_SECRET, get_settings
from app.routers import auth, balances, expenses, groups, health, invites

logger = logging.getLogger(__name__)
settings = get_settings()

if settings.JWT_SECRET_KEY == DEFAULT_DEV_JWT_SECRET:
    logger.warning(
        "Using default development JWT_SECRET_KEY. Set a unique secret and ENVIRONMENT=production in prod."
    )

app = FastAPI(
    title=settings.APP_NAME,
    version="0.1.0",
    description="Clean ledger-backed expense splitter for IIT Roorkee hostel life.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Authorization", "Content-Type"],
)

app.include_router(health.router)
app.include_router(auth.router)
app.include_router(auth.users_router)
app.include_router(groups.router)
app.include_router(invites.router)
app.include_router(invites.join_requests_router)
app.include_router(expenses.router)
app.include_router(balances.router)
