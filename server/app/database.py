"""SQLAlchemy engine and session setup compatible with SQLite and Neon PostgreSQL."""

from collections.abc import Generator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy import create_engine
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
