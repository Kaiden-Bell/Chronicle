"""Initialize or upgrade an existing Chronicle database."""
import argparse
import hashlib
import json
import os
import socket
from dataclasses import dataclass
from ipaddress import ip_address
from pathlib import Path

import psycopg
from psycopg import sql
from psycopg.pq import TransactionStatus

from .config import DatabaseSettings, get_database_settings

BACKEND_DIR = Path(__file__).resolve().parents[1]
SCHEMA_FILE = BACKEND_DIR / "schema.sql"
MIGRATIONS_DIR = BACKEND_DIR / "migrations"
BASELINE_LAYOUT = MIGRATIONS_DIR / "001_a2.layout"
# Serialize Chronicle migrations within each database until the transaction ends.
MIGRATION_LOCK = 0x4368726F6E69636C

# Compare database objects, independent of their OIDs, owners and table contents.
# PostgreSQL's deparsed definitions below use the target schema's search path.
LAYOUT_SQL = """
WITH target AS (
    SELECT oid, nspname FROM pg_catalog.pg_namespace WHERE nspname = %s
), relations AS (
    SELECT c.* FROM pg_catalog.pg_class c JOIN target t ON c.relnamespace = t.oid
)
SELECT 'relation', relname, concat_ws('|', relkind, relpersistence, relrowsecurity, relforcerowsecurity)
FROM relations
UNION ALL
SELECT 'column', r.relname || '.' || a.attname,
       concat_ws('|', a.attnum, format_type(a.atttypid, a.atttypmod), a.attnotnull,
                 a.attidentity, a.attgenerated, coalesce(pg_get_expr(d.adbin, d.adrelid), ''),
                 CASE WHEN a.attcollation <> ty.typcollation THEN a.attcollation::regcollation::text END)
FROM relations r
JOIN pg_catalog.pg_attribute a ON a.attrelid = r.oid
JOIN pg_catalog.pg_type ty ON ty.oid = a.atttypid
LEFT JOIN pg_catalog.pg_attrdef d ON d.adrelid = r.oid AND d.adnum = a.attnum
WHERE r.relkind IN ('r', 'p') AND a.attnum > 0 AND NOT a.attisdropped
UNION ALL
SELECT 'constraint', r.relname || '.' || c.conname,
       concat_ws('|', c.convalidated, pg_get_constraintdef(c.oid))
FROM relations r JOIN pg_catalog.pg_constraint c ON c.conrelid = r.oid
UNION ALL
SELECT 'index', r.relname,
       concat_ws('|', i.indisvalid, i.indisready, replace(pg_get_indexdef(r.oid),
                  ' ON ' || quote_ident(t.nspname) || '.', ' ON '))
FROM relations r JOIN pg_catalog.pg_index i ON i.indexrelid = r.oid CROSS JOIN target t
UNION ALL
SELECT 'trigger', r.relname || '.' || tr.tgname, concat_ws('|', tr.tgenabled, pg_get_triggerdef(tr.oid))
FROM relations r JOIN pg_catalog.pg_trigger tr ON tr.tgrelid = r.oid
WHERE NOT tr.tgisinternal
UNION ALL
SELECT 'policy', r.relname || '.' || p.polname,
       concat_ws('|', p.polcmd, p.polpermissive, p.polroles,
                 pg_get_expr(p.polqual, r.oid), pg_get_expr(p.polwithcheck, r.oid))
FROM relations r JOIN pg_catalog.pg_policy p ON p.polrelid = r.oid
UNION ALL
SELECT 'rule', r.relname || '.' || w.rulename, pg_get_ruledef(w.oid)
FROM relations r JOIN pg_catalog.pg_rewrite w ON w.ev_class = r.oid
UNION ALL
SELECT 'routine', p.proname || '(' || pg_get_function_identity_arguments(p.oid) || ')',
       CASE WHEN p.prokind = 'a' THEN 'aggregate' ELSE pg_get_functiondef(p.oid) END
FROM pg_catalog.pg_proc p JOIN target t ON p.pronamespace = t.oid
UNION ALL
SELECT 'type', ty.typname, ty.typtype::text
FROM pg_catalog.pg_type ty JOIN target t ON ty.typnamespace = t.oid
WHERE ty.typrelid = 0 AND ty.typcategory <> 'A'
"""


class MigrationError(Exception):
    """The database state must be reviewed before continuing."""


@dataclass(frozen=True)
class MigrationStatus:
    version: int
    pending: tuple[int, ...]
    needs_adoption: bool = False


def migration_files(directory: Path) -> dict[int, Path]:
    files = {1: SCHEMA_FILE}
    upgrades: list[tuple[int, Path]] = []
    for path in directory.glob("*.sql"):
        prefix, _, name = path.stem.partition("_")
        if not (prefix.isascii() and prefix.isdecimal() and name):
            raise MigrationError("Upgrade filenames must start with a version and underscore.")
        upgrades.append((int(prefix), path))
    if not upgrades:
        raise MigrationError("No numbered schema upgrades were found.")
    for version, path in sorted(upgrades):
        if version != len(files) + 1:
            raise MigrationError("Upgrade versions must be consecutive, starting at 002.")
        files[version] = path
    return files


def schema_layout(connection: psycopg.Connection, schema: str) -> list[tuple[str, str, str]]:
    return sorted(connection.execute(LAYOUT_SQL, (schema,)).fetchall())


def serialize_layout(layout: list[tuple[str, str, str]]) -> str:
    return "".join(json.dumps(row, ensure_ascii=False) + "\n" for row in layout)


def layout_hash(layout: list[tuple[str, str, str]]) -> str:
    return hashlib.sha256(serialize_layout(layout).encode("utf-8")).hexdigest()


def inspect_schema(
    connection: psycopg.Connection, schema: str, versions: tuple[int, ...]
) -> MigrationStatus:
    layout = schema_layout(connection, schema)
    if not layout:
        return MigrationStatus(0, versions)

    ledger = sql.Identifier(schema, "schema_migrations")
    ledger_relation = next((row for row in layout if row[:2] == ("relation", "schema_migrations")), None)
    if ledger_relation is None:
        if serialize_layout(layout) != BASELINE_LAYOUT.read_text(encoding="utf-8"):
            raise MigrationError(
                "The unversioned schema differs from the original A2 layout. Review it before upgrading."
            )
        return MigrationStatus(0, versions[1:], needs_adoption=True)

    # Check the relation kind before issuing SELECT against an existing object.
    if ledger_relation[2] != "r|p|f|f":
        raise MigrationError("schema_migrations must be an ordinary Chronicle migration table.")
    history = connection.execute(
        sql.SQL("SELECT version, layout_hash FROM {} ORDER BY version").format(ledger)
    ).fetchall()
    applied = tuple(row[0] for row in history)
    if not applied or applied != versions[:len(applied)]:
        raise MigrationError("The recorded migration versions do not match this checkout.")
    if history[-1][1] != layout_hash(layout):
        raise MigrationError("The schema differs from the layout recorded by its latest migration.")
    return MigrationStatus(applied[-1], versions[len(applied):])


def migrate(
    connection: psycopg.Connection,
    *,
    database: str,
    schema: str = "public",
    check: bool = False,
    adopt_baseline: bool = False,
    directory: Path = MIGRATIONS_DIR,
) -> MigrationStatus:
    """Check or migrate a dedicated schema inside an existing database."""
    files = migration_files(directory)
    if check and adopt_baseline:
        raise MigrationError("Check and baseline adoption are separate operations.")
    if not schema or schema.lower().startswith("pg_") or schema.lower() == "information_schema":
        raise MigrationError("Choose a non-system schema.")
    if connection.info.transaction_status != TransactionStatus.IDLE:
        raise MigrationError("Migrations require a connection outside an existing transaction.")

    with connection.transaction():
        if check:
            connection.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ, READ ONLY")
        else:
            # A waiter must see the previous migrator's commit after taking the lock.
            connection.execute("SET TRANSACTION ISOLATION LEVEL READ COMMITTED")
        current_database = connection.execute("SELECT pg_catalog.current_database()").fetchone()[0]
        if current_database != database:
            raise MigrationError("The connected database does not match the requested target.")
        if not check:
            connection.execute("SELECT pg_catalog.pg_advisory_xact_lock(%s)", (MIGRATION_LOCK,))
        schema_access = connection.execute("""
            SELECT pg_catalog.has_schema_privilege(oid, 'USAGE')
            FROM pg_catalog.pg_namespace WHERE nspname = %s
        """, (schema,)).fetchone()
        if schema_access is None:
            raise MigrationError("The target schema must already exist.")
        if not schema_access[0]:
            raise MigrationError("The configured role needs USAGE on the target schema.")
        # pg_catalog is implicitly searched first. pg_temp is explicitly last.
        connection.execute(
            sql.SQL("SET LOCAL search_path TO {}, pg_temp").format(sql.Identifier(schema))
        )
        connection.execute("SET LOCAL standard_conforming_strings TO on")

        status = inspect_schema(connection, schema, tuple(files))
        if check:
            return status
        if status.needs_adoption and not adopt_baseline:
            raise MigrationError("Compatible A2 baseline found. Use --adopt-baseline to upgrade it.")
        if adopt_baseline and not status.needs_adoption and status.version == 0:
            raise MigrationError("This schema is empty. Initialize it without --adopt-baseline.")
        if not status.pending and not status.needs_adoption:
            return status

        if status.version == 0:
            connection.execute("""
                CREATE TABLE schema_migrations (
                    version integer PRIMARY KEY CHECK (version >= 1),
                    layout_hash text NOT NULL
                )
            """)
        pending = status.pending
        if status.needs_adoption:
            pending = (1, *pending)

        ledger = sql.Identifier(schema, "schema_migrations")
        for version in pending:
            if version != 1 or not status.needs_adoption:
                connection.execute(files[version].read_text(encoding="utf-8"))
            connection.execute(
                sql.SQL("INSERT INTO {} (version, layout_hash) VALUES (%s, %s)").format(ledger),
                (version, layout_hash(schema_layout(connection, schema))),
            )

        return MigrationStatus(pending[-1], ())


def migration_addresses(settings: DatabaseSettings) -> tuple[str, ...]:
    # libpq can take hostaddr from either the environment or a service profile.
    if os.environ.get("PGHOSTADDR") or os.environ.get("PGSERVICE"):
        raise MigrationError("Unset PGHOSTADDR and PGSERVICE for migrations. Configure CHRONICLE_DB_HOST and CHRONICLE_DB_PORT.")
    try:
        endpoints = socket.getaddrinfo(settings.host, settings.port, type=socket.SOCK_STREAM)
    except OSError:
        raise MigrationError("Could not resolve the configured PostgreSQL server.") from None
    addresses = tuple(dict.fromkeys(endpoint[4][0] for endpoint in endpoints))
    if not addresses:
        raise MigrationError("Could not resolve the configured PostgreSQL server.")
    return addresses


def verify_server(
    connection: psycopg.Connection, settings: DatabaseSettings, addresses: tuple[str, ...]
) -> tuple[str, int, str]:
    address, port, database = connection.execute("""
        SELECT pg_catalog.host(pg_catalog.inet_server_addr()),
               pg_catalog.inet_server_port(), pg_catalog.current_database()
    """).fetchone()
    if (
        address is None
        or port != settings.port
        or database != settings.name
        or ip_address(address) != ip_address(connection.info.hostaddr)
        or ip_address(address) not in {ip_address(approved) for approved in addresses}
    ):
        raise MigrationError("The connected PostgreSQL address, port or database differs from the configured target.")
    return address, port, database


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Initialize or upgrade an existing Chronicle database.")
    parser.add_argument("--database", required=True, help="existing database to target")
    parser.add_argument("--schema", default="public", help="existing Chronicle schema (default: public)")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--check", action="store_true", help="report status without applying changes")
    mode.add_argument("--adopt-baseline", action="store_true", help="record a compatible unversioned A2 schema")
    args = parser.parse_args(argv)

    try:
        settings = get_database_settings(database=args.database)
    except ValueError:
        parser.exit(1, "Invalid database configuration. Check the effective Chronicle settings.\n")

    try:
        addresses = migration_addresses(settings)
        with psycopg.connect(
            # Keep the configured DNS name for TLS and pin its resolved TCP addresses.
            host=",".join([settings.host] * len(addresses)),
            hostaddr=",".join(addresses),
            port=settings.port,
            dbname=settings.name,
            user=settings.user,
            password=settings.password,
            connect_timeout=3,
            autocommit=True,
        ) as connection:
            address, port, database = verify_server(connection, settings, addresses)
            print(f"Verified target: [{address}]:{port} / {database} / {args.schema}", flush=True)
            status = migrate(
                connection,
                database=settings.name,
                schema=args.schema,
                check=args.check,
                adopt_baseline=args.adopt_baseline,
            )
    except MigrationError as error:
        parser.exit(1, f"{error}\n")
    except psycopg.Error as error:
        state = f" (SQLSTATE {error.sqlstate})" if error.sqlstate else ""
        parser.exit(1, f"Database operation failed{state}. Check the target, permissions and PostgreSQL logs.\n")
    except (OSError, UnicodeError):
        parser.exit(1, "Could not read the migration files.\n")

    if status.needs_adoption:
        print("Compatible unversioned A2 baseline. Use --adopt-baseline to record it and apply upgrades.")
    elif status.version:
        print(f"Current schema version: {status.version}.")
    else:
        print("Target schema is empty.")
    if status.pending:
        print("Pending versions: " + ", ".join(map(str, status.pending)) + ".")
    elif status.version:
        print("No pending migrations.")


if __name__ == "__main__":
    main()
