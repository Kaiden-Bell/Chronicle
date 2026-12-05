import os
import unittest
import uuid

import psycopg
from psycopg import errors, sql

from app.config import get_database_settings
from app.migrate import apply_schema

PLAYTHROUGH_TABLES = (
    "playthroughs",
    "playthrough_trackers",
    "session_notes",
    "journal_events",
    "objectives",
    "checklists",
    "checklist_items",
)


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class SchemaTests(unittest.TestCase):
    """Runs the migrations in a throwaway schema of chronicle_test, never in public."""

    def setUp(self):
        settings = get_database_settings(database="chronicle_test")
        self.db = psycopg.connect(
            host=settings.host,
            port=settings.port,
            dbname=settings.name,
            user=settings.user,
            password=settings.password,
            connect_timeout=3,
            autocommit=True,
        )
        self.addCleanup(self.db.close)

        schema = sql.Identifier(f"test_{uuid.uuid4().hex}")
        self.db.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
        self.addCleanup(self.db.execute, sql.SQL("DROP SCHEMA {} CASCADE").format(schema))
        self.db.execute(sql.SQL("SET search_path TO {}").format(schema))

        self.created = apply_schema(self.db)

    # ---------- helpers ----------

    def one(self, query, params=()):
        return self.db.execute(query, params).fetchone()[0]

    def user(self, email="ash@example.com"):
        return self.one(
            "INSERT INTO users (email, password_hash, display_name) VALUES (%s, 'hash', 'Ash') RETURNING id",
            (email,),
        )

    def game(self, user_id, title="Elden Ring"):
        return self.one("INSERT INTO games (user_id, title) VALUES (%s, %s) RETURNING id", (user_id, title))

    def playthrough(self, game_id, name="First run"):
        return self.one(
            "INSERT INTO playthroughs (game_id, name, template_id) VALUES (%s, %s, 'story') RETURNING id",
            (game_id, name),
        )

    def assert_rejected(self, error, query, params=()):
        with self.assertRaises(error):
            with self.db.transaction():
                self.db.execute(query, params)

    def count(self, table):
        return self.one(sql.SQL("SELECT count(*) FROM {}").format(sql.Identifier(table)))

    def full_playthrough(self, game_id):
        """A playthrough with one row in every table under it."""
        pt = self.playthrough(game_id)
        self.db.execute("INSERT INTO playthrough_trackers (playthrough_id, tracker) VALUES (%s, 'journal')", (pt,))
        self.db.execute("INSERT INTO session_notes (playthrough_id, text, day) VALUES (%s, 'At the gate', 2)", (pt,))
        self.db.execute(
            "INSERT INTO journal_events (playthrough_id, title, type, day) VALUES (%s, 'Beat Margit', 'combat', 1)",
            (pt,),
        )
        self.db.execute("INSERT INTO objectives (playthrough_id, title) VALUES (%s, 'Find the map')", (pt,))
        checklist = self.one(
            "INSERT INTO checklists (playthrough_id, name) VALUES (%s, 'Spirit Ashes') RETURNING id", (pt,)
        )
        self.db.execute("INSERT INTO checklist_items (checklist_id, name) VALUES (%s, 'Lone Wolf')", (checklist,))
        return pt

    # ---------- applying the schema ----------

    def test_schema_applies_once(self):
        self.assertTrue(self.created)
        self.assertFalse(apply_schema(self.db))

    # ---------- defaults ----------

    def test_defaults_are_filled_in(self):
        pt = self.playthrough(self.game(self.user()))
        event = self.one(
            "INSERT INTO journal_events (playthrough_id, title, type, day) VALUES (%s, 'T', 'story', 1) RETURNING id",
            (pt,),
        )
        objective = self.one("INSERT INTO objectives (playthrough_id, title) VALUES (%s, 'Go') RETURNING id", (pt,))

        self.assertIsInstance(pt, uuid.UUID)
        self.assertEqual(
            self.db.execute(
                "SELECT created_at IS NOT NULL, updated_at IS NOT NULL FROM playthroughs WHERE id = %s", (pt,)
            ).fetchone(),
            (True, True),
        )
        self.assertEqual(
            self.db.execute("SELECT importance, logged_at IS NOT NULL FROM journal_events WHERE id = %s", (event,))
            .fetchone(),
            ("normal", True),
        )
        self.assertEqual(
            self.db.execute("SELECT priority, completed_at FROM objectives WHERE id = %s", (objective,)).fetchone(),
            ("normal", None),
        )

    # ---------- ownership ----------

    def test_playthrough_owner_is_the_games_owner(self):
        ash, bo = self.user("ash@example.com"), self.user("bo@example.com")
        pt = self.playthrough(self.game(ash))
        self.playthrough(self.game(bo))

        owner = self.one(
            "SELECT g.user_id FROM playthroughs p JOIN games g ON g.id = p.game_id WHERE p.id = %s", (pt,)
        )
        self.assertEqual(owner, ash)

    # ---------- uniqueness ----------

    def test_game_titles_are_unique_per_user_ignoring_case(self):
        ash, bo = self.user("ash@example.com"), self.user("bo@example.com")
        self.game(ash, "Elden Ring")
        self.game(bo, "Elden Ring")
        self.assert_rejected(
            errors.UniqueViolation, "INSERT INTO games (user_id, title) VALUES (%s, 'elden ring')", (ash,)
        )

    def test_emails_are_unique(self):
        self.user("ash@example.com")
        self.assert_rejected(
            errors.UniqueViolation,
            "INSERT INTO users (email, password_hash, display_name) VALUES ('ash@example.com', 'h', 'Ash')",
        )

    def test_a_tracker_is_switched_on_at_most_once(self):
        pt = self.playthrough(self.game(self.user()))
        insert = "INSERT INTO playthrough_trackers (playthrough_id, tracker) VALUES (%s, %s)"
        self.db.execute(insert, (pt, "journal"))
        self.db.execute(insert, (pt, "objectives"))
        self.assert_rejected(errors.UniqueViolation, insert, (pt, "journal"))

    def test_a_playthrough_keeps_every_session_note(self):
        pt = self.playthrough(self.game(self.user()))
        insert = "INSERT INTO session_notes (playthrough_id, text, day, created_at) VALUES (%s, %s, %s, %s)"
        self.db.execute(insert, (pt, "Reached the castle", 3, "2026-12-01T20:00Z"))
        self.db.execute(insert, (pt, "Left off at the gate", 4, "2026-12-02T20:00Z"))

        latest = self.one(
            "SELECT text FROM session_notes WHERE playthrough_id = %s ORDER BY created_at DESC LIMIT 1", (pt,)
        )
        self.assertEqual(self.count("session_notes"), 2)
        self.assertEqual(latest, "Left off at the gate")

    # ---------- check constraints ----------

    def test_invalid_values_are_rejected(self):
        user = self.user()
        game = self.game(user)
        pt = self.playthrough(game)
        insert_user = "INSERT INTO users (email, password_hash, display_name) VALUES (%s, 'h', %s)"
        insert_pt = "INSERT INTO playthroughs (game_id, name, template_id) VALUES (%s, %s, %s)"
        insert_event = "INSERT INTO journal_events (playthrough_id, title, type, day) VALUES (%s, %s, %s, %s)"
        insert_note = "INSERT INTO session_notes (playthrough_id, text, day) VALUES (%s, %s, %s)"
        cases = {
            "uppercase email": (insert_user, ("Ash@Example.com", "Ash")),
            "malformed email": (insert_user, ("ash@example", "Ash")),
            "email with whitespace": (insert_user, ("\tash@example.com", "Ash")),
            "blank display name": (insert_user, ("x@example.com", "  ")),
            "blank game title": ("INSERT INTO games (user_id, title) VALUES (%s, ' ')", (user,)),
            "blank playthrough name": (insert_pt, (game, "", "story")),
            "unknown template": (insert_pt, (game, "Run", "racing")),
            "unknown tracker": (
                "INSERT INTO playthrough_trackers (playthrough_id, tracker) VALUES (%s, 'quests')",
                (pt,),
            ),
            "blank session note": (insert_note, (pt, " ", 1)),
            "session note day zero": (insert_note, (pt, "Note", 0)),
            "blank event title": (insert_event, (pt, "\t", "story", 1)),
            "unknown event type": (insert_event, (pt, "Title", "romance", 1)),
            "event day zero": (insert_event, (pt, "Title", "story", 0)),
            "unknown importance": (
                "INSERT INTO journal_events (playthrough_id, title, type, day, importance) "
                "VALUES (%s, 'T', 'story', 1, 'urgent')",
                (pt,),
            ),
            "blank optional details": (
                "INSERT INTO journal_events (playthrough_id, title, type, day, details) "
                "VALUES (%s, 'T', 'story', 1, '')",
                (pt,),
            ),
            "unknown priority": (
                "INSERT INTO objectives (playthrough_id, title, priority) VALUES (%s, 'T', 'low')",
                (pt,),
            ),
            "blank checklist name": ("INSERT INTO checklists (playthrough_id, name) VALUES (%s, '')", (pt,)),
            "newline-only checklist name": ("INSERT INTO checklists (playthrough_id, name) VALUES (%s, %s)", (pt, "\n")),
        }
        for label, (query, params) in cases.items():
            with self.subTest(label):
                self.assert_rejected(errors.CheckViolation, query, params)

    # ---------- cascades ----------

    def test_deleting_a_game_removes_everything_under_it(self):
        user = self.user()
        game, other_game = self.game(user, "Elden Ring"), self.game(user, "Hades")
        self.full_playthrough(game)
        kept = self.full_playthrough(other_game)

        self.db.execute("DELETE FROM games WHERE id = %s", (game,))

        for table in PLAYTHROUGH_TABLES:
            with self.subTest(table):
                self.assertEqual(self.count(table), 1)
        self.assertEqual(self.one("SELECT id FROM playthroughs"), kept)

    def test_deleting_a_user_removes_everything_they_own(self):
        ash, bo = self.user("ash@example.com"), self.user("bo@example.com")
        self.full_playthrough(self.game(ash))
        self.full_playthrough(self.game(bo))

        self.db.execute("DELETE FROM users WHERE id = %s", (ash,))

        self.assertEqual(self.count("games"), 1)
        for table in PLAYTHROUGH_TABLES:
            with self.subTest(table):
                self.assertEqual(self.count(table), 1)


if __name__ == "__main__":
    unittest.main()
