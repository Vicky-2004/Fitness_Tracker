"""Tests for health check, registration, login, and JWT authentication."""

import jwt
from fastapi.testclient import TestClient
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.config import get_settings


def test_health_check(client: TestClient):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


def test_register_success(client: TestClient):
    response = client.post(
        "/api/auth/register",
        json={
            "username": "alice",
            "email": "Alice@Example.com",
            "password": "password123",
        },
    )
    assert response.status_code == 201
    data = response.json()
    assert "jwt" in data and data["jwt"]
    assert data["access_token"] == data["jwt"]
    assert data["token_type"] == "bearer"
    assert data["user"]["username"] == "alice"
    assert data["user"]["email"] == "alice@example.com"
    assert data["user"]["documentId"]
    assert data["user"]["createdAt"].endswith("Z")
    assert "password" not in data["user"]
    assert "hashed_password" not in data["user"]


def test_register_duplicate_email_and_username(client: TestClient):
    first = client.post(
        "/api/auth/register",
        json={
            "username": "bob",
            "email": "bob@example.com",
            "password": "password123",
        },
    )
    assert first.status_code == 201

    dup_email = client.post(
        "/api/auth/register",
        json={
            "username": "bob2",
            "email": "BOB@example.com",
            "password": "password123",
        },
    )
    assert dup_email.status_code == 400
    assert "Email" in dup_email.json()["detail"]

    dup_username = client.post(
        "/api/auth/register",
        json={
            "username": "bob",
            "email": "other@example.com",
            "password": "password123",
        },
    )
    assert dup_username.status_code == 400
    assert "Username" in dup_username.json()["detail"]


def test_register_validation_rejects_oversized_or_short_password(client: TestClient):
    short_pw = client.post(
        "/api/auth/register",
        json={"username": "charlie", "email": "charlie@example.com", "password": "123"},
    )
    assert short_pw.status_code == 422

    long_pw = client.post(
        "/api/auth/register",
        json={"username": "charlie", "email": "charlie@example.com", "password": "a" * 80},
    )
    assert long_pw.status_code == 422


def test_login_with_email_and_identifier(client: TestClient):
    client.post(
        "/api/auth/register",
        json={"username": "dana", "email": "dana@example.com", "password": "secret123"},
    )

    by_email = client.post(
        "/api/auth/login",
        json={"email": "dana@example.com", "password": "secret123"},
    )
    assert by_email.status_code == 200
    assert by_email.json()["user"]["username"] == "dana"

    by_username = client.post(
        "/api/auth/login",
        json={"identifier": "dana", "password": "secret123"},
    )
    assert by_username.status_code == 200
    assert by_username.json()["jwt"]


def test_login_invalid_credentials(client: TestClient):
    client.post(
        "/api/auth/register",
        json={"username": "eli", "email": "eli@example.com", "password": "secret123"},
    )

    wrong_pw = client.post(
        "/api/auth/login",
        json={"email": "eli@example.com", "password": "wrongpassword"},
    )
    assert wrong_pw.status_code == 401

    unknown = client.post(
        "/api/auth/login",
        json={"email": "nobody@example.com", "password": "secret123"},
    )
    assert unknown.status_code == 401


def test_protected_endpoint_requires_valid_jwt(client: TestClient):
    no_auth = client.get("/api/users/me")
    assert no_auth.status_code == 401

    bad_auth = client.get(
        "/api/users/me",
        headers={"Authorization": "Bearer not-a-valid-jwt"},
    )
    assert bad_auth.status_code == 401

    settings = get_settings()
    out_of_range_jwt = jwt.encode(
        {"sub": "999999999999999"},
        settings.jwt_secret_key,
        algorithm=settings.jwt_algorithm,
    )
    out_of_range_res = client.get(
        "/api/users/me",
        headers={"Authorization": f"Bearer {out_of_range_jwt}"},
    )
    assert out_of_range_res.status_code == 401


def test_register_integrity_error_rolls_back_and_returns_400(client: TestClient, monkeypatch):
    rollback_calls = {"count": 0}
    orig_rollback = Session.rollback

    def spy_rollback(self):
        rollback_calls["count"] += 1
        return orig_rollback(self)

    def raise_integrity_error(self):
        raise IntegrityError(
            "INSERT INTO users ...",
            {},
            Exception("DETAIL: Key (email)=(race@example.com) already exists."),
        )

    monkeypatch.setattr(Session, "commit", raise_integrity_error)
    monkeypatch.setattr(Session, "rollback", spy_rollback)

    response = client.post(
        "/api/auth/register",
        json={"username": "raceuser", "email": "race@example.com", "password": "password123"},
    )
    assert response.status_code == 400
    detail = response.json()["detail"]
    assert "already registered" in detail or "already taken" in detail
    assert "INSERT INTO" not in detail
    assert "DETAIL:" not in detail
    assert rollback_calls["count"] >= 1
