import os
import socket
from ipaddress import ip_address

import psycopg

from .config import DatabaseSettings


class DatabaseTargetError(ValueError):
    """The configured database endpoint could not be verified."""


def database_addresses(settings: DatabaseSettings) -> tuple[str, ...]:
    if os.environ.get("PGHOSTADDR") or os.environ.get("PGSERVICE"):
        raise DatabaseTargetError(
            "Unset PGHOSTADDR and PGSERVICE. Configure CHRONICLE_DB_HOST and CHRONICLE_DB_PORT."
        )
    try:
        endpoints = socket.getaddrinfo(settings.host, settings.port, type=socket.SOCK_STREAM)
    except OSError:
        raise DatabaseTargetError("Could not resolve the configured PostgreSQL server.") from None
    addresses = tuple(dict.fromkeys(endpoint[4][0] for endpoint in endpoints))
    if not addresses: raise DatabaseTargetError("Could not resolve the configured PostgreSQL server.")

    return addresses

def connect_database(settings: DatabaseSettings, *, autocommit: bool = False) -> psycopg.Connection:
    addresses = database_addresses(settings)
    connection = psycopg.connect(
        # Keep the configured DNS name for TLS and pin its resolved TCP addresses.
        host=",".join([settings.host] * len(addresses)),
        hostaddr=",".join(addresses),
        port=settings.port,
        dbname=settings.name,
        user=settings.user,
        password=settings.password,
        connect_timeout=3,
        autocommit=True,
    )
    try:
        address, port, database = connection.execute("""
            SELECT pg_catalog.host(pg_catalog.inet_server_addr()),
                   pg_catalog.inet_server_port(), pg_catalog.current_database()
        """).fetchone()
        peer = connection.info.hostaddr
        if (
            not address
            or not peer
            or port != settings.port
            or database != settings.name
            or ip_address(address) != ip_address(peer)
            or ip_address(address) not in {ip_address(approved) for approved in addresses}
        ):
            raise DatabaseTargetError(
                "The connected PostgreSQL address, port or database differs from the configured target."
            )
        # Verification must leave the connection idle for migrations and API transactions.
        connection.autocommit = autocommit
    except BaseException:
        connection.close()
        raise
        
    return connection


def check_database(settings: DatabaseSettings) -> bool:
    with connect_database(settings, autocommit=True) as connection:
        return connection.execute("SELECT 1").fetchone() == (1,)
