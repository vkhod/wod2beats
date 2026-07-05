"""Auth stopgap tests: POST /api/login, the require_app_key gate, and the
fail-closed startup behaviour when APP_API_KEY is unset."""
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.config import settings


def test_login_success():
    with TestClient(app) as client:
        res = client.post("/api/login", json={"username": "gym", "password": settings.app_password})
    assert res.status_code == 200
    assert res.json() == {"api_key": settings.app_api_key}


def test_login_wrong_password():
    with TestClient(app) as client:
        res = client.post("/api/login", json={"username": "gym", "password": "wrong"})
    assert res.status_code == 401


def test_require_app_key_rejects_missing_header():
    with TestClient(app) as client:
        res = client.post("/api/generate", json={})
    assert res.status_code == 401


def test_require_app_key_rejects_wrong_key():
    with TestClient(app) as client:
        res = client.post("/api/generate", json={}, headers={"X-App-Key": "wrong"})
    assert res.status_code == 401


def test_require_app_key_accepts_valid_key():
    with TestClient(app) as client:
        res = client.post("/api/generate", json={}, headers={"X-App-Key": settings.app_api_key})
    # Auth passes; the endpoint itself then rejects the empty WOD payload.
    assert res.status_code == 400


def test_youtube_status_requires_app_key():
    with TestClient(app) as client:
        res = client.get("/api/youtube/status")
    assert res.status_code == 401


def test_youtube_connect_accepts_valid_key():
    with TestClient(app) as client:
        res = client.get("/api/youtube/connect", headers={"X-App-Key": settings.app_api_key})
    assert res.status_code == 200
    assert "auth_url" in res.json()


def test_healthz_and_login_stay_open():
    with TestClient(app) as client:
        assert client.get("/healthz").status_code == 200
        assert client.post("/api/login", json={"username": "x", "password": "wrong"}).status_code == 401


def test_fails_closed_when_api_key_unset(monkeypatch):
    monkeypatch.setattr(settings, "app_api_key", "")
    with pytest.raises(RuntimeError):
        with TestClient(app):
            pass
