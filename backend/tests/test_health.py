from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app


def client(app_env: str) -> TestClient:
    return TestClient(create_app(Settings(app_env=app_env)))


def test_health_returns_ok() -> None:
    response = client("production").get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}


def test_api_docs_are_hidden_in_production() -> None:
    api = client("production")

    assert api.get("/api/v1/docs").status_code == 404
    assert api.get("/api/v1/openapi.json").status_code == 404


def test_api_docs_are_available_locally() -> None:
    assert client("local").get("/api/v1/openapi.json").status_code == 200
