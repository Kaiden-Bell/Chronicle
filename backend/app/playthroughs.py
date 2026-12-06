"""Owner-scoped playthroughs and their tracker and session-note state."""
from typing import Literal
from uuid import UUID

import psycopg
from psycopg.pq import TransactionStatus
from psycopg.rows import dict_row, tuple_row
from pydantic import BaseModel, Field

from .games import Game
from .resources import OptionalText, RequiredText, ResourceInput, ResourceNotFound, UtcTimestamp, require_resource

TemplateId = Literal["story", "survival", "simulation", "scratch"]
TrackerKind = Literal["journal", "objectives", "collections", "milestones"]
STARTER_CHECKLISTS: dict[TemplateId, tuple[str, ...]] = {
    "story": ("Key Items",),
    "survival": ("Projects", "Resources", "Locations"),
    "simulation": ("Routines", "Relationships", "Collections"),
    "scratch": (),
}


class SessionNote(BaseModel):
    text: str
    day: int
    updatedAt: UtcTimestamp


class SessionNoteInput(ResourceInput):
    text: RequiredText
    day: int = Field(ge=1, le=2_147_483_647, strict=True)
    # The frontend supplies this field. PostgreSQL assigns the stored timestamp.
    updatedAt: UtcTimestamp | None = None


class Playthrough(BaseModel):
    id: UUID
    userId: UUID
    gameId: UUID
    name: str
    character: str | None = None
    notes: str | None = None
    templateId: TemplateId
    trackers: list[TrackerKind]
    sessionNote: SessionNote | None = None
    createdAt: UtcTimestamp
    updatedAt: UtcTimestamp


class PlaythroughDetail(Playthrough):
    game: Game


class NewPlaythrough(ResourceInput):
    gameId: UUID
    name: RequiredText
    character: OptionalText = None
    notes: OptionalText = None
    templateId: TemplateId
    trackers: list[TrackerKind] = Field(min_length=1)


class PlaythroughPatch(ResourceInput):
    name: RequiredText = Field(default_factory=str)
    character: OptionalText = None
    notes: OptionalText = None
    templateId: TemplateId = Field(default_factory=lambda: "scratch")
    trackers: list[TrackerKind] = Field(default_factory=list)
    sessionNote: SessionNoteInput | None = None


# Read each playthrough and its related state in one statement so a concurrent
# write cannot mix a previous parent version with a new note or tracker list.
PLAYTHROUGH_COLUMNS = """
    p.id, g.user_id AS "userId", p.game_id AS "gameId", p.name, p.character, p.notes,
           p.template_id AS "templateId", p.created_at AS "createdAt", p.updated_at AS "updatedAt",
           g.title AS game_title, g.cover_url AS game_cover, g.created_at AS game_created_at,
           note.text AS note_text, note.day AS note_day, note.created_at AS note_created_at,
           ARRAY(
               SELECT t.tracker FROM playthrough_trackers AS t WHERE t.playthrough_id = p.id
               ORDER BY array_position(ARRAY['journal', 'objectives', 'collections', 'milestones'], t.tracker)
           ) AS trackers
"""
PLAYTHROUGH_FROM = """
    FROM playthroughs AS p
    JOIN games AS g ON g.id = p.game_id
    LEFT JOIN LATERAL (
        SELECT text, day, created_at FROM session_notes WHERE playthrough_id = p.id
        ORDER BY created_at DESC, id DESC LIMIT 1
    ) AS note ON true
"""
PLAYTHROUGH_SELECT = "SELECT " + PLAYTHROUGH_COLUMNS + PLAYTHROUGH_FROM


def _with_note(row: dict) -> dict:
    if row["note_text"] is not None:
        row["sessionNote"] = {
            "text": row["note_text"], "day": row["note_day"], "updatedAt": row["note_created_at"],
        }
    return row


def _owned_row(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> dict:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(PLAYTHROUGH_SELECT + " WHERE g.user_id = %s AND p.id = %s", (user_id, playthrough_id))
        row = cursor.fetchone()
        if row is None:
            raise ResourceNotFound("Playthrough not found.")
        return _with_note(row)


def list_playthroughs(db: psycopg.Connection, user_id: UUID) -> list[Playthrough]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(PLAYTHROUGH_SELECT + " WHERE g.user_id = %s ORDER BY p.updated_at DESC, p.id", (user_id,))
        return [Playthrough.model_validate(_with_note(row)) for row in cursor]


def get_playthrough(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> PlaythroughDetail:
    return PlaythroughDetail.model_validate(detail_fields(_owned_row(db, user_id, playthrough_id)))


def detail_fields(row: dict) -> dict:
    game = Game(
        id=row["gameId"], userId=row["userId"], title=row["game_title"],
        coverUrl=row["game_cover"], createdAt=row["game_created_at"],
    )
    return {**_with_note(row), "game": game}


def lock_owned_playthrough(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> None:
    """Check ownership and serialize child writes within the caller's active transaction."""
    if db.info.transaction_status != TransactionStatus.INTRANS:
        raise RuntimeError("Locking a playthrough requires an active transaction.")
    row = db.execute("""
        SELECT p.id FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id
        WHERE p.id = %s AND g.user_id = %s FOR NO KEY UPDATE OF p
    """, (playthrough_id, user_id)).fetchone()
    if row is None:
        raise ResourceNotFound("Playthrough not found.")


def lock_child_playthrough(db: psycopg.Connection, user_id: UUID, child_id: UUID, query: str, label: str) -> UUID:
    """Use a fixed owner-scoped query to resolve the parent before locking it."""
    with db.cursor(row_factory=tuple_row) as cursor:
        cursor.execute(query, (child_id, user_id))
        playthrough_id = require_resource(cursor.fetchone(), label)[0]
    try:
        lock_owned_playthrough(db, user_id, playthrough_id)
    except ResourceNotFound:
        # A concurrent parent deletion may win between lookup and lock.
        raise ResourceNotFound(f"{label} not found.") from None
    return playthrough_id


def _save_trackers(db: psycopg.Connection, playthrough_id: UUID, trackers: list[TrackerKind]) -> None:
    db.execute("""
        DELETE FROM playthrough_trackers WHERE playthrough_id = %s AND tracker <> ALL(%s::text[])
    """, (playthrough_id, trackers))
    db.execute("""
        INSERT INTO playthrough_trackers (playthrough_id, tracker)
        SELECT %s, tracker FROM unnest(%s::text[]) AS selected(tracker)
        ON CONFLICT (playthrough_id, tracker) DO NOTHING
    """, (playthrough_id, trackers))


def _save_note(db: psycopg.Connection, playthrough_id: UUID, note: SessionNoteInput | None) -> None:
    if note is None:
        db.execute("DELETE FROM session_notes WHERE playthrough_id = %s", (playthrough_id,))
        return
    # Unlike now(), clock_timestamp() is evaluated after taking the parent lock.
    # The monotonic floor keeps the newest write first even on a clock tie.
    db.execute("""
        INSERT INTO session_notes (playthrough_id, text, day, created_at)
        VALUES (%s, %s, %s, greatest(clock_timestamp(), (
            SELECT created_at + interval '1 microsecond' FROM session_notes
            WHERE playthrough_id = %s ORDER BY created_at DESC LIMIT 1
        )))
    """, (playthrough_id, note.text, note.day, playthrough_id))


def create_playthrough(db: psycopg.Connection, user_id: UUID, data: NewPlaythrough) -> Playthrough:
    from .collections import NewChecklist, create_checklist

    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        cursor.execute("SELECT id FROM games WHERE id = %s AND user_id = %s FOR KEY SHARE", (data.gameId, user_id))
        if cursor.fetchone() is None:
            raise ResourceNotFound("Game not found.")
        cursor.execute("""
            INSERT INTO playthroughs (game_id, name, character, notes, template_id)
            VALUES (%s, %s, %s, %s, %s) RETURNING id
        """, (data.gameId, data.name, data.character, data.notes, data.templateId))
        playthrough_id = cursor.fetchone()["id"]
        _save_trackers(db, playthrough_id, data.trackers)
        if "collections" in data.trackers:
            for name in STARTER_CHECKLISTS[data.templateId]:
                create_checklist(db, user_id, NewChecklist(playthroughId=playthrough_id, name=name))
        return Playthrough.model_validate(_owned_row(db, user_id, playthrough_id))


def update_playthrough(
    db: psycopg.Connection, user_id: UUID, playthrough_id: UUID, patch: PlaythroughPatch,
) -> Playthrough:
    fields = patch.model_fields_set
    if not fields:
        return Playthrough.model_validate(_owned_row(db, user_id, playthrough_id))
    with db.transaction():
        lock_owned_playthrough(db, user_id, playthrough_id)
        if fields & {"name", "character", "notes", "templateId"}:
            db.execute("""
                UPDATE playthroughs SET name = coalesce(%s, name),
                    character = CASE WHEN %s THEN %s ELSE character END,
                    notes = CASE WHEN %s THEN %s ELSE notes END,
                    template_id = coalesce(%s, template_id)
                WHERE id = %s
            """, (
                patch.name if "name" in fields else None,
                "character" in fields, patch.character,
                "notes" in fields, patch.notes,
                patch.templateId if "templateId" in fields else None,
                playthrough_id,
            ))
        if "trackers" in fields:
            _save_trackers(db, playthrough_id, patch.trackers)
        if "sessionNote" in fields:
            _save_note(db, playthrough_id, patch.sessionNote)
        return Playthrough.model_validate(_owned_row(db, user_id, playthrough_id))


def delete_playthrough(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> None:
    with db.transaction():
        result = db.execute("""
            DELETE FROM playthroughs AS p USING games AS g
            WHERE p.id = %s AND g.id = p.game_id AND g.user_id = %s
        """, (playthrough_id, user_id))
        if result.rowcount == 0:
            raise ResourceNotFound("Playthrough not found.")
