import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from app.config import DatabaseSettings
from app.db import DatabaseTargetError, connect_database
from app.main import app


class RuntimeDatabaseTests(unittest.TestCase):
    def setUp(self):
        self.settings = DatabaseSettings("db.example.test", 5544, "chronicle_test", "test_user", "test_password")
        self.enterContext(patch.dict("os.environ", {}, clear=True))
        self.resolve = self.enterContext(patch("app.db.socket.getaddrinfo", return_value=[
            (None, None, None, "", ("192.0.2.1", 5544))
        ]))
        self.connect = self.enterContext(patch("app.db.psycopg.connect"))
        self.connection = self.connect.return_value
        self.connection.info.hostaddr = "192.0.2.1"
        self.connection.execute.return_value.fetchone.return_value = ("192.0.2.1", 5544, "chronicle_test")

    def test_runtime_blocks_implicit_overrides_before_connecting(self):
        with (
            patch("app.auth.get_database_settings", return_value=self.settings),
            TestClient(app) as client,
        ):
            for variable in ("PGHOSTADDR", "PGSERVICE"):
                with self.subTest(variable=variable), patch.dict("os.environ", {variable: "unexpected-target"}):
                    with self.assertRaises(DatabaseTargetError):
                        connect_database(self.settings)
                    response = client.get("/api/auth/session")
                    self.assertEqual(response.status_code, 503)
                    self.assertEqual(response.json(), {"detail": "Database unavailable."})
        self.resolve.assert_not_called()
        self.connect.assert_not_called()

    def test_runtime_closes_connections_with_unexpected_server_details(self):
        targets = (
            ("192.0.2.9", "192.0.2.9", 5544, "chronicle_test"),
            ("192.0.2.1", "192.0.2.9", 5544, "chronicle_test"),
            ("192.0.2.1", "192.0.2.1", 5432, "chronicle_test"),
            ("192.0.2.1", "192.0.2.1", 5544, "chronicle_dev"),
        )
        for peer, address, port, database in targets:
            with self.subTest(peer=peer, address=address, port=port, database=database):
                self.connection.reset_mock()
                self.connection.info.hostaddr = peer
                self.connection.execute.return_value.fetchone.return_value = (address, port, database)
                with self.assertRaises(DatabaseTargetError):
                    connect_database(self.settings)
                self.connection.close.assert_called_once()
                self.connection.execute.assert_called_once()

    def test_runtime_returns_a_verified_connection_in_transactional_mode(self):
        connection = connect_database(self.settings)
        self.assertIs(connection, self.connection)
        self.assertEqual(self.connect.call_args.kwargs["host"], "db.example.test")
        self.assertEqual(self.connect.call_args.kwargs["hostaddr"], "192.0.2.1")
        self.assertTrue(self.connect.call_args.kwargs["autocommit"])
        self.assertFalse(connection.autocommit)
        self.assertIn("current_database()", connection.execute.call_args.args[0])
        connection.close.assert_not_called()
