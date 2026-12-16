"""Tests for Gemini 2.5 Flash Food Snap image analysis endpoint."""

from types import SimpleNamespace

from fastapi.testclient import TestClient
from google.genai import errors as genai_errors

from app.config import get_settings
from app.services import gemini_service
from tests.conftest import register_and_get_headers


def test_image_analysis_requires_auth(client: TestClient):
    response = client.post(
        "/api/image-analysis",
        files={"image": ("meal.jpg", b"fake-jpeg-bytes", "image/jpeg")},
    )
    assert response.status_code == 401


def test_image_analysis_rejects_invalid_and_empty_files(client: TestClient):
    headers, _ = register_and_get_headers(client)

    non_image = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("notes.txt", b"hello world", "text/plain")},
    )
    assert non_image.status_code == 400

    empty_file = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("empty.jpg", b"", "image/jpeg")},
    )
    assert empty_file.status_code == 400


def test_image_analysis_missing_gemini_key_returns_503(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)
    monkeypatch.setenv("GEMINI_API_KEY", "")
    get_settings.cache_clear()

    response = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("meal.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
    )
    assert response.status_code == 503
    assert "GEMINI_API_KEY" in response.json()["detail"]


def test_image_analysis_success_with_gemini_2_5_flash(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)
    captured_calls = {}

    class FakeModels:
        def generate_content(self, *, model, contents, config):
            captured_calls["model"] = model
            captured_calls["contents"] = contents
            captured_calls["config"] = config
            return SimpleNamespace(
                parsed=None,
                text='{"name": "Grilled Chicken Salad", "calories": 445.7, "protein": 36.44, "carbs": 18.2, "fat": 22.86}',
            )

    class FakeClient:
        def __init__(self, api_key: str):
            captured_calls["api_key"] = api_key
            self.models = FakeModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FakeClient)

    image_bytes = b"\xff\xd8\xff\xe0fake-jpeg-payload"
    response = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("salad.jpg", image_bytes, "image/jpeg")},
    )

    assert response.status_code == 200
    assert response.json() == {
        "success": True,
        "result": {
            "name": "Grilled Chicken Salad",
            "calories": 446,
            "protein": 36.4,
            "carbs": 18.2,
            "fat": 22.9,
        },
    }
    assert captured_calls["model"] == "gemini-2.5-flash"
    assert captured_calls["api_key"] == "pytest-gemini-key"


def test_image_analysis_upstream_failure_returns_502(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)

    class FailingModels:
        def generate_content(self, **_kwargs):
            raise RuntimeError("Upstream quota exhausted")

    class FailingClient:
        def __init__(self, api_key: str):
            self.models = FailingModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FailingClient)

    response = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("meal.png", b"\x89PNG\r\n\x1a\n", "image/png")},
    )
    assert response.status_code == 502
    assert "Failed to analyze food image" in response.json()["detail"]


def test_image_analysis_retries_transient_503_and_recovers(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)
    attempts = {"count": 0}

    class FlakyModels:
        def generate_content(self, **_kwargs):
            attempts["count"] += 1
            if attempts["count"] == 1:
                raise genai_errors.ServerError(503, {"error": {"message": "high demand"}})
            return SimpleNamespace(
                parsed=None,
                text='{"name": "Oatmeal with Blueberries", "calories": 350}',
            )

    class FlakyClient:
        def __init__(self, api_key: str):
            self.models = FlakyModels()

    monkeypatch.setattr(gemini_service.genai, "Client", FlakyClient)
    monkeypatch.setattr(gemini_service.time, "sleep", lambda _secs: None)

    response = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("meal.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
    )
    assert response.status_code == 200
    assert attempts["count"] == 2
    assert response.json()["result"] == {
        "name": "Oatmeal with Blueberries",
        "calories": 350,
        "protein": None,
        "carbs": None,
        "fat": None,
    }


def test_image_analysis_returns_friendly_503_when_overloaded(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)

    class BusyModels:
        def generate_content(self, **_kwargs):
            raise genai_errors.ServerError(503, {"error": {"message": "high demand"}})

    class BusyClient:
        def __init__(self, api_key: str):
            self.models = BusyModels()

    monkeypatch.setattr(gemini_service.genai, "Client", BusyClient)
    monkeypatch.setattr(gemini_service.time, "sleep", lambda _secs: None)

    response = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("meal.jpg", b"\xff\xd8\xff\xe0", "image/jpeg")},
    )
    assert response.status_code == 503
    assert "high demand" in response.json()["detail"]


def test_image_analysis_rejects_spoofed_magic_bytes_and_disallowed_mime(client: TestClient):
    headers, _ = register_and_get_headers(client)

    svg_disallowed = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("icon.svg", b"<svg></svg>", "image/svg+xml")},
    )
    assert svg_disallowed.status_code == 400
    assert "Unsupported image format" in svg_disallowed.json()["detail"]

    spoofed_jpeg = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("fake.jpg", b"<svg>not a jpeg</svg>", "image/jpeg")},
    )
    assert spoofed_jpeg.status_code == 400
    assert "valid supported image" in spoofed_jpeg.json()["detail"]

    mismatched_sig = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("png_as_jpg.jpg", b"\x89PNG\r\n\x1a\nfake", "image/jpeg")},
    )
    assert mismatched_sig.status_code == 400
    assert "signature does not match" in mismatched_sig.json()["detail"]


def test_image_analysis_accepts_webp_and_heic_and_rejects_over_5mb(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)

    class OkModels:
        def generate_content(self, **_kwargs):
            return SimpleNamespace(parsed=None, text='{"name": "Avocado Toast", "calories": 280}')

    class OkClient:
        def __init__(self, api_key: str):
            self.models = OkModels()

    monkeypatch.setattr(gemini_service.genai, "Client", OkClient)

    webp_res = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("toast.webp", b"RIFF\x00\x00\x00\x00WEBPdata", "image/webp")},
    )
    assert webp_res.status_code == 200
    assert webp_res.json()["result"]["name"] == "Avocado Toast"

    heic_res = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("toast.heic", b"\x00\x00\x00\x18ftypheicdata", "image/heic")},
    )
    assert heic_res.status_code == 200

    oversized_bytes = b"\xff\xd8\xff\xe0" + (b"0" * (5 * 1024 * 1024))
    oversized_res = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("huge.jpg", oversized_bytes, "image/jpeg")},
    )
    assert oversized_res.status_code == 413
    assert "5 MB" in oversized_res.json()["detail"]


def test_image_analysis_per_user_rate_limit(client: TestClient, monkeypatch):
    headers_a, _ = register_and_get_headers(client, username="usera", email="a@example.com")
    headers_b, _ = register_and_get_headers(client, username="userb", email="b@example.com")

    class OkModels:
        def generate_content(self, **_kwargs):
            return SimpleNamespace(parsed=None, text='{"name": "Banana", "calories": 105}')

    class OkClient:
        def __init__(self, api_key: str):
            self.models = OkModels()

    monkeypatch.setattr(gemini_service.genai, "Client", OkClient)

    for _ in range(5):
        res = client.post(
            "/api/image-analysis",
            headers=headers_a,
            files={"image": ("banana.jpg", b"\xff\xd8\xff\xe0data", "image/jpeg")},
        )
        assert res.status_code == 200

    limited = client.post(
        "/api/image-analysis",
        headers=headers_a,
        files={"image": ("banana.jpg", b"\xff\xd8\xff\xe0data", "image/jpeg")},
    )
    assert limited.status_code == 429
    assert "Retry-After" in limited.headers

    # User B has an independent rate-limit bucket
    user_b_res = client.post(
        "/api/image-analysis",
        headers=headers_b,
        files={"image": ("banana.jpg", b"\xff\xd8\xff\xe0data", "image/jpeg")},
    )
    assert user_b_res.status_code == 200


def test_image_analysis_handles_missing_and_invalid_ai_macro_estimates_gracefully(
    client: TestClient, monkeypatch
):
    headers, _ = register_and_get_headers(client)

    class PartialInvalidModels:
        def generate_content(self, **_kwargs):
            return SimpleNamespace(
                parsed=None,
                text='{"name": "Paneer Wrap", "calories": 420, "protein": "19.5", "carbs": -12, "fat": "not-a-number"}',
            )

    class PartialInvalidClient:
        def __init__(self, api_key: str):
            self.models = PartialInvalidModels()

    monkeypatch.setattr(gemini_service.genai, "Client", PartialInvalidClient)

    res = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("wrap.jpg", b"\xff\xd8\xff\xe0data", "image/jpeg")},
    )
    assert res.status_code == 200
    assert res.json() == {
        "success": True,
        "result": {
            "name": "Paneer Wrap",
            "calories": 420,
            "protein": 19.5,
            "carbs": None,
            "fat": None,
        },
    }

    # Unreasonable calorie estimate (>20000) is cleanly rejected with 502
    class BadCalorieModels:
        def generate_content(self, **_kwargs):
            return SimpleNamespace(
                parsed=None,
                text='{"name": "Mystery Feast", "calories": 99999, "protein": 10}',
            )

    class BadCalorieClient:
        def __init__(self, api_key: str):
            self.models = BadCalorieModels()

    monkeypatch.setattr(gemini_service.genai, "Client", BadCalorieClient)
    bad_cal_res = client.post(
        "/api/image-analysis",
        headers=headers,
        files={"image": ("bad.jpg", b"\xff\xd8\xff\xe0data", "image/jpeg")},
    )
    assert bad_cal_res.status_code == 502
