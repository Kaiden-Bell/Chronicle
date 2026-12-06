"""Create Chronicle's tables from backend/schema.sql.

Usage, from backend/:

    python -m app.migrate                       # the configured database
    python -m app.migrate --database chronicle_test

The whole file runs in one transaction, so a failure leaves no tables behind.
If the tables already exist, nothing is changed.
"""
import argparse
from pathlib import Path
import psycopg
from .config import get_database_settings

SCHEMA_FILE = Path(__file__).resolve().parents[1] / "schema.sql"

def apply_schema(connection: psycopg.Connection, path: Path = SCHEMA_FILE) -> bool:
    """Create the tables, or return False without changes if they already exist.

    Tables are created unqualified, so they land in the connection's search_path.
    """
    with connection.transaction():
        if connection.execute("SELECT to_regclass('users')").fetchone()[0] is not None:
            return False
        # No parameters, so psycopg sends the whole file, statements and all.
        connection.execute(path.read_text(encoding="utf-8"))
    return True

def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description="Create Chronicle's tables from schema.sql.")
    parser.add_argument("--database", help="database name to use instead of CHRONICLE_DB_NAME")
    args = parser.parse_args(argv)

    settings = get_database_settings(database=args.database)
    with psycopg.connect(
        host=settings.host,
        port=settings.port,
        dbname=settings.name,
        user=settings.user,
        password=settings.password,
        connect_timeout=3,
        autocommit=True,
    ) as connection:
        created = apply_schema(connection)

    if created:
        print(f"{settings.name}: created tables from schema.sql")
    else:
        print(f"{settings.name}: tables already exist; to apply changes to schema.sql, recreate the database.")

if __name__ == "__main__":
    main()
