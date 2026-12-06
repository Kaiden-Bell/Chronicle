import psycopg
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .auth import router as auth_router
from .config import get_database_settings
from .db import check_database

app = FastAPI(title="Chronicle")
app.include_router(auth_router)


@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, _error: RequestValidationError) -> JSONResponse:
    # Validation errors can contain rejected input, including credentials.
    return JSONResponse({"detail": "Invalid request body."}, status_code=422)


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
