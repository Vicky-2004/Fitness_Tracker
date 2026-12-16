"""Tests for SQLAlchemy database URL normalization, Neon SSL safety, and SQLite support."""

from sqlalchemy import inspect, select, text
from sqlalchemy.orm import Session

from app.database import build_engine, ensure_schema_columns, normalize_database_url
from app.models import FoodLog, User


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


def test_ensure_schema_columns_upgrades_legacy_tables_idempotently(tmp_path):
    db_file = tmp_path / "legacy.db"
    legacy_engine = build_engine(f"sqlite:///{db_file.as_posix()}")

    with legacy_engine.begin() as conn:
        conn.execute(
            text(
                """
                CREATE TABLE users (
                    id INTEGER PRIMARY KEY,
                    document_id VARCHAR(36) NOT NULL UNIQUE,
                    username VARCHAR(100) NOT NULL UNIQUE,
                    email VARCHAR(255) NOT NULL UNIQUE,
                    hashed_password VARCHAR(255) NOT NULL,
                    age INTEGER,
                    weight FLOAT,
                    height FLOAT,
                    goal VARCHAR(20),
                    daily_calorie_intake INTEGER,
                    daily_calorie_burn INTEGER,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                """
                CREATE TABLE food_logs (
                    id INTEGER PRIMARY KEY,
                    document_id VARCHAR(36) NOT NULL UNIQUE,
                    user_id INTEGER NOT NULL,
                    name VARCHAR(255) NOT NULL,
                    meal_type VARCHAR(50) NOT NULL,
                    calories INTEGER NOT NULL,
                    created_at DATETIME NOT NULL,
                    updated_at DATETIME NOT NULL
                )
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO users (id, document_id, username, email, hashed_password, goal, daily_calorie_intake, daily_calorie_burn, created_at, updated_at)
                VALUES (1, 'user-doc-1', 'legacyuser', 'legacy@example.com', 'hash', 'maintain', 2000, 400, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO food_logs (id, document_id, user_id, name, meal_type, calories, created_at, updated_at)
                VALUES (1, 'food-doc-1', 1, 'Legacy Oatmeal', 'breakfast', 300, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
                """
            )
        )

    ensure_schema_columns(legacy_engine)
    # Second invocation must remain safely idempotent
    ensure_schema_columns(legacy_engine)

    inspector = inspect(legacy_engine)
    user_cols = {c["name"] for c in inspector.get_columns("users")}
    food_cols = {c["name"] for c in inspector.get_columns("food_logs")}
    assert {"daily_protein_target", "daily_carbs_target", "daily_fat_target"}.issubset(user_cols)
    assert {"protein", "carbs", "fat"}.issubset(food_cols)

    with Session(legacy_engine) as session:
        user = session.scalar(select(User).where(User.id == 1))
        food = session.scalar(select(FoodLog).where(FoodLog.id == 1))
        assert user is not None and user.daily_protein_target is None
        assert food is not None and food.name == "Legacy Oatmeal"
        assert food.protein is None and food.carbs is None and food.fat is None

    legacy_engine.dispose()
