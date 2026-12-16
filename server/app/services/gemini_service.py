"""Gemini 2.5 Flash Food Snap and Fitness Coach AI service."""

import json
import logging
import math
import time
from typing import Optional

from google import genai
from google.genai import errors as genai_errors
from google.genai import types
from pydantic import BaseModel

from app.config import get_settings
from app.schemas import FoodAnalysisData, WeeklyInsightsData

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
    protein: Optional[float] = None
    carbs: Optional[float] = None
    fat: Optional[float] = None


class _GeminiWeeklyInsightsSchema(BaseModel):
    """Structured JSON schema for Weekly Fitness Analyst AI insights."""

    summary: str
    nutritionInsights: list[str]
    activityInsights: list[str]
    progressObservations: list[str]
    recommendations: list[str]


def _extract_json_payload(
    response,
    *,
    empty_message: str,
    invalid_json_message: str,
) -> dict:
    """Extract a JSON dict from Gemini structured parsed output or raw text."""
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
            raise GeminiAnalysisError(invalid_json_message) from exc

    if not parsed_payload:
        raise GeminiAnalysisError(empty_message)
    return parsed_payload


def _clean_insight_list(raw_items: object, max_items: int = 5) -> list[str]:
    """Normalize a list of insight strings returned by Gemini."""
    if not isinstance(raw_items, list):
        return []
    cleaned: list[str] = []
    for item in raw_items:
        text = str(item or "").strip()
        if text:
            cleaned.append(text)
        if len(cleaned) >= max_items:
            break
    return cleaned
    protein: Optional[float] = None
    carbs: Optional[float] = None
    fat: Optional[float] = None


def _parse_optional_macro(raw_value: object, field_name: str) -> Optional[float]:
    """Validate and round an estimated macro gram value, falling back to None if invalid."""
    if raw_value is None or isinstance(raw_value, bool):
        return None
    try:
        numeric = float(raw_value)
    except (TypeError, ValueError):
        logger.warning("Ignoring non-numeric AI macro estimate for %s: %r", field_name, raw_value)
        return None
    if not math.isfinite(numeric) or numeric < 0 or numeric > 2000:
        logger.warning("Ignoring out-of-range AI macro estimate for %s: %r", field_name, raw_value)
        return None
    return round(numeric, 1)


def _get_gemini_client(client: Optional[genai.Client] = None) -> tuple[genai.Client, str]:
    """Return a configured Gemini client and model name, or raise GeminiConfigurationError."""
    settings = get_settings()
    if client is None:
        api_key = (settings.gemini_api_key or "").strip()
        if not api_key:
            raise GeminiConfigurationError(
                "GEMINI_API_KEY is not configured. Add it to your environment variables."
            )
        client = genai.Client(api_key=api_key)
    return client, settings.gemini_model


def _call_gemini_with_retry(
    *,
    contents: object,
    config: types.GenerateContentConfig,
    action_label: str,
    failure_prefix: str,
    client: Optional[genai.Client] = None,
    retry_delay: float = 1.5,
):
    """Execute a Gemini generate_content call with bounded transient 429/503 retries."""
    active_client, model_name = _get_gemini_client(client)
    max_attempts = 2
    for attempt in range(1, max_attempts + 1):
        try:
            return active_client.models.generate_content(
                model=model_name,
                contents=contents,
                config=config,
            )
        except genai_errors.APIError as exc:
            status_code = getattr(exc, "code", None)
            if status_code in (429, 503) and attempt < max_attempts:
                logger.warning(
                    "Gemini %s transient error (code=%s), retrying (%s/%s)",
                    action_label,
                    status_code,
                    attempt,
                    max_attempts,
                )
                if retry_delay > 0:
                    time.sleep(retry_delay)
                continue
            logger.warning("Gemini API error during %s: code=%s", action_label, status_code)
            if status_code == 429:
                raise GeminiRateLimitError(
                    "Gemini AI rate limit reached. Please wait a moment and try again."
                ) from exc
            if status_code == 503:
                raise GeminiUnavailableError(
                    "Gemini AI service is temporarily experiencing high demand. Please try again in a moment."
                ) from exc
            raise GeminiAnalysisError(f"{failure_prefix} (HTTP {status_code})") from exc
        except Exception as exc:
            logger.exception("Gemini API call failed during %s", action_label)
            raise GeminiAnalysisError(f"{failure_prefix}: {exc}") from exc


def analyze_food_image(
    image_bytes: bytes,
    mime_type: str = "image/jpeg",
    client: Optional[genai.Client] = None,
    retry_delay: float = 1.5,
) -> FoodAnalysisData:
    """Analyze a food image using Gemini 2.5 Flash and return calories plus macronutrients."""
    prompt = (
        "Identify the main food or meal in this image and estimate its nutritional values: "
        "total calories (kcal), protein (grams), carbohydrates (grams), and fat (grams). "
        "Return a JSON object with 'name' (concise food name), 'calories' (positive number), "
        "'protein' (non-negative number in grams), 'carbs' (non-negative number in grams), "
        "and 'fat' (non-negative number in grams)."
    )

    response = _call_gemini_with_retry(
        contents=[
            types.Part.from_bytes(data=image_bytes, mime_type=mime_type),
            prompt,
        ],
        config=types.GenerateContentConfig(
            response_mime_type="application/json",
            response_schema=_GeminiFoodSchema,
        ),
        action_label="Food Snap analysis",
        failure_prefix="Failed to analyze food image with Gemini",
        client=client,
        retry_delay=retry_delay,
    )

    parsed_payload = _extract_json_payload(
        response,
        empty_message="Gemini returned an empty response for food image",
        invalid_json_message="Gemini returned invalid JSON for food image",
    )

    name = str(parsed_payload.get("name") or "").strip()
    raw_calories = parsed_payload.get("calories")
    if not name or raw_calories is None:
        raise GeminiAnalysisError("Could not extract food name and calories from image")

    try:
        calories_float = float(raw_calories)
    except (TypeError, ValueError) as exc:
        raise GeminiAnalysisError("Invalid calorie estimate returned by Gemini") from exc

    if not math.isfinite(calories_float):
        raise GeminiAnalysisError("Invalid calorie estimate returned by Gemini")

    calories_int = round(calories_float)
    if calories_int <= 0 or calories_int > 20000:
        raise GeminiAnalysisError("Estimated calories must be between 1 and 20000")

    return FoodAnalysisData(
        name=name,
        calories=calories_int,
        protein=_parse_optional_macro(parsed_payload.get("protein"), "protein"),
        carbs=_parse_optional_macro(parsed_payload.get("carbs"), "carbs"),
        fat=_parse_optional_macro(parsed_payload.get("fat"), "fat"),
    )


def generate_coach_reply(
    *,
    system_instruction: str,
    conversation_messages: list[dict[str, str]],
    client: Optional[genai.Client] = None,
    retry_delay: float = 1.5,
) -> str:
    """Generate a conversational fitness coach response from Gemini 2.5 Flash."""
    contents = [
        types.Content(
            role="model" if msg.get("role") == "assistant" else "user",
            parts=[types.Part.from_text(text=msg["content"])],
        )
        for msg in conversation_messages
        if msg.get("content")
    ]
    if not contents:
        raise GeminiAnalysisError("Cannot generate fitness coach reply for an empty conversation")

    response = _call_gemini_with_retry(
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.5,
            max_output_tokens=1024,
        ),
        action_label="Fitness Coach response",
        failure_prefix="Failed to generate fitness coach response with Gemini",
        client=client,
        retry_delay=retry_delay,
    )

    text = (getattr(response, "text", None) or "").strip()
    if not text:
        candidates = getattr(response, "candidates", None) or []
        collected: list[str] = []
        for candidate in candidates:
            content_obj = getattr(candidate, "content", None)
            for part in getattr(content_obj, "parts", None) or []:
                part_text = getattr(part, "text", None)
                if isinstance(part_text, str) and part_text.strip():
                    collected.append(part_text.strip())
        text = "\n".join(collected).strip()

    if not text:
        raise GeminiAnalysisError("Gemini returned an empty response for your coaching question")

    return text


def generate_weekly_insights(
    *,
    system_instruction: str,
    analysis_prompt: str,
    client: Optional[genai.Client] = None,
    retry_delay: float = 1.5,
) -> WeeklyInsightsData:
    """Generate structured weekly fitness and nutrition insights from Gemini 2.5 Flash."""
    response = _call_gemini_with_retry(
        contents=analysis_prompt,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            response_mime_type="application/json",
            response_schema=_GeminiWeeklyInsightsSchema,
            temperature=0.4,
            max_output_tokens=1200,
        ),
        action_label="Weekly Fitness Analyst",
        failure_prefix="Failed to generate weekly analysis with Gemini",
        client=client,
        retry_delay=retry_delay,
    )

    payload = _extract_json_payload(
        response,
        empty_message="Gemini returned an empty weekly analysis response",
        invalid_json_message="Gemini returned invalid JSON for weekly analysis",
    )

    summary = str(payload.get("summary") or "").strip()
    if not summary:
        raise GeminiAnalysisError("Gemini weekly analysis did not include a summary")

    return WeeklyInsightsData(
        summary=summary,
        nutritionInsights=_clean_insight_list(payload.get("nutritionInsights")),
        activityInsights=_clean_insight_list(payload.get("activityInsights")),
        progressObservations=_clean_insight_list(payload.get("progressObservations")),
        recommendations=_clean_insight_list(payload.get("recommendations")),
        aiGenerated=True,
    )
