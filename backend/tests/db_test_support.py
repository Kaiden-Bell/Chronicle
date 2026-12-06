"""Guard integration tests before they are allowed to create fixture schemas."""
from dataclasses import replace
from ipaddress import ip_address
from unittest import TestCase
from uuid import uuid4

import psycopg
from psycopg import sql

from app.config import DatabaseSettings, get_database_settings

TEST_DATABASE = "chronicle_test"


def local_test_settings() -> DatabaseSettings:
    settings = get_database_settings(database=TEST_DATABASE)
    host = settings.host.lower()
    if host == "localhost":
        host = "127.0.0.1"
    if host not in {"127.0.0.1", "::1"}:
        raise RuntimeError("Live tests require a local Chronicle PostgreSQL server.")
    return replace(settings, host=host)


def connect_to_test_database(settings: DatabaseSettings) -> psycopg.Connection:
    if settings.name != TEST_DATABASE or settings.host not in {"127.0.0.1", "::1"}:
        raise RuntimeError("Live tests require a loopback connection to chronicle_test.")
    connection = psycopg.connect(
        host=settings.host,
        hostaddr=settings.host,
        port=settings.port,
        dbname=settings.name,
        user=settings.user,
        password=settings.password,
        connect_timeout=3,
        autocommit=True,
    )
    try:
        database, address, can_create = connection.execute("""
            SELECT current_database(), host(inet_server_addr()), has_database_privilege(current_database(), 'CREATE')
        """).fetchone()
        if database != TEST_DATABASE or address is None or not ip_address(address).is_loopback:
            raise RuntimeError("PostgreSQL did not confirm the local chronicle_test target.")
        if not can_create:
            raise RuntimeError("Live tests require permission to create isolated schemas in chronicle_test.")
    except Exception:
        connection.close()
        raise
    return connection


class DatabaseSchemaTestCase(TestCase):
    def setUp(self):
        self.db = connect_to_test_database(local_test_settings())
        self.addCleanup(self.db.close)
        self.schema = self.new_schema()
        self.db.execute(sql.SQL("SET search_path TO {}, pg_temp").format(sql.Identifier(self.schema)))

    def new_schema(self) -> str:
        name = f"test_{uuid4().hex}"
        schema = sql.Identifier(name)
        self.db.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
        self.addCleanup(self.db.execute, sql.SQL("DROP SCHEMA {} CASCADE").format(schema))
        return name
