
from fastapi import FastAPI

from . import db

app = FastAPI(title="SplitUp")

db.init_db()


@app.get("/api/health")
def health():
    return {"status": "ok"}
