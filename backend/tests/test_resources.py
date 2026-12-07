"""Verify resource SQL against a migrated, isolated PostgreSQL schema."""
import os
import unittest
from uuid import uuid4

from psycopg import errors, sql
from pydantic import ValidationError

from app.games import GamePatch, NewGame, create_game, delete_game, get_game, list_games, update_game
from app.migrate import migrate
from app.playthroughs import (
    NewPlaythrough,
    PlaythroughPatch,
    SessionNoteInput,
    create_playthrough,
    delete_playthrough,
    get_playthrough,
    list_playthroughs,
    lock_owned_playthrough,
    update_playthrough,
)
from app.resources import DuplicateGameTitle, ResourceNotFound
from db_test_support import TEST_DATABASE, DatabaseSchemaTestCase, connect_to_test_database, local_test_settings


class ResourceInputTests(unittest.TestCase):
    def test_rejects_invalid_or_untrusted_fields(self):
        game_id = uuid4()
        playthrough = {"gameId": game_id, "name": "Run", "templateId": "story", "trackers": ["journal"]}
        cases = (
            (NewGame, {"title": " "}),
            (NewGame, {"title": "Game", "userId": uuid4()}),
            (GamePatch, {"title": None}),
            (GamePatch, {"coverUrl": "x\0y"}),
            (NewPlaythrough, {**playthrough, "gameId": "not-a-uuid"}),
            (NewPlaythrough, {**playthrough, "trackers": []}),
            (NewPlaythrough, {**playthrough, "templateId": "custom"}),
            (PlaythroughPatch, {"gameId": game_id}),
            (PlaythroughPatch, {"name": None}),
            (PlaythroughPatch, {"trackers": None}),
            (PlaythroughPatch, {"trackers": ["custom"]}),
            (PlaythroughPatch, {"templateId": None}),
            (SessionNoteInput, {"text": " ", "day": 1}),
            (SessionNoteInput, {"text": "Note", "day": 0}),
            (SessionNoteInput, {"text": "Note", "day": True}),
            (SessionNoteInput, {"text": "Note", "day": 2_147_483_648}),
        )
        for model, data in cases:
            with self.subTest(model=model.__name__, data=data):
                with self.assertRaises(ValidationError):
                    model.model_validate(data)

    def test_patch_distinguishes_omitted_and_explicit_null(self):
        self.assertEqual(GamePatch().model_dump(exclude_unset=True), {})
        self.assertEqual(GamePatch(coverUrl=None).model_dump(exclude_unset=True), {"coverUrl": None})
        self.assertEqual(PlaythroughPatch().model_dump(exclude_unset=True), {})
        self.assertEqual(
            PlaythroughPatch(character=None, sessionNote=None, trackers=[]).model_dump(exclude_unset=True),
            {"character": None, "sessionNote": None, "trackers": []},
        )


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class ResourceTests(DatabaseSchemaTestCase):
    def setUp(self):
        super().setUp()
        migrate(self.db, database=TEST_DATABASE, schema=self.schema)
        self.ada = self.create_user("ada@example.com")
        self.ben = self.create_user("ben@example.com")

    def create_user(self, email):
        return self.db.execute("""
            INSERT INTO users (email, password_hash, display_name)
            VALUES (%s, 'fixture-only', 'Player') RETURNING id
        """, (email,)).fetchone()[0]

    def new_playthrough(self, game_id, **fields):
        return NewPlaythrough.model_validate({
            "gameId": game_id, "name": "First run", "templateId": "story",
            "trackers": ["journal", "objectives"], **fields,
        })

    def test_game_crud_trims_text_and_preserves_or_clears_optional_fields(self):
        self.db.execute("SET TIME ZONE 'America/Los_Angeles'")
        self.assertEqual(list_games(self.db, self.ada), [])
        game = create_game(self.db, self.ada, NewGame(title="  Zelda  ", coverUrl=" /covers/zelda.jpg "))
        first = create_game(self.db, self.ada, NewGame(title="animal crossing", coverUrl="  "))
        self.assertEqual(get_game(self.db, self.ada, game.id), game)
        self.assertEqual(list_games(self.db, self.ada), [first, game])
        self.assertEqual(game.title, "Zelda")
        self.assertEqual(game.coverUrl, "/covers/zelda.jpg")
        self.assertEqual(game.model_dump(mode="json")["userId"], str(self.ada))
        self.assertTrue(game.model_dump(mode="json")["createdAt"].endswith("Z"))
        self.assertNotIn("coverUrl", first.model_dump(mode="json", exclude_none=True))

        renamed = update_game(self.db, self.ada, game.id, GamePatch(title="  Zelda II "))
        self.assertEqual((renamed.title, renamed.coverUrl, renamed.createdAt), ("Zelda II", game.coverUrl, game.createdAt))
        cleared = update_game(self.db, self.ada, game.id, GamePatch(coverUrl=None))
        self.assertIsNone(cleared.coverUrl)
        self.assertEqual(update_game(self.db, self.ada, game.id, GamePatch()), cleared)
        delete_game(self.db, self.ada, game.id)
        self.assertEqual(list_games(self.db, self.ada), [first])
        with self.assertRaisesRegex(ResourceNotFound, r"Game not found"):
            get_game(self.db, self.ada, game.id)

    def test_duplicate_title_on_create_or_rename_is_scoped_and_atomic(self):
        game = create_game(self.db, self.ada, NewGame(title="Zelda", coverUrl="/original"))
        create_game(self.db, self.ada, NewGame(title="Metroid"))
        other = create_game(self.db, self.ben, NewGame(title="zelda"))
        with self.db.transaction():
            with self.assertRaises(DuplicateGameTitle):
                create_game(self.db, self.ada, NewGame(title="  zELDa "))
            with self.assertRaises(DuplicateGameTitle):
                update_game(self.db, self.ada, game.id, GamePatch(title="mEtRoId", coverUrl=None))
            self.assertEqual(get_game(self.db, self.ada, game.id), game)
            self.assertEqual(get_game(self.db, self.ben, other.id), other)

    def test_playthrough_crud_supports_multiple_runs_under_one_game(self):
        self.assertEqual(list_playthroughs(self.db, self.ada), [])
        game = create_game(self.db, self.ada, NewGame(title="Adventure"))
        first = create_playthrough(
            self.db, self.ada, self.new_playthrough(game.id, character=" Ada ", notes=" Remember this. "),
        )
        second = create_playthrough(self.db, self.ada, self.new_playthrough(game.id, name=" Second run "))
        self.assertEqual([p.id for p in list_playthroughs(self.db, self.ada)], [second.id, first.id])
        detail = get_playthrough(self.db, self.ada, first.id)
        self.assertEqual(detail.game, game)
        self.assertEqual((detail.character, detail.notes), ("Ada", "Remember this."))
        self.assertNotIn("sessionNote", detail.model_dump(mode="json", exclude_none=True))

        updated = update_playthrough(self.db, self.ada, first.id, PlaythroughPatch(name="Renamed", templateId="survival"))
        self.assertGreater(updated.updatedAt, first.updatedAt)
        self.assertEqual(updated.createdAt, first.createdAt)
        self.assertEqual((updated.name, updated.templateId, updated.character, updated.notes),
                         ("Renamed", "survival", first.character, first.notes))
        cleared = update_playthrough(self.db, self.ada, first.id, PlaythroughPatch(character=None, notes=" "))
        self.assertIsNone(cleared.character)
        self.assertIsNone(cleared.notes)
        self.assertEqual(update_playthrough(self.db, self.ada, first.id, PlaythroughPatch()), cleared)
        self.assertEqual([p.id for p in list_playthroughs(self.db, self.ada)], [first.id, second.id])
        delete_playthrough(self.db, self.ada, first.id)
        self.assertEqual(list_playthroughs(self.db, self.ada), [second])
        with self.assertRaisesRegex(ResourceNotFound, r"Playthrough not found"):
            get_playthrough(self.db, self.ada, first.id)

    def test_tracker_updates_deduplicate_and_can_disable_all_without_removing_content(self):
        game = create_game(self.db, self.ada, NewGame(title="Adventure"))
        run = create_playthrough(
            self.db, self.ada, self.new_playthrough(game.id, trackers=["collections", "journal", "journal"]),
        )
        self.assertEqual(run.trackers, ["journal", "collections"])
        # A fixture stands in for already existing content from other trackers.
        event = self.db.execute("""
            INSERT INTO journal_events (playthrough_id, title, type, day)
            VALUES (%s, 'Existing event', 'story', 1) RETURNING id
        """, (run.id,)).fetchone()[0]
        before = get_playthrough(self.db, self.ada, run.id)
        same = update_playthrough(
            self.db, self.ada, run.id, PlaythroughPatch(trackers=["collections", "journal", "journal"]),
        )
        self.assertEqual(same.updatedAt, before.updatedAt)
        disabled = update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(trackers=[]))
        self.assertEqual(disabled.model_dump(mode="json")["trackers"], [])
        self.assertGreater(disabled.updatedAt, before.updatedAt)
        self.assertEqual(self.db.execute("SELECT id FROM journal_events").fetchall(), [(event,)])
        enabled = update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(trackers=["journal"]))
        self.assertEqual(enabled.trackers, ["journal"])
        self.assertGreater(enabled.updatedAt, disabled.updatedAt)

    def test_notes_append_history_use_server_timestamps_and_clear_without_resurfacing(self):
        game = create_game(self.db, self.ada, NewGame(title="Adventure"))
        run = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        other = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        note = SessionNoteInput(text=" First note ", day=1, updatedAt="2099-01-01T00:00:00Z")
        with self.db.transaction():
            first = update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(sessionNote=note))
            second = update_playthrough(
                self.db, self.ada, run.id, PlaythroughPatch(sessionNote=SessionNoteInput(text="Second", day=2)),
            )
        self.assertEqual(first.sessionNote.text, "First note")
        self.assertNotEqual(first.sessionNote.updatedAt, note.updatedAt)
        self.assertGreater(second.sessionNote.updatedAt, first.sessionNote.updatedAt)
        self.assertGreater(second.updatedAt, first.updatedAt)
        self.assertEqual((second.sessionNote.text, second.sessionNote.day), ("Second", 2))
        self.assertEqual(get_playthrough(self.db, self.ada, run.id).sessionNote, second.sessionNote)
        self.assertEqual(self.db.execute("""
            SELECT text FROM session_notes WHERE playthrough_id = %s ORDER BY created_at
        """, (run.id,)).fetchall(), [("First note",), ("Second",)])
        update_playthrough(self.db, self.ada, other.id, PlaythroughPatch(sessionNote=note))
        renamed = update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(name="New name"))
        self.assertEqual(renamed.sessionNote, second.sessionNote)
        cleared = update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(sessionNote=None))
        self.assertIsNone(cleared.sessionNote)
        self.assertGreater(cleared.updatedAt, renamed.updatedAt)
        self.assertIsNone(get_playthrough(self.db, self.ada, run.id).sessionNote)
        self.assertEqual(get_playthrough(self.db, self.ada, other.id).sessionNote.text, "First note")
        self.assertEqual(self.db.execute("SELECT count(*) FROM session_notes WHERE playthrough_id = %s",
                                         (run.id,)).fetchone(), (0,))

    def test_deletes_cascade_to_child_rows_and_preserve_other_runs(self):
        game = create_game(self.db, self.ada, NewGame(title="Adventure"))
        other_game = create_game(self.db, self.ben, NewGame(title="Adventure"))
        first = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        second = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        kept = create_playthrough(self.db, self.ben, self.new_playthrough(other_game.id))
        for owner, run in ((self.ada, first), (self.ada, second), (self.ben, kept)):
            update_playthrough(self.db, owner, run.id, PlaythroughPatch(sessionNote=SessionNoteInput(text="Note", day=1)))
        delete_playthrough(self.db, self.ada, first.id)
        for table in ("playthrough_trackers", "session_notes"):
            query = sql.SQL("SELECT DISTINCT playthrough_id FROM {}").format(sql.Identifier(table))
            self.assertEqual({row[0] for row in self.db.execute(query)}, {second.id, kept.id})
        delete_game(self.db, self.ada, game.id)
        self.assertEqual(list_playthroughs(self.db, self.ada), [])
        self.assertEqual([p.id for p in list_playthroughs(self.db, self.ben)], [kept.id])
        for table in ("playthrough_trackers", "session_notes"):
            query = sql.SQL("SELECT DISTINCT playthrough_id FROM {}").format(sql.Identifier(table))
            self.assertEqual(self.db.execute(query).fetchall(), [(kept.id,)])

    def test_failed_child_writes_roll_back_creation_and_combined_patches(self):
        game = create_game(self.db, self.ada, NewGame(title="Adventure"))
        self.db.execute("ALTER TABLE playthrough_trackers ADD CHECK (tracker <> 'milestones')")
        with self.assertRaises(errors.CheckViolation):
            create_playthrough(self.db, self.ada, self.new_playthrough(game.id, trackers=["journal", "milestones"]))
        self.assertEqual(list_playthroughs(self.db, self.ada), [])
        self.assertEqual(self.db.execute("SELECT count(*) FROM playthrough_trackers").fetchone(), (0,))
        run = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        self.db.execute("ALTER TABLE session_notes ADD CHECK (day <> 99)")
        with self.db.transaction():
            with self.assertRaises(errors.CheckViolation):
                update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(
                    name="Partial write", trackers=[], sessionNote=SessionNoteInput(text="Fails", day=99),
                ))
            self.assertEqual(list_playthroughs(self.db, self.ada), [run])
        self.assertEqual(self.db.execute("SELECT count(*) FROM session_notes").fetchone(), (0,))

    def test_owned_parent_lock_serializes_child_writes(self):
        game = create_game(self.db, self.ada, NewGame(title="Adventure"))
        run = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        with self.assertRaisesRegex(RuntimeError, "active transaction"):
            lock_owned_playthrough(self.db, self.ada, run.id)
        with connect_to_test_database(local_test_settings()) as other:
            other.execute(sql.SQL("SET search_path TO {}, pg_temp").format(sql.Identifier(self.schema)))
            other.execute("SET lock_timeout = '100ms'")
            with self.db.transaction():
                lock_owned_playthrough(self.db, self.ada, run.id)
                with self.assertRaises(errors.LockNotAvailable):
                    update_playthrough(other, self.ada, run.id, PlaythroughPatch(trackers=[]))
            self.assertEqual(update_playthrough(other, self.ada, run.id, PlaythroughPatch(trackers=[])).trackers, [])

    def test_unknown_and_foreign_resources_share_errors_and_reject_all_writes(self):
        game = create_game(self.db, self.ada, NewGame(title="Private game"))
        run = create_playthrough(self.db, self.ada, self.new_playthrough(game.id))
        note = SessionNoteInput(text="Private note", day=1)
        update_playthrough(self.db, self.ada, run.id, PlaythroughPatch(sessionNote=note))
        owned = get_playthrough(self.db, self.ada, run.id)
        self.assertEqual(list_games(self.db, self.ben), [])
        self.assertEqual(list_playthroughs(self.db, self.ben), [])

        for game_id, run_id in ((game.id, run.id), (uuid4(), uuid4())):
            checks = (
                (get_game, (game_id,), "Game not found"),
                (update_game, (game_id, GamePatch()), "Game not found"),
                (update_game, (game_id, GamePatch(title="Changed")), "Game not found"),
                (delete_game, (game_id,), "Game not found"),
                (create_playthrough, (self.new_playthrough(game_id),), "Game not found"),
                (get_playthrough, (run_id,), "Playthrough not found"),
                (update_playthrough, (run_id, PlaythroughPatch()), "Playthrough not found"),
                (update_playthrough, (run_id, PlaythroughPatch(name="Changed")), "Playthrough not found"),
                (update_playthrough, (run_id, PlaythroughPatch(trackers=[])), "Playthrough not found"),
                (update_playthrough, (run_id, PlaythroughPatch(sessionNote=note)), "Playthrough not found"),
                (update_playthrough, (run_id, PlaythroughPatch(sessionNote=None)), "Playthrough not found"),
                (delete_playthrough, (run_id,), "Playthrough not found"),
            )
            for function, args, message in checks:
                with self.subTest(function=function.__name__, args=args):
                    with self.assertRaisesRegex(ResourceNotFound, message):
                        function(self.db, self.ben, *args)
            with self.db.transaction(), self.assertRaisesRegex(ResourceNotFound, "Playthrough not found"):
                lock_owned_playthrough(self.db, self.ben, run_id)
        self.assertEqual(get_playthrough(self.db, self.ada, run.id), owned)
        self.assertEqual(list_games(self.db, self.ada), [game])
        self.assertEqual(self.db.execute("SELECT count(*) FROM session_notes").fetchone(), (1,))
