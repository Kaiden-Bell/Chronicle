"""Owned objectives database operations."""
from typing import Literal
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, StrictBool

from .playthroughs import lock_child_playthrough, lock_owned_playthrough
from .resources import OptionalText, RequiredText, ResourceInput, ResourceNotFound, UtcTimestamp, require_resource

Priority = Literal["normal", "high"]

class Objective(BaseModel):
    id: UUID
    playthroughId: UUID
    createdAt: UtcTimestamp
    title: str
    details: str | None = None
    priority: Priority
    completed: bool
    completedAt: UtcTimestamp | None = None


class NewObjective(ResourceInput):
    playthroughId: UUID
    title: RequiredText
    details: OptionalText = None
    priority: Priority = "normal"


class ObjectivePatch(ResourceInput):
    title: RequiredText = Field(default_factory=str)
    details: OptionalText = None
    priority: Priority = Field(default_factory=lambda: "normal")
    completed: StrictBool = False


COLUMNS = 'id, playthrough_id AS "playthroughId", created_at AS "createdAt", title, details, priority, completed_at IS NOT NULL AS completed, completed_at AS "completedAt"'
OWNED_PARENT = """
    SELECT p.id FROM objectives AS child
    JOIN playthroughs AS p ON p.id = child.playthrough_id
    JOIN games AS g ON g.id = p.game_id
    WHERE child.id = %s AND g.user_id = %s
"""


def list_objectives(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> list[Objective]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT child.* FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id
            LEFT JOIN LATERAL (
                SELECT {COLUMNS} FROM objectives WHERE playthrough_id = p.id
            ) AS child ON true
            WHERE p.id = %s AND g.user_id = %s
            ORDER BY child."createdAt", child.id
        """, (playthrough_id, user_id))
        rows = cursor.fetchall()
        if not rows:
            raise ResourceNotFound("Playthrough not found.")
        return [Objective.model_validate(row) for row in rows if row["id"] is not None]


def get_objective(db: psycopg.Connection, user_id: UUID, objective_id: UUID) -> Objective:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT {COLUMNS} FROM objectives
            WHERE id = %s AND playthrough_id = ANY (
                SELECT p.id FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id WHERE g.user_id = %s
            )
        """, (objective_id, user_id))
        return Objective.model_validate(require_resource(cursor.fetchone(), "Objective"))


def create_objective(db: psycopg.Connection, user_id: UUID, data: NewObjective) -> Objective:
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        lock_owned_playthrough(db, user_id, data.playthroughId)
        cursor.execute(f"""
            INSERT INTO objectives (playthrough_id, title, details, priority)
            VALUES (%s, %s, %s, %s) RETURNING {COLUMNS}
        """, (data.playthroughId, data.title, data.details, data.priority))
        return Objective.model_validate(cursor.fetchone())


def update_objective(db: psycopg.Connection, user_id: UUID, objective_id: UUID, patch: ObjectivePatch) -> Objective:
    fields = patch.model_fields_set
    if not fields:
        return get_objective(db, user_id, objective_id)
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        parent = lock_child_playthrough(db, user_id, objective_id, OWNED_PARENT, "Objective")
        cursor.execute(f"""
            UPDATE objectives SET title = coalesce(%s, title), details = CASE WHEN %s THEN %s ELSE details END,
                priority = coalesce(%s, priority),
                completed_at = CASE WHEN NOT %s THEN completed_at
                                    WHEN %s THEN coalesce(completed_at, clock_timestamp()) END
            WHERE id = %s AND playthrough_id = %s RETURNING {COLUMNS}
        """, (
            patch.title if "title" in fields else None, "details" in fields, patch.details,
            patch.priority if "priority" in fields else None, "completed" in fields, patch.completed, objective_id, parent,
        ))
        return Objective.model_validate(require_resource(cursor.fetchone(), "Objective"))


def delete_objective(db: psycopg.Connection, user_id: UUID, objective_id: UUID) -> None:
    with db.transaction():
        parent = lock_child_playthrough(db, user_id, objective_id, OWNED_PARENT, "Objective")
        result = db.execute(
            "DELETE FROM objectives WHERE id = %s AND playthrough_id = %s RETURNING id", (objective_id, parent)
        )
        require_resource(result.fetchone(), "Objective")
