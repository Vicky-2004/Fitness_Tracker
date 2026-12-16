"""Food Snap image analysis endpoint with MIME, magic-byte, size, and rate-limit guards."""

from collections import defaultdict, deque
import threading
import time

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.auth import get_current_user
from app.config import get_settings
from app.models import User
from app.schemas import ImageAnalysisResponse
from app.services.gemini_service import (
    GeminiAnalysisError,
    GeminiConfigurationError,
    GeminiRateLimitError,
    GeminiUnavailableError,
    analyze_food_image,
)

router = APIRouter(prefix="/api", tags=["Image Analysis"])

MAX_IMAGE_BYTES = 5 * 1024 * 1024  # 5 MB limit for Render Free tier (512 MB RAM) safety

_MIME_ALIASES = {"image/jpg": "image/jpeg"}
ALLOWED_IMAGE_MIME_TYPES = {
    "image/jpeg",
    "image/png",
    "image/webp",
    "image/heic",
    "image/heif",
}
_HEIF_FAMILY = {"image/heic", "image/heif"}
_HEIC_BRANDS = {b"heic", b"heix", b"hevc", b"hevx", b"heim", b"heis", b"hevm", b"hevs"}
_HEIF_BRANDS = {b"mif1", b"msf1"}


class SlidingWindowRateLimiter:
    """Thread-safe in-memory per-user sliding-window rate limiter."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._events: dict[int, deque[float]] = defaultdict(deque)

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
                    detail="Too many Food Snap requests. Please wait a minute and try again.",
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


food_snap_rate_limiter = SlidingWindowRateLimiter()


def reset_food_snap_rate_limiter() -> None:
    """Reset in-memory Food Snap rate-limit state."""
    food_snap_rate_limiter.reset()


def detect_image_mime_type(data: bytes) -> str | None:
    """Detect image MIME type from file header magic bytes."""
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    if len(data) >= 12 and data[4:8] == b"ftyp":
        brand = data[8:12]
        if brand in _HEIC_BRANDS:
            return "image/heic"
        if brand in _HEIF_BRANDS:
            return "image/heif"
    return None


@router.post("/image-analysis", response_model=ImageAnalysisResponse)
async def analyze_image_endpoint(
    image: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
) -> ImageAnalysisResponse:
    """Analyze an uploaded food photo with Gemini 2.5 Flash and return food name and calories."""
    settings = get_settings()
    food_snap_rate_limiter.check_and_consume(
        user_id=current_user.id,
        max_requests=settings.food_snap_rate_limit_requests,
        window_seconds=settings.food_snap_rate_limit_window_seconds,
    )

    raw_content_type = (image.content_type or "").split(";")[0].strip().lower()
    declared_mime = _MIME_ALIASES.get(raw_content_type, raw_content_type)
    if declared_mime not in ALLOWED_IMAGE_MIME_TYPES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Allowed types: JPEG, PNG, WebP, HEIC, HEIF.",
        )

    image_bytes = await image.read(MAX_IMAGE_BYTES + 1)
    if not image_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file is empty",
        )
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail="Image size must not exceed 5 MB",
        )

    detected_mime = detect_image_mime_type(image_bytes)
    if detected_mime is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is not a valid supported image",
        )

    mimes_match = detected_mime == declared_mime or (
        detected_mime in _HEIF_FAMILY and declared_mime in _HEIF_FAMILY
    )
    if not mimes_match:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image file signature does not match declared Content-Type",
        )

    try:
        result = analyze_food_image(image_bytes=image_bytes, mime_type=detected_mime)
    except (GeminiConfigurationError, GeminiUnavailableError) as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except GeminiRateLimitError as exc:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail=str(exc),
        ) from exc
    except GeminiAnalysisError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    return ImageAnalysisResponse(success=True, result=result)
