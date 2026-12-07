import io
import os
import unittest
from contextlib import redirect_stdout
from unittest.mock import patch

from psycopg import errors

from app.auth import PASSWORD_HASHER
from app.collections import list_checklist_items, list_checklists
from app.events import NewEvent, create_event, list_events
from app.games import GamePatch, NewGame, create_game, get_game, update_game
from app.migrate import migrate
from app.objectives import NewObjective, ObjectivePatch, create_objective, update_objective
from app.playthroughs import NewPlaythrough, PlaythroughPatch, SessionNoteInput, create_playthrough, list_playthroughs, update_playthrough
from app.resources import ResourceNotFound
from app.seed import DEMO_EMAIL, DEMO_USER_ID, SeedError, main, seed_demo
from app.summaries import get_current_playthrough_summary, get_playthrough_summary, list_playthrough_summaries
from db_test_support import TEST_DATABASE, DatabaseSchemaTestCase, local_test_settings

PASSWORD = "test fixture long password"


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class SummaryAndDemoTests(DatabaseSchemaTestCase):
    def initialize(self):
        migrate(self.db, database=TEST_DATABASE, schema=self.schema)

    def user(self, email):
        return self.db.execute("""
            INSERT INTO users (email, display_name, password_hash)
            VALUES (%s, 'Fixture', 'fixture-only') RETURNING id
        """, (email,)).fetchone()[0]

    def seed(self, password=PASSWORD):
        return seed_demo(self.db, database=TEST_DATABASE, schema=self.schema, password=password)

    def test_summary_counts_recency_and_two_account_isolation(self):
        self.initialize()
        owner = self.user("owner@example.com")
        other = self.user("other@example.com")
        self.assertEqual(list_playthrough_summaries(self.db, owner), [])
        self.assertIsNone(get_current_playthrough_summary(self.db, owner))
        game = create_game(self.db, owner, NewGame(title="Game"))
        first = create_playthrough(self.db, owner, NewPlaythrough(
            gameId=game.id, name="First", templateId="story", trackers=["collections", "journal"],
        ))
        second = create_playthrough(self.db, owner, NewPlaythrough(
            gameId=game.id, name="Second", templateId="scratch", trackers=["journal"],
        ))
        self.assertEqual(get_current_playthrough_summary(self.db, owner).id, second.id)
        empty = get_playthrough_summary(self.db, owner, second.id)
        self.assertEqual((empty.recentEvents, empty.objectivesDone, empty.objectivesIncomplete, empty.objectivesTotal),
                         ([], 0, 0, 0))
        self.assertIsNone(empty.lastEvent)
        self.assertIsNone(empty.sessionNote)

        self.db.execute("SET TIME ZONE 'America/Los_Angeles'")
        for day, hours in ((2, 14), (3, 12), (3, 13), (3, 13), (1, 15)):
            create_event(self.db, owner, NewEvent(
                playthroughId=first.id, title=f"Day {day}", type="story", day=day,
                loggedAt=f"2026-04-01T{hours}:00:00Z",
            ))
        for i in range(3):
            objective = create_objective(self.db, owner, NewObjective(playthroughId=first.id, title=f"Goal {i}"))
            if i < 2:
                update_objective(self.db, owner, objective.id, ObjectivePatch(completed=True))
        updated = update_playthrough(self.db, owner, first.id, PlaythroughPatch(
            sessionNote=SessionNoteInput(text="Resume here", day=3),
        ))

        summary, empty_again = list_playthrough_summaries(self.db, owner)
        self.assertEqual((summary.id, empty_again.id), (first.id, second.id))
        self.assertEqual(summary.updatedAt, updated.updatedAt)
        self.assertGreater(summary.updatedAt, second.updatedAt)
        self.assertEqual(summary.game, game)
        self.assertEqual(summary.sessionNote.text, "Resume here")
        self.assertEqual(summary.trackers, ["journal", "collections"])
        self.assertEqual(summary.recentEvents, list_events(self.db, owner, first.id)[:3])
        self.assertEqual(summary.lastEvent, summary.recentEvents[0])
        self.assertEqual((summary.objectivesDone, summary.objectivesIncomplete, summary.objectivesTotal), (2, 1, 3))
        frontend = summary.model_dump(mode="json", exclude_none=True)
        self.assertNotIn("objectivesIncomplete", frontend)
        self.assertTrue(frontend["lastEvent"]["loggedAt"].endswith("Z"))
        self.assertEqual(get_current_playthrough_summary(self.db, owner), summary)
        self.assertEqual(list_playthrough_summaries(self.db, other), [])
        self.assertIsNone(get_current_playthrough_summary(self.db, other))
        with self.assertRaisesRegex(ResourceNotFound, "Playthrough not found"):
            get_playthrough_summary(self.db, other, first.id)
        other_game = create_game(self.db, other, NewGame(title="Other game"))
        other_run = create_playthrough(self.db, other, NewPlaythrough(
            gameId=other_game.id, name="Other run", templateId="scratch", trackers=["journal"],
        ))
        self.assertEqual([row.id for row in list_playthrough_summaries(self.db, other)], [other_run.id])
        self.assertEqual(get_current_playthrough_summary(self.db, owner).id, first.id)

    def test_templates_apply_only_the_frontend_starter_lists_preserving_custom_tracker_selection(self):
        self.initialize()
        owner = self.user("owner@example.com")
        other = self.user("other@example.com")
        game = create_game(self.db, owner, NewGame(title="Game"))
        templates = {
            "story": ["Key Items"], "survival": ["Projects", "Resources", "Locations"],
            "simulation": ["Routines", "Relationships", "Collections"], "scratch": [],
        }
        for template, names in templates.items():
            with self.subTest(template=template):
                data = NewPlaythrough(gameId=game.id, name=template, templateId=template, trackers=["collections", "collections"])
                with self.assertRaises(ResourceNotFound):
                    create_playthrough(self.db, other, data)
                run = create_playthrough(self.db, owner, data)
                self.assertEqual(run.trackers, ["collections"])
                self.assertEqual([c.name for c in list_checklists(self.db, owner, run.id)], names)
                self.assertEqual(list_checklist_items(self.db, owner, run.id), [])
                update_playthrough(self.db, owner, run.id, PlaythroughPatch(trackers=[]))
                update_playthrough(self.db, owner, run.id, PlaythroughPatch(templateId="story", trackers=["collections"]))
                self.assertEqual([c.name for c in list_checklists(self.db, owner, run.id)], names)
        run = create_playthrough(self.db, owner, NewPlaythrough(
            gameId=game.id, name="No collections", templateId="survival", trackers=["journal"],
        ))
        self.assertEqual(list_checklists(self.db, owner, run.id), [])
        self.assertEqual(list_playthroughs(self.db, other), [])

    def test_template_failure_rolls_back_playthrough_trackers_and_earlier_starter(self):
        self.initialize()
        owner = self.user("owner@example.com")
        game = create_game(self.db, owner, NewGame(title="Game"))
        self.db.execute("ALTER TABLE checklists ADD CHECK (name <> 'Resources')")
        with self.assertRaises(errors.CheckViolation):
            create_playthrough(self.db, owner, NewPlaythrough(
                gameId=game.id, name="Broken", templateId="survival", trackers=["collections"],
            ))
        self.assertEqual(list_playthroughs(self.db, owner), [])
        self.assertEqual(self.db.execute("SELECT count(*) FROM playthrough_trackers").fetchone(), (0,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM checklists").fetchone(), (0,))
        self.assertEqual(get_game(self.db, owner, game.id), game)

    def test_seed_cli_creates_demo_workflow_once_preserving_user_edits_and_other_accounts(self):
        self.initialize()
        owner = self.user("owner@example.com")
        personal = create_game(self.db, owner, NewGame(title="Personal"))
        output = io.StringIO()
        with (
            patch.dict(os.environ, {k: v for k, v in os.environ.items() if k not in {"PGHOSTADDR", "PGSERVICE"}}, clear=True),
            patch("app.seed.get_database_settings", return_value=local_test_settings()),
            patch("app.seed.getpass.getpass", side_effect=[PASSWORD, PASSWORD]),
            redirect_stdout(output),
        ):
            main(["--database", TEST_DATABASE, "--schema", self.schema])
        self.assertIn(f"Created demo data for {DEMO_EMAIL}.", output.getvalue())
        self.assertNotIn(PASSWORD, output.getvalue())

        email, encoded = self.db.execute("SELECT email, password_hash FROM users WHERE id = %s", (DEMO_USER_ID,)).fetchone()
        self.assertEqual(email, DEMO_EMAIL)
        self.assertTrue(PASSWORD_HASHER.verify(encoded, PASSWORD))
        summary, = list_playthrough_summaries(self.db, DEMO_USER_ID)
        self.assertEqual(summary.lastEvent.title, "Defeated Radahn")
        self.assertEqual([event.day for event in summary.recentEvents], [42, 41, 40])
        self.assertEqual((summary.objectivesDone, summary.objectivesIncomplete, summary.objectivesTotal), (1, 1, 2))
        self.assertTrue(summary.sessionNote.text)
        self.assertEqual(len(list_checklists(self.db, DEMO_USER_ID, summary.id)), 1)
        self.assertEqual(sum(item.collected for item in list_checklist_items(self.db, DEMO_USER_ID, summary.id)), 1)
        update_game(self.db, DEMO_USER_ID, summary.game.id, GamePatch(title="Player's edited title"))
        self.assertFalse(self.seed("another password for testing"))
        rerun, = list_playthrough_summaries(self.db, DEMO_USER_ID)
        self.assertEqual(rerun.game.title, "Player's edited title")
        self.assertEqual((rerun.recentEvents, rerun.objectivesTotal), (summary.recentEvents, summary.objectivesTotal))
        self.assertEqual(self.db.execute("SELECT password_hash FROM users WHERE id = %s", (DEMO_USER_ID,)).fetchone(), (encoded,))
        self.assertEqual(get_game(self.db, owner, personal.id), personal)

    def test_seed_refuses_uninitialized_target_and_existing_registration(self):
        with self.assertRaisesRegex(SeedError, "Apply all"):
            self.seed()
        self.initialize()
        account = self.user(DEMO_EMAIL)
        game = create_game(self.db, account, NewGame(title="Existing"))
        with self.assertRaisesRegex(SeedError, "already in use"):
            self.seed()
        self.assertEqual(get_game(self.db, account, game.id), game)
        self.assertEqual(self.db.execute("SELECT id FROM users").fetchall(), [(account,)])

    def test_seed_rolls_back_account_and_game_on_content_failure(self):
        self.initialize()
        with patch("app.seed.create_event", side_effect=SeedError("fixture failure")):
            with self.assertRaisesRegex(SeedError, "fixture failure"):
                self.seed()
        self.assertEqual(self.db.execute("SELECT count(*) FROM users").fetchone(), (0,))
        self.assertEqual(list_playthroughs(self.db, DEMO_USER_ID), [])
        self.assertTrue(self.seed())
