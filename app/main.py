"""The web server."""
import os
from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from starlette.middleware.sessions import SessionMiddleware

from app import auth, expenses, groups, models, settle  # noqa: F401  (importing models registers the tables)
from app.db import Base, check_database, engine

STATIC_DIR = Path(__file__).resolve().parent.parent / "static"
DEPLOYED = engine.dialect.name == "postgresql"

# SECRET_KEY signs the login cookie. It must be secret on the live site.
SECRET_KEY = os.getenv("SECRET_KEY")
if not SECRET_KEY:
    if DEPLOYED:
        raise RuntimeError("Set the SECRET_KEY environment variable")
    SECRET_KEY = "only-for-local-development"

# Create any tables that do not exist yet.
Base.metadata.create_all(engine)

app = FastAPI(title="Expense Splitter")
app.add_middleware(SessionMiddleware, secret_key=SECRET_KEY, https_only=DEPLOYED)
app.include_router(auth.router)
app.include_router(groups.router)
app.include_router(expenses.router)
app.include_router(settle.router)


@app.middleware("http")
async def check_for_new_files(request, call_next):
    """Tell browsers to ask for a fresh copy of the page and scripts, so an
    update is seen at once. Unchanged files are still not downloaded again."""
    response = await call_next(request)
    if request.url.path == "/" or request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-cache"
    return response


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


@app.get("/")
def home() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok", "database": check_database()}
