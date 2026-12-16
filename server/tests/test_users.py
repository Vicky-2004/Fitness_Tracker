"""Tests for user profile retrieval, onboarding updates, and authorization."""

from fastapi.testclient import TestClient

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
