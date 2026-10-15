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

import logging
from fastapi.testclient import TestClient
from api.main import app
from api.clients.gemini_client import (
    ProductionGeminiClient,
    detect_image_mime_type,
    sanitize_gemini_error_message,
    extract_gemini_error_details,
    classify_connection_error,
)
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


# =====================================================================
# Diagnostic Logging & Security-Conscious Redaction Tests
# =====================================================================

def test_sanitize_gemini_error_message():
    """Verifies that sensitive keys, tokens, and payloads are thoroughly redacted."""
    # API key redaction
    msg_with_key = "Request failed for key AIzaSyA1234567890abcdefghijklmnopqrstuv in project"
    sanitized = sanitize_gemini_error_message(msg_with_key)
    assert "[REDACTED_API_KEY]" in sanitized
    assert "AIzaSyA1234567890abcdefghijklmnopqrstuv" not in sanitized

    # Bearer token / secret redaction
    msg_with_auth = "Error with Authorization: Bearer eyJhbGciOiJIUzI1NiJ9.test and secret=supersecret123"
    sanitized_auth = sanitize_gemini_error_message(msg_with_auth)
    assert "supersecret123" not in sanitized_auth
    assert "[REDACTED]" in sanitized_auth

    # Long base64 chunk redaction
    long_b64 = "A" * 60
    msg_with_b64 = f"Payload parse failure near {long_b64}"
    sanitized_b64 = sanitize_gemini_error_message(msg_with_b64)
    assert "[REDACTED_PAYLOAD]" in sanitized_b64
    assert long_b64 not in sanitized_b64

    # Whitespace normalization and length capping (max 200 chars)
    long_msg = "error\n\t" + ("word " * 60)
    sanitized_long = sanitize_gemini_error_message(long_msg)
    assert "\n" not in sanitized_long
    assert "\t" not in sanitized_long
    assert len(sanitized_long) <= 200
    assert sanitized_long.endswith("...")

    # Empty / null fallback
    assert sanitize_gemini_error_message("") == "Unknown error"
    assert sanitize_gemini_error_message(None) == "Unknown error"


def test_extract_gemini_error_details():
    """Verifies structured extraction of allowlisted code, status, and message from Google error JSON."""
    mock_resp = MagicMock()
    mock_resp.headers = {"content-type": "application/json"}
    mock_resp.json.return_value = {
        "error": {
            "code": 400,
            "status": "INVALID_ARGUMENT",
            "message": "Invalid value at 'generation_config.temperature': 2.5",
        }
    }
    code, status, msg = extract_gemini_error_details(mock_resp)
    assert code == 400
    assert status == "INVALID_ARGUMENT"
    assert "Invalid value at" in msg

    # Non-JSON / plain text fallback
    mock_resp_text = MagicMock()
    mock_resp_text.headers = {"content-type": "text/plain"}
    mock_resp_text.text = "Bad Gateway upstream"
    code_t, status_t, msg_t = extract_gemini_error_details(mock_resp_text)
    assert code_t is None
    assert status_t is None
    assert msg_t == "Bad Gateway upstream"


@patch("requests.post")
def test_gemini_client_logging_429(mock_post, caplog):
    """Verifies that HTTP 429 quota exhaustion logs structured fields without secrets or prompt data."""
    mock_resp = MagicMock()
    mock_resp.status_code = 429
    mock_resp.headers = {"content-type": "application/json"}
    mock_resp.json.return_value = {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "message": "Resource has been exhausted (e.g. check quota).",
        }
    }
    mock_post.return_value = mock_resp

    secret_key = "my-gemini-secret-token"
    sensitive_prompt = "Citizen complaint: secret road breakdown at private coordinates"
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite")

    with caplog.at_level(logging.WARNING):
        result = client.generate(prompt=sensitive_prompt)

    assert result.success is False
    assert "rate limit exceeded" in result.error_message
    assert "RESOURCE_EXHAUSTED" in result.error_message

    # Verify log output contains safe structured diagnostics
    assert "Gemini generateContent HTTP error" in caplog.text
    assert "http_status=429" in caplog.text
    assert "err_status=RESOURCE_EXHAUSTED" in caplog.text
    assert "Resource has been exhausted" in caplog.text

    # Verify secrets and sensitive complaint prompt are NEVER logged
    assert secret_key not in caplog.text
    assert sensitive_prompt not in caplog.text
    assert "private coordinates" not in caplog.text


@patch("requests.post")
def test_gemini_client_logging_400_with_redaction(mock_post, caplog):
    """Verifies HTTP 400 error logging and automatic redaction of reflected secrets in Google messages."""
    leaked_api_key = "AIzaSyB1234567890abcdefghijklmnopqrstuv"
    mock_resp = MagicMock()
    mock_resp.status_code = 400
    mock_resp.headers = {"content-type": "application/json"}
    mock_resp.json.return_value = {
        "error": {
            "code": 400,
            "status": "INVALID_ARGUMENT",
            "message": f"Invalid API parameter associated with key {leaked_api_key} for model",
        }
    }
    mock_post.return_value = mock_resp

    client = ProductionGeminiClient(api_key="actual-api-key", model="gemini-3.1-flash-lite")
    with caplog.at_level(logging.WARNING):
        result = client.generate(prompt="Analyze this")

    assert result.success is False
    assert "Gemini API bad request (HTTP 400)" in result.error_message

    # Verify log captures the event
    assert "Gemini generateContent HTTP error" in caplog.text
    assert "http_status=400" in caplog.text
    assert "err_status=INVALID_ARGUMENT" in caplog.text

    # Verify redaction: [REDACTED_API_KEY] appears, the raw key does not
    assert "[REDACTED_API_KEY]" in caplog.text
    assert leaked_api_key not in caplog.text


@patch("requests.post", side_effect=requests.exceptions.Timeout("Read timeout after 30s"))
def test_gemini_client_logging_timeout(mock_post, caplog):
    """Verifies network timeout logs exception class and model without sensitive request payloads."""
    secret_key = "top-secret-api-key"
    sensitive_prompt = "Citizen private grievance details: confidential location"
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite", timeout=30)

    with caplog.at_level(logging.WARNING):
        result = client.generate(prompt=sensitive_prompt)

    assert result.success is False
    assert "timed out after 30s" in result.error_message

    # Verify log captures timeout specifics
    assert "Gemini generateContent network timeout" in caplog.text
    assert "model=gemini-3.1-flash-lite" in caplog.text
    assert "exception_class=Timeout" in caplog.text
    assert "configured_timeout_s=30" in caplog.text

    # Verify zero secret or prompt leakage
    assert secret_key not in caplog.text
    assert sensitive_prompt not in caplog.text
    assert "confidential location" not in caplog.text


@patch("requests.post", side_effect=requests.exceptions.ConnectionError("DNS resolution failed"))
def test_gemini_client_logging_connection_error(mock_post, caplog):
    """Verifies connection error logs exception class and model without sensitive headers or data."""
    secret_key = "secret-gemini-key"
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite")

    with caplog.at_level(logging.WARNING):
        result = client.generate(prompt="Some prompt")

    assert result.success is False
    assert "Could not connect to Gemini API endpoint" in result.error_message

    # Verify log captures connection error
    assert "Gemini generateContent connection error" in caplog.text
    assert "model=gemini-3.1-flash-lite" in caplog.text
    assert "exception_class=ConnectionError" in caplog.text
    assert secret_key not in caplog.text


def test_vision_router_logging_503(caplog):
    """Verifies FastAPI vision router logs concise failure reason on 503 without leaking images."""
    fastapi_client = TestClient(app)
    mock_b64 = VALID_PNG_BASE64

    with patch(
        "api.routers.vision.analyzer.analyze",
        side_effect=RuntimeError("Vision model inference failed: Gemini API bad request (HTTP 400): Invalid argument")
    ):
        payload = {
            "title": "Road damage",
            "description": "Crater in the road",
            "category": "roads",
            "images": [{"data": mock_b64, "mime_type": "image/png"}]
        }
        with caplog.at_level(logging.ERROR):
            response = fastapi_client.post("/api/v1/vision/analyze", json=payload)

        assert response.status_code == 503
        assert "Vision Service Unavailable" in response.json()["detail"]

        # Verify router logs the concise failure
        assert "Vision service unavailable (503): Vision model inference failed" in caplog.text
        # Verify base64 image data is NOT logged
        assert mock_b64 not in caplog.text


def test_civicfix_router_logging_503(caplog):
    """Verifies FastAPI CivicFix router logs concise failure reason on 503 without leaking complaint text."""
    fastapi_client = TestClient(app)
    sensitive_complaint = "Secret citizen report at specific location 123"

    with patch(
        "api.routers.civicfix.pipeline_instance.analyze_complaint",
        side_effect=RuntimeError("CivicFix LLM inference failed (model: gemini-3.1-flash-lite): Gemini API rate limit exceeded")
    ):
        payload = {
            "title": sensitive_complaint,
            "description": "Urgent attention required"
        }
        with caplog.at_level(logging.ERROR):
            response = fastapi_client.post("/api/v1/civicfix/analyze", json=payload)

        assert response.status_code == 503
        assert "AI Service Error" in response.json()["detail"]

        # Verify router logs the failure reason
        assert "CivicFix service unavailable (503): CivicFix LLM inference failed" in caplog.text
        # Verify the sensitive citizen complaint text is NOT logged in the router error message
        assert sensitive_complaint not in caplog.text


def test_classify_connection_error_categories():
    """Verifies that connection errors are classified accurately into diagnostic categories."""
    # 1. Connection Refused
    exc_refused = requests.exceptions.ConnectionError("Failed to establish a new connection: [Errno 111] Connection refused")
    cat, cls_name = classify_connection_error(exc_refused)
    assert cat == "connection_refused"
    assert cls_name == "ConnectionError"

    # 2. DNS Resolution Failure
    exc_dns = requests.exceptions.ConnectionError("Failed to resolve 'generativelanguage.googleapis.com' [Errno -2] Name or service not known")
    cat_dns, cls_dns = classify_connection_error(exc_dns)
    assert cat_dns == "dns_resolution_failure"
    assert cls_dns == "ConnectionError"

    # 3. TLS / SSL Failure
    exc_ssl = requests.exceptions.SSLError("SSL: CERTIFICATE_VERIFY_FAILED: unable to get local issuer certificate")
    cat_ssl, cls_ssl = classify_connection_error(exc_ssl)
    assert cat_ssl == "tls_failure"
    assert cls_ssl == "SSLError"

    # 4. Proxy Error
    exc_proxy = requests.exceptions.ProxyError("Cannot connect to proxy 10.0.0.1:8080")
    cat_proxy, cls_proxy = classify_connection_error(exc_proxy)
    assert cat_proxy == "proxy_error"
    assert cls_proxy == "ProxyError"

    # 5. Other Connection Failure
    exc_other = requests.exceptions.ConnectionError("Connection reset by peer unexpectedly")
    cat_other, cls_other = classify_connection_error(exc_other)
    assert cat_other == "other_connection_failure"
    assert cls_other == "ConnectionError"

    # 6. Fallback non-exception
    cat_null, cls_null = classify_connection_error(None)
    assert cat_null == "other_connection_failure"
    assert cls_null == "Unknown"


@patch("requests.post")
def test_gemini_client_connection_error_diagnostic_logging(mock_post, caplog):
    """Verifies that ConnectionError logs the classified category without leaking secrets or data."""
    mock_post.side_effect = requests.exceptions.ConnectionError("Failed to establish a new connection: [Errno 111] Connection refused")

    secret_key = "super-secret-key-12345"
    sensitive_prompt = "Citizen private complaint at secret coordinates"
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite")

    with caplog.at_level(logging.WARNING):
        result = client.generate(prompt=sensitive_prompt)

    assert result.success is False
    assert "Could not connect to Gemini API endpoint (connection_refused)" in result.error_message

    # Verify log output captures category and underlying class
    assert "Gemini generateContent connection error" in caplog.text
    assert "category=connection_refused" in caplog.text
    assert "underlying_class=ConnectionError" in caplog.text
    assert "model=gemini-3.1-flash-lite" in caplog.text

    # Verify zero secrets or prompt text logged
    assert secret_key not in caplog.text
    assert sensitive_prompt not in caplog.text
    assert "secret coordinates" not in caplog.text


