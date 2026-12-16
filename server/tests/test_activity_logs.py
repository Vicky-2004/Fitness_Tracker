"""Tests for Activity Logs CRUD endpoints and user ownership isolation."""

from fastapi.testclient import TestClient

from tests.conftest import register_and_get_headers


def test_activity_log_crud_flow(client: TestClient):
    headers, _ = register_and_get_headers(client)

    # Create
    create_res = client.post(
        "/api/activity-logs",
        headers=headers,
        json={"name": "Morning Run", "duration": 30, "calories": 330},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["name"] == "Morning Run"
    assert created["duration"] == 30
    assert created["calories"] == 330
    assert created["documentId"]
    assert created["createdAt"].endswith("Z")

    # List
    list_res = client.get("/api/activity-logs", headers=headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Update
    doc_id = created["documentId"]
    update_res = client.put(
        f"/api/activity-logs/{doc_id}",
        headers=headers,
        json={"duration": 45, "calories": 495},
    )
    assert update_res.status_code == 200
    assert update_res.json()["duration"] == 45
    assert update_res.json()["calories"] == 495

    # Delete
    delete_res = client.delete(f"/api/activity-logs/{doc_id}", headers=headers)
    assert delete_res.status_code == 200
    assert delete_res.json()["deleted"] is True

    assert client.get("/api/activity-logs", headers=headers).json() == []


def test_activity_log_ownership_isolation(client: TestClient):
    headers_a, _ = register_and_get_headers(client, username="alice", email="alice@example.com")
    headers_b, _ = register_and_get_headers(client, username="bob", email="bob@example.com")

    created = client.post(
        "/api/activity-logs",
        headers=headers_a,
        json={"name": "Cycling", "duration": 40, "calories": 320},
    ).json()

    assert client.get("/api/activity-logs", headers=headers_b).json() == []
    assert (
        client.delete(
            f"/api/activity-logs/{created['documentId']}", headers=headers_b
        ).status_code
        == 404
    )


def test_activity_log_validation(client: TestClient):
    headers, _ = register_and_get_headers(client)

    bad_duration = client.post(
        "/api/activity-logs",
        headers=headers,
        json={"name": "Walk", "duration": 0, "calories": 50},
    )
    assert bad_duration.status_code == 422

    blank_name = client.post(
        "/api/activity-logs",
        headers=headers,
        json={"name": " ", "duration": 20, "calories": 100},
    )
    assert blank_name.status_code == 422


def test_activity_log_postgresql_int32_boundaries_and_invalid_ids(client: TestClient):
    headers, _ = register_and_get_headers(client)

    assert client.get("/api/activity-logs/2147483647", headers=headers).status_code == 404

    for bad_id in ("0", "-1", "2147483648", "99999999999999999999", "²"):
        assert client.get(f"/api/activity-logs/{bad_id}", headers=headers).status_code == 404
        assert (
            client.put(
                f"/api/activity-logs/{bad_id}", headers=headers, json={"duration": 15}
            ).status_code
            == 404
        )
        assert client.delete(f"/api/activity-logs/{bad_id}", headers=headers).status_code == 404
