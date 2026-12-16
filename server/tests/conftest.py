"""Shared pytest fixtures using an isolated temporary SQLite database."""

import os
import tempfile
from pathlib import Path

# Configure test environment variables before importing the FastAPI app.
_TEST_DB_DIR = tempfile.mkdtemp(prefix="fittrack_test_")
_TEST_DB_PATH = Path(_TEST_DB_DIR) / "test_fitness_tracker.db"
os.environ["DATABASE_URL"] = f"sqlite:///{_TEST_DB_PATH.as_posix()}"
os.environ["JWT_SECRET_KEY"] = "pytest-only-signing-key-32-chars-minimum"
os.environ["GEMINI_API_KEY"] = "pytest-gemini-key"

import pytest
from fastapi.testclient import TestClient

from app.config import get_settings
from app.database import Base, engine
from app.main import app
from app.routers.analyst import reset_analyst_rate_limiter
from app.routers.coach import reset_coach_rate_limiter
from app.routers.image_analysis import reset_food_snap_rate_limiter
from app.services.coach_service import reset_coach_checkpointer


@pytest.fixture(autouse=True)
def reset_database():
    """Recreate all tables and reset rate limiters before each test."""
    get_settings.cache_clear()
    reset_food_snap_rate_limiter()
    reset_coach_rate_limiter()
    reset_analyst_rate_limiter()
    reset_coach_checkpointer()
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    reset_food_snap_rate_limiter()
    reset_coach_rate_limiter()
    reset_analyst_rate_limiter()
    reset_coach_checkpointer()
    Base.metadata.drop_all(bind=engine)


@pytest.fixture()
def client():
    """Return a FastAPI TestClient running with app lifespan."""
    with TestClient(app) as test_client:
        yield test_client


def register_and_get_headers(
    client: TestClient,
    username: str = "vikas",
    email: str = "vikas@example.com",
    password: str = "strongpass123",
) -> tuple[dict[str, str], dict]:
    """Helper to register a user and return Authorization headers + response JSON."""
    response = client.post(
        "/api/auth/register",
        json={"username": username, "email": email, "password": password},
    )
    assert response.status_code == 201, response.text
    payload = response.json()
    headers = {"Authorization": f"Bearer {payload['jwt']}"}
    return headers, payload
