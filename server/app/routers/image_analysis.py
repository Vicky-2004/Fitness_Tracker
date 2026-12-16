"""Food Snap image analysis endpoint with MIME, magic-byte, size, and rate-limit guards."""

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.auth import get_current_user
from app.config import get_settings
from app.models import User
from app.schemas import ImageAnalysisResponse
from app.services.gemini_service import analyze_food_image
from app.utils import (
    GEMINI_SERVICE_EXCEPTIONS,
    SlidingWindowRateLimiter,
    gemini_error_to_http_exception,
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

food_snap_rate_limiter = SlidingWindowRateLimiter(
    limit_message="Too many Food Snap requests. Please wait a minute and try again."
)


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
    except GEMINI_SERVICE_EXCEPTIONS as exc:
        raise gemini_error_to_http_exception(exc) from exc

    return ImageAnalysisResponse(success=True, result=result)
