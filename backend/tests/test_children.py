import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from threading import Barrier
from uuid import uuid4

from psycopg import errors, sql
from pydantic import ValidationError

from app import collections as lists, events, objectives as goals
from app.games import NewGame, create_game
from app.migrate import migrate
from app.playthroughs import NewPlaythrough, PlaythroughPatch, create_playthrough, get_playthrough, update_playthrough
from app.resources import ResourceNotFound, ResourceValidationError
from db_test_support import TEST_DATABASE, DatabaseSchemaTestCase, connect_to_test_database, local_test_settings


class ChildInputTests(unittest.TestCase):
    def test_invalid_values_and_client_ownership_are_rejected(self):
        for model, data in (
            (events.EventPatch, {"type": "custom"}),
            (events.EventPatch, {"importance": "urgent"}),
            (events.EventPatch, {"day": True}),
            (events.EventPatch, {"day": 0}),
            (events.EventPatch, {"loggedAt": None}),
            (events.EventPatch, {"loggedAt": "2026-01-01T06:00:00"}),
            (events.EventPatch, {"userId": uuid4()}),
            (goals.ObjectivePatch, {"completed": "true"}),
            (goals.ObjectivePatch, {"priority": "low"}),
            (lists.ChecklistPatch, {"name": "  "}),
            (lists.ChecklistItemPatch, {"collected": None}),
            (lists.ChecklistItemPatch, {"checklistId": uuid4()}),
        ):
            with self.subTest(model=model.__name__, fields=data.keys()), self.assertRaises(ValidationError):
                model.model_validate(data)


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class ChildResourceTests(DatabaseSchemaTestCase):
    def setUp(self):
        super().setUp()
        migrate(self.db, database=TEST_DATABASE, schema=self.schema)
        self.owner, self.other = [
            self.db.execute("""
                INSERT INTO users (email, password_hash, display_name) VALUES (%s, 'fixture', 'Player')
                RETURNING id
            """, (f"{name}@example.com",)).fetchone()[0] for name in ("owner", "other")
        ]
        game = create_game(self.db, self.owner, NewGame(title="Adventure"))
        self.run = create_playthrough(self.db, self.owner, NewPlaythrough(
            gameId=game.id, name="Run", templateId="scratch", trackers=["journal", "objectives", "collections"],
        )).id

    def event(self, **values):
        return events.create_event(self.db, self.owner, events.NewEvent.model_validate({
            "playthroughId": self.run, "title": "Arrived", "type": "story", **values,
        }))

    def today(self):
        return self.db.execute("""
            SELECT date_trunc('day', clock_timestamp() AT TIME ZONE 'America/Los_Angeles')
                   AT TIME ZONE 'America/Los_Angeles'
        """).fetchone()[0]

    def test_event_crud_dates_timestamps_and_deterministic_order(self):
        self.assertEqual(events.list_events(self.db, self.owner, self.run), [])
        before = get_playthrough(self.db, self.owner, self.run)
        logged = self.today()
        first = self.event(loggedAt=logged, day=5, details="  Details  ")
        second = self.event(loggedAt=logged, day=5)
        latest = self.event(loggedAt=logged + timedelta(minutes=1), day=5)
        higher_day = self.event(loggedAt=logged - timedelta(days=1), day=6)
        tie_order = sorted([first, second], key=lambda event: event.id, reverse=True)
        self.assertEqual(events.list_events(self.db, self.owner, self.run), [higher_day, latest, *tie_order])
        changed = events.update_event(self.db, self.owner, first.id, events.EventPatch(
            title="  Edited ", details=None, type="item", importance="high", day=7,
        ))
        self.assertEqual((changed.title, changed.details, changed.type, changed.importance, changed.day),
                         ("Edited", None, "item", "high", 7))
        self.assertEqual((changed.loggedAt, changed.createdAt), (first.loggedAt, first.createdAt))
        self.assertGreater(changed.updatedAt, first.updatedAt)
        edited_date = events.update_event(self.db, self.owner, first.id, events.EventPatch(loggedAt=latest.loggedAt))
        self.assertEqual((edited_date.loggedAt, edited_date.createdAt), (latest.loggedAt, first.createdAt))
        self.assertEqual(events.get_event(self.db, self.owner, first.id), edited_date)
        events.delete_event(self.db, self.owner, first.id)
        with self.assertRaises(ResourceNotFound):
            events.get_event(self.db, self.owner, first.id)
        self.assertGreater(get_playthrough(self.db, self.owner, self.run).updatedAt, before.updatedAt)

    def test_day_numbering_matches_mock_calendar_and_explicit_backdating(self):
        self.db.execute("SET TIME ZONE 'Asia/Tokyo'")
        yesterday = self.today() - timedelta(microseconds=1)
        self.assertEqual(self.event(loggedAt=yesterday).day, 1)
        self.assertEqual(self.event(day=12, loggedAt=yesterday).day, 12)
        # Its supplied loggedAt is yesterday, but the automatic rule compares with write day.
        self.assertEqual(self.event(loggedAt=yesterday).day, 13)
        self.assertEqual(self.event().day, 14)
        self.assertEqual(self.event(day=2).day, 2)
        self.assertEqual(self.event().day, 14)
        self.assertEqual(self.event(day=events.MAX_DAY).day, events.MAX_DAY)

    def test_automatic_overflow_fails_without_writing(self):
        self.event(day=events.MAX_DAY, loggedAt=self.today() - timedelta(microseconds=1))
        with self.assertRaises(ResourceValidationError):
            self.event()
        self.assertEqual(len(events.list_events(self.db, self.owner, self.run)), 1)

    def test_concurrent_backdated_events_take_distinct_next_days(self):
        yesterday = self.today() - timedelta(microseconds=1)
        self.event(day=4, loggedAt=yesterday)
        barrier = Barrier(2)
        settings = local_test_settings()

        def insert():
            with connect_to_test_database(settings) as db:
                db.execute(sql.SQL("SET search_path TO {}, pg_temp").format(sql.Identifier(self.schema)))
                db.execute("SET statement_timeout TO '5s'")
                barrier.wait(timeout=5)
                return events.create_event(db, self.owner, events.NewEvent(
                    playthroughId=self.run, title="Concurrent", type="story", loggedAt=yesterday,
                )).day

        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(lambda _: insert(), range(2)))
        self.assertEqual(sorted(results), [5, 6])

    def test_objective_crud_completion_is_idempotent_and_reopening_clears_it(self):
        self.assertEqual(goals.list_objectives(self.db, self.owner, self.run), [])
        first = goals.create_objective(self.db, self.owner, goals.NewObjective(
            playthroughId=self.run, title=" Goal ", details=" Detail ", priority="high",
        ))
        self.assertEqual((first.title, first.details, first.priority), ("Goal", "Detail", "high"))
        self.assertFalse(first.completed)
        complete = goals.update_objective(self.db, self.owner, first.id, goals.ObjectivePatch(completed=True))
        still_complete = goals.update_objective(
            self.db, self.owner, first.id, goals.ObjectivePatch(completed=True, title="Edited"),
        )
        self.assertIsNotNone(complete.completedAt)
        self.assertEqual(still_complete.completedAt, complete.completedAt)
        reopened = goals.update_objective(self.db, self.owner, first.id, goals.ObjectivePatch(completed=False, details=None))
        self.assertEqual(reopened.createdAt, first.createdAt)
        self.assertFalse(reopened.completed)
        self.assertIsNone(reopened.completedAt)
        self.assertIsNone(reopened.details)
        self.assertEqual(goals.get_objective(self.db, self.owner, first.id), reopened)
        self.assertEqual(goals.list_objectives(self.db, self.owner, self.run), [reopened])
        goals.delete_objective(self.db, self.owner, first.id)
        self.assertEqual(goals.list_objectives(self.db, self.owner, self.run), [])

    def test_checklist_and_item_crud_across_lists_with_cascade_and_tracker_off(self):
        self.assertEqual(lists.list_checklists(self.db, self.owner, self.run), [])
        self.assertEqual(lists.list_checklist_items(self.db, self.owner, self.run), [])
        first = lists.create_checklist(self.db, self.owner, lists.NewChecklist(playthroughId=self.run, name=" First "))
        second = lists.create_checklist(self.db, self.owner, lists.NewChecklist(playthroughId=self.run, name="Second"))
        renamed = lists.update_checklist(self.db, self.owner, first.id, lists.ChecklistPatch(name="Renamed"))
        self.assertEqual(lists.get_checklist(self.db, self.owner, first.id), renamed)
        self.assertEqual(lists.list_checklists(self.db, self.owner, self.run), [renamed, second])
        item = lists.create_checklist_item(self.db, self.owner, lists.NewChecklistItem(
            checklistId=first.id, name=" Item ", location=" Place ",
        ))
        kept = lists.create_checklist_item(self.db, self.owner, lists.NewChecklistItem(checklistId=second.id, name="Kept"))
        before = get_playthrough(self.db, self.owner, self.run)
        collected = lists.update_checklist_item(self.db, self.owner, item.id, lists.ChecklistItemPatch(collected=True))
        self.assertTrue(collected.collected)
        self.assertEqual(collected.location, "Place")
        self.assertGreater(get_playthrough(self.db, self.owner, self.run).updatedAt, before.updatedAt)
        cleared = lists.update_checklist_item(self.db, self.owner, item.id, lists.ChecklistItemPatch(
            name="Edited", collected=False, location=None,
        ))
        self.assertFalse(cleared.collected)
        self.assertIsNone(cleared.location)
        self.assertEqual(lists.get_checklist_item(self.db, self.owner, item.id), cleared)
        event = self.event()
        goal = goals.create_objective(self.db, self.owner, goals.NewObjective(playthroughId=self.run, title="Goal"))
        update_playthrough(self.db, self.owner, self.run, PlaythroughPatch(trackers=[]))
        self.assertEqual(events.list_events(self.db, self.owner, self.run), [event])
        self.assertEqual(goals.list_objectives(self.db, self.owner, self.run), [goal])
        self.assertEqual(lists.list_checklist_items(self.db, self.owner, self.run), [cleared, kept])
        lists.delete_checklist(self.db, self.owner, first.id)
        self.assertEqual(lists.list_checklist_items(self.db, self.owner, self.run), [kept])
        lists.delete_checklist_item(self.db, self.owner, kept.id)
        self.assertEqual(lists.list_checklist_items(self.db, self.owner, self.run), [])

    def test_foreign_and_missing_resources_reject_all_child_operations(self):
        event = self.event()
        goal = goals.create_objective(self.db, self.owner, goals.NewObjective(playthroughId=self.run, title="Goal"))
        checklist = lists.create_checklist(self.db, self.owner, lists.NewChecklist(playthroughId=self.run, name="List"))
        item = lists.create_checklist_item(self.db, self.owner, lists.NewChecklistItem(checklistId=checklist.id, name="Item"))
        operations = (
            (events.list_events, self.run, ()), (events.get_event, event.id, ()),
            (events.update_event, event.id, (events.EventPatch(title="Changed"),)), (events.delete_event, event.id, ()),
            (goals.list_objectives, self.run, ()), (goals.get_objective, goal.id, ()),
            (goals.update_objective, goal.id, (goals.ObjectivePatch(completed=True),)), (goals.delete_objective, goal.id, ()),
            (lists.list_checklists, self.run, ()), (lists.get_checklist, checklist.id, ()),
            (lists.update_checklist, checklist.id, (lists.ChecklistPatch(name="Changed"),)),
            (lists.delete_checklist, checklist.id, ()), (lists.list_checklist_items, self.run, ()),
            (lists.get_checklist_item, item.id, ()), (lists.delete_checklist_item, item.id, ()),
            (lists.update_checklist_item, item.id, (lists.ChecklistItemPatch(collected=True),)),
        )
        for function, existing, args in operations:
            with self.subTest(operation=function.__name__):
                with self.assertRaises(ResourceNotFound) as foreign:
                    function(self.db, self.other, existing, *args)
                with self.assertRaises(ResourceNotFound) as missing:
                    function(self.db, self.other, uuid4(), *args)
                self.assertEqual(str(foreign.exception), str(missing.exception))
        for function, model, values in (
            (events.create_event, events.NewEvent, {"title": "Event", "type": "story"}),
            (goals.create_objective, goals.NewObjective, {"title": "Goal"}),
            (lists.create_checklist, lists.NewChecklist, {"name": "List"}),
        ):
            with self.assertRaisesRegex(ResourceNotFound, "Playthrough not found"):
                function(self.db, self.other, model(playthroughId=self.run, **values))
        with self.assertRaisesRegex(ResourceNotFound, "Checklist not found"):
            lists.create_checklist_item(self.db, self.other, lists.NewChecklistItem(checklistId=checklist.id, name="Item"))
        self.assertEqual(events.list_events(self.db, self.owner, self.run), [event])
        self.assertEqual(goals.list_objectives(self.db, self.owner, self.run), [goal])
        self.assertEqual(lists.list_checklists(self.db, self.owner, self.run), [checklist])
        self.assertEqual(lists.list_checklist_items(self.db, self.owner, self.run), [item])

    def test_child_writes_share_outer_rollback_and_preserve_triggers(self):
        before = get_playthrough(self.db, self.owner, self.run)
        with self.assertRaises(errors.DivisionByZero), self.db.transaction():
            self.event()
            self.assertGreater(get_playthrough(self.db, self.owner, self.run).updatedAt, before.updatedAt)
            self.db.execute("SELECT 1 / 0")
        self.assertEqual(events.list_events(self.db, self.owner, self.run), [])
        self.assertEqual(get_playthrough(self.db, self.owner, self.run), before)
