"""Tests for production configuration validation, docs disabling, and CORS regex."""

import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def _valid_prod_kwargs(**overrides) -> dict:
    base = {
        "app_env": "production",
        "database_url": "postgresql://user:pass@ep-demo.us-east-2.aws.neon.tech/neondb?sslmode=require",
        "jwt_secret_key": "prod-only-very-long-random-secret-key-at-least-32-chars",
        "cors_origins": "https://fittrack-demo.vercel.app",
    }
    base.update(overrides)
    return base


def test_production_validation_accepts_valid_settings():
    settings = Settings(**_valid_prod_kwargs(cors_origin_regex=r"^https://fittrack-.*\.vercel\.app$"))
    settings.validate_production_settings()
    assert settings.is_production is True
    assert settings.docs_enabled is False


def test_production_validation_rejects_sqlite_database():
    settings = Settings(**_valid_prod_kwargs(database_url="sqlite:///./fitness_tracker.db"))
    with pytest.raises(ValueError, match="PostgreSQL"):
        settings.validate_production_settings()


def test_production_validation_rejects_weak_or_placeholder_jwt_secret():
    short_secret = Settings(**_valid_prod_kwargs(jwt_secret_key="too-short"))
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        short_secret.validate_production_settings()

    placeholder = Settings(**_valid_prod_kwargs(jwt_secret_key="replace-with-a-long-random-secret-key"))
    with pytest.raises(ValueError, match="JWT_SECRET_KEY"):
        placeholder.validate_production_settings()


def test_production_validation_rejects_localhost_only_or_wildcard_cors():
    localhost_only = Settings(**_valid_prod_kwargs(cors_origins="http://localhost:5173"))
    with pytest.raises(ValueError, match="CORS_ORIGINS"):
        localhost_only.validate_production_settings()

    wildcard = Settings(**_valid_prod_kwargs(cors_origins="*"))
    with pytest.raises(ValueError, match="wildcard"):
        wildcard.validate_production_settings()

    bad_regex = Settings(**_valid_prod_kwargs(cors_origin_regex="[unclosed"))
    with pytest.raises(ValueError, match="CORS_ORIGIN_REGEX"):
        bad_regex.validate_production_settings()


def test_production_app_disables_docs_and_supports_preview_cors_regex():
    prod_settings = Settings(
        **_valid_prod_kwargs(cors_origin_regex=r"^https://fittrack-.*\.vercel\.app$")
    )
    prod_app = create_app(settings_override=prod_settings)
    client = TestClient(prod_app)

    assert client.get("/docs").status_code == 404
    assert client.get("/redoc").status_code == 404
    assert client.get("/openapi.json").status_code == 404
    assert client.get("/").json() == {"message": "FitTrack FastAPI backend is running"}

    preflight = client.options(
        "/api/auth/login",
        headers={
            "Origin": "https://fittrack-pr-12.vercel.app",
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "Authorization,Content-Type",
        },
    )
    assert preflight.status_code == 200
    assert (
        preflight.headers.get("access-control-allow-origin")
        == "https://fittrack-pr-12.vercel.app"
    )


def test_lifespan_fails_fast_on_invalid_production_settings():
    bad_prod = Settings(**_valid_prod_kwargs(database_url="sqlite:///./local.db"))
    bad_app = create_app(settings_override=bad_prod)
    with pytest.raises(ValueError, match="PostgreSQL"):
        with TestClient(bad_app):
            pass
