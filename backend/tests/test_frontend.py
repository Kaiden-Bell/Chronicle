import tempfile
import unittest
from pathlib import Path

from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.frontend import mount_frontend


class FrontendTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        base = Path(temp.name)
        # A secret beside the build directory must stay unreachable.
        (base / "secret.txt").write_text("nope")
        self.root = base / "dist"
        (self.root / "assets").mkdir(parents=True)
        (self.root / "index.html").write_text("<!doctype html><title>Chronicle</title>")
        (self.root / "assets" / "index-abc123.js").write_text("console.log(1)")
        (self.root / "favicon.svg").write_text("<svg/>")

        app = FastAPI()

        @app.get("/api/auth/session")
        def session():
            return None

        mount_frontend(app, self.root)
        self.client = TestClient(app)

    def test_serves_files_with_cache_headers(self):
        asset = self.client.get("/assets/index-abc123.js")
        self.assertEqual(asset.status_code, 200)
        self.assertEqual(asset.text, "console.log(1)")
        self.assertIn("immutable", asset.headers["cache-control"])

        icon = self.client.get("/favicon.svg")
        self.assertEqual(icon.text, "<svg/>")
        self.assertEqual(icon.headers["cache-control"], "no-cache")

    def test_client_routes_load_the_app(self):
        for path in ("/", "/signin", "/p/123/journal", "/current/timeline"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 200, path)
            self.assertIn("<title>Chronicle</title>", response.text)
            self.assertEqual(response.headers["cache-control"], "no-cache")

    def test_api_routes_win_and_unknown_api_paths_stay_json_404s(self):
        self.assertEqual(self.client.get("/api/auth/session").json(), None)
        for path in ("/api", "/api/nope", "/api/games/x/extra"):
            response = self.client.get(path)
            self.assertEqual(response.status_code, 404, path)
            self.assertEqual(response.json(), {"detail": "Not found."})

    def test_paths_cannot_escape_the_build_directory(self):
        for path in ("/../secret.txt", "/%2e%2e/secret.txt", "/assets/..%2f..%2fsecret.txt"):
            response = self.client.get(path)
            self.assertNotIn("nope", response.text, path)

    def test_requires_a_built_index(self):
        with tempfile.TemporaryDirectory() as empty, self.assertRaises(RuntimeError):
            mount_frontend(FastAPI(), empty)


if __name__ == "__main__":
    unittest.main()
