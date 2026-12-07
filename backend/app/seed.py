"""Explicit, non-destructive demo seed for a local Chronicle database."""
import argparse
import getpass
import warnings
from datetime import timedelta
from ipaddress import ip_address
from uuid import UUID

import psycopg
from psycopg import sql
from psycopg.rows import tuple_row

from .auth import PASSWORD_HASHER
from .collections import ChecklistItemPatch, NewChecklistItem, create_checklist_item, list_checklists, update_checklist_item
from .config import get_database_settings
from .db import connect_database
from .events import NewEvent, create_event
from .games import NewGame, create_game
from .migrate import MigrationError, migrate
from .objectives import NewObjective, ObjectivePatch, create_objective, update_objective
from .playthroughs import NewPlaythrough, PlaythroughPatch, SessionNoteInput, create_playthrough, update_playthrough

DEMO_EMAIL = "demo@chronicle.app"
# Reserved identity lets a repeat run distinguish our account from an existing registration.
DEMO_USER_ID = UUID("a6ed4cd3-f918-4796-84ee-a1c36cac41a5")


class SeedError(ValueError):
    """The demo seed cannot safely proceed."""


def seed_demo(db: psycopg.Connection, *, database: str, schema: str, password: str) -> bool:
    """Create the demo account and data once. Return False for an existing seed account."""
    if not 15 <= len(password) <= 128:
        raise SeedError("The demo password must be 15 to 128 characters.")
    status = migrate(db, database=database, schema=schema, check=True)
    if status.version < 3 or status.pending or status.needs_adoption:
        raise SeedError("Apply all Chronicle migrations to the target schema before seeding.")
    try:
        password_hash = PASSWORD_HASHER.hash(password)
    except UnicodeEncodeError:
        raise SeedError("Enter a valid demo password.") from None

    with db.transaction(), db.cursor(row_factory=tuple_row) as cursor:
        db.execute(sql.SQL("SET LOCAL search_path TO {}, pg_temp").format(sql.Identifier(schema)))
        account = cursor.execute("""
            INSERT INTO users (id, email, password_hash, display_name)
            VALUES (%s, %s, %s, 'Traveler') ON CONFLICT DO NOTHING RETURNING id
        """, (DEMO_USER_ID, DEMO_EMAIL, password_hash)).fetchone()
        if account is None:
            existing = cursor.execute("SELECT id FROM users WHERE email = %s", (DEMO_EMAIL,)).fetchone()
            if existing == (DEMO_USER_ID,):
                return False
            raise SeedError("The demo email or reserved demo ID is already in use. Existing accounts were preserved.")

        game = create_game(db, DEMO_USER_ID, NewGame(title="Elden Ring", coverUrl="/covers/elden-ring.jpg"))
        run = create_playthrough(db, DEMO_USER_ID, NewPlaythrough(
            gameId=game.id, name="The Tarnished: First Journey", character="Astra",
            templateId="story", trackers=["journal", "objectives", "collections", "milestones"],
        ))
        for day, title, event_type, hours_ago in (
            (40, "Acquired Mimic Tear", "item", 7),
            (41, "Discovered Nokron", "exploration", 5),
            (42, "Defeated Radahn", "combat", 2),
        ):
            create_event(db, DEMO_USER_ID, NewEvent(
                playthroughId=run.id, title=title, type=event_type,
                day=day, loggedAt=run.createdAt - timedelta(hours=hours_ago),
            ))
        update_playthrough(db, DEMO_USER_ID, run.id, PlaythroughPatch(
            sessionNote=SessionNoteInput(text="Remember to explore Nokron next.", day=42),
        ))
        completed = create_objective(db, DEMO_USER_ID, NewObjective(
            playthroughId=run.id, title="Find Starscourge Radahn",
        ))
        update_objective(db, DEMO_USER_ID, completed.id, ObjectivePatch(completed=True))
        create_objective(db, DEMO_USER_ID, NewObjective(
            playthroughId=run.id, title="Explore Nokron", priority="high",
        ))
        checklist = list_checklists(db, DEMO_USER_ID, run.id)[0]
        item = create_checklist_item(db, DEMO_USER_ID, NewChecklistItem(
            checklistId=checklist.id, name="Academy Glintstone Key", location="Liurnia of the Lakes",
        ))
        update_checklist_item(db, DEMO_USER_ID, item.id, ChecklistItemPatch(collected=True))
        create_checklist_item(db, DEMO_USER_ID, NewChecklistItem(
            checklistId=checklist.id, name="Dectus Medallion (Left)", location="Fort Haight",
        ))
        return True


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Create Chronicle demo data once in a local PostgreSQL database.")
    parser.add_argument("--database", required=True)
    parser.add_argument("--schema", default="public")
    args = parser.parse_args(argv)

    try:
        settings = get_database_settings(database=args.database)
        if settings.host.lower() not in {"localhost", "127.0.0.1", "::1"}:
            raise SeedError("The demo seed requires a local PostgreSQL endpoint.")
        with connect_database(settings, autocommit=True) as db:
            if not ip_address(db.info.hostaddr).is_loopback:
                raise SeedError("The connected PostgreSQL endpoint is not local.")
            print(f"Verified target: [{db.info.hostaddr}]:{db.info.port} / {db.info.dbname} / {args.schema}")
            with warnings.catch_warnings():
                warnings.simplefilter("error", getpass.GetPassWarning)
                password = getpass.getpass("Demo password: ")
                if password != getpass.getpass("Confirm demo password: "):
                    raise SeedError("The passwords did not match.")
            created = seed_demo(db, database=settings.name, schema=args.schema, password=password)
    except (SeedError, MigrationError) as error:
        parser.exit(1, f"{error}\n")
    except (getpass.GetPassWarning, EOFError, KeyboardInterrupt):
        parser.exit(1, "Use an interactive terminal with hidden password input.\n")
    except (psycopg.Error, ValueError, OSError):
        parser.exit(1, "Demo setup failed. Check the local database configuration and migration status.\n")
    if created:
        print(f"Created demo data for {DEMO_EMAIL}.")
    else:
        print(f"Demo account {DEMO_EMAIL} already exists. Kept its account and data as-is.")


if __name__ == "__main__":
    main()
