"""Tests for SQLAlchemy database URL normalization, Neon SSL safety, and SQLite support."""

from app.database import build_engine, normalize_database_url


def test_normalize_neon_url_adds_sslmode_when_missing():
    assert (
        normalize_database_url("postgres://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb")
        == "postgresql+psycopg://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url(
            "postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb"
        )
        == "postgresql+psycopg://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require"
    )


def test_normalize_neon_url_preserves_existing_query_params_and_sslmode():
    assert (
        normalize_database_url(
            "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?channel_binding=require&application_name=fittrack"
        )
        == "postgresql+psycopg://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?channel_binding=require&application_name=fittrack&sslmode=require"
    )
    assert (
        normalize_database_url(
            "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=verify-full&connect_timeout=5"
        )
        == "postgresql+psycopg://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=verify-full&connect_timeout=5"
    )
    assert (
        normalize_database_url(
            "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?SSLMODE=require&channel_binding=require"
        )
        == "postgresql+psycopg://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?SSLMODE=require&channel_binding=require"
    )


def test_normalize_non_neon_postgres_and_sqlite_urls():
    assert (
        normalize_database_url("postgresql://user:pass@localhost:5432/fittrack")
        == "postgresql+psycopg://user:pass@localhost:5432/fittrack"
    )
    assert (
        normalize_database_url("sqlite:///./fitness_tracker.db")
        == "sqlite:///./fitness_tracker.db"
    )


def test_build_engine_configures_neon_pool_pre_ping_and_limits():
    pg_engine = build_engine(
        "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb"
    )
    assert pg_engine.dialect.name == "postgresql"
    assert pg_engine.dialect.driver == "psycopg"
    assert pg_engine.pool._pre_ping is True
    assert pg_engine.pool.size() == 3
    assert pg_engine.pool._max_overflow == 5
    pg_engine.dispose()


def test_build_engine_preserves_sqlite():
    sqlite_engine = build_engine("sqlite:///./local_dev.db")
    assert sqlite_engine.dialect.name == "sqlite"
    sqlite_engine.dispose()
