import os
import unittest
import uuid

from psycopg import errors, sql

from app.migrate import MigrationStatus, migrate
from db_test_support import TEST_DATABASE, DatabaseSchemaTestCase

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
class SchemaTests(DatabaseSchemaTestCase):
    """Runs the migrations in a throwaway schema of chronicle_test, never in public."""

    def setUp(self):
        super().setUp()
        self.initial_status = migrate(self.db, database=TEST_DATABASE, schema=self.schema)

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
        self.assertEqual(self.initial_status, MigrationStatus(4, ()))
        self.assertEqual(migrate(self.db, database=TEST_DATABASE, schema=self.schema), self.initial_status)
        self.assertEqual(self.db.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall(), [(1,), (2,), (3,), (4,)])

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



    def assert_playthrough_touched(self, playthrough, query, params=()):
        previous = self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (playthrough,))
        result = self.db.execute(query, params)
        updated = self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (playthrough,))
        self.assertGreater(updated, previous)
        return result

    def test_editing_playthrough_details_changes_its_timestamp(self):
        game = self.game(self.user())
        playthrough = self.playthrough(game)
        unrelated = self.playthrough(game, "Unrelated")
        before = self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (unrelated,))
        created = self.one("SELECT created_at FROM playthroughs WHERE id = %s", (playthrough,))

        self.assert_playthrough_touched(
            playthrough, "UPDATE playthroughs SET name = 'Edited' WHERE id = %s", (playthrough,)
        )

        self.assertEqual(self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (unrelated,)), before)
        self.assertEqual(self.one("SELECT created_at FROM playthroughs WHERE id = %s", (playthrough,)), created)

    def test_event_edits_change_only_the_write_timestamp_unless_date_is_explicit(self):
        playthrough = self.playthrough(self.game(self.user()))
        event_id, created, logged, previous = self.db.execute("""
            INSERT INTO journal_events (playthrough_id, title, type, day, created_at, logged_at)
            VALUES (%s, 'Started', 'story', 1, '2000-01-01T00:00:00Z', '1999-12-31T00:00:00Z')
            RETURNING id, created_at, logged_at, updated_at
        """, (playthrough,)).fetchone()

        result = self.assert_playthrough_touched(playthrough, """
            UPDATE journal_events SET title = 'Edited' WHERE id = %s
            RETURNING created_at, logged_at, updated_at
        """, (event_id,))
        new_created, new_logged, updated = result.fetchone()
        self.assertGreater(updated, previous)
        self.assertEqual((new_created, new_logged), (created, logged))

        result = self.assert_playthrough_touched(playthrough, """
            UPDATE journal_events SET logged_at = '1999-07-02T00:00:00Z' WHERE id = %s
            RETURNING created_at, logged_at, updated_at
        """, (event_id,))
        new_created, new_logged, previous = result.fetchone()
        self.assertEqual(new_created, created)
        self.assertNotEqual(new_logged, logged)
        self.assertGreater(previous, updated)

    def test_child_inserts_edits_and_deletes_touch_the_owning_playthrough(self):
        game = self.game(self.user())
        playthrough = self.playthrough(game)
        unrelated = self.playthrough(game, "Unrelated")
        before = self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (unrelated,))
        cases = {
            "journal_events": (
                "INSERT INTO journal_events (playthrough_id, title, type, day) VALUES (%s, 'Start', 'story', 1)",
                "UPDATE journal_events SET title = 'Played' WHERE playthrough_id = %s",
            ),
            "objectives": (
                "INSERT INTO objectives (playthrough_id, title) VALUES (%s, 'Start')",
                "UPDATE objectives SET title = 'Goal' WHERE playthrough_id = %s",
            ),
            "playthrough_trackers": (
                "INSERT INTO playthrough_trackers (playthrough_id, tracker) VALUES (%s, 'journal')",
                "UPDATE playthrough_trackers SET tracker = 'collections' WHERE playthrough_id = %s",
            ),
            "session_notes": (
                "INSERT INTO session_notes (playthrough_id, text, day) VALUES (%s, 'Start', 1)",
                "UPDATE session_notes SET text = 'Edited' WHERE playthrough_id = %s",
            ),
            "checklists": (
                "INSERT INTO checklists (playthrough_id, name) VALUES (%s, 'Start')",
                "UPDATE checklists SET name = 'Edited' WHERE playthrough_id = %s",
            ),
        }
        with self.db.transaction():
            for table, (insert, edit) in cases.items():
                delete = sql.SQL("DELETE FROM {} WHERE playthrough_id = %s").format(sql.Identifier(table))
                for query in (insert, edit, delete):
                    with self.subTest(table=table, query=query):
                        self.assert_playthrough_touched(playthrough, query, (playthrough,))
        self.assertEqual(self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (unrelated,)), before)

    def test_checklist_item_writes_and_checklist_cascade_touch_playthrough(self):
        playthrough = self.playthrough(self.game(self.user()))
        checklist = self.one(
            "INSERT INTO checklists (playthrough_id, name) VALUES (%s, 'Tasks') RETURNING id", (playthrough,)
        )
        insert = "INSERT INTO checklist_items (checklist_id, name) VALUES (%s, 'First') RETURNING id"
        item = self.assert_playthrough_touched(playthrough, insert, (checklist,)).fetchone()[0]
        self.assert_playthrough_touched(
            playthrough, "UPDATE checklist_items SET collected = true WHERE id = %s", (item,)
        )
        self.assert_playthrough_touched(playthrough, "DELETE FROM checklist_items WHERE id = %s", (item,))
        self.assert_playthrough_touched(playthrough, insert, (checklist,))
        self.assert_playthrough_touched(playthrough, "DELETE FROM checklists WHERE id = %s", (checklist,))
        self.assertEqual(self.count("checklist_items"), 0)

    def test_deleting_a_playthrough_removes_descendants_without_touching_another(self):
        game = self.game(self.user())
        deleted = self.full_playthrough(game)
        kept = self.full_playthrough(game)
        before = self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (kept,))

        self.db.execute("DELETE FROM playthroughs WHERE id = %s", (deleted,))

        for table in PLAYTHROUGH_TABLES:
            with self.subTest(table=table):
                self.assertEqual(self.count(table), 1)
        self.assertEqual(self.one("SELECT updated_at FROM playthroughs WHERE id = %s", (kept,)), before)

    def test_index_keys_match_the_queries_and_ownership_joins(self):
        definitions = dict(self.db.execute("""
            SELECT indexname, indexdef FROM pg_catalog.pg_indexes WHERE schemaname = %s
        """, (self.schema,)).fetchall())
        expected = {
            "games_user_id_title_key": "(user_id, lower(title))",
            "playthroughs_game_id_idx": "(game_id)",
            "journal_events_timeline_idx": "(playthrough_id, day DESC, logged_at DESC, id DESC)",
            "objectives_playthrough_created_idx": "(playthrough_id, created_at)",
            "session_notes_playthrough_created_idx": "(playthrough_id, created_at DESC)",
            "checklists_playthrough_created_idx": "(playthrough_id, created_at)",
            "checklist_items_checklist_created_idx": "(checklist_id, created_at)",
        }
        for index, keys in expected.items():
            with self.subTest(index=index):
                self.assertTrue(definitions[index].endswith(keys), definitions[index])

if __name__ == "__main__":
    unittest.main()
