"""Account endpoints and the session dependency for protected API routes."""
import re
import secrets
from collections.abc import Iterator
from datetime import UTC, datetime
from hashlib import sha256
from typing import Annotated
from uuid import UUID

import psycopg
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from psycopg.rows import dict_row
from pydantic import BaseModel, ConfigDict, Field, SecretStr, ValidationError

from .config import AuthSettings, get_auth_settings, get_database_settings
from .db import connect_database

SESSION_COOKIE = "chronicle_session"
SESSION_SECONDS = 7 * 24 * 60 * 60
SESSION_TOKEN = re.compile(r"[A-Za-z0-9_-]{43}")
DOMAIN_LABEL = r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?"
EMAIL = re.compile(rf"[a-z0-9!#$%&'*+/=?^_\x60{{|}}~.-]+@(?:{DOMAIN_LABEL}\.)+{DOMAIN_LABEL}")
PASSWORD_HASHER = PasswordHasher()
# Unknown accounts still go through the same Argon2id verification work.
DUMMY_HASH = PASSWORD_HASHER.hash(secrets.token_urlsafe(32))

class User(BaseModel):
    id: UUID
    email: str
    displayName: str
    createdAt: datetime

class SignIn(BaseModel):
    model_config = ConfigDict(extra="forbid")

    email: str = Field(max_length=320)
    password: SecretStr = Field(max_length=128)

class Register(SignIn):
    displayName: str = Field(max_length=100)

class ProfilePatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    displayName: str = Field(default_factory=str, max_length=100)

class RequestError(BaseModel):
    detail: str

INVALID_REQUEST = {422: {"model": RequestError, "description": "Invalid request."}}

def auth_settings() -> AuthSettings:
    try:
        return get_auth_settings()
    except ValueError:
        raise HTTPException(503, "Authentication configuration unavailable.") from None

AuthConfig = Annotated[AuthSettings, Depends(auth_settings)]

def auth_database() -> Iterator[psycopg.Connection]:
    try:
        with connect_database(get_database_settings()) as connection:
            connection.row_factory = dict_row
            yield connection
    except ValidationError:
        # A pydantic ValidationError is a ValueError, but it means a bug in a
        # handler, not an outage: let it surface as a 500 instead of a retried 503.
        raise
    except (psycopg.Error, OSError, ValueError):
        raise HTTPException(503, "Database unavailable.") from None

AuthDB = Annotated[psycopg.Connection, Depends(auth_database, scope="function")]

def require_same_origin(request: Request, settings: AuthConfig) -> None:
    if request.headers.getlist("origin") != [settings.origin]:
        raise HTTPException(403, "Request origin not allowed.")

def prevent_caching(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"

router = APIRouter(prefix="/api/auth", tags=["auth"], dependencies=[Depends(prevent_caching)])

def normalize_email(value: str) -> str | None:
    value = value.strip().lower()
    if len(value) > 254 or not EMAIL.fullmatch(value): return None
    local = value.split("@", 1)[0]
    if len(local) > 64 or local.startswith(".") or local.endswith(".") or ".." in local: return None

    return value


def clean_display_name(value: str) -> str:
    value = value.strip()
    if not value or not value.isprintable():
        raise HTTPException(422, "Enter a valid display name.")

    return value

def public_user(row: dict) -> User:
    return User(
        id=row["id"], email=row["email"], displayName=row["display_name"],
        createdAt=row["created_at"].astimezone(UTC),
    )

def cookie_digest(request: Request) -> bytes | None:
    token = request.cookies.get(SESSION_COOKIE, "")
    if SESSION_TOKEN.fullmatch(token):
        return sha256(token.encode("ascii")).digest()

    return None


def session_user(request: Request, db: AuthDB) -> User | None:
    digest = cookie_digest(request)
    if digest is None: return None

    row = db.execute("""
        SELECT u.id, u.email, u.display_name, u.created_at
        FROM auth_sessions AS s JOIN users AS u ON u.id = s.user_id
        WHERE s.token_digest = %s AND s.expires_at > now()
    """, (digest,)).fetchone()

    return public_user(row) if row is not None else None


def require_user(request: Request, settings: AuthConfig, db: AuthDB) -> User:
    """Resolve server-owned identity and enforce Origin for future protected writes."""
    if request.method not in {"GET", "HEAD", "OPTIONS"}:
        require_same_origin(request, settings)
    user = session_user(request, db)

    if user is None:
        raise HTTPException(401, "You are signed out. Please sign in again.")

    return user

AuthenticatedUser = Annotated[User, Depends(require_user)]

def revoke_session(request: Request, db: psycopg.Connection) -> None:
    digest = cookie_digest(request)
    if digest is not None:
        db.execute("DELETE FROM auth_sessions WHERE token_digest = %s", (digest,))

def start_session(
    user: User, request: Request, response: Response, settings: AuthSettings, db: psycopg.Connection
) -> User:
    revoke_session(request, db)
    token = secrets.token_urlsafe(32)
    digest = sha256(token.encode("ascii")).digest()
    db.execute("""
        INSERT INTO auth_sessions (token_digest, user_id, expires_at)
        VALUES (%s, %s, now() + make_interval(secs => %s))
    """, (digest, user.id, SESSION_SECONDS))
    response.set_cookie(
        SESSION_COOKIE, token, max_age=SESSION_SECONDS, path="/api",
        httponly=True, secure=settings.secure_cookie, samesite="lax",
    )

    return user


@router.post("/register", status_code=201, dependencies=[Depends(require_same_origin)], responses=INVALID_REQUEST)
def register(
    body: Register, request: Request, response: Response, settings: AuthConfig, db: AuthDB
) -> User:
    email = normalize_email(body.email)
    if email is None:
        raise HTTPException(422, "Enter a valid email address.")
    display_name = clean_display_name(body.displayName)
    password = body.password.get_secret_value()
    if len(password) < 15:
        raise HTTPException(422, "Password must be at least 15 characters.")
    try:
        password_hash = PASSWORD_HASHER.hash(password)
    except UnicodeEncodeError:
        raise HTTPException(422, "Enter a valid password.") from None
    row = db.execute("""
        INSERT INTO users (email, password_hash, display_name)
        VALUES (%s, %s, %s)
        ON CONFLICT (email) DO NOTHING
        RETURNING id, email, display_name, created_at
    """, (email, password_hash, display_name)).fetchone()
    if row is None:
        raise HTTPException(409, "An account with that email already exists.")

    return start_session(public_user(row), request, response, settings, db)


@router.post("/sign-in", dependencies=[Depends(require_same_origin)], responses=INVALID_REQUEST)
def sign_in(
    body: SignIn, request: Request, response: Response, settings: AuthConfig, db: AuthDB
) -> User:
    email = normalize_email(body.email)
    row = db.execute("""
        SELECT id, email, display_name, created_at, password_hash FROM users WHERE email = %s
    """, (email,)).fetchone()
    password_hash = row["password_hash"] if row is not None else DUMMY_HASH
    try:
        PASSWORD_HASHER.verify(password_hash, body.password.get_secret_value())
    except (InvalidHashError, VerificationError, UnicodeEncodeError):
        raise HTTPException(401, "Invalid email or password.") from None
    if row is None:
        raise HTTPException(401, "Invalid email or password.")

    return start_session(public_user(row), request, response, settings, db)


@router.post("/sign-out", status_code=204, dependencies=[Depends(require_same_origin)])
def sign_out(request: Request, response: Response, settings: AuthConfig, db: AuthDB) -> None:
    revoke_session(request, db)
    response.delete_cookie(
        SESSION_COOKIE, path="/api", httponly=True, secure=settings.secure_cookie, samesite="lax"
    )


@router.get("/session")
def current_session(request: Request, db: AuthDB) -> User | None:
    return session_user(request, db)


@router.patch("/profile", responses=INVALID_REQUEST)
def update_profile(body: ProfilePatch, user: AuthenticatedUser, db: AuthDB) -> User:
    if "displayName" not in body.model_fields_set: return user

    row = db.execute("""
        UPDATE users SET display_name = %s WHERE id = %s
        RETURNING id, email, display_name, created_at
    """, (clean_display_name(body.displayName), user.id)).fetchone()
    if row is None:
        raise HTTPException(401, "You are signed out. Please sign in again.")
        
    return public_user(row)
