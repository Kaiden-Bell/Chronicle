import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import dotenv_values

ENV_FILE = Path(__file__).resolve().parents[1] / ".env"


@dataclass(frozen=True)
class DatabaseSettings:
    host: str
    port: int
    name: str
    user: str
    password: str = field(repr=False)


def get_database_settings(*, database: str | None = None) -> DatabaseSettings:
    file_values = dotenv_values(ENV_FILE, encoding="utf-8-sig", interpolate=False)
    values = {**file_values, **os.environ}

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
