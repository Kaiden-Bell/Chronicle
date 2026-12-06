import os
import unittest
from hashlib import sha256
from unittest.mock import patch
from uuid import UUID

from argon2 import PasswordHasher
from fastapi.testclient import TestClient
from psycopg import sql

from app.auth import SESSION_COOKIE
from app.config import get_auth_settings
from app.db import connect_database
from app.main import app
from app.migrate import migrate
from app.seed import DEMO_EMAIL, seed_demo
from db_test_support import TEST_DATABASE, DatabaseSchemaTestCase, local_test_settings

ORIGIN = "http://localhost:8000"
API = "/api/auth"
TEST_PASSWORD = "fixture-password-with-spaces  "


class AuthSettingsTests(unittest.TestCase):
    def test_allows_local_http_and_requires_secure_cookies_on_https(self):
        for origin, secure in ((ORIGIN, False), ("http://[::1]:8000", False), ("https://app.example.com", True)):
            with self.subTest(origin=origin), patch("app.config.environment_values", return_value={
                "CHRONICLE_APP_ORIGIN": origin
            }):
                settings = get_auth_settings()
                self.assertEqual(settings.origin, origin)
                self.assertEqual(settings.secure_cookie, secure)

    def test_rejects_unsafe_or_malformed_origins(self):
        for origin in ("http://app.example.com", "https://app.example.com/path", "https://user@app.example.com",
                       "https://app.example.com:0", "https://app.example.com/"):
            with self.subTest(origin=origin), patch("app.config.environment_values", return_value={
                "CHRONICLE_APP_ORIGIN": origin
            }), self.assertRaises(ValueError):
                get_auth_settings()


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class AuthTests(DatabaseSchemaTestCase):
    def setUp(self):
        super().setUp()
        migrate(self.db, database=TEST_DATABASE, schema=self.schema)
        settings = local_test_settings()

        def connect_fixture(settings):
            connection = connect_database(settings, autocommit=True)
            try:
                connection.execute(sql.SQL("SET search_path TO {}, pg_temp").format(sql.Identifier(self.schema)))
                connection.autocommit = False
            except Exception:
                connection.close()
                raise
            return connection

        self.enterContext(patch("app.auth.get_database_settings", return_value=settings))
        self.enterContext(patch("app.config.environment_values", return_value={"CHRONICLE_APP_ORIGIN": ORIGIN}))
        self.enterContext(patch("app.auth.connect_database", side_effect=connect_fixture))
        self.client = self.browser()

    def browser(self, origin=ORIGIN):
        return self.enterContext(TestClient(app, base_url=origin, headers={"Origin": origin}))

    def register(self, client=None, **fields):
        if client is None:
            client = self.client
        return client.post(f"{API}/register", json={
            "email": "player@example.com", "password": TEST_PASSWORD, "displayName": "Player", **fields
        })

    def sign_in(self, email, password=TEST_PASSWORD, client=None):
        if client is None:
            client = self.client
        return client.post(f"{API}/sign-in", json={"email": email, "password": password})

    def test_demo_account_can_sign_in_with_seed_password(self):
        self.assertTrue(seed_demo(self.db, database=TEST_DATABASE, schema=self.schema, password=TEST_PASSWORD))
        response = self.sign_in(DEMO_EMAIL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json()["email"], DEMO_EMAIL)
        self.assertEqual(self.client.get(f"{API}/session").json(), response.json())

    def replay(self, token):
        return self.client.get(f"{API}/session", headers={"Cookie": f"{SESSION_COOKIE}={token}"})

    def test_registration_persists_user_argon2_hash_and_token_digest(self):
        self.assertIsNone(self.client.get(f"{API}/session").json())
        response = self.register(email=" Player@Example.COM  ", displayName="  Player  ")
        self.assertEqual(response.status_code, 201)
        user = response.json()
        self.assertEqual(set(user), {"id", "email", "displayName", "createdAt"})
        self.assertEqual(user["email"], "player@example.com")
        self.assertEqual(user["displayName"], "Player")
        self.assertTrue(user["createdAt"].endswith("Z"))
        token = self.client.cookies[SESSION_COOKIE]
        self.assertNotIn(token, response.text)
        self.assertNotIn(TEST_PASSWORD, response.text)
        self.assertEqual(response.headers["Cache-Control"], "no-store")
        self.assertEqual(self.client.get(f"{API}/session").json(), user)

        password_hash, = self.db.execute("SELECT password_hash FROM users WHERE id = %s", (UUID(user["id"]),)).fetchone()
        self.assertTrue(password_hash.startswith("$argon2id$"))
        self.assertTrue(PasswordHasher().verify(password_hash, TEST_PASSWORD))
        self.assertNotIn(password_hash, response.text)
        digest, lifetime = self.db.execute("""
            SELECT token_digest, extract(epoch FROM expires_at - created_at)
            FROM auth_sessions WHERE user_id = %s
        """, (UUID(user["id"]),)).fetchone()
        self.assertEqual(digest, sha256(token.encode("ascii")).digest())
        self.assertEqual(lifetime, 604800)

    def test_duplicate_registration_keeps_existing_account_and_session(self):
        self.assertEqual(self.register().status_code, 201)
        cookie = self.client.cookies[SESSION_COOKIE]
        duplicate = self.register(email=" PLAYER@EXAMPLE.COM ", displayName="Replacement")
        self.assertEqual(duplicate.status_code, 409)
        self.assertNotIn("set-cookie", duplicate.headers)
        self.assertEqual(self.client.cookies[SESSION_COOKIE], cookie)
        self.assertEqual(self.client.get(f"{API}/session").json()["displayName"], "Player")
        self.assertEqual(self.db.execute("SELECT count(*) FROM auth_sessions").fetchone(), (1,))

    def test_invalid_registration_creates_no_account_and_does_not_echo_inputs(self):
        cases = (
            {"email": "invalid"},
            {"email": "a..b@example.com"},
            {"email": "name@-bad.example"},
            {"displayName": "  "},
            {"displayName": "a\u0000b"},
            {"password": "short-secret"},
            {"password": "secret" * 30},
            {"password": {"nested": "secret-marker"}},
            {"userId": "untrusted-id"},
        )
        for data in cases:
            with self.subTest(fields=list(data)):
                response = self.register(**data)
                self.assertEqual(response.status_code, 422)
                self.assertNotIn("set-cookie", response.headers)
                self.assertNotIn("secret", response.text)
        malformed = self.client.post(
            f"{API}/register", content='{"password": "secret-marker",', headers={"Content-Type": "application/json"}
        )
        self.assertEqual(malformed.status_code, 422)
        self.assertNotIn("secret-marker", malformed.text)
        self.assertEqual(self.db.execute("SELECT count(*) FROM users").fetchone(), (0,))

    def test_sign_in_is_generic_and_rotates_the_current_cookie(self):
        self.assertEqual(self.register().status_code, 201)
        previous = self.client.cookies[SESSION_COOKIE]
        wrong = self.sign_in("player@example.com", TEST_PASSWORD.strip())
        missing = self.sign_in("unknown@example.com")
        self.assertEqual((wrong.status_code, wrong.json()), (missing.status_code, missing.json()))
        self.assertEqual(wrong.status_code, 401)
        self.assertEqual(wrong.json(), {"detail": "Invalid email or password."})
        self.assertEqual(self.client.cookies[SESSION_COOKIE], previous)
        response = self.sign_in(" PLAYER@EXAMPLE.COM ")
        self.assertEqual(response.status_code, 200)
        self.assertNotEqual(self.client.cookies[SESSION_COOKIE], previous)
        self.assertIsNone(self.replay(previous).json())
        self.assertEqual(self.client.get(f"{API}/session").json(), response.json())

    def test_logout_revokes_the_token_and_is_idempotent(self):
        self.assertEqual(self.register().status_code, 201)
        token = self.client.cookies[SESSION_COOKIE]
        response = self.client.post(f"{API}/sign-out")
        self.assertEqual(response.status_code, 204)
        self.assertEqual(response.content, b"")
        self.assertIn("Max-Age=0", response.headers["Set-Cookie"])
        self.assertNotIn(SESSION_COOKIE, self.client.cookies)
        self.assertIsNone(self.replay(token).json())
        self.assertEqual(self.db.execute("SELECT count(*) FROM auth_sessions").fetchone(), (0,))
        self.assertEqual(self.client.post(f"{API}/sign-out").status_code, 204)

    def test_expired_and_invalid_sessions_cannot_update_a_profile(self):
        self.assertEqual(self.client.patch(f"{API}/profile", json={}).status_code, 401)
        self.assertEqual(self.register().status_code, 201)
        self.db.execute("""
            UPDATE auth_sessions SET created_at = now() - interval '2 days', expires_at = now() - interval '1 day'
        """)
        expired = self.client.cookies[SESSION_COOKIE]
        for token in (expired, "not-valid", "z" * 43):
            with self.subTest(valid_format=token != "not-valid"):
                self.assertIsNone(self.replay(token).json())
                self.assertEqual(self.client.patch(
                    f"{API}/profile", json={"displayName": "Changed"}, headers={"Cookie": f"{SESSION_COOKIE}={token}"}
                ).status_code, 401)
        self.assertEqual(self.db.execute("SELECT display_name FROM users").fetchone(), ("Player",))

    def test_profile_uses_session_identity_and_accounts_stay_isolated(self):
        first = self.register().json()
        other = self.browser()
        second = self.register(other, email="other@example.com", displayName="Other").json()
        self.assertNotEqual(first["id"], second["id"])
        self.assertEqual(self.client.patch(f"{API}/profile", json={
            "userId": second["id"], "displayName": "Impersonation"
        }).status_code, 422)
        self.assertEqual(self.client.patch(f"{API}/profile", json={"displayName": None}).status_code, 422)
        self.assertEqual(self.client.patch(f"{API}/profile", json={}).json(), first)
        changed = self.client.patch(f"{API}/profile", json={"displayName": "  Renamed "})
        self.assertEqual(changed.status_code, 200)
        self.assertEqual(changed.json(), {**first, "displayName": "Renamed"})
        self.assertEqual(other.get(f"{API}/session").json(), second)
        self.assertEqual(self.client.post(f"{API}/sign-out").status_code, 204)
        self.assertEqual(other.get(f"{API}/session").json(), second)

    def test_csrf_blocks_missing_wrong_and_duplicate_origins_on_writes(self):
        no_origin = self.enterContext(TestClient(app, base_url=ORIGIN))
        self.assertEqual(self.register(no_origin).status_code, 403)
        self.assertEqual(self.register().status_code, 201)
        for headers in (
            {"Origin": "http://localhost:5173"},
            {"Origin": "null"},
            [("Origin", ORIGIN), ("Origin", "http://example.com")],
        ):
            self.assertEqual(self.client.post(f"{API}/sign-in", headers=headers, json={
                "email": "player@example.com", "password": TEST_PASSWORD
            }).status_code, 403)
            self.assertEqual(self.client.post(f"{API}/sign-out", headers=headers).status_code, 403)
            self.assertEqual(self.client.patch(
                f"{API}/profile", headers=headers, json={"displayName": "Cross origin"}
            ).status_code, 403)
        self.assertEqual(self.client.get(f"{API}/session").json()["displayName"], "Player")

    def test_cookie_security_for_local_http_and_https(self):
        local = self.register()
        cookie = local.headers["Set-Cookie"].lower()
        for flag in ("httponly", "samesite=lax", "path=/api", "max-age=604800"):
            self.assertIn(flag, cookie)
        self.assertNotIn("; secure", cookie)
        self.assertNotIn("domain=", cookie)
        origin = "https://example.com"
        with patch("app.config.environment_values", return_value={"CHRONICLE_APP_ORIGIN": origin}):
            https = self.browser(origin)
            response = self.register(https, email="tls@example.com")
            self.assertEqual(response.status_code, 201)
            self.assertIn("; secure", response.headers["Set-Cookie"].lower())
            self.assertEqual(https.get(f"{API}/session").status_code, 200)
            self.assertEqual(https.get(f"{API}/session").json()["email"], "tls@example.com")

    def test_account_deletion_cascades_to_sessions(self):
        account = self.register().json()
        token = self.client.cookies[SESSION_COOKIE]
        self.db.execute("DELETE FROM users WHERE id = %s", (UUID(account["id"]),))
        self.assertIsNone(self.replay(token).json())
        self.assertEqual(self.db.execute("SELECT count(*) FROM auth_sessions").fetchone(), (0,))

    def test_registration_rolls_back_if_session_insert_fails(self):
        self.db.execute("ALTER TABLE auth_sessions ADD CHECK (false)")
        response = self.register()
        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Database unavailable."})
        self.assertNotIn("set-cookie", response.headers)
        self.assertEqual(self.db.execute("SELECT count(*) FROM users").fetchone(), (0,))
