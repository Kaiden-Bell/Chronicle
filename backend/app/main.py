import psycopg
from fastapi import FastAPI, HTTPException

from .config import get_database_settings
from .db import check_database

app = FastAPI(title="Chronicle")


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/health/db")
def database_health() -> dict[str, str]:
    try:
        reachable = check_database(get_database_settings())
    except (psycopg.Error, OSError, ValueError):
        reachable = False

    if not reachable:
        raise HTTPException(status_code=503, detail="Database unavailable.")

    return {"status": "ok"}
