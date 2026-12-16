"""Tests for Food Logs CRUD endpoints and user ownership isolation."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from tests.conftest import register_and_get_headers


def test_food_log_crud_flow(client: TestClient):
    headers, _ = register_and_get_headers(client)

    # Create
    create_res = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "Oatmeal Bowl", "calories": 320, "mealType": "Breakfast"},
    )
    assert create_res.status_code == 201
    created = create_res.json()
    assert created["name"] == "Oatmeal Bowl"
    assert created["calories"] == 320
    assert created["mealType"] == "breakfast"
    assert created["documentId"]
    assert created["createdAt"].endswith("Z")
    assert created["date"] == created["createdAt"].split("T")[0]

    # List
    list_res = client.get("/api/food-logs", headers=headers)
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Get by documentId and numeric id
    doc_id = created["documentId"]
    entry_id = created["id"]
    assert client.get(f"/api/food-logs/{doc_id}", headers=headers).status_code == 200
    assert client.get(f"/api/food-logs/{entry_id}", headers=headers).status_code == 200

    # Update
    update_res = client.put(
        f"/api/food-logs/{doc_id}",
        headers=headers,
        json={"name": "Protein Oatmeal", "calories": 410, "mealType": "snack"},
    )
    assert update_res.status_code == 200
    assert update_res.json()["name"] == "Protein Oatmeal"
    assert update_res.json()["calories"] == 410
    assert update_res.json()["mealType"] == "snack"

    # Delete
    delete_res = client.delete(f"/api/food-logs/{doc_id}", headers=headers)
    assert delete_res.status_code == 200
    assert delete_res.json()["deleted"] is True

    # Confirm gone
    assert client.get("/api/food-logs", headers=headers).json() == []
    assert client.get(f"/api/food-logs/{doc_id}", headers=headers).status_code == 404


def test_food_log_ownership_isolation(client: TestClient):
    headers_a, _ = register_and_get_headers(client, username="alice", email="alice@example.com")
    headers_b, _ = register_and_get_headers(client, username="bob", email="bob@example.com")

    created = client.post(
        "/api/food-logs",
        headers=headers_a,
        json={"name": "Chicken Rice", "calories": 550, "mealType": "lunch"},
    ).json()

    # User B cannot list, read, update, or delete User A's food log
    assert client.get("/api/food-logs", headers=headers_b).json() == []
    assert (
        client.get(f"/api/food-logs/{created['documentId']}", headers=headers_b).status_code
        == 404
    )
    assert (
        client.put(
            f"/api/food-logs/{created['documentId']}",
            headers=headers_b,
            json={"calories": 100},
        ).status_code
        == 404
    )
    assert (
        client.delete(f"/api/food-logs/{created['documentId']}", headers=headers_b).status_code
        == 404
    )


def test_food_log_validation(client: TestClient):
    headers, _ = register_and_get_headers(client)

    bad_meal = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "Cake", "calories": 300, "mealType": "dessert"},
    )
    assert bad_meal.status_code == 422

    zero_cal = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "Water", "calories": 0, "mealType": "snack"},
    )
    assert zero_cal.status_code == 422

    blank_name = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "   ", "calories": 100, "mealType": "snack"},
    )
    assert blank_name.status_code == 422


def test_food_log_postgresql_int32_boundaries_and_invalid_ids(client: TestClient, monkeypatch):
    headers, _ = register_and_get_headers(client)

    # Max PostgreSQL signed 32-bit int is valid to query and cleanly returns 404
    assert client.get("/api/food-logs/2147483647", headers=headers).status_code == 404

    # Out-of-range numeric IDs must fail with 404 BEFORE querying the database
    orig_scalar = Session.scalar
    scalar_calls = {"count": 0}

    def spy_scalar(self, statement, *args, **kwargs):
        if "food_logs" in str(statement):
            scalar_calls["count"] += 1
        return orig_scalar(self, statement, *args, **kwargs)

    monkeypatch.setattr(Session, "scalar", spy_scalar)

    for bad_id in ("0", "2147483648", "99999999999999999999"):
        assert client.get(f"/api/food-logs/{bad_id}", headers=headers).status_code == 404
        assert (
            client.put(f"/api/food-logs/{bad_id}", headers=headers, json={"calories": 120}).status_code
            == 404
        )
        assert client.delete(f"/api/food-logs/{bad_id}", headers=headers).status_code == 404

    assert scalar_calls["count"] == 0

    for non_pk_id in ("-5", "²"):
        assert client.get(f"/api/food-logs/{non_pk_id}", headers=headers).status_code == 404


def test_food_log_macros_crud_validation_and_backward_compatibility(client: TestClient):
    headers, _ = register_and_get_headers(client)

    # 1. Legacy food log without macro values works cleanly with None macros
    legacy_res = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "Simple Banana", "calories": 105, "mealType": "snack"},
    )
    assert legacy_res.status_code == 201
    legacy = legacy_res.json()
    assert legacy["protein"] is None
    assert legacy["carbs"] is None
    assert legacy["fat"] is None

    # 2. Food log with full decimal macros rounds cleanly to 1 decimal place
    macro_res = client.post(
        "/api/food-logs",
        headers=headers,
        json={
            "name": "Grilled Chicken Bowl",
            "calories": 540,
            "mealType": "lunch",
            "protein": 42.34,
            "carbs": 48.66,
            "fat": 16.5,
        },
    )
    assert macro_res.status_code == 201
    macro_entry = macro_res.json()
    assert macro_entry["protein"] == 42.3
    assert macro_entry["carbs"] == 48.7
    assert macro_entry["fat"] == 16.5

    # 3. Partial update modifies protein without clobbering untouched carbs/fat
    partial_put = client.put(
        f"/api/food-logs/{macro_entry['documentId']}",
        headers=headers,
        json={"protein": 45.0},
    )
    assert partial_put.status_code == 200
    assert partial_put.json()["protein"] == 45.0
    assert partial_put.json()["carbs"] == 48.7
    assert partial_put.json()["fat"] == 16.5

    # Explicit null clears an individual macro field
    clear_put = client.put(
        f"/api/food-logs/{macro_entry['documentId']}",
        headers=headers,
        json={"fat": None},
    )
    assert clear_put.status_code == 200
    assert clear_put.json()["fat"] is None

    # 4. Macro validation rejects negative and out-of-range inputs
    neg_protein = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "Bad", "calories": 200, "mealType": "lunch", "protein": -1},
    )
    assert neg_protein.status_code == 422

    huge_carbs = client.post(
        "/api/food-logs",
        headers=headers,
        json={"name": "Bad", "calories": 200, "mealType": "lunch", "carbs": 2500},
    )
    assert huge_carbs.status_code == 422
