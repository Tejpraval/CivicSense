"""
Unit & Integration Tests for M4C.5 Resolution Evidence Vision Subsystem
"""

import sys
from pathlib import Path
import base64
import pytest
from unittest.mock import MagicMock, patch

AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from api.clients.ollama_client import GenerationResult
from api.schemas import ResolutionVisionRequest, VisionImagePayload
from api.services.vision_analyzer import (
    ProductionVisionAnalyzer,
    validate_and_decode_base64_image,
)

# 1x1 Transparent PNG for testing
TINY_PNG_BYTES = (
    b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
    b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\rIDATx\x9cc\xf8\xff\xff"
    b"?\x03\x05\x00\x18\x05\x00\x01e\r\n-\x00\x00\x00\x00IEND\xaeB`\x82"
)
TINY_PNG_B64 = base64.b64encode(TINY_PNG_BYTES).decode("ascii")

# 1x1 JPEG minimal
TINY_JPEG_BYTES = (
    b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00`\x00`\x00\x00"
    b"\xff\xdb\x00C\x00\x08\x06\x06\x07\x06\x05\x08\x07\x07\x07\t\t\x08\n\x0c"
    b"\x14\r\x0c\x0b\x0b\x0c\x19\x12\x13\x0f\x14\x1d\x1a\x1f\x1e\x1d\x1a\x1c"
    b"\x1c $.' \",#\x1c\x1c(7),01444\x1f'9=82<.342\xff\xc0\x00\x0b\x08\x00"
    b"\x01\x00\x01\x01\x01\x11\x00\xff\xc4\x00\x1f\x00\x00\x01\x05\x01\x01"
    b"\x01\x01\x01\x01\x00\x00\x00\x00\x00\x00\x00\x00\x01\x02\x03\x04\x05"
    b"\x06\x07\x08\t\n\x0b\xff\xda\x00\x08\x01\x01\x00\x00?\x00\xbf\x00\xff\xd9"
)
TINY_JPEG_B64 = base64.b64encode(TINY_JPEG_BYTES).decode("ascii")

client = TestClient(app)
AUTH_HEADERS = {"Authorization": "Bearer test-internal-service-key-12345"}


class TestResolutionVisionAnalyzer:
    """Test ProductionVisionAnalyzer.analyze_resolution logic."""

    def test_paired_before_after_analysis_success(self):
        mock_client = MagicMock()
        mock_client.generate.return_value = GenerationResult(
            success=True,
            model="llava:7b",
            raw_text="""
            {
                "summary": "The after photo shows a newly compacted bituminous asphalt patch over the pothole.",
                "detected_issue": "Large asphalt pothole",
                "detected_fix": "Bituminous asphalt patch leveled with road surface",
                "is_plausible_fix": true,
                "confidence": 0.92,
                "quality": {
                    "usability": "USABLE",
                    "is_blurry": false,
                    "is_low_light": false,
                    "is_obstructed": false,
                    "quality_notes": null
                },
                "relevance": "RELEVANT",
                "contradiction_detected": false,
                "contradiction_reason": null,
                "uncertainty_notes": null
            }
            """,
        )

        analyzer = ProductionVisionAnalyzer(custom_client=mock_client)
        req = ResolutionVisionRequest(
            category="roads",
            title="Massive Pothole on 5th Main",
            description="Deep crater in central lane",
            work_summary="Patched with 50kg asphalt mix and leveled",
            before_images=[VisionImagePayload(data=TINY_PNG_B64)],
            after_images=[VisionImagePayload(data=TINY_JPEG_B64)],
        )

        analysis = analyzer.analyze_resolution(req)
        assert analysis.status == "completed"
        assert analysis.relevance == "RELEVANT"
        assert analysis.is_plausible_fix is True
        assert analysis.confidence == 0.92
        assert analysis.quality.usability == "USABLE"
        assert analysis.detected_fix == "Bituminous asphalt patch leveled with road surface"
        assert analysis.model == "llava:7b"
        assert analysis.prompt_version == "m4c5-resolution-v1"

    def test_after_only_analysis_success(self):
        mock_client = MagicMock()
        mock_client.generate.return_value = GenerationResult(
            success=True,
            model="llava:7b",
            raw_text="""
            {
                "summary": "The photo shows the storm drain inlet clear of leaves and debris with iron grate in place.",
                "detected_issue": null,
                "detected_fix": "Cleared drainage grate",
                "is_plausible_fix": true,
                "confidence": 0.88,
                "quality": {
                    "usability": "USABLE",
                    "is_blurry": false,
                    "is_low_light": false,
                    "is_obstructed": false,
                    "quality_notes": null
                },
                "relevance": "RELEVANT",
                "contradiction_detected": false,
                "contradiction_reason": null,
                "uncertainty_notes": null
            }
            """,
        )

        analyzer = ProductionVisionAnalyzer(custom_client=mock_client)
        req = ResolutionVisionRequest(
            category="drainage",
            title="Blocked drain",
            description="Standing water",
            work_summary="Removed mud and leaves",
            before_images=[],
            after_images=[VisionImagePayload(data=TINY_PNG_B64)],
        )

        analysis = analyzer.analyze_resolution(req)
        assert analysis.status == "completed"
        assert analysis.is_plausible_fix is True
        assert analysis.confidence == 0.88

    def test_unusable_image_quality_handling(self):
        mock_client = MagicMock()
        mock_client.generate.return_value = GenerationResult(
            success=True,
            model="llava:7b",
            raw_text="""
            {
                "summary": "The image is completely pitch black with motion blur.",
                "detected_issue": null,
                "detected_fix": null,
                "is_plausible_fix": null,
                "confidence": 0.25,
                "quality": {
                    "usability": "UNUSABLE",
                    "is_blurry": true,
                    "is_low_light": true,
                    "is_obstructed": false,
                    "quality_notes": "Extreme darkness and motion blur"
                },
                "relevance": "AMBIGUOUS",
                "contradiction_detected": false,
                "contradiction_reason": null,
                "uncertainty_notes": "Cannot determine fix due to unreadable image"
            }
            """,
        )

        analyzer = ProductionVisionAnalyzer(custom_client=mock_client)
        req = ResolutionVisionRequest(
            category="streetlights",
            title="Replaced street lamp",
            description="Light was broken",
            work_summary="Replaced LED fixture",
            before_images=[],
            after_images=[VisionImagePayload(data=TINY_PNG_B64)],
        )

        analysis = analyzer.analyze_resolution(req)
        assert analysis.quality.usability == "UNUSABLE"
        assert analysis.confidence < 0.60
        assert analysis.is_plausible_fix is None

    def test_contradiction_detection_signal(self):
        mock_client = MagicMock()
        mock_client.generate.return_value = GenerationResult(
            success=True,
            model="llava:7b",
            raw_text="""
            {
                "summary": "The photo depicts an untouched deep crater in the road with standing water.",
                "detected_issue": "Unrepaired large pothole",
                "detected_fix": null,
                "is_plausible_fix": false,
                "confidence": 0.89,
                "quality": {
                    "usability": "USABLE",
                    "is_blurry": false,
                    "is_low_light": false,
                    "is_obstructed": false,
                    "quality_notes": null
                },
                "relevance": "RELEVANT",
                "contradiction_detected": true,
                "contradiction_reason": "Worker claims pothole was paved, but photo shows the exact open cavity unrepaired",
                "uncertainty_notes": null
            }
            """,
        )

        analyzer = ProductionVisionAnalyzer(custom_client=mock_client)
        req = ResolutionVisionRequest(
            category="roads",
            title="Pothole on 3rd Ave",
            description="Large hole",
            work_summary="Filled with asphalt",
            after_images=[VisionImagePayload(data=TINY_PNG_B64)],
        )

        analysis = analyzer.analyze_resolution(req)
        assert analysis.contradiction_detected is True
        assert analysis.is_plausible_fix is False


class TestResolutionVisionRouter:
    """Test FastAPI /api/v1/vision/compare-resolution endpoint."""

    @patch("api.routers.classify.AI_SERVICE_TOKEN", "test-secret-token")
    def test_unauthorized_request_rejected_401(self):
        payload = {
            "category": "roads",
            "title": "Pothole",
            "description": "Crater",
            "work_summary": "Fixed",
            "after_images": [{"data": TINY_PNG_B64, "mime_type": "image/png"}],
        }
        res = client.post("/api/v1/vision/compare-resolution", json=payload)
        assert res.status_code == 401

    @patch("api.routers.classify.AI_SERVICE_TOKEN", "test-secret-token")
    def test_invalid_service_token_rejected_403(self):
        payload = {
            "category": "roads",
            "title": "Pothole",
            "description": "Crater",
            "work_summary": "Fixed",
            "after_images": [{"data": TINY_PNG_B64, "mime_type": "image/png"}],
        }
        res = client.post(
            "/api/v1/vision/compare-resolution",
            json=payload,
            headers={"Authorization": "Bearer wrong-token-xyz"},
        )
        assert res.status_code == 403

    def test_invalid_magic_bytes_rejected_400(self):
        fake_b64 = base64.b64encode(b"THIS_IS_NOT_AN_IMAGE_FILE_BUFFER").decode("ascii")
        payload = {
            "category": "roads",
            "title": "Pothole",
            "description": "Crater",
            "work_summary": "Fixed",
            "after_images": [{"data": fake_b64, "mime_type": "image/png"}],
        }
        res = client.post(
            "/api/v1/vision/compare-resolution",
            json=payload,
            headers=AUTH_HEADERS,
        )
        assert res.status_code == 400
        assert "Invalid Image Input" in res.json()["detail"]
