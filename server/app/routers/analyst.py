"""Authenticated Weekly Fitness Analyst endpoint scoped to the current user."""

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_current_user
from app.config import get_settings
from app.database import get_db
from app.models import User
from app.schemas import WeeklyAnalysisResponse
from app.services.analyst_service import analyze_weekly_progress
from app.utils import (
    GEMINI_SERVICE_EXCEPTIONS,
    SlidingWindowRateLimiter,
    gemini_error_to_http_exception,
)

router = APIRouter(prefix="/api/analyst", tags=["Weekly Analyst"])

analyst_rate_limiter = SlidingWindowRateLimiter(
    limit_message="Too many weekly analysis requests. Please wait a minute and try again."
)


def reset_analyst_rate_limiter() -> None:
    """Reset in-memory Weekly Analyst rate-limit state (for automated tests)."""
    analyst_rate_limiter.reset()


@router.get("/weekly", response_model=WeeklyAnalysisResponse)
def get_weekly_analysis(
    days: int = Query(default=7, ge=1, le=30),
    include_ai: bool = Query(default=True),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WeeklyAnalysisResponse:
    """Analyze the authenticated user's last 7 days of nutrition and activity logs."""
    if include_ai:
        settings = get_settings()
        analyst_rate_limiter.check_and_consume(
            user_id=current_user.id,
            max_requests=settings.analyst_rate_limit_requests,
            window_seconds=settings.analyst_rate_limit_window_seconds,
        )

    try:
        return analyze_weekly_progress(
            db,
            current_user,
            days=days,
            include_ai=include_ai,
        )
    except GEMINI_SERVICE_EXCEPTIONS as exc:
        raise gemini_error_to_http_exception(exc) from exc
