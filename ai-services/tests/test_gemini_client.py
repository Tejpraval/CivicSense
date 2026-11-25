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
import time
import threading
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
    GeminiCircuitBreaker,
    parse_retry_after,
    extract_retry_guidance,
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

    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite", sleep_fn=lambda s: None)
    result = client.generate(prompt="Test prompt")

    assert result.success is False
    assert "authentication failed (HTTP 403)" in result.error_message
    assert secret_key not in result.error_message


@patch("requests.post", side_effect=requests.exceptions.Timeout("Request timed out"))
def test_gemini_client_timeout(mock_post):
    """Verifies client timeout exception handling."""
    client = ProductionGeminiClient(api_key="test-key", timeout=10, sleep_fn=lambda s: None)
    result = client.generate(prompt="Test timeout")

    assert result.success is False
    assert "timed out after 10s" in result.error_message


@patch("requests.post", side_effect=requests.exceptions.ConnectionError("Failed to resolve"))
def test_gemini_client_connection_error(mock_post):
    """Verifies connection failure handling."""
    client = ProductionGeminiClient(api_key="test-key", sleep_fn=lambda s: None)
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
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite", sleep_fn=lambda s: None)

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
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite", timeout=30, sleep_fn=lambda s: None)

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
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite", sleep_fn=lambda s: None)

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


def test_vision_router_rate_limit_429(caplog):
    """Verifies FastAPI vision router returns HTTP 429 when VLM inference fails due to rate limiting."""
    fastapi_client = TestClient(app)
    mock_b64 = VALID_PNG_BASE64

    with patch(
        "api.routers.vision.analyzer.analyze",
        side_effect=RuntimeError("Vision model inference failed: Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted. [RESOURCE_EXHAUSTED]")
    ):
        payload = {
            "title": "Road damage",
            "description": "Crater in the road",
            "category": "roads",
            "images": [{"data": mock_b64, "mime_type": "image/png"}]
        }
        with caplog.at_level(logging.WARNING):
            response = fastapi_client.post("/api/v1/vision/analyze", json=payload)

        assert response.status_code == 429
        assert "Vision Service Rate Limited" in response.json()["detail"]
        assert "RESOURCE_EXHAUSTED" in response.json()["detail"]
        assert "Vision service rate limit (429)" in caplog.text


def test_civicfix_router_logging_503(caplog):
    """Verifies FastAPI CivicFix router logs concise failure reason on 503 without leaking complaint text."""
    fastapi_client = TestClient(app)
    sensitive_complaint = "Secret citizen report at specific location 123"

    with patch(
        "api.routers.civicfix.pipeline_instance.analyze_complaint",
        side_effect=RuntimeError("CivicFix LLM inference failed (model: gemini-3.1-flash-lite): Gemini API service unavailable (HTTP 503)")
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


def test_civicfix_router_logging_429(caplog):
    """Verifies FastAPI CivicFix router maps rate limit to HTTP 429 without leaking complaint text."""
    fastapi_client = TestClient(app)
    sensitive_complaint = "Secret citizen report at specific location 456"

    with patch(
        "api.routers.civicfix.pipeline_instance.analyze_complaint",
        side_effect=RuntimeError("CivicFix LLM inference failed (model: gemini-3.1-flash-lite): Gemini API rate limit exceeded (HTTP 429) [RESOURCE_EXHAUSTED]")
    ):
        payload = {
            "title": sensitive_complaint,
            "description": "Urgent attention required"
        }
        with caplog.at_level(logging.WARNING):
            response = fastapi_client.post("/api/v1/civicfix/analyze", json=payload)

        assert response.status_code == 429
        assert "CivicFix Service Rate Limited" in response.json()["detail"]

        # Verify router logs warning for 429
        assert "CivicFix pipeline rate limit (429)" in caplog.text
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
    client = ProductionGeminiClient(api_key=secret_key, model="gemini-3.1-flash-lite", sleep_fn=lambda s: None)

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


# =====================================================================
# Phase 2 Resilience & Error Handling Tests
# =====================================================================

def test_parse_retry_after():
    """Verifies parsing of numeric seconds and HTTP-date strings in Retry-After."""
    assert parse_retry_after("15") == 15.0
    assert parse_retry_after("2.5") == 2.5
    assert parse_retry_after("") is None
    assert parse_retry_after(None) is None
    assert parse_retry_after("invalid-format") is None
    assert parse_retry_after("-5") == 0.0


@patch("requests.post")
def test_gemini_client_503_retry_and_recovery(mock_post):
    """Verifies bounded retry on HTTP 503 (high demand) with backoff and eventual success."""
    sleep_calls = []

    resp_503 = MagicMock()
    resp_503.status_code = 503
    resp_503.headers = {"content-type": "application/json"}
    resp_503.json.return_value = {
        "error": {
            "code": 503,
            "status": "UNAVAILABLE",
            "message": "This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later.",
        }
    }

    resp_200 = MagicMock()
    resp_200.status_code = 200
    resp_200.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": '{"result": "success"}'}]}}],
        "usageMetadata": {"promptTokenCount": 10, "candidatesTokenCount": 5},
    }

    # Fails twice with 503, then succeeds on attempt 3
    mock_post.side_effect = [resp_503, resp_503, resp_200]

    cb = GeminiCircuitBreaker(failure_threshold=5)
    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        base_delay=1.0,
        max_delay=8.0,
        circuit_breaker=cb,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is True
    assert result.raw_text == '{"result": "success"}'
    assert mock_post.call_count == 3
    assert len(sleep_calls) == 2
    assert sleep_calls[1] >= sleep_calls[0]
    assert cb.state == "CLOSED"
    assert cb.consecutive_failures == 0


@patch("requests.post")
def test_gemini_client_503_retry_exhaustion(mock_post):
    """Verifies retry exhaustion when HTTP 503 persists across all attempts."""
    sleep_calls = []
    resp_503 = MagicMock()
    resp_503.status_code = 503
    resp_503.headers = {"content-type": "application/json"}
    resp_503.json.return_value = {
        "error": {
            "code": 503,
            "status": "UNAVAILABLE",
            "message": "High demand spike",
        }
    }
    mock_post.return_value = resp_503

    cb = GeminiCircuitBreaker(failure_threshold=2)
    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=2,
        base_delay=1.0,
        circuit_breaker=cb,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is False
    assert "Gemini API error (HTTP 503)" in result.error_message
    assert mock_post.call_count == 3  # 1 initial + 2 retries
    assert len(sleep_calls) == 2
    assert cb.consecutive_failures == 1


@patch("requests.post")
def test_gemini_client_respects_retry_after(mock_post):
    """Verifies that Retry-After header overrides default exponential backoff delay."""
    sleep_calls = []
    resp_503 = MagicMock()
    resp_503.status_code = 503
    resp_503.headers = {"content-type": "application/json", "Retry-After": "4.5"}
    resp_503.json.return_value = {"error": {"code": 503, "message": "Temporarily overloaded"}}

    resp_200 = MagicMock()
    resp_200.status_code = 200
    resp_200.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": '{"ok": true}'}]}}],
    }

    mock_post.side_effect = [resp_503, resp_200]

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=2,
        max_delay=10.0,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is True
    assert len(sleep_calls) == 1
    assert sleep_calls[0] == 4.5


@patch("requests.post")
def test_gemini_client_401_no_retry(mock_post):
    """Verifies that invalid API key (HTTP 401) fails immediately with zero retries."""
    sleep_calls = []
    resp_401 = MagicMock()
    resp_401.status_code = 401
    resp_401.headers = {"content-type": "application/json"}
    resp_401.json.return_value = {"error": {"code": 401, "message": "API_KEY_INVALID"}}
    mock_post.return_value = resp_401

    client = ProductionGeminiClient(
        api_key="bad-key",
        max_retries=3,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is False
    assert "authentication failed (HTTP 401)" in result.error_message
    assert mock_post.call_count == 1
    assert len(sleep_calls) == 0


@patch("requests.post")
def test_gemini_client_404_unsupported_model(mock_post):
    """Verifies that an unsupported model (HTTP 404) fails immediately with zero retries."""
    sleep_calls = []
    resp_404 = MagicMock()
    resp_404.status_code = 404
    resp_404.headers = {"content-type": "application/json"}
    resp_404.json.return_value = {"error": {"code": 404, "message": "models/non-existent-model is not found"}}
    mock_post.return_value = resp_404

    client = ProductionGeminiClient(
        api_key="valid-key",
        model="non-existent-model",
        max_retries=3,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is False
    assert "not found or unsupported (HTTP 404)" in result.error_message
    assert mock_post.call_count == 1
    assert len(sleep_calls) == 0


@patch("requests.post")
def test_gemini_client_429_with_retry_after_succeeds(mock_post):
    """Verifies HTTP 429 with short Retry-After retries once and can recover."""
    sleep_calls = []
    resp_429 = MagicMock()
    resp_429.status_code = 429
    resp_429.headers = {"content-type": "application/json", "Retry-After": "2"}
    resp_429.json.return_value = {"error": {"code": 429, "message": "Rate limit exceeded"}}

    resp_200 = MagicMock()
    resp_200.status_code = 200
    resp_200.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": '{"recovered": true}'}]}}],
    }

    mock_post.side_effect = [resp_429, resp_200]

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is True
    assert mock_post.call_count == 2
    assert len(sleep_calls) == 1
    assert sleep_calls[0] == 2.0


def test_extract_retry_guidance_variations():
    """Verifies that extract_retry_guidance parses headers, JSON RetryInfo, and regex text."""
    # 1. Header with delta seconds
    resp1 = MagicMock()
    resp1.headers = {"Retry-After": "3.5"}
    resp1.json.return_value = {}
    assert extract_retry_guidance(resp1) == 3.5

    # 2. JSON details with string retryDelay
    resp2 = MagicMock()
    resp2.headers = {}
    resp2.json.return_value = {
        "error": {
            "code": 429,
            "message": "Resource has been exhausted",
            "details": [
                {"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "2.5s"}
            ]
        }
    }
    assert extract_retry_guidance(resp2) == 2.5

    # 3. JSON details with dict retryDelay
    resp3 = MagicMock()
    resp3.headers = {}
    resp3.json.return_value = {
        "error": {
            "code": 429,
            "details": [
                {"retryDelay": {"seconds": 4, "nanos": 250000000}}
            ]
        }
    }
    assert extract_retry_guidance(resp3) == 4.25

    # 4. Direct retryDelay on error object
    resp4 = MagicMock()
    resp4.headers = {}
    resp4.json.return_value = {"error": {"retryDelay": "1.8s"}}
    assert extract_retry_guidance(resp4) == 1.8

    # 5. Regex in error message
    resp5 = MagicMock()
    resp5.headers = {}
    resp5.json.return_value = {
        "error": {"message": "Resource has been exhausted (e.g. check quota). Please retry after 2.1s."}
    }
    assert extract_retry_guidance(resp5) == 2.1

    # 6. Regex in error message (alternative pattern)
    resp6 = MagicMock()
    resp6.headers = {}
    resp6.json.return_value = {
        "error": {"message": "Quota limit reached. Please try again in 5s."}
    }
    assert extract_retry_guidance(resp6) == 5.0

    # 7. No guidance available
    resp7 = MagicMock()
    resp7.headers = {}
    resp7.json.return_value = {"error": {"message": "Quota exceeded"}}
    resp7.text = "Quota exceeded"
    assert extract_retry_guidance(resp7) is None

    # 8. None or empty response
    assert extract_retry_guidance(None) is None


@patch("requests.post")
def test_gemini_client_429_with_json_retry_info_succeeds(mock_post):
    """Verifies HTTP 429 with JSON google.rpc.RetryInfo retries once and recovers."""
    sleep_calls = []
    resp_429 = MagicMock()
    resp_429.status_code = 429
    resp_429.headers = {"content-type": "application/json"}
    resp_429.json.return_value = {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "message": "Quota exceeded",
            "details": [{"@type": "type.googleapis.com/google.rpc.RetryInfo", "retryDelay": "1.5s"}]
        }
    }

    resp_200 = MagicMock()
    resp_200.status_code = 200
    resp_200.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": '{"recovered_from_json_retry": true}'}]}}],
    }

    mock_post.side_effect = [resp_429, resp_200]

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test JSON retry")

    assert result.success is True
    assert mock_post.call_count == 2
    assert len(sleep_calls) == 1
    assert sleep_calls[0] == 1.5


@patch("requests.post")
def test_gemini_client_429_without_guidance_fails_fast_without_sleep(mock_post):
    """Verifies HTTP 429 without explicit retry guidance fails fast without sleeping or retrying."""
    sleep_calls = []
    resp_429 = MagicMock()
    resp_429.status_code = 429
    resp_429.headers = {"content-type": "application/json"}
    resp_429.json.return_value = {
        "error": {
            "code": 429,
            "status": "RESOURCE_EXHAUSTED",
            "message": "Resource has been exhausted (check quota)."
        }
    }
    mock_post.return_value = resp_429

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test no retry")

    assert result.success is False
    assert mock_post.call_count == 1
    assert len(sleep_calls) == 0
    assert "rate limit exceeded" in result.error_message
    assert client.circuit_breaker.consecutive_failures == 0


@patch("requests.post")
def test_gemini_client_429_with_delay_exceeding_10s_fails_fast(mock_post):
    """Verifies HTTP 429 with retry delay > 10.0s fails fast without sleeping."""
    sleep_calls = []
    resp_429 = MagicMock()
    resp_429.status_code = 429
    resp_429.headers = {"content-type": "application/json", "Retry-After": "30"}
    resp_429.json.return_value = {"error": {"code": 429, "message": "Quota exhausted"}}
    mock_post.return_value = resp_429

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test large delay")

    assert result.success is False
    assert mock_post.call_count == 1
    assert len(sleep_calls) == 0


@patch("requests.post")
def test_gemini_client_429_budget_exhaustion_trips_deadline(mock_post):
    """Verifies HTTP 429 whose retry delay exceeds deadline triggers deadline exceeded error."""
    resp_429 = MagicMock()
    resp_429.status_code = 429
    resp_429.headers = {"content-type": "application/json", "Retry-After": "5"}
    resp_429.json.return_value = {"error": {"code": 429, "message": "Quota exhausted"}}
    mock_post.return_value = resp_429

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        total_deadline=3.0,
        sleep_fn=lambda s: None,
    )

    result = client.generate(prompt="Analyze test deadline")

    assert result.success is False
    assert "deadline exceeded" in result.error_message


@patch("requests.post")
def test_gemini_client_429_half_open_probe_reopens_circuit(mock_post):
    """Verifies that an unretryable 429 on a HALF_OPEN canary probe reopens the circuit to OPEN."""
    resp_429 = MagicMock()
    resp_429.status_code = 429
    resp_429.headers = {"content-type": "application/json"}
    resp_429.json.return_value = {"error": {"code": 429, "message": "Quota exhausted"}}
    mock_post.return_value = resp_429

    client = ProductionGeminiClient(api_key="valid-key", max_retries=1, sleep_fn=lambda s: None)
    # Put circuit breaker into HALF_OPEN ready for canary probe acquisition
    client.circuit_breaker._state = "HALF_OPEN"
    client.circuit_breaker._probe_in_progress = False

    result = client.generate(prompt="Analyze probe")

    assert result.success is False
    assert mock_post.call_count == 1
    assert client.circuit_breaker.state == "OPEN"
    assert client.circuit_breaker.probe_in_progress is False


def test_gemini_circuit_breaker_transitions():
    """Verifies complete state machine transitions of GeminiCircuitBreaker."""
    cb = GeminiCircuitBreaker(failure_threshold=3, recovery_timeout=0.2)
    assert cb.state == "CLOSED"
    assert cb.can_execute() is True

    # 1. Record 2 failures (below threshold)
    cb.record_failure(503)
    cb.record_failure(503)
    assert cb.state == "CLOSED"
    assert cb.consecutive_failures == 2
    assert cb.can_execute() is True

    # 2. 3rd failure trips to OPEN
    cb.record_failure(503)
    assert cb.state == "OPEN"
    assert cb.consecutive_failures == 3
    assert cb.can_execute() is False

    # 3. Fast-fail behavior while OPEN
    client = ProductionGeminiClient(api_key="key", circuit_breaker=cb)
    result = client.generate(prompt="Test while open")
    assert result.success is False
    assert "circuit breaker is OPEN" in result.error_message

    # 4. Wait for recovery timeout to transition to HALF_OPEN
    time.sleep(0.25)
    assert cb.can_execute() is True
    assert cb.state == "HALF_OPEN"

    # 5. Success in HALF_OPEN resets to CLOSED
    cb.record_success()
    assert cb.state == "CLOSED"
    assert cb.consecutive_failures == 0


@patch("requests.post")
def test_gemini_overall_retry_deadline_exhaustion(mock_post):
    """8. Verifies that overall retry deadline stops attempts and returns structured transient error."""
    resp_503 = MagicMock()
    resp_503.status_code = 503
    resp_503.headers = {"content-type": "application/json"}
    resp_503.json.return_value = {"error": {"code": 503, "message": "High demand"}}
    mock_post.return_value = resp_503

    sleep_calls = []
    cb = GeminiCircuitBreaker(failure_threshold=5)

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        total_deadline=0.0,  # 0 second deadline immediately exhausts budget
        circuit_breaker=cb,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Analyze test")

    assert result.success is False
    assert "deadline exceeded" in result.error_message
    # Circuit breaker recorded the deadline failure
    assert cb.consecutive_failures == 1


@patch("requests.post")
def test_gemini_deadline_exhaustion_during_connection(mock_post):
    """Verifies deadline exhaustion when connection establishment times out."""
    mock_post.side_effect = requests.exceptions.ConnectTimeout("Connection establishment timed out")
    cb = GeminiCircuitBreaker(failure_threshold=5)

    with patch("time.monotonic", side_effect=[100.0, 100.0, 102.5, 102.5]):
        client = ProductionGeminiClient(
            api_key="valid-key",
            max_retries=3,
            total_deadline=2.0,
            circuit_breaker=cb,
            sleep_fn=lambda s: None,
        )
        result = client.generate(prompt="Test connection timeout")

    assert result.success is False
    assert "deadline exceeded" in result.error_message.lower()
    assert "connection" in result.error_message.lower()
    assert cb.consecutive_failures == 1


@patch("requests.post")
def test_gemini_deadline_exhaustion_during_response_reading(mock_post):
    """Verifies deadline exhaustion when response reading exceeds the total deadline."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.close = MagicMock()

    def chunk_generator():
        yield b'{"candidates": ['
        yield b'{"content": {"parts": [{"text": "Late"}]}}]}'

    mock_resp.iter_content.return_value = chunk_generator()
    mock_post.return_value = mock_resp

    cb = GeminiCircuitBreaker(failure_threshold=5)

    with patch("time.monotonic", side_effect=[100.0, 100.0, 103.0, 103.0, 103.0]):
        client = ProductionGeminiClient(
            api_key="valid-key",
            max_retries=2,
            total_deadline=2.0,
            circuit_breaker=cb,
            sleep_fn=lambda s: None,
        )
        result = client.generate(prompt="Test response reading deadline")

    assert result.success is False
    assert "deadline exceeded" in result.error_message.lower()
    assert "response reading" in result.error_message.lower()
    assert mock_resp.close.called
    assert cb.consecutive_failures == 1


@patch("requests.post")
def test_gemini_deadline_exhaustion_during_backoff(mock_post):
    """Verifies that if backoff delay exceeds remaining deadline budget, request aborts without sleeping."""
    mock_resp = MagicMock()
    mock_resp.status_code = 503
    mock_resp.headers = {"content-type": "application/json", "Retry-After": "10"}
    mock_resp.json.return_value = {"error": {"code": 503, "message": "High demand"}}
    mock_post.return_value = mock_resp

    sleep_calls = []
    cb = GeminiCircuitBreaker(failure_threshold=5)

    client = ProductionGeminiClient(
        api_key="valid-key",
        max_retries=3,
        total_deadline=2.0,  # 2.0s deadline is less than 10.0s backoff delay
        circuit_breaker=cb,
        sleep_fn=lambda s: sleep_calls.append(s),
    )

    result = client.generate(prompt="Test backoff deadline")

    assert result.success is False
    assert "deadline exceeded" in result.error_message.lower()
    assert "backoff" in result.error_message.lower()
    assert len(sleep_calls) == 0  # Did not waste time sleeping
    assert cb.consecutive_failures == 1


@patch("requests.post")
def test_gemini_slow_response_behaviour(mock_post):
    """Verifies slow response streaming behavior terminates cleanly and caps latency."""
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.close = MagicMock()

    def slow_stream():
        for i in range(100):
            yield b" "

    mock_resp.iter_content.return_value = slow_stream()
    mock_post.return_value = mock_resp

    cb = GeminiCircuitBreaker(failure_threshold=5)

    times = [100.0, 100.0, 100.2, 100.5, 101.8, 101.8, 101.8]
    with patch("time.monotonic", side_effect=times):
        client = ProductionGeminiClient(
            api_key="valid-key",
            max_retries=1,
            total_deadline=1.5,
            circuit_breaker=cb,
            sleep_fn=lambda s: None,
        )
        result = client.generate(prompt="Test slow response")

    assert result.success is False
    assert "deadline exceeded" in result.error_message.lower()
    assert mock_resp.close.called
    assert cb.consecutive_failures == 1


def test_gemini_circuit_breaker_recovery_timing():
    """Verifies the actual configured 30.0s recovery window and state transitions."""
    from api.config import GEMINI_CIRCUIT_BREAKER_FAILURES, GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS

    # 1. Verify configured defaults agree
    assert GEMINI_CIRCUIT_BREAKER_FAILURES == 5
    assert GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS == 30.0

    cb = GeminiCircuitBreaker()
    assert cb.failure_threshold == 5
    assert cb.recovery_timeout == 30.0
    assert cb.state == "CLOSED"

    start_time = 1000.0
    with patch("time.monotonic", return_value=start_time):
        # 4 failures: still CLOSED
        for _ in range(4):
            cb.record_failure(503)
        assert cb.state == "CLOSED"
        assert cb.can_execute() is True

        # 5th failure: trips to OPEN
        cb.record_failure(503)
        assert cb.state == "OPEN"
        assert cb.consecutive_failures == 5
        assert cb.can_execute() is False

    # At 15.0s elapsed (halfway through recovery window): still OPEN
    with patch("time.monotonic", return_value=start_time + 15.0):
        assert cb.state == "OPEN"
        assert cb.can_execute() is False

    # At 29.9s elapsed (just before recovery window): still OPEN
    with patch("time.monotonic", return_value=start_time + 29.9):
        assert cb.state == "OPEN"
        assert cb.can_execute() is False

    # At 30.1s elapsed (recovery window elapsed): transitions to HALF_OPEN
    with patch("time.monotonic", return_value=start_time + 30.1):
        assert cb.can_execute() is True
        assert cb.state == "HALF_OPEN"

    # Canary success in HALF_OPEN resets to CLOSED
    cb.record_success()
    assert cb.state == "CLOSED"
    assert cb.consecutive_failures == 0


def test_gemini_concurrent_half_open_single_probe_acquisition():
    """
    Verifies that under concurrent multithreaded requests in HALF_OPEN,
    exactly one probe is granted permission, and all other concurrent requests fail fast.
    """
    cb = GeminiCircuitBreaker(failure_threshold=3, recovery_timeout=0.15)
    # Trip breaker to OPEN
    for _ in range(3):
        cb.record_failure(503)
    assert cb.state == "OPEN"
    assert cb.consecutive_failures == 3

    # Wait for recovery timeout to elapse
    time.sleep(0.18)

    num_threads = 20
    barrier = threading.Barrier(num_threads)
    results = []
    lock = threading.Lock()

    def worker():
        barrier.wait()
        allowed = cb.can_execute()
        with lock:
            results.append(allowed)

    threads = [threading.Thread(target=worker) for _ in range(num_threads)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=2.0)

    # Exactly 1 request acquired probe; exactly 19 failed fast
    assert len(results) == num_threads
    assert results.count(True) == 1
    assert results.count(False) == 19
    assert cb.state == "HALF_OPEN"
    assert cb.probe_in_progress is True


def test_gemini_concurrent_successful_probe_recovery():
    """
    Verifies that a successful canary probe in HALF_OPEN closes the circuit,
    resets the failure counter, and enables subsequent requests to execute.
    """
    cb = GeminiCircuitBreaker(failure_threshold=3, recovery_timeout=0.15)
    for _ in range(3):
        cb.record_failure(503)
    assert cb.state == "OPEN"

    time.sleep(0.18)

    num_threads = 10
    barrier = threading.Barrier(num_threads)
    probe_winners = []
    lock = threading.Lock()

    def worker(tid):
        barrier.wait()
        if cb.can_execute():
            with lock:
                probe_winners.append(tid)

    threads = [threading.Thread(target=worker, args=(i,)) for i in range(num_threads)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=2.0)

    assert len(probe_winners) == 1
    assert cb.probe_in_progress is True

    # Winning probe succeeds
    cb.record_success()
    assert cb.state == "CLOSED"
    assert cb.consecutive_failures == 0
    assert cb.probe_in_progress is False

    # Now all subsequent requests are allowed
    assert cb.can_execute() is True


def test_gemini_concurrent_failed_probe_recovery():
    """
    Verifies that a failed canary probe in HALF_OPEN reopens the circuit to OPEN
    for the full recovery interval and immediately rejects concurrent requests.
    """
    cb = GeminiCircuitBreaker(failure_threshold=3, recovery_timeout=0.15)
    for _ in range(3):
        cb.record_failure(503)
    assert cb.state == "OPEN"

    time.sleep(0.18)

    # Acquire the single probe
    assert cb.can_execute() is True
    assert cb.probe_in_progress is True
    assert cb.state == "HALF_OPEN"

    # All concurrent requests fail fast
    for _ in range(5):
        assert cb.can_execute() is False

    # Canary probe fails
    cb.record_failure(503)

    # Circuit breaker is immediately reopened to OPEN
    assert cb.state == "OPEN"
    assert cb.probe_in_progress is False
    assert cb.consecutive_failures == 4
    # All subsequent requests are rejected
    assert cb.can_execute() is False

    # Wait for the new recovery timeout
    time.sleep(0.18)
    # New probe can be acquired
    assert cb.can_execute() is True
    assert cb.probe_in_progress is True


def test_gemini_circuit_breaker_high_concurrency_no_deadlocks():
    """
    Stress-tests GeminiCircuitBreaker under heavy multithreaded contention
    to verify strict thread-safety and absence of deadlocks.
    """
    cb = GeminiCircuitBreaker(failure_threshold=5, recovery_timeout=0.02)
    num_threads = 25
    iterations = 40
    deadlock_detected = False

    def stress_worker():
        for i in range(iterations):
            # Mix of operations
            if cb.can_execute():
                if i % 3 == 0:
                    cb.record_failure(503)
                else:
                    cb.record_success()
            else:
                _ = cb.state
                _ = cb.consecutive_failures

    threads = [threading.Thread(target=stress_worker) for _ in range(num_threads)]
    for t in threads:
        t.start()

    for t in threads:
        t.join(timeout=3.0)
        if t.is_alive():
            deadlock_detected = True

    assert not deadlock_detected, "Deadlock occurred during concurrent circuit breaker operations!"
    assert cb.state in ("CLOSED", "OPEN", "HALF_OPEN")


@patch("api.clients.gemini_client.requests.post")
def test_gemini_client_fallback_model_on_503(mock_post):
    """Verifies automatic failover to fallback_model when primary model exhausts 503 retries."""
    resp_503 = MagicMock()
    resp_503.status_code = 503
    resp_503.headers = {"content-type": "application/json"}
    resp_503.json.return_value = {"error": {"code": 503, "status": "UNAVAILABLE", "message": "Model overloaded"}}

    resp_200 = MagicMock()
    resp_200.status_code = 200
    resp_200.headers = {"content-type": "application/json"}
    resp_200.json.return_value = {
        "candidates": [{"content": {"parts": [{"text": '{"category": "roads"}'}]}}]
    }

    # Primary model fails twice (initial + 1 retry), fallback model succeeds on first attempt
    mock_post.side_effect = [resp_503, resp_503, resp_200]

    cb = GeminiCircuitBreaker(failure_threshold=5, recovery_timeout=30.0)
    client = ProductionGeminiClient(
        api_key="test-key",
        model="gemini-3.1-flash-lite",
        fallback_model="gemini-2.5-flash",
        max_retries=1,
        base_delay=0.0,
        circuit_breaker=cb,
        sleep_fn=lambda _: None,
    )

    result = client.generate(prompt="Test pothole")
    assert result.success is True
    assert result.model == "gemini-2.5-flash"
    assert mock_post.call_count == 3
    assert "gemini-3.1-flash-lite" in mock_post.call_args_list[0].args[0]
    assert "gemini-2.5-flash" in mock_post.call_args_list[2].args[0]

