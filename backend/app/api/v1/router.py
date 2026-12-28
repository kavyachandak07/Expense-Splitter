from fastapi import APIRouter

from app.api.v1 import auth, expenses, groups, settlements

api_router = APIRouter()
api_router.include_router(auth.router, prefix="/auth", tags=["Authentication"])
api_router.include_router(groups.router, prefix="/groups", tags=["Groups"])
api_router.include_router(expenses.router, prefix="/expenses", tags=["Expenses"])
api_router.include_router(
    settlements.router, prefix="/settlements", tags=["Settlements"]
)
