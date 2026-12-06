import os
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import dotenv_values

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


@dataclass(frozen=True)
class DatabaseSettings:
    host: str
    port: int
    name: str
    user: str
    password: str = field(repr=False)


@dataclass(frozen=True)
class AuthSettings:
    origin: str
    secure_cookie: bool


def environment_values():
    file_values = dotenv_values(ENV_FILE, encoding="utf-8-sig", interpolate=False)
    return {**file_values, **os.environ}


def get_database_settings(*, database: str | None = None) -> DatabaseSettings:
    values = environment_values()

    host = (values.get("CHRONICLE_DB_HOST", "localhost") or "").strip()
    user = (values.get("CHRONICLE_DB_USER", "chronicle_app") or "").strip()
    name = database if database is not None else values.get("CHRONICLE_DB_NAME", "chronicle_dev")
    name = (name or "").strip()
    password = values.get("CHRONICLE_DB_PASSWORD")
    if not all((host, user, name, password)):
        raise ValueError("Database host, user, name, and password must be set.")

    port = int(values.get("CHRONICLE_DB_PORT") or "5432")
    if not 1 <= port <= 65535:
        raise ValueError("Database port is out of range.")

    return DatabaseSettings(host=host, port=port, name=name, user=user, password=password)


def get_auth_settings() -> AuthSettings:
    origin = (environment_values().get("CHRONICLE_APP_ORIGIN") or "http://localhost:8000").strip()
    url = urlsplit(origin)
    if url.scheme not in {"http", "https"} or not url.hostname:
        raise ValueError("Set CHRONICLE_APP_ORIGIN to an HTTP or HTTPS origin.")
    host = f"[{url.hostname}]" if ":" in url.hostname else url.hostname
    default_port = 443 if url.scheme == "https" else 80
    port = url.port
    authority = f"{host}:{port}" if port is not None and port != default_port else host
    if origin != f"{url.scheme}://{authority}" or port == 0:
        raise ValueError("Set CHRONICLE_APP_ORIGIN to a browser origin without a path.")
    if url.scheme == "http" and url.hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise ValueError("CHRONICLE_APP_ORIGIN must use HTTPS outside local development.")
    return AuthSettings(origin=origin, secure_cookie=url.scheme == "https")
