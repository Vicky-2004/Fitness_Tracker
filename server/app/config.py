"""Application settings and production startup validation."""

import re
from functools import lru_cache
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

from pydantic import AliasChoices, Field
from pydantic_settings import BaseSettings, SettingsConfigDict

BASE_DIR = Path(__file__).resolve().parent.parent

_POSTGRES_PREFIXES = ("postgres://", "postgresql://", "postgresql+psycopg://")
_PLACEHOLDER_SECRETS = {
    "replace-with-a-long-random-secret-key",
    "tobemodified",
    "changeme",
    "secret",
}


class Settings(BaseSettings):
    """Centralized configuration for the FitTrack FastAPI backend."""

    app_name: str = "FitTrack API"
    app_env: str = Field(default="development", validation_alias=AliasChoices("APP_ENV", "ENVIRONMENT"))
    enable_docs: Optional[bool] = Field(default=None, validation_alias=AliasChoices("ENABLE_DOCS"))

    # Database: defaults to local SQLite for easy development; set DATABASE_URL for Neon PostgreSQL.
    database_url: str = Field(
        default="sqlite:///./fitness_tracker.db",
        validation_alias=AliasChoices("DATABASE_URL"),
    )

    # JWT configuration (must be provided via environment variable before signing/verifying tokens).
    jwt_secret_key: str = Field(
        default="",
        validation_alias=AliasChoices("JWT_SECRET_KEY", "JWT_SECRET"),
    )
    jwt_algorithm: str = Field(default="HS256", validation_alias=AliasChoices("JWT_ALGORITHM"))
    access_token_expire_minutes: int = Field(
        default=60 * 24 * 7,
        validation_alias=AliasChoices("ACCESS_TOKEN_EXPIRE_MINUTES"),
    )

    # Google Gemini API key for Food Snap image analysis.
    gemini_api_key: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("GEMINI_API_KEY"),
    )
    gemini_model: str = Field(
        default="gemini-2.5-flash",
        validation_alias=AliasChoices("GEMINI_MODEL"),
    )

    # In-memory rate limiting per user.
    food_snap_rate_limit_requests: int = Field(
        default=5,
        ge=1,
        validation_alias=AliasChoices("FOOD_SNAP_RATE_LIMIT_REQUESTS"),
    )
    food_snap_rate_limit_window_seconds: int = Field(
        default=60,
        ge=1,
        validation_alias=AliasChoices("FOOD_SNAP_RATE_LIMIT_WINDOW_SECONDS"),
    )
    coach_rate_limit_requests: int = Field(
        default=15,
        ge=1,
        validation_alias=AliasChoices("COACH_RATE_LIMIT_REQUESTS"),
    )
    coach_rate_limit_window_seconds: int = Field(
        default=60,
        ge=1,
        validation_alias=AliasChoices("COACH_RATE_LIMIT_WINDOW_SECONDS"),
    )
    analyst_rate_limit_requests: int = Field(
        default=10,
        ge=1,
        validation_alias=AliasChoices("ANALYST_RATE_LIMIT_REQUESTS"),
    )
    analyst_rate_limit_window_seconds: int = Field(
        default=60,
        ge=1,
        validation_alias=AliasChoices("ANALYST_RATE_LIMIT_WINDOW_SECONDS"),
    )

    # Comma-separated allowed CORS origins (e.g. http://localhost:5173,https://your-app.vercel.app).
    cors_origins: str = Field(
        default="http://localhost:5173,http://127.0.0.1:5173",
        validation_alias=AliasChoices("CORS_ORIGINS", "FRONTEND_URL"),
    )
    cors_origin_regex: Optional[str] = Field(
        default=None,
        validation_alias=AliasChoices("CORS_ORIGIN_REGEX"),
    )

    model_config = SettingsConfigDict(
        env_file=(str(BASE_DIR / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    @property
    def is_production(self) -> bool:
        """Return True when running in production environment."""
        return self.app_env.strip().lower() == "production"

    @property
    def docs_enabled(self) -> bool:
        """Disable Swagger/Redoc in production unless explicitly enabled."""
        if self.enable_docs is not None:
            return self.enable_docs
        return not self.is_production

    @property
    def cors_origins_list(self) -> list[str]:
        """Return cleaned CORS origins without trailing slashes."""
        origins = [origin.strip().rstrip("/") for origin in self.cors_origins.split(",") if origin.strip()]
        if self.is_production:
            return origins
        return origins or ["http://localhost:5173"]

    @property
    def normalized_cors_origin_regex(self) -> Optional[str]:
        """Validate and return optional CORS origin regex pattern."""
        raw = (self.cors_origin_regex or "").strip()
        if not raw:
            return None
        try:
            re.compile(raw)
        except re.error as exc:
            raise ValueError(f"Invalid CORS_ORIGIN_REGEX pattern: {exc}") from exc
        return raw

    def validate_production_settings(self) -> None:
        """Fail fast if required security or persistence settings are unsafe in production."""
        regex_pattern = self.normalized_cors_origin_regex
        if not self.is_production:
            return

        errors: list[str] = []

        db_url = self.database_url.strip()
        if not db_url or not db_url.startswith(_POSTGRES_PREFIXES):
            errors.append(
                "DATABASE_URL must be a PostgreSQL connection string in production (SQLite is not permitted on ephemeral hosts)."
            )

        secret = self.jwt_secret_key.strip()
        if len(secret) < 32 or secret.lower() in _PLACEHOLDER_SECRETS:
            errors.append(
                "JWT_SECRET_KEY must be set to a strong random secret of at least 32 characters in production."
            )

        origins = self.cors_origins_list
        if "*" in origins:
            errors.append(
                "CORS_ORIGINS cannot contain wildcard '*' when credentialed requests are enabled."
            )

        non_local_origins = [
            origin
            for origin in origins
            if urlparse(origin).hostname not in (None, "localhost", "127.0.0.1")
        ]
        if not non_local_origins and not regex_pattern:
            errors.append(
                "Production requires at least one non-localhost origin in CORS_ORIGINS or a valid CORS_ORIGIN_REGEX."
            )

        for origin in origins:
            parsed = urlparse(origin)
            if parsed.scheme not in ("http", "https") or not parsed.netloc:
                errors.append(f"Invalid origin in CORS_ORIGINS: '{origin}'")

        if errors:
            raise ValueError("Invalid production configuration: " + " ".join(errors))


@lru_cache
def get_settings() -> Settings:
    """Return cached settings instance."""
    return Settings()
