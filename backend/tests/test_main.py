from fastapi.testclient import TestClient
from app.main import app
from app.core.config import settings

client = TestClient(app)

def test_global_health_check():
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["message"] == "Backend is running successfully"
    assert "request_id" in data
    assert response.headers.get("x-request-id") == data["request_id"]

def test_v1_health_check():
    response = client.get(f"{settings.API_V1_STR}/health")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["message"] == "V1 Backend is running successfully"
    assert "request_id" in data
    assert response.headers.get("x-request-id") == data["request_id"]

def test_invalid_endpoint():
    response = client.get("/non-existent-endpoint")
    assert response.status_code == 404

def test_cors_headers():
    response = client.options("/health", headers={
        "Origin": "http://localhost:5173",
        "Access-Control-Request-Method": "GET"
    })
    assert response.status_code == 200
    assert response.headers.get("access-control-allow-origin") == "http://localhost:5173"
