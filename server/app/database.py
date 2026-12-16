"""SQLAlchemy engine and session setup compatible with SQLite and Neon PostgreSQL."""

from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine, inspect, text
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


def _is_neon_hostname(hostname: str | None) -> bool:
    """Return True if hostname targets a Neon PostgreSQL endpoint."""
    if not hostname:
        return False
    host = hostname.lower().rstrip(".")
    return host == "neon.tech" or host.endswith(".neon.tech")


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs to psycopg (v3) and enforce sslmode=require on Neon if absent."""
    url = database_url.strip()
    if url.startswith("postgres://"):
        url = "postgresql+psycopg://" + url[len("postgres://") :]
    elif url.startswith("postgresql://"):
        url = "postgresql+psycopg://" + url[len("postgresql://") :]

    if url.startswith("sqlite"):
        return url

    parts = urlsplit(url)
    if _is_neon_hostname(parts.hostname):
        query_params = parse_qsl(parts.query, keep_blank_values=True)
        has_sslmode = any(key.lower() == "sslmode" for key, _ in query_params)
        if not has_sslmode:
            query_params.append(("sslmode", "require"))
            return urlunsplit(
                (parts.scheme, parts.netloc, parts.path, urlencode(query_params), parts.fragment)
            )
    return url


def build_engine(database_url: str):
    """Create a SQLAlchemy engine tuned for either SQLite or Neon PostgreSQL."""
    normalized_url = normalize_database_url(database_url)
    if normalized_url.startswith("sqlite"):
        return create_engine(
            normalized_url,
            connect_args={"check_same_thread": False},
        )

    # Neon free-tier databases auto-suspend after idle periods; connect_timeout,
    # pool_pre_ping, and conservative pool limits match Render Free 512 MB RAM.
    return create_engine(
        normalized_url,
        connect_args={"connect_timeout": 10},
        pool_pre_ping=True,
        pool_recycle=300,
        pool_size=3,
        max_overflow=5,
    )


class Base(DeclarativeBase):
    """Base declarative class for all ORM models."""


settings = get_settings()
engine = build_engine(settings.database_url)
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that provides a database session per request."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


_SCHEMA_COLUMN_UPGRADES: tuple[tuple[str, str, str, str], ...] = (
    ("users", "daily_protein_target", "INTEGER", "INTEGER"),
    ("users", "daily_carbs_target", "INTEGER", "INTEGER"),
    ("users", "daily_fat_target", "INTEGER", "INTEGER"),
    ("food_logs", "protein", "DOUBLE PRECISION", "REAL"),
    ("food_logs", "carbs", "DOUBLE PRECISION", "REAL"),
    ("food_logs", "fat", "DOUBLE PRECISION", "REAL"),
)


def ensure_schema_columns(target_engine) -> None:
    """Idempotently add newly introduced nullable columns on existing tables (SQLite/PostgreSQL)."""
    inspector = inspect(target_engine)
    existing_tables = set(inspector.get_table_names())
    is_postgres = target_engine.dialect.name == "postgresql"

    statements: list[str] = []
    for table_name, column_name, pg_type, sqlite_type in _SCHEMA_COLUMN_UPGRADES:
        if table_name not in existing_tables:
            continue
        existing_cols = {col["name"] for col in inspector.get_columns(table_name)}
        if column_name in existing_cols:
            continue
        col_type = pg_type if is_postgres else sqlite_type
        if_not_exists = "IF NOT EXISTS " if is_postgres else ""
        statements.append(
            f"ALTER TABLE {table_name} ADD COLUMN {if_not_exists}{column_name} {col_type}"
        )

    if not statements:
        return

    with target_engine.begin() as conn:
        for stmt in statements:
            conn.execute(text(stmt))
