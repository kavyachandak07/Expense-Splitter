"""The web server: one page and one health check."""
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse

from app.db import check_database

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"

app = FastAPI(title="Expense Splitter")


@app.get("/")
def home() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "database": check_database()}
