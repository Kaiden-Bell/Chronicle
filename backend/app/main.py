import psycopg
from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from .auth import router as auth_router
from .config import environment_values, get_database_settings
from .db import check_database
from .frontend import mount_frontend
from .resource_api import router as resource_router
from .resources import DuplicateGameTitle, ResourceNotFound, ResourceValidationError

app = FastAPI(title="Chronicle")
app.include_router(auth_router)
app.include_router(resource_router)


@app.exception_handler(ResourceNotFound)
@app.exception_handler(DuplicateGameTitle)
@app.exception_handler(ResourceValidationError)
async def resource_error(
    _request: Request, error: ResourceNotFound | DuplicateGameTitle | ResourceValidationError
) -> JSONResponse:
    status = {ResourceNotFound: 404, DuplicateGameTitle: 409, ResourceValidationError: 422}
    detail = "A game with that title is already in your library." if isinstance(error, DuplicateGameTitle) else str(error)
    return JSONResponse({"detail": detail}, status_code=status[type(error)], headers={"Cache-Control": "no-store"})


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


# In deployment one origin serves both /api and the built client (docs/api.md).
# Registered last so every API and health route takes precedence.
STATIC_DIR = (environment_values().get("CHRONICLE_STATIC_DIR") or "").strip()
if STATIC_DIR:
    mount_frontend(app, STATIC_DIR)
