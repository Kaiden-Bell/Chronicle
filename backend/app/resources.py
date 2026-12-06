"""Shared validation and errors for resource database operations."""
from datetime import UTC, datetime
from typing import Annotated

from pydantic import AfterValidator, AwareDatetime, BaseModel, ConfigDict


class ResourceNotFound(Exception):
    """An owned resource could not be found."""


class DuplicateGameTitle(Exception):
    """The owner already has a game with this title."""


class ResourceValidationError(ValueError):
    """A resource operation cannot use the requested value."""


def require_resource(row, label: str):
    if row is None:
        raise ResourceNotFound(f"{label} not found.")
    return row


class ResourceInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


def clean_optional_text(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    if "\0" in value:
        raise ValueError("Text must not contain null characters.")
    return value or None


def clean_required_text(value: str) -> str:
    cleaned = clean_optional_text(value)
    if cleaned is None:
        raise ValueError("This field is required.")
    return cleaned


def as_utc(value: datetime) -> datetime:
    return value.astimezone(UTC)


RequiredText = Annotated[str, AfterValidator(clean_required_text)]
OptionalText = Annotated[str | None, AfterValidator(clean_optional_text)]
UtcTimestamp = Annotated[AwareDatetime, AfterValidator(as_utc)]
