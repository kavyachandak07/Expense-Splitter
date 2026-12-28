from fastapi.testclient import TestClient

from app.main import app

client = TestClient(app)


def test_health_reports_database():
    response = client.get("/api/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "sqlite"}


def test_home_page_loads():
    response = client.get("/")
    assert response.status_code == 200
    assert "Expense Splitter" in response.text
