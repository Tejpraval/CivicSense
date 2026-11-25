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
from api.config import GEMINI_BASE_URL, OLLAMA_BASE_URL
from api.services.vision_analyzer import ProductionVisionAnalyzer
from api.civicfix.client import CivicFixLLMClient
from api.services.classifier import ProductionClassifier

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


def test_gemini_base_url_propagation_vision_and_civicfix():
    """
    Regression Test: Proves VisionAnalyzer, CivicFixLLMClient, and Classifier receive
    GEMINI_BASE_URL (and not localhost:11434) when AI_PROVIDER=gemini.
    """
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}):
        # 1. Vision Analyzer
        vision_analyzer = ProductionVisionAnalyzer()
        assert isinstance(vision_analyzer.client, ProductionGeminiClient)
        assert vision_analyzer.client.base_url == GEMINI_BASE_URL
        assert "11434" not in vision_analyzer.client.base_url

        # 2. CivicFix LLM Client
        civicfix_client = CivicFixLLMClient()
        assert isinstance(civicfix_client.client, ProductionGeminiClient)
        assert civicfix_client.client.base_url == GEMINI_BASE_URL
        assert "11434" not in civicfix_client.client.base_url

        # 3. Classifier
        classifier = ProductionClassifier()
        assert isinstance(classifier.client, ProductionGeminiClient)
        assert classifier.client.base_url == GEMINI_BASE_URL
        assert "11434" not in classifier.client.base_url

        # 4. Direct factory calls
        assert get_inference_client(client_type="vision").base_url == GEMINI_BASE_URL
        assert get_inference_client(client_type="civicfix").base_url == GEMINI_BASE_URL
        assert get_inference_client(client_type="text").base_url == GEMINI_BASE_URL


def test_ollama_base_url_preserved_vision_and_civicfix():
    """
    Regression Test: Proves VisionAnalyzer, CivicFixLLMClient, and Classifier receive
    OLLAMA_BASE_URL when AI_PROVIDER=ollama.
    """
    with patch.dict(os.environ, {"AI_PROVIDER": "ollama"}):
        # 1. Vision Analyzer
        vision_analyzer = ProductionVisionAnalyzer()
        assert isinstance(vision_analyzer.client, ProductionOllamaClient)
        assert vision_analyzer.client.base_url == OLLAMA_BASE_URL
        assert vision_analyzer.client.base_url == "http://localhost:11434"

        # 2. CivicFix LLM Client
        civicfix_client = CivicFixLLMClient()
        assert isinstance(civicfix_client.client, ProductionOllamaClient)
        assert civicfix_client.client.base_url == OLLAMA_BASE_URL
        assert civicfix_client.client.base_url == "http://localhost:11434"

        # 3. Classifier
        classifier = ProductionClassifier()
        assert isinstance(classifier.client, ProductionOllamaClient)
        assert classifier.client.base_url == OLLAMA_BASE_URL
        assert classifier.client.base_url == "http://localhost:11434"

        # 4. Direct factory calls
        assert get_inference_client(client_type="vision").base_url == OLLAMA_BASE_URL
        assert get_inference_client(client_type="civicfix").base_url == OLLAMA_BASE_URL
        assert get_inference_client(client_type="text").base_url == OLLAMA_BASE_URL


def test_legacy_ollama_base_url_passed_to_gemini_does_not_poison_gemini():
    """
    Regression Test: Proves that if an explicit default Ollama base URL (e.g. http://localhost:11434)
    is passed into factory or services while AI_PROVIDER=gemini, it is safely ignored and Gemini
    still uses GEMINI_BASE_URL.
    """
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}):
        # Explicit OLLAMA_BASE_URL passed to factory
        client_vision = get_inference_client(client_type="vision", base_url="http://localhost:11434")
        assert client_vision.base_url == GEMINI_BASE_URL

        client_civicfix = get_inference_client(client_type="civicfix", base_url=OLLAMA_BASE_URL)
        assert client_civicfix.base_url == GEMINI_BASE_URL

        client_slash = get_inference_client(client_type="text", base_url="http://localhost:11434/")
        assert client_slash.base_url == GEMINI_BASE_URL

        # Explicit OLLAMA_BASE_URL passed to services
        vision_analyzer = ProductionVisionAnalyzer(base_url="http://localhost:11434")
        assert vision_analyzer.client.base_url == GEMINI_BASE_URL

        civicfix_client = CivicFixLLMClient(base_url=OLLAMA_BASE_URL)
        assert civicfix_client.client.base_url == GEMINI_BASE_URL


def test_custom_explicit_base_url_propagation():
    """
    Regression Test: Proves that explicitly configured custom proxy URLs are honored
    for both Gemini and Ollama.
    """
    # 1. Custom Gemini URL
    custom_gemini_url = "https://custom-gemini-proxy.internal/v1beta"
    with patch.dict(os.environ, {"AI_PROVIDER": "gemini", "GEMINI_API_KEY": "test-key"}):
        client_gemini = get_inference_client(client_type="vision", base_url=custom_gemini_url)
        assert client_gemini.base_url == custom_gemini_url

        vision_custom = ProductionVisionAnalyzer(base_url=custom_gemini_url)
        assert vision_custom.client.base_url == custom_gemini_url

    # 2. Custom Ollama URL
    custom_ollama_url = "http://remote-ollama-host:11434"
    with patch.dict(os.environ, {"AI_PROVIDER": "ollama"}):
        client_ollama = get_inference_client(client_type="vision", base_url=custom_ollama_url)
        assert client_ollama.base_url == custom_ollama_url

        vision_custom_ollama = ProductionVisionAnalyzer(base_url=custom_ollama_url)
        assert vision_custom_ollama.client.base_url == custom_ollama_url

        civicfix_custom_ollama = CivicFixLLMClient(base_url=custom_ollama_url)
        assert civicfix_custom_ollama.client.base_url == custom_ollama_url


def test_auto_provider_base_url_resolution():
    """
    Regression Test: Proves auto provider mode selects the correct base URL
    depending on GEMINI_API_KEY presence.
    """
    # Auto with key -> Gemini
    with patch.dict(os.environ, {"AI_PROVIDER": "auto", "GEMINI_API_KEY": "auto-gemini-key"}):
        analyzer = ProductionVisionAnalyzer()
        assert isinstance(analyzer.client, ProductionGeminiClient)
        assert analyzer.client.base_url == GEMINI_BASE_URL

        civicfix = CivicFixLLMClient()
        assert isinstance(civicfix.client, ProductionGeminiClient)
        assert civicfix.client.base_url == GEMINI_BASE_URL

    # Auto without key -> Ollama
    with patch.dict(os.environ, {"AI_PROVIDER": "auto", "GEMINI_API_KEY": ""}):
        analyzer = ProductionVisionAnalyzer()
        assert isinstance(analyzer.client, ProductionOllamaClient)
        assert analyzer.client.base_url == OLLAMA_BASE_URL

        civicfix = CivicFixLLMClient()
        assert isinstance(civicfix.client, ProductionOllamaClient)
        assert civicfix.client.base_url == OLLAMA_BASE_URL


def test_groq_provider_resolution_and_factory():
    """Verifies Groq / OpenAI-compatible provider resolution and model selection."""
    from api.clients.openai_compat_client import ProductionOpenAICompatibleClient

    with patch.dict(os.environ, {"AI_PROVIDER": "groq", "GROQ_API_KEY": "gsk_test_123"}):
        assert resolve_active_provider() == "groq"
        text_client = get_inference_client(client_type="text")
        vision_client = get_inference_client(client_type="vision")
        assert isinstance(text_client, ProductionOpenAICompatibleClient)
        assert text_client.api_key == "gsk_test_123"
        assert text_client.base_url == "https://api.groq.com/openai/v1"
        assert text_client.model == "llama-3.3-70b-versatile"
        assert vision_client.model == "meta-llama/llama-4-scout-17b-16e-instruct"

    # Auto mode selects groq when GEMINI_API_KEY is empty and GROQ_API_KEY is present
    with patch.dict(os.environ, {"AI_PROVIDER": "auto", "GEMINI_API_KEY": "", "GROQ_API_KEY": "gsk_auto"}):
        assert resolve_active_provider() == "groq"


def test_groq_readiness_and_generation():
    """Verifies /health/ready and ProductionOpenAICompatibleClient.generate (text + vision)."""
    from api.clients.openai_compat_client import ProductionOpenAICompatibleClient

    with patch.dict(os.environ, {"AI_PROVIDER": "groq", "GROQ_API_KEY": "gsk_test"}), \
         patch("api.clients.openai_compat_client.ProductionOpenAICompatibleClient.check_health", return_value=True):
        res = client.get("/health/ready")
        assert res.status_code == 200
        data = res.json()
        assert data["provider"] == "groq"
        assert data["openaiConnected"] is True
        assert data["ready"] is True

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "choices": [{"message": {"content": '{"category": "roads"}'}}],
        "usage": {"prompt_tokens": 12, "completion_tokens": 6},
    }
    with patch("api.clients.openai_compat_client.requests.post", return_value=mock_resp) as mock_post:
        compat_client = ProductionOpenAICompatibleClient(api_key="gsk_test", model="llama-3.3-70b-versatile")
        out = compat_client.generate(
            prompt="Pothole on Main St",
            system_prompt="Return JSON",
            images=[VALID_PNG_BASE64],
        )
        assert out.success is True
        assert out.raw_text == '{"category": "roads"}'
        sent_payload = mock_post.call_args.kwargs["json"]
        assert sent_payload["response_format"] == {"type": "json_object"}
        assert sent_payload["messages"][1]["content"][1]["type"] == "image_url"
