import psycopg
import pytest

import app as app_module


@pytest.fixture
def client():
    app_module.app.config.update(TESTING=True)
    with app_module.app.test_client() as client:
        yield client


def test_index_exposes_version_not_secrets(client):
    response = client.get("/")
    assert response.status_code == 200
    assert response.get_json()["service"] == "notes-api"
    assert "DATABASE_URL" not in response.get_data(as_text=True)


def test_liveness_does_not_require_database(client, monkeypatch):
    monkeypatch.setenv("DB_REQUIRED", "true")
    assert client.get("/health/live").status_code == 200


def test_readiness_can_skip_database_for_unit_tests(client, monkeypatch):
    monkeypatch.setenv("DB_REQUIRED", "false")
    assert client.get("/health/ready").get_json()["database"] == "not-required"


def test_readiness_reports_database_failure(client, monkeypatch):
    monkeypatch.setenv("DB_REQUIRED", "true")
    def unavailable():
        raise psycopg.OperationalError("training")
    monkeypatch.setattr(app_module, "db_connect", unavailable)
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.get_json()["status"] == "not-ready"


def test_create_note_rejects_non_json(client):
    assert client.post("/notes", data="text").status_code == 415


@pytest.mark.parametrize("payload", [{}, {"text": 7}, {"text": ""}, {"text": " "}, {"text": "x" * 501}])
def test_create_note_rejects_invalid_input_without_database(client, payload):
    assert client.post("/notes", json=payload).status_code == 400


def test_controlled_failure_is_disabled_by_default(client, monkeypatch):
    monkeypatch.delenv("ENABLE_FAULTS", raising=False)
    assert client.post("/simulate/error").status_code == 404


def test_controlled_failure_can_be_enabled_for_game_day(client, monkeypatch):
    monkeypatch.setenv("ENABLE_FAULTS", "true")
    assert client.post("/simulate/error").status_code == 500


def test_metrics_use_route_templates(client):
    response = client.get("/metrics")
    assert response.status_code == 200
    assert b"notes_http_requests_total" in response.data
