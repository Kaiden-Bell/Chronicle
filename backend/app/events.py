"""Owned events database operations."""
from typing import Annotated, Literal
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, field_validator

from .playthroughs import lock_child_playthrough, lock_owned_playthrough
from .resources import OptionalText, RequiredText, ResourceInput, ResourceNotFound, ResourceValidationError, UtcTimestamp, require_resource


EventType = Literal["combat", "story", "exploration", "item", "objective", "milestone"]
Importance = Literal["low", "normal", "high"]
MAX_DAY = 2_147_483_647
Day = Annotated[int, Field(ge=1, le=MAX_DAY, strict=True)]
PROJECT_TIMEZONE = "America/Los_Angeles"

class Event(BaseModel):
    id: UUID
    playthroughId: UUID
    createdAt: UtcTimestamp
    title: str
    details: str | None = None
    type: EventType
    importance: Importance
    day: int
    loggedAt: UtcTimestamp
    updatedAt: UtcTimestamp


class NewEvent(ResourceInput):
    playthroughId: UUID
    title: RequiredText
    details: OptionalText = None
    type: EventType
    importance: Importance = "normal"
    day: Day | None = None
    loggedAt: UtcTimestamp | None = None


class EventPatch(ResourceInput):
    title: RequiredText = Field(default_factory=str)
    details: OptionalText = None
    type: EventType = Field(default_factory=lambda: "story")
    importance: Importance = Field(default_factory=lambda: "normal")
    day: Day = Field(default_factory=lambda: 1)
    loggedAt: UtcTimestamp | None = None

    @field_validator("loggedAt")
    @classmethod
    def require_logged_at(cls, value):
        if value is None:
            raise ValueError("loggedAt cannot be null.")
        return value


COLUMNS = 'id, playthrough_id AS "playthroughId", created_at AS "createdAt", title, details, type, importance, day, logged_at AS "loggedAt", updated_at AS "updatedAt"'
OWNED_PARENT = """
    SELECT p.id FROM journal_events AS child
    JOIN playthroughs AS p ON p.id = child.playthrough_id
    JOIN games AS g ON g.id = p.game_id
    WHERE child.id = %s AND g.user_id = %s
"""


def list_events(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> list[Event]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT child.* FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id
            LEFT JOIN LATERAL (
                SELECT {COLUMNS} FROM journal_events WHERE playthrough_id = p.id
            ) AS child ON true
            WHERE p.id = %s AND g.user_id = %s
            ORDER BY child.day DESC, child."loggedAt" DESC, child.id DESC
        """, (playthrough_id, user_id))
        rows = cursor.fetchall()
        if not rows:
            raise ResourceNotFound("Playthrough not found.")
        return [Event.model_validate(row) for row in rows if row["id"] is not None]


def get_event(db: psycopg.Connection, user_id: UUID, event_id: UUID) -> Event:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT {COLUMNS} FROM journal_events
            WHERE id = %s AND playthrough_id = ANY (
                SELECT p.id FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id WHERE g.user_id = %s
            )
        """, (event_id, user_id))
        return Event.model_validate(require_resource(cursor.fetchone(), "Event"))


def create_event(db: psycopg.Connection, user_id: UUID, data: NewEvent) -> Event:
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        lock_owned_playthrough(db, user_id, data.playthroughId)
        cursor.execute("SELECT clock_timestamp() AS recorded_at")
        recorded_at = cursor.fetchone()["recorded_at"]
        day = data.day
        if day is None:
            cursor.execute("""
                SELECT max(day) AS highest_day,
                       (max(logged_at) AT TIME ZONE %s)::date =
                           (%s::timestamptz AT TIME ZONE %s)::date AS same_date
                FROM journal_events WHERE playthrough_id = %s
            """, (PROJECT_TIMEZONE, recorded_at, PROJECT_TIMEZONE, data.playthroughId))
            stats = cursor.fetchone()
            day = 1 if stats["highest_day"] is None else stats["highest_day"] + (not stats["same_date"])
            if day > MAX_DAY:
                raise ResourceValidationError("Automatic day exceeds the supported range. Supply a day explicitly.")
        cursor.execute(f"""
            INSERT INTO journal_events (playthrough_id, title, details, type, importance, day, logged_at, created_at, updated_at)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s) RETURNING {COLUMNS}
        """, (data.playthroughId, data.title, data.details, data.type, data.importance, day,
              data.loggedAt or recorded_at, recorded_at, recorded_at))
        return Event.model_validate(cursor.fetchone())


def update_event(db: psycopg.Connection, user_id: UUID, event_id: UUID, patch: EventPatch) -> Event:
    fields = patch.model_fields_set
    if not fields:
        return get_event(db, user_id, event_id)
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        parent = lock_child_playthrough(db, user_id, event_id, OWNED_PARENT, "Event")
        cursor.execute(f"""
            UPDATE journal_events SET title = coalesce(%s, title), details = CASE WHEN %s THEN %s ELSE details END,
                type = coalesce(%s, type), importance = coalesce(%s, importance),
                day = coalesce(%s, day), logged_at = coalesce(%s, logged_at)
            WHERE id = %s AND playthrough_id = %s RETURNING {COLUMNS}
        """, (
            patch.title if "title" in fields else None, "details" in fields, patch.details,
            patch.type if "type" in fields else None, patch.importance if "importance" in fields else None,
            patch.day if "day" in fields else None, patch.loggedAt, event_id, parent,
        ))
        return Event.model_validate(require_resource(cursor.fetchone(), "Event"))


def delete_event(db: psycopg.Connection, user_id: UUID, event_id: UUID) -> None:
    with db.transaction():
        parent = lock_child_playthrough(db, user_id, event_id, OWNED_PARENT, "Event")
        result = db.execute(
            "DELETE FROM journal_events WHERE id = %s AND playthrough_id = %s RETURNING id", (event_id, parent)
        )
        require_resource(result.fetchone(), "Event")
