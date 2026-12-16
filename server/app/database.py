"""SQLAlchemy engine and session setup compatible with SQLite and Neon PostgreSQL."""

from collections.abc import Generator

from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings


def normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs to use SQLAlchemy's psycopg (v3) dialect."""
    url = database_url.strip()
    if url.startswith("postgres://"):
        return "postgresql+psycopg://" + url[len("postgres://") :]
    if url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url[len("postgresql://") :]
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
