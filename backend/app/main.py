import re
from collections.abc import Sequence
from typing import Any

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

# Pydantic error types whose message describes the rule, never the rejected
# value. Others (UUID or datetime parsing, for example) can quote the input.
SAFE_ERROR_TYPES = {
    "bool_type", "extra_forbidden", "greater_than", "greater_than_equal", "int_from_float",
    "int_parsing", "int_type", "less_than", "less_than_equal", "list_type", "literal_error",
    "missing", "string_too_long", "string_too_short", "string_type", "timezone_aware",
}

def field_label(loc: tuple) -> str | None:
    name = next((part for part in reversed(loc) if isinstance(part, str) and part not in {"body", "query", "path"}), None)
    if name is None:
        return None
    words = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", name).replace("_", " ")
    return words[:1].upper() + words[1:].lower()

def validation_message(errors: Sequence[dict[str, Any]]) -> str:
    """A readable message for the first error that never repeats rejected input,
    which can include credentials."""
    if not errors:
        return "Invalid request body."
    error = errors[0]
    if error.get("type") == "value_error" and "error" in error.get("ctx", {}):
        message = str(error["ctx"]["error"])  # Our own validators' wording.
    elif error.get("type") in SAFE_ERROR_TYPES:
        message = f"{error['msg']}."
    else:
        return "Invalid request body."
    label = field_label(tuple(error.get("loc", ())))
    return f"{label}: {message}" if label else message

@app.exception_handler(RequestValidationError)
async def invalid_request(_request: Request, error: RequestValidationError) -> JSONResponse:
    return JSONResponse({"detail": validation_message(error.errors())}, status_code=422)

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
