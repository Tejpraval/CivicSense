"""
Integration Tests for CivicSense AI Provider Selection & Gemini Endpoints

Validates:
1. Provider resolution logic ('gemini', 'ollama', 'auto')
2. Factory client instantiation (Gemini vs Ollama)
3. Readiness probe behavior with Gemini configured (healthy & unhealthy)
4. End-to-end report classification with Gemini provider
5. End-to-end vision perception with Gemini provider
6. Verification that rate limit / quota exhaustion (HTTP 429) fails cleanly
   and does NOT silently fall back to Ollama
"""

import sys
import os
from pathlib import Path
import pytest
from unittest.mock import patch, MagicMock

# Ensure ai-services root is in Python sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from api.clients.factory import resolve_active_provider, get_inference_client
from api.clients.gemini_client import ProductionGeminiClient
from api.clients.ollama_client import ProductionOllamaClient, GenerationResult

client = TestClient(app)

VALID_PNG_BASE64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)


def test_provider_resolution():
    """Verifies environment-based provider resolution."""
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "any-key"}):
        assert resolve_active_provider() == "gemini"

    with patch.dict(os.environ, {"AI_PROVIDER": "ollama", "GEMINI_API_KEY": "any-key"}):
        assert resolve_active_provider() == "ollama"

    # Auto mode: select gemini if key present
    with patch.dict(os.environ, {"AI_PROVIDER": "auto", "GEMINI_API_KEY": "my-secret-key"}):
        assert resolve_active_provider() == "gemini"

    # Auto mode: select ollama if key absent
    with patch.dict(os.environ, {"AI_PROVIDER": "auto", "GEMINI_API_KEY": ""}):
        assert resolve_active_provider() == "ollama"


def test_factory_get_inference_client():
    """Verifies factory returns proper client class based on configuration."""
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "key-123"}):
        text_client = get_inference_client(client_type="text")
        assert isinstance(text_client, ProductionGeminiClient)
        assert text_client.model == "gemini-3.1-flash-lite"

    with patch.dict(os.environ, {"AI_PROVIDER": "ollama"}):
        ollama_client = get_inference_client(client_type="text")
        assert isinstance(ollama_client, ProductionOllamaClient)


def test_gemini_readiness_endpoint_healthy():
    """Verifies GET /health/ready returns 200 with provider='gemini' when Gemini is healthy."""
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.check_health", return_value=True):

        response = client.get("/health/ready")
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["ready"] is True
        assert data["provider"] == "gemini"
        assert data["geminiConnected"] is True
        assert data["ollamaConnected"] is False
        assert "gemini-3.1-flash-lite" in data["configuredModel"]


def test_gemini_readiness_endpoint_unhealthy():
    """Verifies GET /health/ready returns 503 with provider='gemini' when Gemini ping fails."""
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.check_health", return_value=False):

        response = client.get("/health/ready")
        assert response.status_code == 503
        data = response.json()
        assert data["success"] is False
        assert data["ready"] is False
        assert data["provider"] == "gemini"
        assert data["geminiConnected"] is False
        assert data["ollamaConnected"] is False
        assert "Gemini inference backend unreachable" in data["detail"]


def test_classify_with_gemini_provider():
    """Verifies end-to-end report classification through /api/v1/classify using Gemini."""
    mock_result = GenerationResult(
        success=True,
        model="gemini-3.1-flash-lite",
        raw_text='{"category": "garbage", "confidence": 0.94, "reasoning": "Accumulated garbage and waste on curb"}'
    )

    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.generate", return_value=mock_result):

        # Re-initialize or pass payload to classifier
        payload = {
            "title": "Overflowing Dustbin",
            "description": "Garbage has not been collected for three days."
        }
        response = client.post("/api/v1/classify", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["analysis"]["category"] == "garbage"
        assert data["analysis"]["confidence"] == 0.94
        assert data["analysis"]["model"] == "gemini-3.1-flash-lite"
        assert "garbage" in data["analysis"]["normalizedDescription"].lower()


def test_vision_with_gemini_provider():
    """Verifies end-to-end vision perception through /api/v1/vision/analyze using Gemini."""
    mock_result = GenerationResult(
        success=True,
        model="gemini-3.1-flash-lite",
        raw_text="""{
            "summary": "Deep pothole filled with rainwater on paved road.",
            "relevance": "RELEVANT",
            "detected_issue": "pothole",
            "suggested_category": "roads",
            "category_matches_report": true,
            "contradiction_detected": false,
            "attributes": [],
            "quality": {
                "usability": "USABLE",
                "is_blurry": false,
                "is_low_light": false,
                "is_obstructed": false
            },
            "confidence": 0.93
        }"""
    )

    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.generate", return_value=mock_result):

        payload = {
            "title": "Road crater",
            "description": "Dangerous pothole on highway",
            "category": "roads",
            "images": [{"data": VALID_PNG_BASE64, "mime_type": "image/png"}]
        }
        response = client.post("/api/v1/vision/analyze", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["analysis"]["suggested_category"] == "roads"
        assert data["analysis"]["model"] == "gemini-3.1-flash-lite"
        assert data["analysis"]["confidence"] == 0.93


def test_gemini_quota_failure_does_not_silently_fallback():
    """
    Verifies that when Gemini is selected and fails (e.g. HTTP 429 quota exhaustion),
    the endpoint explicitly reports failure and DOES NOT silently mask the failure or fall back.
    """
    quota_error_result = GenerationResult(
        success=False,
        model="gemini-3.1-flash-lite",
        error_message="Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted."
    )

    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.generate", return_value=quota_error_result):

        payload = {
            "title": "Broken Water Pipe",
            "description": "High pressure water pipe leaking heavily."
        }
        response = client.post("/api/v1/classify", json=payload)
        assert response.status_code == 503
        data = response.json()
        assert "AI Service Error" in data["detail"]
        assert "rate limit exceeded" in data["detail"]


def test_compare_resolution_vision_with_gemini_provider():
    """Verifies POST /api/v1/vision/compare-resolution with AI_PROVIDER=gemini."""
    mock_result = GenerationResult(
        success=True,
        model="gemini-3.1-flash-lite",
        raw_text="""{
            "summary": "Before photo shows road defect; after photo shows clean asphalt repair.",
            "relevance": "RELEVANT",
            "detected_issue": "pothole",
            "detected_fix": "asphalt patch",
            "is_plausible_fix": true,
            "confidence": 0.96,
            "quality": {
                "usability": "USABLE",
                "is_blurry": false,
                "is_low_light": false,
                "is_obstructed": false
            },
            "contradiction_detected": false,
            "contradiction_reason": null
        }"""
    )

    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.generate", return_value=mock_result):

        payload = {
            "incident_id": "671000000000000000000001",
            "resolution_id": "671000000000000000000002",
            "category": "roads",
            "title": "Road Crater Fix",
            "description": "Deep asphalt hole on highway",
            "work_summary": "Asphalt patch poured and compacted",
            "before_images": [{"data": VALID_PNG_BASE64, "mime_type": "image/png"}],
            "after_images": [{"data": VALID_PNG_BASE64, "mime_type": "image/png"}]
        }
        response = client.post("/api/v1/vision/compare-resolution", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["analysis"]["detected_issue"] == "pothole"
        assert data["analysis"]["detected_fix"] == "asphalt patch"
        assert data["analysis"]["is_plausible_fix"] is True
        assert data["analysis"]["confidence"] == 0.96
        assert data["analysis"]["model"] == "gemini-3.1-flash-lite"


def test_civicfix_analyze_with_gemini_provider():
    """Verifies POST /api/v1/civicfix/analyze with AI_PROVIDER=gemini across all multi-agent stages."""
    c2_complaint_raw = """{
        "category_hint": "Street Light",
        "complaint_summary": "Broken street light opposite house 12",
        "location_information": "Opposite house 12, pole 42",
        "issue_information": "Light not working since yesterday",
        "previous_complaint_mentioned": false,
        "previous_complaint_unresolved": false,
        "missing_information": [],
        "ambiguity_detected": false,
        "unsupported_claim_detected": false
    }"""

    c2_evidence_raw = """{
        "evidence_sufficiency": "SUFFICIENT",
        "missing_information": [],
        "conflicting_information": [],
        "evidence_supported": true,
        "rationale": "Exact pole identifier and location provided."
    }"""

    c3_decision_raw = """{
        "action": "PROCEED",
        "rationale": "Verified street light defect with actionable location."
    }"""

    mock_gemini_results = [
        GenerationResult(success=True, model="gemini-3.1-flash-lite", raw_text=c2_complaint_raw),
        GenerationResult(success=True, model="gemini-3.1-flash-lite", raw_text=c2_evidence_raw),
        GenerationResult(success=True, model="gemini-3.1-flash-lite", raw_text=c3_decision_raw),
    ]

    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.generate", side_effect=mock_gemini_results) as mock_gen:

        payload = {
            "title": "Street Light Not Working",
            "description": "The lamp on pole 42 opposite house 12 has been completely dark.",
            "category": "Street Light"
        }
        response = client.post("/api/v1/civicfix/analyze", json=payload)
        assert response.status_code == 200
        data = response.json()
        assert data["success"] is True
        assert data["analysis"]["recommendation"] == "PROCEED"
        assert data["analysis"]["execution_metadata"]["model"] == "gemini-3.1-flash-lite"
        assert data["classification"]["category"] == "streetlights"
        assert data["classification"]["model"] == "gemini-3.1-flash-lite"
        assert mock_gen.call_count == 3


def test_gemini_malformed_json_handling():
    """
    Verifies that malformed JSON returned by Gemini is caught as a controlled 422 validation
    error without crashing the service or exposing server-side secrets.
    """
    secret_key = "super-secret-gemini-key-999"
    malformed_result = GenerationResult(
        success=True,
        model="gemini-3.1-flash-lite",
        raw_text="This is raw unstructured text that completely fails JSON decoding!"
    )

    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": secret_key}), \
         patch("api.clients.gemini_client.ProductionGeminiClient.generate", return_value=malformed_result):

        payload = {
            "title": "Water Leakage",
            "description": "Continuous water flowing from broken pipeline."
        }
        response = client.post("/api/v1/classify", json=payload)
        assert response.status_code == 422
        data = response.json()
        assert "AI Output Validation Error" in data["detail"]
        assert "Invalid AI output JSON" in data["detail"]
        assert secret_key not in response.text

