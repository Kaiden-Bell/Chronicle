import os
import unittest
from unittest.mock import patch
from uuid import UUID, uuid4

import psycopg

from app.main import app
from app.seed import DEMO_EMAIL, seed_demo
from db_test_support import ORIGIN, TEST_DATABASE, DatabaseHTTPTestCase

PASSWORD = "fixture-api-password-2026"
ROOT = "/api"

RESOURCE_IDS = {
    "games": "game_id", "playthroughs": "playthrough_id", "events": "event_id",
    "objectives": "objective_id", "checklists": "checklist_id", "checklist-items": "item_id",
}
OPERATIONS = {
    "/games": {"get": 200},
    "/playthroughs": {"get": 200},
    "/playthroughs/summaries": {"get": 200},
    "/playthroughs/current": {"get": 200},
}
for collection, param in RESOURCE_IDS.items():
    OPERATIONS.setdefault(f"/{collection}", {})["post"] = 201
    OPERATIONS[f"/{collection}/{{{param}}}"] = {"get": 200, "patch": 200, "delete": 204}
    if collection not in {"games", "playthroughs"}:
        OPERATIONS[f"/playthroughs/{{playthrough_id}}/{collection}"] = {"get": 200}


class ResourceOpenAPITests(unittest.TestCase):
    def test_openapi_exposes_every_resource_operation(self):
        paths = app.openapi()["paths"]
        resources = {
            path.removeprefix(ROOT): operations for path, operations in paths.items()
            if path.startswith(f"{ROOT}/") and not path.startswith(f"{ROOT}/auth/")
        }
        self.assertEqual(set(resources), set(OPERATIONS))
        for path, methods in OPERATIONS.items():
            self.assertEqual(set(resources[path]), set(methods))
            for method, status in methods.items():
                with self.subTest(path=path, method=method):
                    responses = resources[path][method]["responses"]
                    self.assertIn(str(status), responses)
                    self.assertIn("401", responses)
                    self.assertIn("503", responses)
                    if method in {"patch", "post"}:
                        self.assertIn("requestBody", resources[path][method])
                        self.assertIn("422", responses)
        self.assertIn("409", resources["/games"]["post"]["responses"])


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class ResourceHTTPTests(DatabaseHTTPTestCase):
    def request(self, method, path, status=200, *, body=None, client=None, headers=None):
        client = self.client if client is None else client
        response = client.request(method, ROOT + path, json=body, headers=headers)
        self.assertEqual(response.status_code, status, f"{method} {path}: {response.text}")
        if status == 204:
            self.assertEqual(response.content, b"")
            return None
        return response.json()

    def register(self, email="player@example.com", client=None):
        return self.request("POST", "/auth/register", 201, client=client, body={
            "email": email, "password": PASSWORD, "displayName": "Player",
        })

    def create_run(self, game_id, name="First run", template="scratch", trackers=None, status=201):
        return self.request("POST", "/playthroughs", status, body={
            "gameId": game_id, "name": name, "templateId": template,
            "trackers": ["journal"] if trackers is None else trackers,
        })

    def create_family(self):
        game = self.request("POST", "/games", 201, body={"title": "Private"})
        run = self.create_run(game["id"])
        run_id = run["id"]
        event = self.request("POST", "/events", 201, body={
            "playthroughId": run_id, "title": "Arrival", "type": "story",
        })
        objective = self.request("POST", "/objectives", 201, body={
            "playthroughId": run_id, "title": "Explore",
        })
        checklist = self.request("POST", "/checklists", 201, body={
            "playthroughId": run_id, "name": "Items",
        })
        item = self.request("POST", "/checklist-items", 201, body={
            "checklistId": checklist["id"], "name": "Key",
        })
        return {"games": game, "playthroughs": run, "events": event, "objectives": objective,
                "checklists": checklist, "checklist-items": item}

    def test_every_resource_endpoint_requires_a_session(self):
        ids = dict.fromkeys(RESOURCE_IDS.values(), str(uuid4()))
        for path, methods in OPERATIONS.items():
            for method in methods:
                with self.subTest(path=path, method=method):
                    error = self.request(method.upper(), path.format(**ids), 401,
                                         body={} if method in {"post", "patch"} else None)
                    self.assertEqual(error, {"detail": "You are signed out. Please sign in again."})

    def test_full_workflow_serialization_partials_summaries_and_cascades(self):
        owner = self.register()
        for path in ("/games", "/playthroughs", "/playthroughs/summaries"):
            self.assertEqual(self.request("GET", path), [])
        self.assertIsNone(self.request("GET", "/playthroughs/current"))

        game = self.request("POST", "/games", 201, body={"title": "  Adventure  ", "coverUrl": "/covers/test.jpg"})
        game_id = game["id"]
        UUID(game_id)
        self.assertEqual(game["userId"], owner["id"])
        self.assertEqual(game["title"], "Adventure")
        self.assertTrue(game["createdAt"].endswith("Z"))
        self.assertEqual(set(game), {"id", "userId", "title", "coverUrl", "createdAt"})
        self.assertEqual(self.request("GET", f"/games/{game_id}"), game)
        renamed = self.request("PATCH", f"/games/{game_id}", body={"title": "Adventure II"})
        self.assertEqual(renamed["coverUrl"], game["coverUrl"])
        self.assertNotIn("coverUrl", self.request("PATCH", f"/games/{game_id}", body={"coverUrl": None}))

        run = self.create_run(game_id, template="survival", trackers=["journal", "collections", "objectives"])
        other = self.create_run(game_id, name="Other run")
        self.assertEqual({item["id"] for item in self.request("GET", "/playthroughs")}, {run["id"], other["id"]})
        self.assertEqual(self.request("GET", "/playthroughs/current")["id"], other["id"])
        run_id = run["id"]
        run_path = f"/playthroughs/{run_id}"
        self.assertEqual(self.request("GET", run_path)["game"]["id"], game_id)
        starters = self.request("GET", f"{run_path}/checklists")
        self.assertEqual([row["name"] for row in starters], ["Projects", "Resources", "Locations"])
        self.assertEqual(self.request("GET", f"{run_path}/checklist-items"), [])

        note = self.request("PATCH", run_path, body={
            "character": "Ari", "sessionNote": {"text": "Return to camp", "day": 1},
        })
        self.assertEqual(note["sessionNote"]["text"], "Return to camp")
        self.request("PATCH", run_path, body={"sessionNote": {"text": "Return to the river", "day": 1}})
        cleared = self.request("PATCH", run_path, body={"sessionNote": None, "character": None})
        self.assertNotIn("sessionNote", cleared)
        self.assertNotIn("character", cleared)
        self.assertNotIn("sessionNote", self.request("GET", run_path))

        self.assertEqual(self.request("GET", f"{run_path}/events"), [])
        event = self.request("POST", "/events", 201, body={
            "playthroughId": run_id, "title": "Arrival", "type": "story", "details": "First entry",
        })
        self.assertEqual(event["day"], 1)
        event_path = f"/events/{event['id']}"
        edited = self.request("PATCH", event_path, body={"title": "Camp arrival", "details": None})
        self.assertEqual((edited["loggedAt"], edited["createdAt"]), (event["loggedAt"], event["createdAt"]))
        self.assertGreater(edited["updatedAt"], event["updatedAt"])
        self.assertNotIn("details", edited)
        self.assertEqual(self.request("GET", event_path), edited)

        objective = self.request("POST", "/objectives", 201, body={"playthroughId": run_id, "title": "Explore"})
        objective_path = f"/objectives/{objective['id']}"
        done = self.request("PATCH", objective_path, body={"completed": True})
        self.assertTrue(done["completed"])
        self.assertEqual(self.request("GET", objective_path), done)
        self.assertEqual(self.request("GET", f"{run_path}/objectives"), [done])
        self.assertTrue(done["completedAt"].endswith("Z"))

        checklist = self.request("POST", "/checklists", 201, body={"playthroughId": run_id, "name": "My list"})
        checklist_path = f"/checklists/{checklist['id']}"
        renamed_list = self.request("PATCH", checklist_path, body={"name": "Field gear"})
        self.assertEqual(self.request("GET", checklist_path), renamed_list)
        item = self.request("POST", "/checklist-items", 201, body={
            "checklistId": checklist["id"], "name": "Map", "location": "Camp",
        })
        item_path = f"/checklist-items/{item['id']}"
        collected = self.request("PATCH", item_path, body={"collected": True, "location": None})
        self.assertNotIn("location", collected)
        self.assertTrue(collected["collected"])
        self.assertEqual(self.request("GET", item_path), collected)

        disabled = self.request("PATCH", run_path, body={"trackers": []})
        self.assertEqual(disabled["trackers"], [])
        self.assertEqual(self.request("GET", f"{run_path}/checklist-items"), [collected])
        self.assertEqual(self.request("GET", f"{run_path}/events"), [edited])
        current = self.request("GET", "/playthroughs/current")
        self.assertEqual(current["id"], run_id)
        self.assertEqual(current["lastEvent"], edited)
        self.assertEqual(current["recentEvents"], [edited])
        self.assertEqual((current["objectivesDone"], current["objectivesTotal"]), (1, 1))
        self.assertEqual(self.request("GET", "/playthroughs/summaries")[0], current)
        self.assertEqual(self.request("GET", "/playthroughs/summaries")[1]["recentEvents"], [])

        self.request("DELETE", item_path, 204)
        self.assertEqual(self.request("GET", f"{run_path}/checklist-items"), [])
        child = self.request("POST", "/checklist-items", 201, body={"checklistId": checklist["id"], "name": "Spare"})
        self.request("DELETE", checklist_path, 204)
        self.request("GET", f"/checklist-items/{child['id']}", 404)
        self.request("DELETE", objective_path, 204)
        self.request("DELETE", event_path, 204)
        self.request("DELETE", f"/playthroughs/{other['id']}", 204)
        self.request("DELETE", f"/games/{game_id}", 204)
        self.request("GET", run_path, 404)
        self.request("GET", f"/checklists/{starters[0]['id']}", 404)
        self.assertEqual(self.request("GET", "/playthroughs/summaries"), [])
        self.request("POST", "/auth/sign-out", 204)
        self.request("GET", "/games", 401)

    def test_account_isolation_for_direct_and_indirect_resources(self):
        self.register()
        family = self.create_family()
        other = self.browser()
        self.register("other@example.com", client=other)
        for path in ("/games", "/playthroughs", "/playthroughs/summaries"):
            self.assertEqual(self.request("GET", path, client=other), [])
        self.assertIsNone(self.request("GET", "/playthroughs/current", client=other))
        run_id = family["playthroughs"]["id"]
        for collection in RESOURCE_IDS:
            for method in ("GET", "PATCH", "DELETE"):
                with self.subTest(collection=collection, method=method):
                    suffix = family[collection]["id"]
                    body = {} if method == "PATCH" else None
                    denied = self.request(method, f"/{collection}/{suffix}", 404, body=body, client=other)
                    missing = self.request(method, f"/{collection}/{uuid4()}", 404, body=body, client=other)
                    self.assertEqual(denied, missing)
            if collection not in {"games", "playthroughs"}:
                self.request("GET", f"/playthroughs/{run_id}/{collection}", 404, client=other)

        child_inputs = (
            ("/playthroughs", "gameId", family["games"]["id"],
             {"name": "Attempt", "templateId": "scratch", "trackers": ["journal"]}),
            ("/events", "playthroughId", run_id, {"title": "Attempt", "type": "story"}),
            ("/objectives", "playthroughId", run_id, {"title": "Attempt"}),
            ("/checklists", "playthroughId", run_id, {"name": "Attempt"}),
            ("/checklist-items", "checklistId", family["checklists"]["id"], {"name": "Attempt"}),
        )
        for path, parent_key, parent_id, body in child_inputs:
            denied = self.request("POST", path, 404, body={**body, parent_key: parent_id}, client=other)
            missing = self.request("POST", path, 404, body={**body, parent_key: str(uuid4())}, client=other)
            self.assertEqual(denied, missing)
        for collection, original in family.items():
            actual = self.request("GET", f"/{collection}/{original['id']}")
            actual.pop("game", None)
            self.assertEqual(actual, original if collection != "playthroughs" else {
                **original, "updatedAt": actual["updatedAt"],
            })

    def test_all_resource_mutations_require_the_configured_origin(self):
        self.register()
        family = self.create_family()
        ids = {param: family[collection]["id"] for collection, param in RESOURCE_IDS.items()}
        self.client.headers.pop("Origin")
        for path, methods in OPERATIONS.items():
            for method in methods.keys() & {"post", "patch", "delete"}:
                for headers in (None, {"Origin": "https://other.example.com"}):
                    with self.subTest(path=path, method=method, headers=headers):
                        self.request(method.upper(), path.format(**ids), 403, headers=headers,
                                     body={} if method != "delete" else None)
        self.client.headers["Origin"] = ORIGIN
        self.assertEqual(self.request("GET", "/games"), [family["games"]])

    def test_validation_and_conflicts_have_sanitized_errors(self):
        owner = self.register()
        self.request("POST", "/games", 422, body={"title": "Game", "userId": owner["id"]})
        invalid = self.request("POST", "/games", 422, body={"title": {"password": "do-not-echo-this"}})
        self.assertEqual(invalid, {"detail": "Title: Input should be a valid string."})
        blank = self.request("POST", "/games", 422, body={"title": "   "})
        self.assertEqual(blank, {"detail": "Title: This field is required."})
        self.request("GET", "/games/invalid-uuid", 422)

        game = self.request("POST", "/games", 201, body={"title": "Library"})
        self.request("POST", "/games", 409, body={"title": " library "})
        other = self.request("POST", "/games", 201, body={"title": "Other"})
        self.request("PATCH", f"/games/{other['id']}", 409, body={"title": "LIBRARY"})
        self.assertEqual(self.request("GET", f"/games/{other['id']}")["title"], "Other")

        run = self.create_run(game["id"])
        run_path = f"/playthroughs/{run['id']}"
        self.request("PATCH", run_path, 422, body={"trackers": ["custom"]})
        self.request("POST", "/events", 422, body={"playthroughId": run["id"], "type": "story", "title": "Bad", "day": 0})
        body = {"playthroughId": run["id"], "title": "Entry", "type": "story"}
        event = self.request("POST", "/events", 201, body={**body, "loggedAt": "2000-01-01T00:00:00Z", "day": 2147483647})
        self.request("PATCH", f"/events/{event['id']}", 422, body={"loggedAt": None})
        overflow = self.request("POST", "/events", 422, body=body)
        self.assertIn("Automatic day exceeds", overflow["detail"])
        self.assertEqual(self.request("GET", f"{run_path}/events"), [event])

    def test_database_failure_is_generic_and_template_writes_roll_back(self):
        self.register()
        game = self.request("POST", "/games", 201, body={"title": "Adventure"})
        self.db.execute("ALTER TABLE checklists ADD CHECK (name <> 'Resources')")
        failure = self.create_run(game["id"], template="survival", trackers=["collections"], status=503)
        self.assertEqual(failure, {"detail": "Database unavailable."})
        self.assertEqual(self.request("GET", "/playthroughs"), [])
        self.assertEqual(self.db.execute("SELECT count(*) FROM checklists").fetchone(), (0,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM playthrough_trackers").fetchone(), (0,))
        with patch("app.auth.connect_database", side_effect=psycopg.OperationalError("private connection details")):
            self.assertEqual(self.request("GET", "/games", 503), failure)

    def test_seeded_demo_can_sign_in_and_read_summary(self):
        self.assertTrue(seed_demo(self.db, database=TEST_DATABASE, schema=self.schema, password=PASSWORD))
        self.request("POST", "/auth/sign-in", body={"email": DEMO_EMAIL, "password": PASSWORD})
        summary, = self.request("GET", "/playthroughs/summaries")
        self.assertEqual(summary["lastEvent"]["title"], "Defeated Radahn")
        self.assertEqual((summary["objectivesDone"], summary["objectivesTotal"]), (1, 2))
        self.assertIn("sessionNote", summary)
        self.assertEqual(len(self.request("GET", f"/playthroughs/{summary['id']}/checklist-items")), 2)
