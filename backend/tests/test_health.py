import os
import unittest
from unittest.mock import patch

import httpx
import psycopg

from app.config import DatabaseSettings, get_database_settings
from app.main import app
from db_test_support import connect_to_test_database, local_test_settings


async def get(path: str) -> httpx.Response:
    async with httpx.AsyncClient(
        transport=httpx.ASGITransport(app=app), base_url="http://testserver"
    ) as client:
        return await client.get(path)


class HealthTests(unittest.IsolatedAsyncioTestCase):
    async def test_health_works_without_database_configuration(self):
        with patch("app.main.get_database_settings") as settings:
            response = await get("/health")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        settings.assert_not_called()

    async def test_database_health_verifies_target_and_executes_select_one(self):
        settings = DatabaseSettings("localhost", 5432, "chronicle_test", "test_user", "test_password")
        with (
            patch("app.main.get_database_settings", return_value=settings),
            patch("app.db.psycopg.connect") as connect,
            patch("app.db.database_addresses", return_value=("127.0.0.1",)),
        ):
            connection = connect.return_value
            connection.__enter__.return_value = connection
            connection.info.hostaddr = "127.0.0.1"
            connection.execute.return_value.fetchone.side_effect = [
                ("127.0.0.1", 5432, "chronicle_test"), (1,)
            ]
            response = await get("/health/db")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
        self.assertEqual(connect.call_args.kwargs["dbname"], "chronicle_test")
        self.assertIn("current_database()", connection.execute.call_args_list[0].args[0])
        connection.execute.assert_called_with("SELECT 1")
        connect.return_value.__exit__.assert_called_once()

    async def test_database_failure_returns_only_generic_message(self):
        settings = DatabaseSettings("localhost", 5432, "chronicle_test", "test_user", "test_password")
        with (
            patch("app.main.get_database_settings", return_value=settings),
            patch("app.db.psycopg.connect", side_effect=psycopg.OperationalError("private error details")),
        ):
            response = await get("/health/db")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Database unavailable."})

    async def test_missing_password_returns_unavailable_without_connecting(self):
        with (
            patch.dict(os.environ, {}, clear=True),
            patch("app.config.dotenv_values", return_value={}),
            patch("app.db.psycopg.connect") as connect,
        ):
            response = await get("/health/db")

        self.assertEqual(response.status_code, 503)
        self.assertEqual(response.json(), {"detail": "Database unavailable."})
        connect.assert_not_called()

    def test_environment_overrides_dotenv(self):
        with (
            patch.dict(os.environ, {"CHRONICLE_DB_PORT": "5433"}, clear=True),
            patch(
                "app.config.dotenv_values",
                return_value={"CHRONICLE_DB_PORT": "5432", "CHRONICLE_DB_PASSWORD": "file_password"},
            ),
        ):
            settings = get_database_settings()

        self.assertEqual(settings.port, 5433)
        self.assertEqual(settings.password, "file_password")

    def test_explicit_test_database_overrides_development_configuration(self):
        with (
            patch.dict(os.environ, {"CHRONICLE_DB_NAME": "chronicle_dev"}, clear=True),
            patch("app.config.dotenv_values", return_value={"CHRONICLE_DB_PASSWORD": "test_password"}),
        ):
            settings = get_database_settings(database="chronicle_test")

        self.assertEqual(settings.name, "chronicle_test")

    async def test_invalid_port_returns_unavailable_without_connecting(self):
        with (
            patch.dict(os.environ, {"CHRONICLE_DB_PORT": "70000"}, clear=True),
            patch("app.config.dotenv_values", return_value={"CHRONICLE_DB_PASSWORD": "test_password"}),
            patch("app.db.psycopg.connect") as connect,
        ):
            response = await get("/health/db")

        self.assertEqual(response.status_code, 503)
        connect.assert_not_called()


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class DatabaseIntegrationTests(unittest.IsolatedAsyncioTestCase):
    async def test_database_health_against_chronicle_test(self):
        settings = local_test_settings()
        with connect_to_test_database(settings):
            pass
        with (
            patch.dict(os.environ, {k: v for k, v in os.environ.items() if k not in {"PGHOSTADDR", "PGSERVICE"}}, clear=True),
            patch("app.main.get_database_settings", return_value=settings),
        ):
            response = await get("/health/db")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.json(), {"status": "ok"})
