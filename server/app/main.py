import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .database import create_tables
from .routers import auth, groups, users


@asynccontextmanager
async def lifespan(app: FastAPI):
    create_tables()  # runs schema.sql
    yield


app = FastAPI(title="Expense Splitter API", lifespan=lifespan)

origins = [o.strip() for o in os.getenv("FRONTEND_URL", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

for module in (auth, users, groups):
    app.include_router(module.router)


@app.get("/health")
def health():
    return {"status": "ok"}
