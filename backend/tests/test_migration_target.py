import io
import unittest
from contextlib import redirect_stderr, redirect_stdout
from unittest.mock import patch

from app.config import DatabaseSettings
from app.migrate import MigrationStatus, main


class MigrationTargetTests(unittest.TestCase):
    def setUp(self):
        self.settings = DatabaseSettings("db.example.test", 5544, "chronicle_test", "test_user", "test_password")
        self.output = io.StringIO()
        self.error = io.StringIO()
        for capture in (redirect_stdout(self.output), redirect_stderr(self.error)):
            self.enterContext(capture)
        self.enterContext(patch.dict("os.environ", {}, clear=True))
        self.enterContext(patch("app.migrate.get_database_settings", return_value=self.settings))
        self.resolve = self.enterContext(patch("app.db.socket.getaddrinfo"))
        self.resolve.return_value = [
            (None, None, None, "", ("2001:db8::1", 5544, 0, 0)),
            (None, None, None, "", ("192.0.2.1", 5544)),
        ]
        self.connect = self.enterContext(patch("app.db.psycopg.connect"))
        self.connection = self.connect.return_value
        self.connection.__enter__.return_value = self.connection
        self.connection.info.hostaddr = "192.0.2.1"
        self.connection.info.port = 5544
        self.connection.info.dbname = "chronicle_test"
        self.migrate = self.enterContext(patch("app.migrate.migrate", return_value=MigrationStatus(2, ())))

    def test_implicit_endpoint_overrides_are_rejected_before_connecting(self):
        for variable in ("PGHOSTADDR", "PGSERVICE"):
            with self.subTest(variable=variable), patch.dict("os.environ", {variable: "unexpected-value"}):
                with self.assertRaises(SystemExit) as result:
                    main(["--database", "chronicle_test"])
                self.assertEqual(result.exception.code, 1)
        self.resolve.assert_not_called()
        self.connect.assert_not_called()
        self.migrate.assert_not_called()
        self.assertIn("Unset PGHOSTADDR and PGSERVICE", self.error.getvalue())
        self.assertNotIn("unexpected-value", self.error.getvalue())

    def test_connected_address_port_and_database_must_all_match(self):
        cases = (
            ("192.0.2.9", "192.0.2.9", 5544, "chronicle_test"),
            ("192.0.2.1", "2001:db8::1", 5544, "chronicle_test"),
            ("192.0.2.1", "192.0.2.1", 5432, "chronicle_test"),
            ("192.0.2.1", "192.0.2.1", 5544, "chronicle_dev"),
            ("192.0.2.1", None, None, "chronicle_test"),
        )
        for peer, address, port, name in cases:
            with self.subTest(peer=peer, address=address, port=port, name=name):
                self.connection.info.hostaddr = peer
                self.connection.execute.return_value.fetchone.return_value = (address, port, name)
                with self.assertRaises(SystemExit) as result:
                    main(["--database", "chronicle_test"])
                self.assertEqual(result.exception.code, 1)
        self.migrate.assert_not_called()
        self.assertNotIn("Verified target", self.output.getvalue())

    def test_configured_remote_endpoint_is_pinned_verified_and_reported_before_migrating(self):
        self.connection.execute.return_value.fetchone.return_value = ("192.0.2.1", 5544, "chronicle_test")
        report = "Verified target: [192.0.2.1]:5544 / chronicle_test / public"

        def check_report(*args, **kwargs):
            self.assertIn(report, self.output.getvalue())
            return MigrationStatus(2, ())

        self.migrate.side_effect = check_report
        main(["--database", "chronicle_test"])

        self.assertEqual(self.connect.call_args.kwargs["host"], "db.example.test,db.example.test")
        self.assertEqual(self.connect.call_args.kwargs["hostaddr"], "2001:db8::1,192.0.2.1")
        self.migrate.assert_called_once()
        self.assertNotIn("test_password", self.output.getvalue() + self.error.getvalue())
