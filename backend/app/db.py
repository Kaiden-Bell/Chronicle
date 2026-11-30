import psycopg

from .config import DatabaseSettings


def check_database(settings: DatabaseSettings) -> bool:
    with psycopg.connect(
        host=settings.host,
        port=settings.port,
        dbname=settings.name,
        user=settings.user,
        password=settings.password,
        connect_timeout=3,
        autocommit=True,
    ) as connection:
        return connection.execute("SELECT 1").fetchone() == (1,)
