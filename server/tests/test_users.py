"""Tests for user profile retrieval, onboarding updates, and authorization."""

from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.conftest import register_and_get_headers


def test_get_me_and_update_profile(client: TestClient):
    headers, auth_payload = register_and_get_headers(client)
    original_created_at = auth_payload["user"]["createdAt"]
    user_id = auth_payload["user"]["id"]

    me_res = client.get("/api/users/me", headers=headers)
    assert me_res.status_code == 200
    assert me_res.json()["email"] == "vikas@example.com"

    # Simulate Onboarding submission (including createdAt which should be ignored)
    update_res = client.put(
        "/api/users/me",
        headers=headers,
        json={
            "age": 26,
            "weight": 72.5,
            "height": 176,
            "goal": "lose",
            "dailyCalorieIntake": 1950,
            "dailyCalorieBurn": 550,
            "createdAt": "1999-01-01T00:00:00.000Z",
        },
    )
    assert update_res.status_code == 200
    updated = update_res.json()
    assert updated["age"] == 26
    assert updated["weight"] == 72.5
    assert updated["height"] == 176
    assert updated["goal"] == "lose"
    assert updated["dailyCalorieIntake"] == 1950
    assert updated["dailyCalorieBurn"] == 550
    assert updated["createdAt"] == original_created_at

    # Updating via /api/users/{id} for self also works and clears optional height=0 -> None
    by_id_res = client.put(
        f"/api/users/{user_id}",
        headers=headers,
        json={"height": 0, "goal": "maintain"},
    )
    assert by_id_res.status_code == 200
    assert by_id_res.json()["height"] is None
    assert by_id_res.json()["goal"] == "maintain"


def test_cannot_update_another_users_profile(client: TestClient):
    headers_a, user_a = register_and_get_headers(
        client, username="usera", email="a@example.com"
    )
    headers_b, user_b = register_and_get_headers(
        client, username="userb", email="b@example.com"
    )
    assert user_a["user"]["id"] != user_b["user"]["id"]

    forbidden = client.put(
        f"/api/users/{user_a['user']['id']}",
        headers=headers_b,
        json={"age": 40},
    )
    assert forbidden.status_code == 403

    me_a = client.get("/api/users/me", headers=headers_a)
    assert me_a.json()["age"] is None


def test_profile_validation_errors(client: TestClient):
    headers, _ = register_and_get_headers(client)

    bad_age = client.put("/api/users/me", headers=headers, json={"age": 5})
    assert bad_age.status_code == 422

    bad_goal = client.put("/api/users/me", headers=headers, json={"goal": "bulk"})
    assert bad_goal.status_code == 422

    bad_height = client.put("/api/users/me", headers=headers, json={"height": 50})
    assert bad_height.status_code == 422


def test_user_id_postgresql_int32_boundaries(client: TestClient):
    headers, _ = register_and_get_headers(client)

    # Valid PostgreSQL signed 32-bit boundary ID (other user's ID) -> 403
    max_int32 = client.put(
        "/api/users/2147483647",
        headers=headers,
        json={"age": 28},
    )
    assert max_int32.status_code == 403

    # Out-of-range numeric IDs rejected cleanly with 400 before DB checks
    for bad_id in (0, -1, 2147483648, 99999999999999999999):
        res = client.put(
            f"/api/users/{bad_id}",
            headers=headers,
            json={"age": 28},
        )
        assert res.status_code == 400
        assert res.json()["detail"] == "Invalid user ID"


def test_username_update_integrity_error_rolls_back(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client, username="firstuser", email="first@example.com")
    rollback_calls = {"count": 0}
    orig_rollback = Session.rollback

    def spy_rollback(self):
        rollback_calls["count"] += 1
        return orig_rollback(self)

    def raise_integrity_error(self):
        raise IntegrityError(
            "UPDATE users SET username = ...",
            {},
            Exception("DETAIL: Key (username)=(taken) already exists."),
        )

    monkeypatch.setattr(Session, "commit", raise_integrity_error)
    monkeypatch.setattr(Session, "rollback", spy_rollback)

    conflict_res = client.put(
        "/api/users/me",
        headers=headers,
        json={"username": "concurrent_name"},
    )
    assert conflict_res.status_code == 400
    assert conflict_res.json()["detail"] == "Username is already taken"
    assert rollback_calls["count"] >= 1

    # Restore normal commit and verify regular profile updates continue working
    monkeypatch.undo()
    ok_res = client.put(
        "/api/users/me",
        headers=headers,
        json={"age": 29, "weight": 71.0, "goal": "maintain"},
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["username"] == "firstuser"
    assert ok_res.json()["age"] == 29


def test_user_macro_targets_calculation_and_custom_overrides(client: TestClient):
    headers, auth_payload = register_and_get_headers(client)

    # Default 2000 kcal maintain targets (25% P / 45% C / 30% F)
    assert auth_payload["user"]["dailyProteinTarget"] == 125
    assert auth_payload["user"]["dailyCarbsTarget"] == 225
    assert auth_payload["user"]["dailyFatTarget"] == 67

    # Lose weight goal at 1800 kcal (30% P / 40% C / 30% F)
    lose_res = client.put(
        "/api/users/me",
        headers=headers,
        json={"goal": "lose", "dailyCalorieIntake": 1800},
    )
    assert lose_res.status_code == 200
    assert lose_res.json()["dailyProteinTarget"] == 135
    assert lose_res.json()["dailyCarbsTarget"] == 180
    assert lose_res.json()["dailyFatTarget"] == 60

    # Gain muscle goal at 2600 kcal (25% P / 50% C / 25% F)
    gain_res = client.put(
        "/api/users/me",
        headers=headers,
        json={"goal": "gain", "dailyCalorieIntake": 2600},
    )
    assert gain_res.status_code == 200
    assert gain_res.json()["dailyProteinTarget"] == 162
    assert gain_res.json()["dailyCarbsTarget"] == 325
    assert gain_res.json()["dailyFatTarget"] == 72

    # Custom overrides persist cleanly
    custom_res = client.put(
        "/api/users/me",
        headers=headers,
        json={
            "dailyProteinTarget": 180,
            "dailyCarbsTarget": 300,
            "dailyFatTarget": 70,
        },
    )
    assert custom_res.status_code == 200
    assert custom_res.json()["dailyProteinTarget"] == 180
    assert custom_res.json()["dailyCarbsTarget"] == 300
    assert custom_res.json()["dailyFatTarget"] == 70
