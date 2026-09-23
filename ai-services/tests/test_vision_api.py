"""
CivicSense Production Vision API Integration Tests

Validates POST /api/v1/vision/analyze endpoint:
1. Valid image analysis with mocked VLM inference
2. Missing image payload rejection (400/422)
3. Invalid image data rejection (unsupported/corrupt format) (400)
4. Malformed model JSON rejection (422)
5. Schema validation failure (missing required fields) (422)
6. Model timeout (504) and Ollama offline (503) error handling
7. No arbitrary filesystem path access (rejection of non-base64 / path traversal strings)
8. Multiple-image report (2-3 images) handling
"""

import sys
from pathlib import Path
import pytest
from unittest.mock import patch

# Ensure ai-services root is in Python sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from api.clients.ollama_client import GenerationResult

client = TestClient(app)

# Minimal valid 1x1 PNG Base64 string
VALID_PNG_BASE64 = (
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII="
)

# Minimal valid 1x1 JPEG Base64 string
VALID_JPEG_BASE64 = (
    "/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA="
)

MOCK_VLM_SUCCESS_JSON = """{
  "summary": "The photo shows a deep asphalt crater in the center lane of the road with visible debris.",
  "relevance": "RELEVANT",
  "detected_issue": "pothole",
  "suggested_category": "roads",
  "category_matches_report": true,
  "contradiction_detected": false,
  "contradiction_reason": null,
  "attributes": [
    {
      "name": "standing_water",
      "value": false,
      "confidence": 0.95
    },
    {
      "name": "severe_cratering",
      "value": true,
      "confidence": 0.90
    }
  ],
  "quality": {
    "usability": "USABLE",
    "is_blurry": false,
    "is_low_light": false,
    "is_obstructed": false,
    "quality_notes": null
  },
  "confidence": 0.92,
  "uncertainty_notes": null
}"""


@patch("api.services.vision_analyzer.ProductionOllamaClient.generate")
def test_vision_analyze_success(mock_generate):
    """Test 1: Valid image analysis returns 200 with structured vision analysis."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llava:7b",
        raw_text=MOCK_VLM_SUCCESS_JSON,
    )

    payload = {
        "report_id": "rep_12345",
        "title": "Severe Pothole on 5th Main",
        "description": "Large asphalt crater causing vehicles to swerve.",
        "category": "roads",
        "images": [
            {"data": VALID_PNG_BASE64, "mime_type": "image/png"}
        ],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    analysis = data["analysis"]
    assert analysis["status"] == "completed"
    assert analysis["relevance"] == "RELEVANT"
    assert analysis["suggested_category"] == "roads"
    assert analysis["category_matches_report"] is True
    assert analysis["contradiction_detected"] is False
    assert analysis["detected_issue"] == "pothole"
    assert analysis["quality"]["usability"] == "USABLE"
    assert analysis["confidence"] == 0.92
    assert len(analysis["attributes"]) == 2
    assert analysis["model"] == "llava:7b"
    assert analysis["prompt_version"] == "vision-v1"


def test_vision_analyze_missing_images():
    """Test 2: Request without images is rejected with 422 Unprocessable Entity."""
    payload = {
        "report_id": "rep_12345",
        "title": "Pothole",
        "description": "Description without image",
        "category": "roads",
        "images": [],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 422


def test_vision_analyze_invalid_image_format():
    """Test 3: Corrupted or non-image Base64 data is rejected with 400 Bad Request."""
    # Base64 string of plain text "Hello World this is not an image at all"
    invalid_b64 = "SGVsbG8gV29ybGQgdGhpcyBpcyBub3QgYW4gaW1hZ2UgYXQgYWxs"
    payload = {
        "title": "Broken Drain",
        "description": "Water overflowing onto road",
        "category": "drainage",
        "images": [
            {"data": invalid_b64, "mime_type": "image/jpeg"}
        ],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 400
    assert "Invalid Image Input" in response.json()["detail"]


@patch("api.services.vision_analyzer.ProductionOllamaClient.generate")
def test_vision_analyze_malformed_model_json(mock_generate):
    """Test 4: Non-JSON raw output from VLM is caught and returned as 422."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llava:7b",
        raw_text="I can see a road with a pothole. Here is my analysis in text format.",
    )

    payload = {
        "title": "Pothole",
        "description": "Road damage",
        "category": "roads",
        "images": [
            {"data": VALID_PNG_BASE64, "mime_type": "image/png"}
        ],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 422
    assert "Vision Output Validation Error" in response.json()["detail"]


@patch("api.services.vision_analyzer.ProductionOllamaClient.generate")
def test_vision_analyze_schema_validation_failure(mock_generate):
    """Test 5: Model output missing required fields (e.g. summary or relevance) returns 422."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llava:7b",
        raw_text='{"suggested_category": "roads", "confidence": 0.9}',  # Missing summary and relevance
    )

    payload = {
        "title": "Pothole",
        "description": "Road damage",
        "category": "roads",
        "images": [
            {"data": VALID_PNG_BASE64, "mime_type": "image/png"}
        ],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 422
    assert "Vision Output Validation Error" in response.json()["detail"]


@patch("api.services.vision_analyzer.ProductionOllamaClient.generate")
def test_vision_analyze_timeout_and_offline(mock_generate):
    """Test 6: Handles VLM timeout (504) and Ollama connection error (503)."""
    # Test 6a: Timeout
    mock_generate.return_value = GenerationResult(
        success=False,
        model="llava:7b",
        error_message="Inference request timed out after 45s",
    )

    payload = {
        "title": "Pothole",
        "description": "Road damage",
        "category": "roads",
        "images": [{"data": VALID_PNG_BASE64, "mime_type": "image/png"}],
    }

    resp_timeout = client.post("/api/v1/vision/analyze", json=payload)
    assert resp_timeout.status_code == 504
    assert "Vision Service Timeout" in resp_timeout.json()["detail"]

    # Test 6b: Connection Refused
    mock_generate.return_value = GenerationResult(
        success=False,
        model="llava:7b",
        error_message="Could not connect to Ollama daemon at http://localhost:11434",
    )

    resp_offline = client.post("/api/v1/vision/analyze", json=payload)
    assert resp_offline.status_code == 503
    assert "Vision Service Unavailable" in resp_offline.json()["detail"]


def test_vision_analyze_path_traversal_rejection():
    """Test 7: Arbitrary filesystem paths or path traversal attempts are rejected."""
    # Attempting to supply a file path instead of base64 data
    payload = {
        "title": "Pothole",
        "description": "Road damage",
        "category": "roads",
        "images": [
            {"data": "../../../../etc/passwd", "mime_type": "image/jpeg"}
        ],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 400
    assert "Invalid Image Input" in response.json()["detail"]


@patch("api.services.vision_analyzer.ProductionOllamaClient.generate")
def test_vision_analyze_multiple_images(mock_generate):
    """Test 8: Handles multiple images (up to 3) in a consolidated analysis."""
    mock_generate.return_value = GenerationResult(
        success=True,
        model="llava:7b",
        raw_text=MOCK_VLM_SUCCESS_JSON,
    )

    payload = {
        "report_id": "rep_multi_img",
        "title": "Large Overflowing Garbage Dump",
        "description": "Trash scattered across street and sidewalk from multiple angles.",
        "category": "garbage",
        "images": [
            {"data": VALID_PNG_BASE64, "mime_type": "image/png"},
            {"data": VALID_JPEG_BASE64, "mime_type": "image/jpeg"},
            {"data": VALID_PNG_BASE64, "mime_type": "image/png"},
        ],
    }

    response = client.post("/api/v1/vision/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True

    # Verify that mock_generate was invoked with all 3 base64 image strings
    called_kwargs = mock_generate.call_args.kwargs
    assert "images" in called_kwargs
    assert len(called_kwargs["images"]) == 3
