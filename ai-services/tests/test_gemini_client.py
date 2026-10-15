"""
Unit Tests for CivicSense Production Google Gemini Client

Validates:
1. Missing API key handling
2. Health check probing (GET /models/{model} without inference)
3. Text generation and JSON-constrained responses
4. Multimodal Base64 image inputs and MIME type detection
5. Rate limit (HTTP 429) error handling
6. Authentication failure (HTTP 401/403) handling without leaking keys
7. Timeout and network connection error handling
8. Malformed or candidate-free response handling
"""

import sys
from pathlib import Path
import pytest
from unittest.mock import patch, MagicMock

# Ensure ai-services root is in Python sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from api.clients.gemini_client import ProductionGeminiClient, detect_image_mime_type
from api.clients.ollama_client import GenerationResult
import requests

# Minimal valid 1x1 PNG Base64 string
VALID_PNG_BASE64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)

# Minimal valid 1x1 JPEG Base64 string
VALID_JPEG_BASE64 = (
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
)


def test_detect_image_mime_type():
    """Verifies image magic byte MIME type detection."""
    assert detect_image_mime_type(VALID_PNG_BASE64) == "image/png"
    assert detect_image_mime_type(VALID_JPEG_BASE64) == "image/jpeg"
    # WebP test with standard RIFF/WEBP header
    webp_bytes = b"RIFF\x00\x00\x00\x00WEBPVP8 "
    import base64
    webp_b64 = base64.b64encode(webp_bytes).decode("ascii")
    assert detect_image_mime_type(webp_b64) == "image/webp"
    # Fallback for unknown / empty
    assert detect_image_mime_type("") == "image/jpeg"
    assert detect_image_mime_type("dGVzdA==") == "image/jpeg"


def test_gemini_client_missing_api_key():
    """Verifies client safely fails when GEMINI_API_KEY is not configured."""
    client = ProductionGeminiClient(api_key="", model="gemini-3.1-flash-lite")
    assert client.check_health() is False

    result = client.generate(prompt="Hello")
    assert result.success is False
    assert "GEMINI_API_KEY is not configured" in result.error_message


@patch("requests.get")
def test_gemini_client_check_health_healthy(mock_get):
    """Verifies health check passes with HTTP 200 without triggering inference."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_get.return_value = mock_resp

    client = ProductionGeminiClient(api_key="valid-test-key", model="gemini-3.1-flash-lite")
    assert client.check_health() is True

    # Confirm endpoint probed was metadata endpoint (models/{model}) with API key header
    mock_get.assert_called_once()
    args, kwargs = mock_get.call_args
    assert "models/gemini-3.1-flash-lite" in args[0]
    assert kwargs["headers"]["x-goog-api-key"] == "valid-test-key"


@patch("requests.get")
def test_gemini_client_check_health_unhealthy(mock_get):
    """Verifies health check fails cleanly when endpoint returns 403 or raises error."""
    mock_resp = MagicMock()
    mock_resp.status_code = 403
    mock_get.return_value = mock_resp

    client = ProductionGeminiClient(api_key="invalid-key", model="gemini-3.1-flash-lite")
    assert client.check_health() is False

    # Also test network exception resilience
    mock_get.side_effect = requests.exceptions.ConnectionError("DNS failure")
    assert client.check_health() is False


@patch("requests.post")
def test_gemini_client_text_generation_success(mock_post):
    """Verifies successful text generation with JSON format and usage tracking."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": '{"category": "roads", "reasoning": "Pothole detected"}'}],
                    "role": "model",
                },
                "finishReason": "STOP",
            }
        ],
        "usageMetadata": {
            "promptTokenCount": 35,
            "candidatesTokenCount": 18,
            "totalTokenCount": 53,
        },
    }
    mock_post.return_value = mock_resp

    client = ProductionGeminiClient(api_key="secret-key-123", model="gemini-3.1-flash-lite")
    result = client.generate(
        prompt="Classify this issue",
        system_prompt="You are a civic analyzer",
        format_type="json",
        options={"temperature": 0.1, "num_predict": 256},
    )

    assert result.success is True
    assert result.model == "gemini-3.1-flash-lite"
    assert '{"category": "roads"' in result.raw_text
    assert result.prompt_tokens == 35
    assert result.completion_tokens == 18
    assert result.latency_ms >= 0

    # Verify request payload
    mock_post.assert_called_once()
    args, kwargs = mock_post.call_args
    assert "models/gemini-3.1-flash-lite:generateContent" in args[0]
    assert kwargs["headers"]["x-goog-api-key"] == "secret-key-123"
    payload = kwargs["json"]
    assert payload["generationConfig"]["responseMimeType"] == "application/json"
    assert payload["generationConfig"]["temperature"] == 0.1
    assert payload["generationConfig"]["maxOutputTokens"] == 256
    assert payload["systemInstruction"]["parts"][0]["text"] == "You are a civic analyzer"


@patch("requests.post")
def test_gemini_client_multimodal_images(mock_post):
    """Verifies multimodal image payload construction with inlineData parts."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "candidates": [
            {
                "content": {
                    "parts": [{"text": '{"detected_issue": "pothole"}'}],
                    "role": "model",
                },
                "finishReason": "STOP",
            }
        ],
        "usageMetadata": {"promptTokenCount": 100, "candidatesTokenCount": 20},
    }
    mock_post.return_value = mock_resp

    client = ProductionGeminiClient(api_key="test-key", model="gemini-3.1-flash-lite")
    result = client.generate(
        prompt="Analyze this road damage",
        images=[VALID_PNG_BASE64, VALID_JPEG_BASE64],
        format_type="json",
    )

    assert result.success is True
    payload = mock_post.call_args[1]["json"]
    parts = payload["contents"][0]["parts"]
    # 2 image parts + 1 text prompt part
    assert len(parts) == 3
    assert parts[0]["inlineData"]["mimeType"] == "image/png"
    assert parts[0]["inlineData"]["data"] == VALID_PNG_BASE64
    assert parts[1]["inlineData"]["mimeType"] == "image/jpeg"
    assert parts[1]["inlineData"]["data"] == VALID_JPEG_BASE64
    assert parts[2]["text"] == "Analyze this road damage"


@patch("requests.post")
def test_gemini_client_rate_limit_429(mock_post):
    """Verifies controlled handling of Free Tier quota exhaustion (HTTP 429)."""
    mock_resp = MagicMock()
    mock_resp.status_code = 429
    mock_resp.text = "RESOURCE_EXHAUSTED"
    mock_post.return_value = mock_resp

    client = ProductionGeminiClient(api_key="test-key", model="gemini-3.1-flash-lite")
    result = client.generate(prompt="Test prompt")

    assert result.success is False
    assert "rate limit exceeded" in result.error_message
    assert "Free Tier quota" in result.error_message


@patch("requests.post")
def test_gemini_client_auth_failure_401_403(mock_post):
    """Verifies that authentication errors fail cleanly and never expose the secret key."""
    secret_key = "super-secret-key-do-not-leak"
    mock_resp = MagicMock()
    mock_resp.status_code = 403
    mock_resp.text = "PERMISSION_DENIED"
    mock_post.return_value = mock_resp

    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite")
    result = client.generate(prompt="Test prompt")

    assert result.success is False
    assert "authentication failed (HTTP 403)" in result.error_message
    assert secret_key not in result.error_message


@patch("requests.post", side_effect=requests.exceptions.Timeout("Request timed out"))
def test_gemini_client_timeout(mock_post):
    """Verifies client timeout exception handling."""
    client = ProductionGeminiClient(api_key="test-key", timeout=10)
    result = client.generate(prompt="Test timeout")

    assert result.success is False
    assert "timed out after 10s" in result.error_message


@patch("requests.post", side_effect=requests.exceptions.ConnectionError("Failed to resolve"))
def test_gemini_client_connection_error(mock_post):
    """Verifies connection failure handling."""
    client = ProductionGeminiClient(api_key="test-key")
    result = client.generate(prompt="Test connection error")

    assert result.success is False
    assert "Could not connect to Gemini API endpoint" in result.error_message


@patch("requests.post")
def test_gemini_client_empty_candidates(mock_post):
    """Verifies handling when Gemini returns no candidates (e.g. safety block)."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"candidates": []}
    mock_post.return_value = mock_resp

    client = ProductionGeminiClient(api_key="test-key")
    result = client.generate(prompt="Blocked prompt")

    assert result.success is False
    assert "returned no candidates" in result.error_message
