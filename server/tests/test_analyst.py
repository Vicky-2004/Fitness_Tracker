"""Tests for Weekly Fitness Analyst calculations, isolation, edge cases, and Gemini integration."""

from datetime import datetime, timedelta, timezone
import json
from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import engine
from app.models import ActivityLog, FoodLog
from app.services import gemini_service
from tests.conftest import register_and_get_headers


def _install_fake_weekly_gemini(monkeypatch, payload: dict | None = None):
    """Install a fake Gemini client recording analysis prompts and returning JSON insights."""
    recorded: list[dict] = []
    default_payload = payload or {
        "summary": "Balanced tracking on logged days with strong workout intensity and 4 unlogged days.",
        "nutritionInsights": [
            "Average intake on tracked days sits near your daily target.",
            "Protein intake can be bumped slightly to hit your daily goal.",
        ],
        "activityInsights": [
            "Completed 3 workouts totaling 105 minutes across 2 active days.",
        ],
        "progressObservations": [
            "Logs were recorded on 3 of 7 days, leaving 4 gap days without entries.",
        ],
        "recommendations": [
            "Log at least breakfast and dinner on missing days to close tracking gaps.",
            "Add a lean protein snack to reach your target consistently.",
        ],
    }

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            recorded.append(
                {
                    "model": model,
                    "system_instruction": getattr(config, "system_instruction", ""),
                    "contents": contents,
                }
            )
            return SimpleNamespace(parsed=None, text=json.dumps(default_payload))

    class FakeClient:
        def __init__(self, api_key: str):
            recorded.append({"api_key": api_key})
            self.models = FakeModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FakeClient)
    return recorded


def _seed_dated_logs(
    user_id: int,
    *,
    foods: list[tuple[int, str, str, int, float | None, float | None, float | None]] | None = None,
    activities: list[tuple[int, str, int, int]] | None = None,
) -> None:
    """Insert food and activity rows offset by whole days from current UTC day."""
    now = datetime.now(timezone.utc)
    today_noon = datetime(now.year, now.month, now.day, 12, 0, tzinfo=timezone.utc)

    with Session(engine) as db:
        for days_ago, name, meal_type, calories, protein, carbs, fat in foods or []:
            ts = today_noon - timedelta(days=days_ago)
            db.add(
                FoodLog(
                    user_id=user_id,
                    name=name,
                    meal_type=meal_type,
                    calories=calories,
                    protein=protein,
                    carbs=carbs,
                    fat=fat,
                    created_at=ts,
                    updated_at=ts,
                )
            )
        for days_ago, name, duration, calories in activities or []:
            ts = today_noon - timedelta(days=days_ago)
            db.add(
                ActivityLog(
                    user_id=user_id,
                    name=name,
                    duration=duration,
                    calories=calories,
                    created_at=ts,
                    updated_at=ts,
                )
            )
        db.commit()


def test_weekly_analyst_requires_auth_and_validates_query_params(client: TestClient):
    assert client.get("/api/analyst/weekly").status_code == 401

    headers, _ = register_and_get_headers(client)
    assert client.get("/api/analyst/weekly?days=0", headers=headers).status_code == 422
    assert client.get("/api/analyst/weekly?days=31", headers=headers).status_code == 422


def test_weekly_analyst_empty_data_and_incomplete_profile(client: TestClient, monkeypatch):
    headers, auth_payload = register_and_get_headers(
        client, username="freshuser", email="fresh@example.com"
    )
    gemini_calls = _install_fake_weekly_gemini(monkeypatch)

    res = client.get("/api/analyst/weekly", headers=headers)
    assert res.status_code == 200
    body = res.json()
    metrics = body["metrics"]
    insights = body["insights"]

    assert metrics["daysAnalyzed"] == 7
    assert len(metrics["dailyBreakdown"]) == 7
    assert metrics["hasCompleteProfile"] is False
    assert metrics["totalFoodEntries"] == 0
    assert metrics["totalActivityEntries"] == 0
    assert metrics["avgCaloriesConsumed"] == 0.0
    assert metrics["avgCaloriesBurned"] == 0.0
    assert metrics["avgProtein"] == 0.0
    assert metrics["consistencyScore"] == 0
    assert len(metrics["missingLogDays"]) == 7
    assert len(metrics["missingFoodDays"]) == 7
    assert len(metrics["missingActivityDays"]) == 7
    assert "fresh@example.com" not in json.dumps(body)
    assert auth_payload["user"]["email"] not in json.dumps(body)

    # Empty weeks return honest starter insights without consuming Gemini quota
    assert gemini_calls == []
    assert insights["aiGenerated"] is False
    assert "0 of 7 days tracked" in insights["summary"]
    assert any("Profile" in obs for obs in insights["progressObservations"])

    # Metrics-only mode returns insights=None
    metrics_only = client.get("/api/analyst/weekly?include_ai=false", headers=headers)
    assert metrics_only.status_code == 200
    assert metrics_only.json()["insights"] is None


def test_weekly_analyst_calculations_date_boundaries_and_legacy_macros(
    client: TestClient, monkeypatch
):
    headers, auth_payload = register_and_get_headers(
        client, username="vikas", email="vikas@example.com"
    )
    user_id = auth_payload["user"]["id"]

    # Configure lose-weight profile (targets: 1800 kcal, 500 burn, P=135g, C=180g, F=60g)
    assert (
        client.put(
            "/api/users/me",
            headers=headers,
            json={
                "age": 27,
                "weight": 75.0,
                "height": 176.0,
                "goal": "lose",
                "dailyCalorieIntake": 1800,
                "dailyCalorieBurn": 500,
            },
        ).status_code
        == 200
    )

    _seed_dated_logs(
        user_id,
        foods=[
            # Inside 7-day window (0, 2, and exact boundary 6 days ago):
            (0, "Chicken Salad", "lunch", 600, 45.0, 30.0, 22.0),
            (2, "Legacy Meal No Macros", "dinner", 900, None, None, None),
            (6, "Oatmeal Boundary", "breakfast", 450, 15.0, 60.0, 10.0),
            # Strictly outside 7-day window (7 days ago & 12 days ago) -> MUST be excluded:
            (7, "Old Day Excluded Meal", "lunch", 2500, 90.0, 200.0, 80.0),
            (12, "Older Excluded Meal", "dinner", 1200, 40.0, 100.0, 30.0),
        ],
        activities=[
            (0, "Evening Walk", 30, 180),
            (1, "Morning Run", 40, 420),
            (1, "Core Mobility", 20, 90),
            # Strictly outside 7-day window -> MUST be excluded:
            (8, "Old Excluded Hike", 120, 900),
        ],
    )

    recorded = _install_fake_weekly_gemini(monkeypatch)
    res = client.get("/api/analyst/weekly", headers=headers)
    assert res.status_code == 200
    data = res.json()
    m = data["metrics"]

    assert m["hasCompleteProfile"] is True
    assert m["dailyCalorieIntakeTarget"] == 1800
    assert m["dailyCalorieBurnTarget"] == 500
    assert m["dailyProteinTarget"] == 135
    assert m["dailyCarbsTarget"] == 180
    assert m["dailyFatTarget"] == 60

    # Food: 3 in-window entries across 3 days (600 + 900 + 450 = 1950 kcal; avg = 650.0)
    assert m["totalFoodEntries"] == 3
    assert m["totalCaloriesConsumed"] == 1950
    assert m["daysTrackedFood"] == 3
    assert m["avgCaloriesConsumed"] == 650.0
    assert m["calorieTargetPct"] == 36

    # Macros: Day 0 (45/30/22) + Day 6 (15/60/10) across 2 macro days; Day 2 is legacy (None)
    assert m["daysWithMacroData"] == 2
    assert m["legacyEntriesWithoutMacros"] == 1
    assert m["avgProtein"] == 30.0
    assert m["avgCarbs"] == 45.0
    assert m["avgFat"] == 16.0
    assert m["proteinTargetPct"] == 22
    assert m["carbsTargetPct"] == 25
    assert m["fatTargetPct"] == 27

    # Activity: 3 sessions across 2 active days (0 and 1), 90 min total, 690 kcal burned
    assert m["totalActivityEntries"] == 3
    assert m["daysTrackedActivity"] == 2
    assert m["totalActivityMinutes"] == 90
    assert m["totalCaloriesBurned"] == 690
    assert m["avgCaloriesBurned"] == round(690 / 7, 1)
    assert m["avgActiveDayCaloriesBurned"] == 345.0
    assert m["burnTargetPct"] == round((round(690 / 7, 1) / 500) * 100)

    # Active/logged days are days 0, 1, 2, 6 -> 4 of 7 days (57%) -> 3 gap days (3, 4, 5)
    assert m["daysWithAnyLog"] == 4
    assert m["consistencyScore"] == 57
    assert len(m["missingLogDays"]) == 3
    assert len(m["missingFoodDays"]) == 4
    assert len(m["missingActivityDays"]) == 5

    # Verify prompt sent to Gemini reflects missing days, legacy macros, and excludes old data
    gen_call = [c for c in recorded if "contents" in c][0]
    prompt_text = gen_call["contents"]
    assert "Legacy Food Entries Without Macros: 1" in prompt_text
    assert "650 kcal" in prompt_text
    assert "Old Day Excluded Meal" not in prompt_text
    assert "2500" not in prompt_text
    assert "vikas@example.com" not in prompt_text
    assert data["insights"]["aiGenerated"] is True


def test_weekly_analyst_user_isolation(client: TestClient, monkeypatch):
    headers_a, user_a = register_and_get_headers(
        client, username="alice", email="alice@example.com"
    )
    headers_b, user_b = register_and_get_headers(
        client, username="bob", email="bob@example.com"
    )

    _seed_dated_logs(
        user_a["user"]["id"],
        foods=[(0, "Alice Lobster Dinner", "dinner", 950, 60.0, 20.0, 50.0)],
        activities=[(0, "Alice Swim", 60, 550)],
    )
    _seed_dated_logs(
        user_b["user"]["id"],
        foods=[(0, "Bob Rice Bowl", "lunch", 500, 18.0, 80.0, 10.0)],
    )

    recorded = _install_fake_weekly_gemini(monkeypatch)
    bob_res = client.get("/api/analyst/weekly", headers=headers_b)
    assert bob_res.status_code == 200
    bob_metrics = bob_res.json()["metrics"]

    assert bob_metrics["totalFoodEntries"] == 1
    assert bob_metrics["totalCaloriesConsumed"] == 500
    assert bob_metrics["totalActivityEntries"] == 0
    assert bob_metrics["totalCaloriesBurned"] == 0

    bob_prompt = [c for c in recorded if "contents" in c][0]["contents"]
    assert "alice" not in bob_prompt.lower()
    assert "950" not in bob_prompt
    assert "550" not in bob_prompt

    # Ensure Alice's metrics remain isolated as well
    alice_res = client.get("/api/analyst/weekly?include_ai=false", headers=headers_a)
    assert alice_res.status_code == 200
    assert alice_res.json()["metrics"]["totalCaloriesConsumed"] == 950
    assert alice_res.json()["metrics"]["totalCaloriesBurned"] == 550


def test_weekly_analyst_gemini_failures_retries_and_rate_limit(
    client: TestClient, monkeypatch
):
    headers_a, user_a = register_and_get_headers(
        client, username="usera", email="a@example.com"
    )
    headers_b, user_b = register_and_get_headers(
        client, username="userb", email="b@example.com"
    )
    _seed_dated_logs(user_a["user"]["id"], foods=[(0, "Eggs", "breakfast", 300, 20.0, 2.0, 22.0)])
    _seed_dated_logs(user_b["user"]["id"], foods=[(0, "Toast", "breakfast", 250, 8.0, 40.0, 6.0)])

    # 1. Missing API key -> 503 for AI analysis, while include_ai=false still succeeds
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    assert client.get("/api/analyst/weekly", headers=headers_a).status_code == 503
    assert client.get("/api/analyst/weekly?include_ai=false", headers=headers_a).status_code == 200

    monkeypatch.setenv("GEMINI_API_KEY", "pytest-gemini-key")
    get_settings.cache_clear()

    # 2. Transient 503 retries once and recovers
    attempts = {"count": 0}

    class FlakyModels:
        def generate_content(self, **_kwargs):
            attempts["count"] += 1
            if attempts["count"] == 1:
                raise genai_errors.ServerError(503, {"error": {"message": "high demand"}})
            return SimpleNamespace(
                parsed=None,
                text=json.dumps(
                    {
                        "summary": "Recovered weekly summary.",
                        "nutritionInsights": ["300 kcal logged today."],
                        "activityInsights": ["No activities logged yet."],
                        "progressObservations": ["1 of 7 days logged."],
                        "recommendations": ["Keep logging consistently."],
                    }
                ),
            )

    class FlakyClient:
        def __init__(self, api_key: str):
            self.models = FlakyModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FlakyClient)
    monkeypatch.setattr(gemini_service.time, "sleep", lambda _s: None)

    ok_res = client.get("/api/analyst/weekly", headers=headers_a)
    assert ok_res.status_code == 200
    assert attempts["count"] == 2
    assert ok_res.json()["insights"]["summary"] == "Recovered weekly summary."

    # 3. Persistent 429 -> HTTP 429; malformed JSON -> HTTP 502
    class RateLimitedModels:
        def generate_content(self, **_kwargs):
            raise genai_errors.ClientError(429, {"error": {"message": "quota exceeded"}})

    class RateLimitedClient:
        def __init__(self, api_key: str):
            self.models = RateLimitedModels()

    monkeypatch.setattr(gemini_service.genai, "Client", RateLimitedClient)
    assert client.get("/api/analyst/weekly", headers=headers_a).status_code == 429

    class BadJsonModels:
        def generate_content(self, **_kwargs):
            return SimpleNamespace(parsed=None, text="{not-json")

    class BadJsonClient:
        def __init__(self, api_key: str):
            self.models = BadJsonModels()

    monkeypatch.setattr(gemini_service.genai, "Client", BadJsonClient)
    assert client.get("/api/analyst/weekly", headers=headers_a).status_code == 502

    # 4. Per-user rate limiting applies cleanly when include_ai=True
    monkeypatch.setenv("ANALYST_RATE_LIMIT_REQUESTS", "2")
    get_settings.cache_clear()
    from app.routers.analyst import reset_analyst_rate_limiter

    reset_analyst_rate_limiter()
    _install_fake_weekly_gemini(monkeypatch)

    assert client.get("/api/analyst/weekly", headers=headers_a).status_code == 200
    assert client.get("/api/analyst/weekly", headers=headers_a).status_code == 200
    limited = client.get("/api/analyst/weekly", headers=headers_a)
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers

    # Metrics-only fallback and independent user B still succeed
    assert client.get("/api/analyst/weekly?include_ai=false", headers=headers_a).status_code == 200
    assert client.get("/api/analyst/weekly", headers=headers_b).status_code == 200
