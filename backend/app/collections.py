"""Owned checklists database operations."""
from uuid import UUID

import psycopg
from psycopg.rows import dict_row
from pydantic import BaseModel, Field, StrictBool

from .playthroughs import lock_child_playthrough, lock_owned_playthrough
from .resources import OptionalText, RequiredText, ResourceInput, ResourceNotFound, UtcTimestamp, require_resource



class Checklist(BaseModel):
    id: UUID
    playthroughId: UUID
    createdAt: UtcTimestamp
    name: str


class NewChecklist(ResourceInput):
    playthroughId: UUID
    name: RequiredText


class ChecklistPatch(ResourceInput):
    name: RequiredText = Field(default_factory=str)


COLUMNS = 'id, playthrough_id AS "playthroughId", created_at AS "createdAt", name'
OWNED_PARENT = """
    SELECT p.id FROM checklists AS child
    JOIN playthroughs AS p ON p.id = child.playthrough_id
    JOIN games AS g ON g.id = p.game_id
    WHERE child.id = %s AND g.user_id = %s
"""


def list_checklists(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> list[Checklist]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT child.* FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id
            LEFT JOIN LATERAL (
                SELECT {COLUMNS} FROM checklists WHERE playthrough_id = p.id
            ) AS child ON true
            WHERE p.id = %s AND g.user_id = %s
            ORDER BY child."createdAt", child.id
        """, (playthrough_id, user_id))
        rows = cursor.fetchall()
        if not rows:
            raise ResourceNotFound("Playthrough not found.")
        return [Checklist.model_validate(row) for row in rows if row["id"] is not None]


def get_checklist(db: psycopg.Connection, user_id: UUID, checklist_id: UUID) -> Checklist:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT {COLUMNS} FROM checklists
            WHERE id = %s AND playthrough_id = ANY (
                SELECT p.id FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id WHERE g.user_id = %s
            )
        """, (checklist_id, user_id))
        return Checklist.model_validate(require_resource(cursor.fetchone(), "Checklist"))


def create_checklist(db: psycopg.Connection, user_id: UUID, data: NewChecklist) -> Checklist:
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        lock_owned_playthrough(db, user_id, data.playthroughId)
        cursor.execute(f"""
            INSERT INTO checklists (playthrough_id, name, created_at)
            VALUES (%s, %s, greatest(clock_timestamp(), (
                SELECT max(created_at) + interval '1 microsecond' FROM checklists WHERE playthrough_id = %s
            ))) RETURNING {COLUMNS}
        """, (data.playthroughId, data.name, data.playthroughId))
        return Checklist.model_validate(cursor.fetchone())


def update_checklist(db: psycopg.Connection, user_id: UUID, checklist_id: UUID, patch: ChecklistPatch) -> Checklist:
    fields = patch.model_fields_set
    if not fields:
        return get_checklist(db, user_id, checklist_id)
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        parent = lock_child_playthrough(db, user_id, checklist_id, OWNED_PARENT, "Checklist")
        cursor.execute(f"""
            UPDATE checklists SET name = %s
            WHERE id = %s AND playthrough_id = %s RETURNING {COLUMNS}
        """, (
            patch.name, checklist_id, parent,
        ))
        return Checklist.model_validate(require_resource(cursor.fetchone(), "Checklist"))


def delete_checklist(db: psycopg.Connection, user_id: UUID, checklist_id: UUID) -> None:
    with db.transaction():
        parent = lock_child_playthrough(db, user_id, checklist_id, OWNED_PARENT, "Checklist")
        result = db.execute(
            "DELETE FROM checklists WHERE id = %s AND playthrough_id = %s RETURNING id", (checklist_id, parent)
        )
        require_resource(result.fetchone(), "Checklist")


class ChecklistItem(BaseModel):
    id: UUID
    checklistId: UUID
    name: str
    location: str | None = None
    collected: bool
    createdAt: UtcTimestamp


class NewChecklistItem(ResourceInput):
    checklistId: UUID
    name: RequiredText
    location: OptionalText = None


class ChecklistItemPatch(ResourceInput):
    name: RequiredText = Field(default_factory=str)
    location: OptionalText = None
    collected: StrictBool = False


ITEM_COLUMNS = 'id, checklist_id AS "checklistId", name, location, collected, created_at AS "createdAt"'
ITEM_PARENT = """
    SELECT p.id FROM checklist_items AS item JOIN checklists AS c ON c.id = item.checklist_id
    JOIN playthroughs AS p ON p.id = c.playthrough_id JOIN games AS g ON g.id = p.game_id
    WHERE item.id = %s AND g.user_id = %s
"""


def list_checklist_items(db: psycopg.Connection, user_id: UUID, playthrough_id: UUID) -> list[ChecklistItem]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT item.* FROM playthroughs AS p JOIN games AS g ON g.id = p.game_id
            LEFT JOIN LATERAL (
                SELECT {ITEM_COLUMNS} FROM checklist_items
                WHERE checklist_id IN (SELECT id FROM checklists WHERE playthrough_id = p.id)
            ) AS item ON true
            WHERE p.id = %s AND g.user_id = %s
            ORDER BY item."createdAt", item.id
        """, (playthrough_id, user_id))
        rows = cursor.fetchall()
        if not rows:
            raise ResourceNotFound("Playthrough not found.")
        return [ChecklistItem.model_validate(row) for row in rows if row["id"] is not None]


def get_checklist_item(db: psycopg.Connection, user_id: UUID, item_id: UUID) -> ChecklistItem:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT {ITEM_COLUMNS} FROM checklist_items WHERE id = %s AND checklist_id IN (
                SELECT c.id FROM checklists AS c JOIN playthroughs AS p ON p.id = c.playthrough_id
                JOIN games AS g ON g.id = p.game_id WHERE g.user_id = %s
            )
        """, (item_id, user_id))
        return ChecklistItem.model_validate(require_resource(cursor.fetchone(), "Checklist item"))


def create_checklist_item(db: psycopg.Connection, user_id: UUID, data: NewChecklistItem) -> ChecklistItem:
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        parent = lock_child_playthrough(db, user_id, data.checklistId, OWNED_PARENT, "Checklist")
        cursor.execute(f"""
            INSERT INTO checklist_items (checklist_id, name, location)
            SELECT id, %s, %s FROM checklists WHERE id = %s AND playthrough_id = %s
            RETURNING {ITEM_COLUMNS}
        """, (data.name, data.location, data.checklistId, parent))
        return ChecklistItem.model_validate(require_resource(cursor.fetchone(), "Checklist"))


def update_checklist_item(
    db: psycopg.Connection, user_id: UUID, item_id: UUID, patch: ChecklistItemPatch,
) -> ChecklistItem:
    fields = patch.model_fields_set
    if not fields:
        return get_checklist_item(db, user_id, item_id)
    with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
        parent = lock_child_playthrough(db, user_id, item_id, ITEM_PARENT, "Checklist item")
        cursor.execute(f"""
            UPDATE checklist_items SET name = coalesce(%s, name),
                location = CASE WHEN %s THEN %s ELSE location END,
                collected = coalesce(%s, collected)
            WHERE id = %s AND checklist_id IN (SELECT id FROM checklists WHERE playthrough_id = %s)
            RETURNING {ITEM_COLUMNS}
        """, (
            patch.name if "name" in fields else None, "location" in fields, patch.location,
            patch.collected if "collected" in fields else None, item_id, parent,
        ))
        return ChecklistItem.model_validate(require_resource(cursor.fetchone(), "Checklist item"))


def delete_checklist_item(db: psycopg.Connection, user_id: UUID, item_id: UUID) -> None:
    with db.transaction():
        parent = lock_child_playthrough(db, user_id, item_id, ITEM_PARENT, "Checklist item")
        result = db.execute("""
            DELETE FROM checklist_items WHERE id = %s
            AND checklist_id IN (SELECT id FROM checklists WHERE playthrough_id = %s)
            RETURNING id
        """, (item_id, parent))
        require_resource(result.fetchone(), "Checklist item")
