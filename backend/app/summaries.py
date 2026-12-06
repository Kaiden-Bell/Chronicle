"""Owner-scoped frontend summary read models."""
from uuid import UUID

import psycopg
from psycopg.rows import dict_row

from .events import COLUMNS as EVENT_COLUMNS, Event
from .playthroughs import PLAYTHROUGH_COLUMNS, PLAYTHROUGH_FROM, PlaythroughDetail, detail_fields
from .resources import require_resource


class PlaythroughSummary(PlaythroughDetail):
    lastEvent: Event | None
    recentEvents: list[Event]
    objectivesDone: int
    objectivesTotal: int

    @property
    def objectivesIncomplete(self) -> int:
        return self.objectivesTotal - self.objectivesDone


SUMMARY_SELECT = f"""
    SELECT {PLAYTHROUGH_COLUMNS}, recent.events AS "recentEvents",
           objectives.done AS "objectivesDone", objectives.total AS "objectivesTotal"
    {PLAYTHROUGH_FROM}
    CROSS JOIN LATERAL (
        SELECT coalesce(jsonb_agg(to_jsonb(event)
               ORDER BY event.day DESC, event."loggedAt" DESC, event.id DESC), '[]') AS events
        FROM (
            SELECT {EVENT_COLUMNS} FROM journal_events WHERE playthrough_id = p.id
            ORDER BY day DESC, logged_at DESC, id DESC LIMIT 3
        ) AS event
    ) AS recent
    CROSS JOIN LATERAL (
        SELECT count(*) FILTER (WHERE completed_at IS NOT NULL) AS done, count(*) AS total
        FROM objectives WHERE playthrough_id = p.id
    ) AS objectives
    WHERE g.user_id = %s
"""
SUMMARY_ORDER = " ORDER BY p.updated_at DESC, p.id"


def _summary(row: dict) -> PlaythroughSummary:
    events = row["recentEvents"]
    return PlaythroughSummary.model_validate({**detail_fields(row), "lastEvent": events[0] if events else None})


def list_playthrough_summaries(db: psycopg.Connection, user_id: UUID) -> list[PlaythroughSummary]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(SUMMARY_SELECT + SUMMARY_ORDER, (user_id,))
        return [_summary(row) for row in cursor]


def get_playthrough_summary(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> PlaythroughSummary:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(SUMMARY_SELECT + " AND p.id = %s", (user_id, playthrough_id))
        return _summary(require_resource(cursor.fetchone(), "Playthrough"))


def get_current_playthrough_summary(db: psycopg.Connection, user_id: UUID) -> PlaythroughSummary | None:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(SUMMARY_SELECT + SUMMARY_ORDER + " LIMIT 1", (user_id,))
        row = cursor.fetchone()
        return _summary(row) if row is not None else None
