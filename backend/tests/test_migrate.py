import io
import os
import shutil
import tempfile
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from unittest.mock import patch

from psycopg import errors, sql

from app.migrate import MIGRATION_LOCK, MIGRATIONS_DIR, SCHEMA_FILE, MigrationError, MigrationStatus, main, migrate
from db_test_support import (
    TEST_DATABASE,
    DatabaseSchemaTestCase,
    connect_to_test_database,
    local_test_settings,
)


@unittest.skipUnless(os.environ.get("CHRONICLE_RUN_DB_TESTS") == "1", "requires chronicle_test access")
class MigrationTests(DatabaseSchemaTestCase):
    def run_migration(self, **options):
        return migrate(self.db, database=TEST_DATABASE, schema=self.schema, **options)

    def relations(self):
        return self.db.execute("""
            SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = %s ORDER BY tablename
        """, (self.schema,)).fetchall()

    def create_baseline(self):
        self.db.execute(SCHEMA_FILE.read_text(encoding="utf-8"))

    def test_check_of_empty_schema_does_not_create_tables(self):
        self.assertEqual(self.run_migration(check=True), MigrationStatus(0, (1, 2, 3, 4)))
        self.assertEqual(self.relations(), [])
        self.assertEqual(self.run_migration(), MigrationStatus(4, ()))
        self.assertEqual(len(self.relations()), 12)
        self.assertEqual(self.run_migration(check=True), MigrationStatus(4, ()))

    def test_cli_verifies_local_endpoint_before_initializing(self):
        settings = local_test_settings()
        output = io.StringIO()
        with (
            patch.dict(os.environ, {k: v for k, v in os.environ.items() if k not in {"PGHOSTADDR", "PGSERVICE"}}, clear=True),
            patch("app.migrate.get_database_settings", return_value=settings),
            redirect_stdout(output),
        ):
            main(["--database", TEST_DATABASE, "--schema", self.schema])
        self.assertIn(
            f"Verified target: [{settings.host}]:{settings.port} / {TEST_DATABASE} / {self.schema}",
            output.getvalue(),
        )
        self.assertEqual(self.run_migration(check=True), MigrationStatus(4, ()))

    def test_adopts_a2_only_on_request_and_preserves_existing_rows(self):
        self.create_baseline()
        user = self.db.execute("""
            INSERT INTO users (email, password_hash, display_name)
            VALUES ('legacy@example.com', 'hash', 'Legacy') RETURNING id
        """).fetchone()[0]
        game = self.db.execute(
            "INSERT INTO games (user_id, title) VALUES (%s, 'Legacy game') RETURNING id", (user,)
        ).fetchone()[0]
        playthrough = self.db.execute("""
            INSERT INTO playthroughs (game_id, name, template_id, updated_at)
            VALUES (%s, 'Legacy playthrough', 'story', '2000-01-01T00:00:00Z')
            RETURNING id, updated_at
        """, (game,)).fetchone()

        original_relations = self.relations()
        self.assertEqual(self.run_migration(check=True), MigrationStatus(0, (2, 3, 4), needs_adoption=True))
        with self.assertRaisesRegex(MigrationError, "--adopt-baseline"):
            self.run_migration()
        self.assertEqual(self.relations(), original_relations)

        self.assertEqual(self.run_migration(adopt_baseline=True), MigrationStatus(4, ()))
        self.assertEqual(self.run_migration(), MigrationStatus(4, ()))
        self.assertEqual(
            self.db.execute("SELECT id, updated_at FROM playthroughs").fetchall(), [playthrough]
        )
        self.assertEqual(self.db.execute("SELECT id FROM users").fetchall(), [(user,)])
        self.assertEqual(self.db.execute("SELECT id FROM games").fetchall(), [(game,)])

    def test_rejects_partial_schema_without_creating_anything(self):
        self.db.execute("CREATE TABLE users (id uuid)")
        for options in ({}, {"check": True}, {"adopt_baseline": True}):
            with self.subTest(options=options), self.assertRaisesRegex(MigrationError, "differs"):
                self.run_migration(**options)
        self.assertEqual(self.relations(), [("users",)])

    def test_rejects_incompatible_a2_constraints_and_defaults(self):
        incompatible_changes = (
            "ALTER TABLE games DROP CONSTRAINT games_user_id_fkey",
            "ALTER TABLE journal_events ALTER COLUMN importance SET DEFAULT 'high'",
            "ALTER TABLE playthroughs ALTER COLUMN name DROP NOT NULL",
            "ALTER TABLE objectives ADD COLUMN extra text",
            "CREATE TABLE extra (id integer)",
        )
        for change in incompatible_changes:
            with self.subTest(change=change):
                target = self.new_schema()
                with self.db.transaction():
                    self.db.execute(
                        sql.SQL("SET LOCAL search_path TO {}, pg_temp").format(sql.Identifier(target))
                    )
                    self.create_baseline()
                    self.db.execute(change)
                with self.assertRaisesRegex(MigrationError, "differs"):
                    migrate(self.db, database=TEST_DATABASE, schema=target, adopt_baseline=True)
                ledger = self.db.execute("SELECT to_regclass(%s)", (f"{target}.schema_migrations",)).fetchone()[0]
                self.assertIsNone(ledger)

    def test_rejects_a_view_using_the_migration_table_name(self):
        self.db.execute("CREATE VIEW schema_migrations AS SELECT 1 AS version")
        with self.assertRaisesRegex(MigrationError, "ordinary"):
            self.run_migration()
        self.assertEqual(self.relations(), [])

    def test_ignores_same_named_relations_in_another_schema(self):
        other = self.new_schema()
        self.db.execute(sql.SQL("CREATE TABLE {} (id integer)").format(sql.Identifier(other, "users")))
        self.db.execute(sql.SQL("CREATE TABLE {} (version integer)").format(
            sql.Identifier(other, "schema_migrations")
        ))
        self.db.execute(sql.SQL("SET search_path TO {}, {}").format(
            sql.Identifier(other), sql.Identifier(self.schema)
        ))

        self.assertEqual(self.run_migration(), MigrationStatus(4, ()))
        self.assertEqual(self.run_migration(check=True), MigrationStatus(4, ()))
        self.assertEqual(self.db.execute("SELECT id FROM users").fetchall(), [])

    def test_rejects_versioned_schema_drift(self):
        self.run_migration()
        self.db.execute("ALTER TABLE games ADD COLUMN unexpected text")
        with self.assertRaisesRegex(MigrationError, "recorded"):
            self.run_migration(check=True)
        with self.assertRaisesRegex(MigrationError, "recorded"):
            self.run_migration()

    def test_rejects_a_database_name_mismatch(self):
        with self.assertRaisesRegex(MigrationError, "database does not match"):
            migrate(self.db, database="chronicle_dev", schema=self.schema)
        self.assertEqual(self.relations(), [])

    def test_reports_migration_lock_contention_without_writing(self):
        with connect_to_test_database(local_test_settings()) as other, other.transaction():
            other.execute("SELECT pg_advisory_xact_lock(%s)", (MIGRATION_LOCK,))
            self.db.execute("SET lock_timeout TO '100ms'")
            self.assertEqual(self.run_migration(check=True), MigrationStatus(0, (1, 2, 3, 4)))
            with self.assertRaises(errors.LockNotAvailable):
                self.run_migration()
        self.assertEqual(self.relations(), [])
        self.assertEqual(self.run_migration(), MigrationStatus(4, ()))

    def test_failed_upgrade_rolls_back_all_changes_on_a_fresh_install(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            (directory / "002_broken.sql").write_text("CREATE TABLE partial (id integer); SELECT 1 / 0;")
            with self.assertRaises(errors.DivisionByZero):
                self.run_migration(directory=directory)
        self.assertEqual(self.relations(), [])
        self.assertEqual(self.run_migration(), MigrationStatus(4, ()))

    def test_failed_incremental_upgrade_preserves_existing_version(self):
        self.run_migration()
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            shutil.copy(MIGRATIONS_DIR / "002_timestamps_and_indexes.sql", directory)
            shutil.copy(MIGRATIONS_DIR / "003_auth_sessions.sql", directory)
            shutil.copy(MIGRATIONS_DIR / "004_password_resets.sql", directory)
            upgrade = directory / "005_add_table.sql"
            upgrade.write_text("CREATE TABLE sample (id integer); SELECT 1 / 0;")
            with self.assertRaises(errors.DivisionByZero):
                self.run_migration(directory=directory)
            self.assertEqual(self.run_migration(check=True, directory=directory), MigrationStatus(4, (5,)))
            self.assertNotIn(("sample",), self.relations())
            upgrade.write_text("CREATE TABLE sample (id integer);")
            self.assertEqual(self.run_migration(directory=directory), MigrationStatus(5, ()))
            self.assertEqual(self.run_migration(directory=directory), MigrationStatus(5, ()))
        self.assertIn(("sample",), self.relations())
        self.assertEqual(
            self.db.execute("SELECT version FROM schema_migrations ORDER BY version").fetchall(),
            [(1,), (2,), (3,), (4,), (5,)],
        )

    def test_authentication_upgrade_preserves_version_two_accounts_and_games(self):
        with tempfile.TemporaryDirectory() as folder:
            directory = Path(folder)
            shutil.copy(MIGRATIONS_DIR / "002_timestamps_and_indexes.sql", directory)
            self.assertEqual(self.run_migration(directory=directory), MigrationStatus(2, ()))
        user = self.db.execute("""
            INSERT INTO users (email, password_hash, display_name)
            VALUES ('before@example.com', 'existing-hash', 'Existing')
            RETURNING id, email, password_hash, display_name, created_at
        """).fetchone()
        game = self.db.execute("""
            INSERT INTO games (user_id, title) VALUES (%s, 'Existing game') RETURNING *
        """, (user[0],)).fetchone()

        self.assertEqual(self.run_migration(check=True), MigrationStatus(2, (3, 4)))
        self.assertEqual(self.run_migration(), MigrationStatus(4, ()))
        self.assertEqual(self.db.execute("SELECT id, email, password_hash, display_name, created_at FROM users").fetchall(), [user])
        self.assertEqual(self.db.execute("SELECT * FROM games").fetchall(), [game])
        self.assertEqual(self.db.execute("SELECT count(*) FROM auth_sessions").fetchone(), (0,))
        self.assertEqual(self.db.execute("SELECT count(*) FROM password_reset_tokens").fetchone(), (0,))
