"""Tests for SQLAlchemy database URL normalization and Neon PostgreSQL configuration."""

from app.database import build_engine, normalize_database_url


def test_normalize_database_url_for_neon_and_sqlite():
    assert (
        normalize_database_url(
            "postgres://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require"
        )
        == "postgresql+psycopg://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require"
    )
    assert (
        normalize_database_url(
            "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
        )
        == "postgresql+psycopg://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require&channel_binding=require"
    )
    assert (
        normalize_database_url("sqlite:///./fitness_tracker.db")
        == "sqlite:///./fitness_tracker.db"
    )


def test_build_engine_configures_neon_pool_pre_ping_and_limits():
    pg_engine = build_engine(
        "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require"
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
