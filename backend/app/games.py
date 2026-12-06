"""Owner-scoped game library operations."""
from uuid import UUID

import psycopg
from psycopg.errors import UniqueViolation
from psycopg.rows import dict_row
from pydantic import BaseModel, Field

from .resources import DuplicateGameTitle, OptionalText, RequiredText, ResourceInput, ResourceNotFound, UtcTimestamp


class Game(BaseModel):
    id: UUID
    userId: UUID
    title: str
    coverUrl: str | None = None
    createdAt: UtcTimestamp


class NewGame(ResourceInput):
    title: RequiredText
    coverUrl: OptionalText = None


class GamePatch(ResourceInput):
    title: RequiredText = Field(default_factory=str)
    coverUrl: OptionalText = None


GAME_COLUMNS = 'id, user_id AS "userId", title, cover_url AS "coverUrl", created_at AS "createdAt"'


def list_games(db: psycopg.Connection, user_id: UUID) -> list[Game]:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"""
            SELECT {GAME_COLUMNS} FROM games WHERE user_id = %s ORDER BY lower(title), id
        """, (user_id,))
        return [Game.model_validate(row) for row in cursor]


def get_game(db: psycopg.Connection, user_id: UUID, game_id: UUID) -> Game:
    with db.cursor(row_factory=dict_row) as cursor:
        cursor.execute(f"SELECT {GAME_COLUMNS} FROM games WHERE id = %s AND user_id = %s", (game_id, user_id))
        row = cursor.fetchone()
        if row is None:
            raise ResourceNotFound("Game not found.")
        return Game.model_validate(row)


def create_game(db: psycopg.Connection, user_id: UUID, data: NewGame) -> Game:
    try:
        with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
            cursor.execute(f"""
                INSERT INTO games (user_id, title, cover_url) VALUES (%s, %s, %s)
                RETURNING {GAME_COLUMNS}
            """, (user_id, data.title, data.coverUrl))
            return Game.model_validate(cursor.fetchone())
    except UniqueViolation as error:
        if error.diag.constraint_name == "games_user_id_title_key":
            raise DuplicateGameTitle(f"{data.title} is already in your library.") from error
        raise


def update_game(db: psycopg.Connection, user_id: UUID, game_id: UUID, patch: GamePatch) -> Game:
    fields = patch.model_fields_set
    if not fields:
        return get_game(db, user_id, game_id)
    try:
        with db.transaction(), db.cursor(row_factory=dict_row) as cursor:
            cursor.execute(f"""
                UPDATE games
                SET title = coalesce(%s, title),
                    cover_url = CASE WHEN %s THEN %s ELSE cover_url END
                WHERE id = %s AND user_id = %s
                RETURNING {GAME_COLUMNS}
            """, (patch.title if "title" in fields else None, "coverUrl" in fields, patch.coverUrl, game_id, user_id))
            row = cursor.fetchone()
            if row is None:
                raise ResourceNotFound("Game not found.")
            return Game.model_validate(row)
    except UniqueViolation as error:
        if error.diag.constraint_name == "games_user_id_title_key":
            raise DuplicateGameTitle(f"{patch.title} is already in your library.") from error
        raise


def delete_game(db: psycopg.Connection, user_id: UUID, game_id: UUID) -> None:
    with db.transaction():
        if db.execute("DELETE FROM games WHERE id = %s AND user_id = %s", (game_id, user_id)).rowcount == 0:
            raise ResourceNotFound("Game not found.")
