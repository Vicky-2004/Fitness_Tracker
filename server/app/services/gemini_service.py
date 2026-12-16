"""Gemini 2.5 Flash Food Snap service for extracting food name and calories from images."""

import json
import logging
import time
from typing import Optional

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel

from app.config import get_settings
from app.schemas import FoodAnalysisData

logger = logging.getLogger(__name__)


class GeminiConfigurationError(Exception):
    """Raised when GEMINI_API_KEY is missing or invalidly configured."""


class GeminiUnavailableError(Exception):
    """Raised when Gemini upstream service is temporarily overloaded (503)."""


class GeminiRateLimitError(Exception):
    """Raised when Gemini API quota/rate limit is temporarily exceeded (429)."""


class GeminiAnalysisError(Exception):
    """Raised when Gemini fails to analyze the uploaded food image."""


class _GeminiFoodSchema(BaseModel):
    """Structured JSON schema requested from Gemini 2.5 Flash."""

    name: str
    calories: float


def analyze_food_image(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    client: Optional[genai.Client] = None,
    retry_delay: float = 1.5,
) -> FoodAnalysisData:
    """Analyze a food image using Gemini 2.5 Flash and return name + estimated calories."""
    settings = get_settings()

    if client is None:
        api_key = (settings.gemini_api_key or "").strip()
        if not api_key:
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured. Add it to your environment variables."
            )
        client = genai.Client(api_key=api_key)

    prompt = (
        "Identify the main food or meal in this image and estimate its total calories. "
        "Return a JSON object with 'name' (concise food name) and 'calories' (positive number)."
    )

    response = None
    max_attempts = 2
    for attempt in range(1, max_attempts + 1):
        try:
            response = client.models.generate_content(
                model=settings.gemini_model,
                contents=[
                    types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
                    prompt,
                ],
                config=types.GenerateContentConfig(
                    response_mime_type="application/json",
                    response_schema=_GeminiFoodSchema,
                ),
            )
            break
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None)
            if status_code in (429, 503) and attempt < max_attempts:
                logger.warning(
                    "Gemini Food Snap transient error (code=%s), retrying (%s/%s)",
                    status_code,
                    attempt,
                    max_attempts,
                )
                if retry_delay > 0:
                    time.sleep(retry_delay)
                continue
            logger.warning("Gemini API error during Food Snap analysis: code=%s", status_code)
            if status_code == 429:
                raise GeminiRateLimitError(
                    "Gemini AI rate limit reached. Please wait a moment and try again."
                ) from exc
            if status_code == 503:
                raise GeminiUnavailableError(
                    "Gemini AI service is temporarily experiencing high demand. Please try again in a moment."
                ) from exc
            raise GeminiAnalysisError(f"Failed to analyze food image with Gemini (HTTP {status_code})") from exc
        except Exception as exc:
            logger.exception("Gemini API call failed during Food Snap analysis")
            raise GeminiAnalysisError(f"Failed to analyze food image with Gemini: {exc}") from exc

    parsed_payload: dict | None = None
    if getattr(response, "parsed", None) is not None:
        parsed = response.parsed
        if isinstance(parsed, BaseModel):
            parsed_payload = parsed.model_dump()
        elif isinstance(parsed, dict):
            parsed_payload = parsed
    elif getattr(response, "text", None):
        try:
            raw = json.loads(response.text)
            if isinstance(raw, dict):
                parsed_payload = raw
        except json.JSONDecodeError as exc:
            raise GeminiAnalysisError("Gemini returned invalid JSON for food image") from exc

    if not parsed_payload:
        raise GeminiAnalysisError("Gemini returned an empty response for food image")

    name = str(parsed_payload.get("name") or "").strip()
    raw_calories = parsed_payload.get("calories")
    if not name or raw_calories is None:
        raise GeminiAnalysisError("Could not extract food name and calories from image")

    try:
        calories_int = round(float(raw_calories))
    except (TypeError, ValueError) as exc:
        raise GeminiAnalysisError("Invalid calorie estimate returned by Gemini") from exc

    if calories_int <= 0:
        raise GeminiAnalysisError("Estimated calories must be greater than zero")

    return FoodAnalysisData(name=name, calories=calories_int)
