"""Shared helper functions for looking up user-owned records, validating IDs, and rate limiting."""

from collections import defaultdict, deque
from datetime import datetime, timezone
import threading
import time
from typing import TypeVar

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.services.gemini_service import (
    GeminiAnalysisError,
    GeminiConfigurationError,
    GeminiRateLimitError,
    GeminiUnavailableError,
)

ModelT = TypeVar("ModelT")

PG_INT32_MIN = 1
PG_INT32_MAX = 2_147_483_647


def to_utc(dt: datetime) -> datetime:
    """Normalize naive SQLite datetimes and aware PostgreSQL datetimes to UTC."""
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


class SlidingWindowRateLimiter:
    """Thread-safe in-memory per-user sliding-window rate limiter."""

    def __init__(self, limit_message: str = "Too many requests. Please wait a minute and try again.") -> None:
        self._lock = threading.Lock()
        self._events: dict[int, deque[float]] = defaultdict(deque)
        self._limit_message = limit_message

    def check_and_consume(self, user_id: int, max_requests: int, window_seconds: int) -> None:
        """Record an attempt or raise HTTP 429 if the user exceeded the window limit."""
        now = time.monotonic()
        cutoff = now - window_seconds

        with self._lock:
            bucket = self._events[user_id]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= max_requests:
                retry_after = max(1, int(window_seconds - (now - bucket[0])) + 1)
                raise HTTPException(
                    status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                    detail=self._limit_message,
                    headers={"Retry-After": str(retry_after)},
                )

            bucket.append(now)

            # Prune stale empty entries to keep memory bounded.
            if len(self._events) > 1000:
                stale_keys = [
                    uid for uid, q in self._events.items() if not q or q[-1] <= cutoff
                ]
                for uid in stale_keys:
                    del self._events[uid]

    def reset(self) -> None:
        """Clear all recorded rate-limit timestamps (for automated tests)."""
        with self._lock:
            self._events.clear()


def is_valid_pg_int32(value: int) -> bool:
    """Return True when a positive integer fits inside PostgreSQL signed 32-bit INTEGER."""
    return PG_INT32_MIN <= value <= PG_INT32_MAX


def parse_positive_pg_int32(raw_id: str) -> int | None:
    """Parse an ASCII digit string into a valid PostgreSQL 32-bit positive integer."""
    if not (raw_id.isascii() and raw_id.isdigit()):
        return None
    parsed = int(raw_id)
    if not is_valid_pg_int32(parsed):
        return None
    return parsed


def get_owned_record_or_404(
    db: Session,
    model_cls: type[ModelT],
    record_id: str,
    user_id: int,
    label: str = "Record",
) -> ModelT:
    """Fetch a record by numeric ID or string documentId, enforcing user ownership."""
    cleaned_id = record_id.strip()
    if cleaned_id.isascii() and cleaned_id.isdigit():
        numeric_id = parse_positive_pg_int32(cleaned_id)
        if numeric_id is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"{label} not found",
            )
        stmt = select(model_cls).where(
            model_cls.id == numeric_id,
            model_cls.user_id == user_id,
        )
    else:
        stmt = select(model_cls).where(
            model_cls.document_id == cleaned_id,
            model_cls.user_id == user_id,
        )

    record = db.scalar(stmt)
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"{label} not found",
        )
    return record


GEMINI_SERVICE_EXCEPTIONS = (
    GeminiConfigurationError,
    GeminiUnavailableError,
    GeminiRateLimitError,
    GeminiAnalysisError,
)


def gemini_error_to_http_exception(exc: Exception) -> HTTPException:
    """Translate Gemini service errors into consistent FastAPI HTTP responses."""
    if isinstance(exc, (GeminiConfigurationError, GeminiUnavailableError)):
        return HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        )
    if isinstance(exc, GeminiRateLimitError):
        return HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        )
    if isinstance(exc, GeminiAnalysisError):
        return HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        )
    raise exc
