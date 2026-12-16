"""FastAPI application entrypoint for FitTrack."""

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import text

from app.config import Settings, get_settings
from app.database import Base, SessionLocal, engine, ensure_schema_columns
from app.routers import activity_logs, analyst, auth, coach, food_logs, image_analysis, users

logger = logging.getLogger(__name__)


def configure_logging() -> None:
    """Configure structured logging once at startup without clobbering test handlers."""
    root_logger = logging.getLogger()
    if not root_logger.handlers:
        logging.basicConfig(
            level=logging.INFO,
            format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
        )


def create_app(settings_override: Settings | None = None) -> FastAPI:
    """Build and configure the FastAPI application."""
    configure_logging()
    app_settings = settings_override or get_settings()
    docs_enabled = app_settings.docs_enabled
    cors_regex = app_settings.normalized_cors_origin_regex

    @asynccontextmanager
    async def lifespan(_app: FastAPI):
        """Validate production settings and initialize database schema on startup."""
        active_settings = settings_override or get_settings()
        active_settings.validate_production_settings()
        Base.metadata.create_all(bind=engine)
        ensure_schema_columns(engine)
        logger.info(
            "FitTrack API startup complete | env=%s | docs_enabled=%s",
            active_settings.app_env,
            active_settings.docs_enabled,
        )
        yield

    application = FastAPI(
        title=app_settings.app_name,
        version="1.0.0",
        description="Python FastAPI backend for FitTrack fitness and nutrition tracker.",
        docs_url="/docs" if docs_enabled else None,
        redoc_url="/redoc" if docs_enabled else None,
        openapi_url="/openapi.json" if docs_enabled else None,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=app_settings.cors_origins_list,
        allow_origin_regex=cors_regex,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        """Return a clean 500 JSON response without leaking internal tracebacks."""
        logger.exception("Unhandled server exception: %s", exc)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "An unexpected internal server error occurred"},
        )

    @application.get("/", tags=["Health"])
    def root() -> dict[str, str]:
        """Basic root endpoint confirming API availability."""
        payload = {"message": "FitTrack FastAPI backend is running"}
        if docs_enabled:
            payload["docs"] = "/docs"
        return payload

    @application.get("/health", tags=["Health"])
    def health_check() -> dict[str, str]:
        """Verify API and database connectivity (used by Render health checks)."""
        db = SessionLocal()
        try:
            db.execute(text("SELECT 1"))
        finally:
            db.close()
        return {"status": "ok", "database": "connected"}

    application.include_router(auth.router)
    application.include_router(users.router)
    application.include_router(food_logs.router)
    application.include_router(activity_logs.router)
    application.include_router(image_analysis.router)
    application.include_router(coach.router)
    application.include_router(analyst.router)
    return application


app = create_app()
