"""Tests for LangGraph Personal Fitness Coach workflow, endpoints, memory, and isolation."""

from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors

from app.config import get_settings
from app.services import gemini_service
from app.services.coach_service import (
    build_checkpoint_thread_id,
    coach_checkpointer,
    reset_coach_checkpointer,
)
from tests.conftest import register_and_get_headers


def _install_fake_gemini(monkeypatch, reply_text: str = "Keep up the steady deficit and prioritize 30g protein at dinner."):
    """Install a fake Gemini client recording system instructions and multi-turn contents."""
    recorded_calls: list[dict] = []

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            serialized_contents = [
                {
                    "role": item.role,
                    "text": "".join(part.text or "" for part in (item.parts or [])),
                }
                for item in contents
            ]
            recorded_calls.append(
                {
                    "model": model,
                    "system_instruction": getattr(config, "system_instruction", ""),
                    "contents": serialized_contents,
                }
            )
            return SimpleNamespace(text=reply_text, candidates=[])

    class FakeClient:
        def __init__(self, api_key: str):
            recorded_calls.append({"init_api_key": api_key})
            self.models = FakeModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FakeClient)
    return recorded_calls


def test_coach_endpoints_require_authentication(client: TestClient):
    assert client.get("/api/coach/threads").status_code == 401
    assert client.post("/api/coach/chat", json={"message": "Hello coach"}).status_code == 401
    assert client.get("/api/coach/threads/nonexistent").status_code == 401
    assert client.delete("/api/coach/threads/nonexistent").status_code == 401


def test_coach_input_validation_and_invalid_thread_ids(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)
    calls = _install_fake_gemini(monkeypatch)

    blank_msg = client.post("/api/coach/chat", headers=headers, json={"message": "   "})
    assert blank_msg.status_code == 422

    oversized_msg = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "a" * 2001},
    )
    assert oversized_msg.status_code == 422

    for bad_id in ("0", "-1", "2147483648", "99999999999999999999", "missing-uuid"):
        assert client.get(f"/api/coach/threads/{bad_id}", headers=headers).status_code == 404
        assert client.delete(f"/api/coach/threads/{bad_id}", headers=headers).status_code == 404
        assert (
            client.post(
                "/api/coach/chat",
                headers=headers,
                json={"message": "Help me plan dinner", "threadId": bad_id},
            ).status_code
            == 404
        )

    # Validation / 404 checks should fail before calling Gemini
    assert calls == []


def test_coach_uses_profile_goals_food_and_activity_logs(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client, username="vikas", email="vikas@example.com")
    recorded = _install_fake_gemini(
        monkeypatch,
        reply_text="With 1,450 kcal remaining, aim for grilled paneer/tofu and vegetables plus a 30-min brisk walk.",
    )

    assert (
        client.put(
            "/api/users/me",
            headers=headers,
            json={
                "age": 27,
                "weight": 76.0,
                "height": 176.0,
                "goal": "lose",
                "dailyCalorieIntake": 1900,
                "dailyCalorieBurn": 500,
            },
        ).status_code
        == 200
    )
    assert (
        client.post(
            "/api/food-logs",
            headers=headers,
            json={
                "name": "Oats and Banana",
                "calories": 450,
                "mealType": "breakfast",
                "protein": 14.5,
                "carbs": 68,
                "fat": 9.5,
            },
        ).status_code
        == 201
    )
    # Legacy entry without macros alongside macro-tracked entry
    assert (
        client.post(
            "/api/food-logs",
            headers=headers,
            json={"name": "Black Coffee", "calories": 15, "mealType": "snack"},
        ).status_code
        == 201
    )
    assert (
        client.post(
            "/api/activity-logs",
            headers=headers,
            json={"name": "Morning Cycling", "duration": 35, "calories": 280},
        ).status_code
        == 201
    )

    food_res = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "What protein meal should I eat for lunch today?"},
    )
    assert food_res.status_code == 200
    payload = food_res.json()
    assert payload["intent"] == "nutrition"
    assert payload["userMessage"]["role"] == "user"
    assert payload["assistantMessage"]["role"] == "assistant"
    assert payload["contextSummary"] == {
        "goal": "lose",
        "dailyCalorieIntake": 1900,
        "dailyCalorieBurn": 500,
        "dailyProteinTarget": 142,
        "dailyCarbsTarget": 190,
        "dailyFatTarget": 63,
        "todayCaloriesIn": 465,
        "todayCaloriesOut": 280,
        "todayProtein": 14.5,
        "todayCarbs": 68.0,
        "todayFat": 9.5,
        "todayActiveMinutes": 35,
        "foodLogsCount": 2,
        "activityLogsCount": 1,
        "hasCompleteProfile": True,
    }

    gen_call = [c for c in recorded if "system_instruction" in c][0]
    sys_prompt = gen_call["system_instruction"]
    assert "vikas" in sys_prompt
    assert "Lose Weight" in sys_prompt
    assert "1900 kcal" in sys_prompt
    assert "500 kcal" in sys_prompt
    assert "Protein 142g | Carbs 190g | Fat 63g" in sys_prompt
    assert "Protein 14.5g / 142g" in sys_prompt
    assert "Oats and Banana" in sys_prompt
    assert "P: 14.5g, C: 68g, F: 9.5g" in sys_prompt
    assert "Black Coffee (snack, 15 kcal | macros not recorded)" in sys_prompt
    assert "Morning Cycling" in sys_prompt
    assert "450 kcal" in sys_prompt
    assert "280 kcal burned" in sys_prompt

    # Second prompt triggers exercise intent branch in LangGraph
    workout_res = client.post(
        "/api/coach/chat",
        headers=headers,
        json={
            "message": "Suggest an evening strength workout to hit my burn target.",
            "threadId": payload["thread"]["documentId"],
        },
    )
    assert workout_res.status_code == 200
    assert workout_res.json()["intent"] == "exercise"


def test_coach_handles_empty_profile_and_empty_logs_gracefully(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client, username="newbie", email="newbie@example.com")
    recorded = _install_fake_gemini(
        monkeypatch,
        reply_text="Welcome! Start by completing your profile and logging your first meal.",
    )

    res = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "How do I get started with my fitness routine?"},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["contextSummary"]["hasCompleteProfile"] is False
    assert data["contextSummary"]["foodLogsCount"] == 0
    assert data["contextSummary"]["activityLogsCount"] == 0

    gen_call = [c for c in recorded if "system_instruction" in c][0]
    assert "None logged yet today." in gen_call["system_instruction"]


def test_coach_conversation_memory_persists_across_turns_and_restart(client: TestClient, monkeypatch):
    headers, auth_payload = register_and_get_headers(client)
    user_id = auth_payload["user"]["id"]
    recorded = _install_fake_gemini(
        monkeypatch, reply_text="Aim for 1,800 kcal today with 130g of protein."
    )

    turn1 = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "What should my calorie progress target be today?"},
    )
    assert turn1.status_code == 200
    thread_doc_id = turn1.json()["thread"]["documentId"]
    assert turn1.json()["intent"] == "progress"
    assert turn1.json()["thread"]["messageCount"] == 2

    # Verify LangGraph checkpointer stores user-namespaced checkpoint state
    ckpt_tuple = coach_checkpointer.get_tuple(
        {"configurable": {"thread_id": build_checkpoint_thread_id(user_id, thread_doc_id)}}
    )
    assert ckpt_tuple is not None

    # Turn 2 in same thread receives Turn 1 history
    _install_fake_gemini_reply = _install_fake_gemini(
        monkeypatch, reply_text="Based on that 1,800 kcal goal, a Greek yogurt bowl works well."
    )
    turn2 = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "Give me a snack idea for that.", "threadId": thread_doc_id},
    )
    assert turn2.status_code == 200
    assert turn2.json()["thread"]["messageCount"] == 4
    turn2_contents = [c for c in _install_fake_gemini_reply if "contents" in c][0]["contents"]
    assert [m["role"] for m in turn2_contents] == ["user", "model", "user"]
    assert "calorie progress target" in turn2_contents[0]["text"]
    assert "1,800 kcal today" in turn2_contents[1]["text"]

    # Simulate server cold start / Render sleep clearing in-memory checkpointer
    reset_coach_checkpointer()
    recorded_after_restart = _install_fake_gemini(
        monkeypatch, reply_text="Sure—add berries and chia seeds to that snack."
    )
    turn3 = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "Any toppings you recommend?", "threadId": thread_doc_id},
    )
    assert turn3.status_code == 200
    assert turn3.json()["thread"]["messageCount"] == 6
    turn3_contents = [c for c in recorded_after_restart if "contents" in c][0]["contents"]
    assert len(turn3_contents) == 5
    assert turn3_contents[2]["text"] == "Give me a snack idea for that."

    # Verify GET thread detail & list endpoints
    threads_list = client.get("/api/coach/threads", headers=headers)
    assert threads_list.status_code == 200
    assert len(threads_list.json()) == 1
    assert threads_list.json()[0]["messageCount"] == 6

    detail = client.get(f"/api/coach/threads/{thread_doc_id}", headers=headers)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 6
    assert [m["role"] for m in detail.json()["messages"]] == [
        "user",
        "assistant",
        "user",
        "assistant",
        "user",
        "assistant",
    ]
    assert recorded  # first call executed before overwrite


def test_coach_user_isolation_and_thread_deletion(client: TestClient, monkeypatch):
    headers_a, user_a = register_and_get_headers(client, username="alice", email="alice@example.com")
    headers_b, _ = register_and_get_headers(client, username="bob", email="bob@example.com")

    # Seed private logs for Alice
    client.post(
        "/api/food-logs",
        headers=headers_a,
        json={"name": "Alice Secret Salmon Bowl", "calories": 610, "mealType": "dinner"},
    )
    client.post(
        "/api/activity-logs",
        headers=headers_a,
        json={"name": "Alice Secret Tempo Run", "duration": 45, "calories": 520},
    )

    _install_fake_gemini(monkeypatch, reply_text="Nice work on your evening routine.")
    alice_chat = client.post(
        "/api/coach/chat",
        headers=headers_a,
        json={"message": "Review my dinner and workout today."},
    )
    assert alice_chat.status_code == 200
    alice_thread = alice_chat.json()["thread"]

    # Bob cannot list, fetch by id/documentId, continue, or delete Alice's thread
    assert client.get("/api/coach/threads", headers=headers_b).json() == []
    assert client.get(f"/api/coach/threads/{alice_thread['documentId']}", headers=headers_b).status_code == 404
    assert client.get(f"/api/coach/threads/{alice_thread['id']}", headers=headers_b).status_code == 404
    assert (
        client.post(
            "/api/coach/chat",
            headers=headers_b,
            json={"message": "Tell me what Alice ate", "threadId": alice_thread["documentId"]},
        ).status_code
        == 404
    )
    assert client.delete(f"/api/coach/threads/{alice_thread['documentId']}", headers=headers_b).status_code == 404

    # Bob's own coach prompt never sees Alice's data
    bob_calls = _install_fake_gemini(monkeypatch, reply_text="Log your first meal so we can tailor your plan.")
    bob_chat = client.post(
        "/api/coach/chat",
        headers=headers_b,
        json={"message": "What are my logged meals?"},
    )
    assert bob_chat.status_code == 200
    bob_prompt = [c for c in bob_calls if "system_instruction" in c][0]["system_instruction"]
    assert "Alice Secret Salmon Bowl" not in bob_prompt
    assert "Alice Secret Tempo Run" not in bob_prompt
    assert "alice" not in bob_prompt.lower()

    # Alice can delete her thread and checkpointer removes it
    del_res = client.delete(f"/api/coach/threads/{alice_thread['documentId']}", headers=headers_a)
    assert del_res.status_code == 200
    assert del_res.json()["deleted"] is True
    assert client.get(f"/api/coach/threads/{alice_thread['documentId']}", headers=headers_a).status_code == 404
    assert (
        coach_checkpointer.get_tuple(
            {
                "configurable": {
                    "thread_id": build_checkpoint_thread_id(
                        user_a["user"]["id"], alice_thread["documentId"]
                    )
                }
            }
        )
        is None
    )


def test_coach_handles_gemini_failures_without_corrupting_history(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)

    # 1. Missing API key returns 503 and creates no thread
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()
    no_key = client.post("/api/coach/chat", headers=headers, json={"message": "Hi coach"})
    assert no_key.status_code == 503
    assert "GEMINI_API_KEY" in no_key.json()["detail"]
    assert client.get("/api/coach/threads", headers=headers).json() == []

    # Restore test key
    monkeypatch.setenv("GEMINI_API_KEY", "pytest-gemini-key")
    get_settings.cache_clear()

    # 2. Transient 503 retries once and recovers
    attempts = {"count": 0}

    class FlakyModels:
        def generate_content(self, **_kwargs):
            attempts["count"] += 1
            if attempts["count"] == 1:
                raise genai_errors.ServerError(503, {"error": {"message": "high demand"}})
            return SimpleNamespace(text="Recovered! Try a 20-minute bodyweight circuit.", candidates=[])

    class FlakyClient:
        def __init__(self, api_key: str):
            self.models = FlakyModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FlakyClient)
    monkeypatch.setattr(gemini_service.time, "sleep", lambda _secs: None)

    recovered = client.post("/api/coach/chat", headers=headers, json={"message": "Give me a quick workout"})
    assert recovered.status_code == 200
    assert attempts["count"] == 2
    thread_doc_id = recovered.json()["thread"]["documentId"]

    # 3. Persistent 429 fails gracefully without adding partial half-turn messages
    class RateLimitedModels:
        def generate_content(self, **_kwargs):
            raise genai_errors.ClientError(429, {"error": {"message": "quota exceeded"}})

    class RateLimitedClient:
        def __init__(self, api_key: str):
            self.models = RateLimitedModels()

    monkeypatch.setattr(gemini_service.genai, "Client", RateLimitedClient)

    limited = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "Another workout?", "threadId": thread_doc_id},
    )
    assert limited.status_code == 429
    assert "rate limit" in limited.json()["detail"].lower()

    detail = client.get(f"/api/coach/threads/{thread_doc_id}", headers=headers)
    assert detail.status_code == 200
    assert len(detail.json()["messages"]) == 2

    # 4. Unexpected upstream failure returns 502 cleanly
    class BrokenModels:
        def generate_content(self, **_kwargs):
            raise RuntimeError("socket reset")

    class BrokenClient:
        def __init__(self, api_key: str):
            self.models = BrokenModels()

    monkeypatch.setattr(gemini_service.genai, "Client", BrokenClient)
    broken = client.post(
        "/api/coach/chat",
        headers=headers,
        json={"message": "Are you there?", "threadId": thread_doc_id},
    )
    assert broken.status_code == 502
    assert len(client.get(f"/api/coach/threads/{thread_doc_id}", headers=headers).json()["messages"]) == 2


def test_coach_per_user_rate_limit(client: TestClient, monkeypatch):
    monkeypatch.setenv("COACH_RATE_LIMIT_REQUESTS", "2")
    get_settings.cache_clear()

    headers_a, _ = register_and_get_headers(client, username="alice", email="alice@example.com")
    headers_b, _ = register_and_get_headers(client, username="bob", email="bob@example.com")
    _install_fake_gemini(monkeypatch, reply_text="Solid effort today.")

    for _ in range(2):
        ok = client.post("/api/coach/chat", headers=headers_a, json={"message": "Coach tip?"})
        assert ok.status_code == 200

    blocked = client.post("/api/coach/chat", headers=headers_a, json={"message": "One more tip"})
    assert blocked.status_code == 429
    assert "Retry-After" in blocked.headers

    # Independent user bucket is unaffected
    bob_ok = client.post("/api/coach/chat", headers=headers_b, json={"message": "My turn coach"})
    assert bob_ok.status_code == 200
