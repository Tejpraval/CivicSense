import sys
from pathlib import Path
import pytest
from unittest.mock import patch

AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from evaluation.clients.ollama_client import GenerationResult

client = TestClient(app)

SAMPLE_PAYLOAD = {
    "title": "Pothole on Main Road",
    "description": "Large pothole causing issues.",
    "location": {"latitude": 12.9716, "longitude": 77.5946}
}


def test_health_check_remains_public():
    """Verifies that health and readiness endpoints are accessible without authorization token."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "operational"

    # Readiness probe must also be publicly accessible for load balancers without requiring Bearer token
    with patch("api.clients.ollama_client.ProductionOllamaClient.check_health", return_value=True):
        ready_res = client.get("/health/ready")
        assert ready_res.status_code == 200
        assert ready_res.json()["ready"] is True



@patch("api.routers.classify.AI_SERVICE_TOKEN", "super-secret-test-token-2026")
@patch("api.routers.classify.IS_PRODUCTION", False)
@patch("api.services.classifier.OllamaClient.generate")
def test_authenticated_request_success(mock_generate):
    """Verifies request succeeds when valid Bearer token is provided."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llama3.2:3b",
        raw_text='{"category": "roads", "reasoning": "Road defect"}'
    )

    headers = {"Authorization": "Bearer super-secret-test-token-2026"}
    response = client.post("/api/v1/classify", json=SAMPLE_PAYLOAD, headers=headers)
    assert response.status_code == 200
    assert response.json()["success"] is True


@patch("api.routers.classify.AI_SERVICE_TOKEN", "super-secret-test-token-2026")
@patch("api.routers.classify.IS_PRODUCTION", False)
def test_missing_token_rejected():
    """Verifies request is rejected with 401 when token is configured but missing."""
    response = client.post("/api/v1/classify", json=SAMPLE_PAYLOAD)
    assert response.status_code == 401
    assert "token is required" in response.json()["detail"].lower()


@patch("api.routers.classify.AI_SERVICE_TOKEN", "super-secret-test-token-2026")
@patch("api.routers.classify.IS_PRODUCTION", False)
def test_invalid_token_rejected():
    """Verifies request is rejected with 403 when token is incorrect."""
    headers = {"Authorization": "Bearer invalid-token"}
    response = client.post("/api/v1/classify", json=SAMPLE_PAYLOAD, headers=headers)
    assert response.status_code == 403
    assert "invalid service authorization token" in response.json()["detail"].lower()


@patch("api.routers.classify.AI_SERVICE_TOKEN", "super-secret-test-token-2026")
@patch("api.routers.classify.IS_PRODUCTION", False)
def test_empty_token_rejected():
    """Verifies request is rejected with 401 when Bearer header is whitespace or empty."""
    headers = {"Authorization": "Bearer   "}
    response = client.post("/api/v1/classify", json=SAMPLE_PAYLOAD, headers=headers)
    assert response.status_code == 401


@patch("api.routers.classify.AI_SERVICE_TOKEN", "")
@patch("api.routers.classify.IS_PRODUCTION", True)
def test_production_mode_requires_configured_token():
    """Verifies 500 error when running in production mode without AI_SERVICE_TOKEN configured."""
    response = client.post("/api/v1/classify", json=SAMPLE_PAYLOAD)
    assert response.status_code == 500
    assert "AI_SERVICE_TOKEN is not configured" in response.json()["detail"]
