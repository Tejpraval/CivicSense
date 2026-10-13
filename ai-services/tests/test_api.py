import sys
from pathlib import Path
import pytest
from unittest.mock import MagicMock, patch

# Ensure ai-services root is in Python sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from evaluation.clients.ollama_client import GenerationResult

client = TestClient(app)


def test_health_endpoint():
    """Verifies GET /health endpoint returns operational status without leaking internal infrastructure URLs."""
    response = client.get("/health")
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["status"] == "operational"
    assert "configuredModel" in data
    assert "configuredVisionModel" in data
    assert "ollamaBaseUrl" not in data


@patch("api.clients.ollama_client.ProductionOllamaClient.check_health", return_value=True)
def test_readiness_endpoint_healthy(mock_check):
    """Verifies GET /health/ready returns 200 OK when Ollama is healthy without triggering inference."""
    for path in ["/health/ready", "/ready"]:
        response = client.get(path)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["ready"] is True
        assert data["ollamaConnected"] is True
        assert "ollamaBaseUrl" not in data


@patch("api.clients.ollama_client.ProductionOllamaClient.check_health", return_value=False)
def test_readiness_endpoint_unhealthy(mock_check):
    """Verifies GET /health/ready returns 503 Service Unavailable when Ollama is offline."""
    for path in ["/health/ready", "/ready"]:
        response = client.get(path)
        assert response.status_code == 503
        data = response.json()
        assert data["success"] is False
        assert data["ready"] is False
        assert data["ollamaConnected"] is False
        assert data["status"] == "degraded"
        assert "ollamaBaseUrl" not in data


@patch("api.clients.ollama_client.ProductionOllamaClient.check_health", side_effect=RuntimeError("Connection reset by peer"))
def test_readiness_endpoint_exception_resilience(mock_check):
    """Verifies GET /health/ready returns 503 without crashing or returning 500 when check_health raises an exception."""
    for path in ["/health/ready", "/ready"]:
        response = client.get(path)
        assert response.status_code == 503
        data = response.json()
        assert data["success"] is False
        assert data["ready"] is False
        assert data["ollamaConnected"] is False
        assert data["status"] == "degraded"



@patch("api.services.classifier.OllamaClient.generate")
def test_classify_success(mock_generate):
    """Verifies successful report classification."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llama3.2:3b",
        raw_text='{"category": "roads", "reasoning": "Large pothole causing traffic obstruction."}'
    )

    payload = {
        "title": "Large Pothole on Main Street",
        "description": "Deep hole near bus stop causing vehicle damage.",
        "location": {"latitude": 12.9716, "longitude": 77.5946}
    }

    response = client.post("/api/v1/classify", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["analysis"]["category"] == "roads"
    assert data["analysis"]["model"] == "llama3.2:3b"
    assert data["analysis"]["confidence"] == 0.95
    assert "pothole" in data["analysis"]["normalizedDescription"].lower()


@patch("api.services.classifier.OllamaClient.generate")
def test_classify_unallowed_category(mock_generate):
    """Verifies rejection of unallowed/hallucinated category."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llama3.2:3b",
        raw_text='{"category": "alien_invasion", "reasoning": "Unexplained phenomenon."}'
    )

    payload = {
        "title": "Strange Lights",
        "description": "Unidentified activity in sky."
    }

    response = client.post("/api/v1/classify", json=payload)
    assert response.status_code == 422
    data = response.json()
    assert data["detail"].startswith("AI Output Validation Error")


@patch("api.services.classifier.OllamaClient.generate")
def test_classify_malformed_json(mock_generate):
    """Verifies rejection of malformed JSON from model."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llama3.2:3b",
        raw_text="This is not JSON text at all!"
    )

    payload = {
        "title": "Broken Water Pipe",
        "description": "Water leaking everywhere."
    }

    response = client.post("/api/v1/classify", json=payload)
    assert response.status_code == 422
    data = response.json()
    assert "Invalid AI output JSON" in data["detail"]


@patch("api.services.classifier.OllamaClient.generate")
def test_classify_ollama_offline(mock_generate):
    """Verifies 503 response when Ollama client fails or connection is refused."""
    mock_generate.return_value = GenerationResult(
        success=False,
        model="llama3.2:3b",
        error_message="Connection refused at http://localhost:11434"
    )

    payload = {
        "title": "Dark Street",
        "description": "Streetlights not working."
    }

    response = client.post("/api/v1/classify", json=payload)
    assert response.status_code == 503
    data = response.json()
    assert "AI Service Error" in data["detail"]
