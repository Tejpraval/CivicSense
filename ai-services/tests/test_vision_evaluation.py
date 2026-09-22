"""
Unit Tests for Vision AI Evaluation Harness and Multimodal Ollama Client

Covers:
1. Image loading and base64 encoding
2. Magic number format validation (JPEG, PNG, WebP)
3. Malformed and corrupted image handling
4. OllamaClient vision request construction (with images)
5. OllamaClient text-only backward compatibility (without images)
6. Vision JSON response parsing & Markdown fence stripping
7. Strict VisionAnalysisResult schema validation
8. 50-case pilot dataset loader and schema adherence
9. Metric calculation utilities (accuracy, F1, contradiction, latency)
10. Evaluation runner image-presence guarding
"""

import sys
import json
import base64
from pathlib import Path
import pytest
from unittest.mock import patch, MagicMock

# Ensure ai-services root is in sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from evaluation.clients.ollama_client import OllamaClient, GenerationResult
from evaluation.utils.image_utils import (
    load_image_bytes,
    encode_image_to_base64,
    encode_image_file_to_base64,
    validate_image_file,
    detect_image_format,
    get_image_metadata,
)
from evaluation.dataset.vision_dataset import (
    VisionDatasetLoader,
    VisionTestCase,
    VisionGroundTruth,
    AssociatedReport,
)
from evaluation.prompts.vision_prompts import (
    build_vision_evaluation_prompt,
    VISION_SYSTEM_PROMPT,
)
from evaluation.evaluators.vision_metrics import (
    parse_vision_json,
    validate_vision_schema,
    calculate_vision_metrics,
)
from evaluation.evaluators.vision_runner import (
    VisionEvaluationRunner,
    VisionCaseEvaluationResult,
)


# =====================================================================
# Fixtures for Safe Local Testing
# =====================================================================

@pytest.fixture
def sample_jpeg_path(tmp_path):
    """Creates a minimal valid JPEG file using standard JPEG header."""
    file_path = tmp_path / "test_sample.jpg"
    # Minimal valid JPEG binary content (SOI, DQT, DHT, SOF0, SOS, EOI)
    jpeg_bytes = (
        b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x01\x00`\x00`\x00\x00"
        b"\xff\xdb\x00C\x00\x08\x06\x06\x07\x06\x05\x08\x07\x07\x07\t\t"
        b"\x08\n\x0c\x14\r\x0c\x0b\x0b\x0c\x19\x12\x13\x0f\x14\x1d\x1a"
        b"\x1f\x1e\x1d\x1a\x1c\x1c $.' \",#\x1c\x1c(7),01444\x1f'9=82<.342"
        b"\xff\xc0\x00\x0b\x08\x00\x01\x00\x01\x01\x01\x11\x00"
        b"\xff\xc4\x00\x1f\x00\x00\x01\x05\x01\x01\x01\x01\x01\x01\x00\x00"
        b"\x00\x00\x00\x00\x00\x00\x01\x02\x03\x04\x05\x06\x07\x08\t\n\x0b"
        b"\xff\xda\x00\x08\x01\x01\x00\x00?\x00\xbf\x00\xff\xd9"
    )
    file_path.write_bytes(jpeg_bytes)
    return file_path


@pytest.fixture
def sample_png_path(tmp_path):
    """Creates a minimal valid 1x1 PNG file."""
    file_path = tmp_path / "test_sample.png"
    # 1x1 transparent PNG bytes
    png_bytes = (
        b"\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01"
        b"\x08\x06\x00\x00\x00\x1f\x15c4\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05"
        b"\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82"
    )
    file_path.write_bytes(png_bytes)
    return file_path


# =====================================================================
# 1. Image Loading and Base64 Utilities
# =====================================================================

def test_load_image_bytes_success(sample_jpeg_path):
    data = load_image_bytes(sample_jpeg_path)
    assert len(data) > 0
    assert data.startswith(b"\xff\xd8\xff")


def test_encode_image_to_base64():
    raw = b"CivicSenseImageData"
    b64 = encode_image_to_base64(raw)
    assert isinstance(b64, str)
    assert base64.b64decode(b64) == raw


def test_encode_image_file_to_base64(sample_png_path):
    b64_str = encode_image_file_to_base64(sample_png_path)
    decoded = base64.b64decode(b64_str)
    assert decoded.startswith(b"\x89PNG\r\n\x1a\n")


def test_image_metadata_extraction(sample_jpeg_path):
    meta = get_image_metadata(sample_jpeg_path)
    assert meta["filename"] == "test_sample.jpg"
    assert meta["detected_format"] == "jpeg"
    assert meta["mime_type"] == "image/jpeg"
    assert meta["size_bytes"] > 0


# =====================================================================
# 2. Image Validation & Malformed File Handling
# =====================================================================

def test_validate_image_file_valid_jpeg(sample_jpeg_path):
    is_valid, err = validate_image_file(sample_jpeg_path)
    assert is_valid is True
    assert err is None


def test_validate_image_file_valid_png(sample_png_path):
    is_valid, err = validate_image_file(sample_png_path)
    assert is_valid is True
    assert err is None


def test_validate_image_file_nonexistent():
    is_valid, err = validate_image_file("C:/non/existent/path/image.jpg")
    assert is_valid is False
    assert "does not exist" in err


def test_validate_image_file_empty(tmp_path):
    empty_file = tmp_path / "empty.jpg"
    empty_file.write_bytes(b"")
    is_valid, err = validate_image_file(empty_file)
    assert is_valid is False
    assert "empty" in err.lower()


def test_validate_image_file_disallowed_extension(tmp_path):
    txt_file = tmp_path / "document.pdf"
    txt_file.write_bytes(b"Fake PDF Content")
    is_valid, err = validate_image_file(txt_file)
    assert is_valid is False
    assert "Disallowed file extension" in err


def test_validate_image_file_spoofed_content(tmp_path):
    # Extension says .jpg, but content is text
    fake_jpg = tmp_path / "malicious.jpg"
    fake_jpg.write_bytes(b"Plain text file claiming to be JPEG")
    is_valid, err = validate_image_file(fake_jpg)
    assert is_valid is False
    assert "binary signature does not match" in err


# =====================================================================
# 3. OllamaClient Multimodal Request Construction
# =====================================================================

def test_ollama_client_vision_request_construction():
    client = OllamaClient(base_url="http://localhost:11434")
    fake_b64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII="

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "response": '{"summary": "pothole detected", "relevance": "RELEVANT"}',
        "prompt_eval_count": 45,
        "eval_count": 30,
        "total_duration": 120000000,
    }

    with patch("requests.post", return_value=mock_resp) as mock_post:
        result = client.generate_vision(
            model="qwen2.5-vl:7b",
            prompt="Analyze this civic photo.",
            images=[fake_b64],
            system_prompt="Test System",
        )

        assert result.success is True
        assert result.model == "qwen2.5-vl:7b"
        assert "pothole" in result.raw_text

        # Verify request payload sent to Ollama
        call_args = mock_post.call_args
        assert call_args is not None
        payload = call_args[1]["json"]
        assert payload["model"] == "qwen2.5-vl:7b"
        assert payload["prompt"] == "Analyze this civic photo."
        assert payload["system"] == "Test System"
        assert "images" in payload
        assert payload["images"] == [fake_b64]


def test_ollama_client_text_only_backward_compatibility():
    """Confirms text-only generate() does NOT add 'images' key into payload."""
    client = OllamaClient(base_url="http://localhost:11434")

    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {
        "response": '{"category": "roads"}',
        "prompt_eval_count": 20,
        "eval_count": 10,
        "total_duration": 50000000,
    }

    with patch("requests.post", return_value=mock_resp) as mock_post:
        result = client.generate(
            model="llama3.2:3b",
            prompt="Classify this complaint text.",
            system_prompt="Text System",
        )

        assert result.success is True
        payload = mock_post.call_args[1]["json"]
        assert "images" not in payload
        assert payload["model"] == "llama3.2:3b"


# =====================================================================
# 4. Response Parsing & Schema Validation
# =====================================================================

def test_parse_vision_json_clean():
    raw = '{"summary": "Pothole on asphalt road.", "relevance": "RELEVANT"}'
    is_valid, data, err = parse_vision_json(raw)
    assert is_valid is True
    assert data["relevance"] == "RELEVANT"
    assert err == ""


def test_parse_vision_json_markdown_wrapped():
    raw = """```json
    {
      "summary": "Overflowing dumpster.",
      "relevance": "RELEVANT",
      "suggested_category": "garbage"
    }
    ```"""
    is_valid, data, err = parse_vision_json(raw)
    assert is_valid is True
    assert data["suggested_category"] == "garbage"


def test_parse_vision_json_regex_fallback():
    raw = 'Here is the analysis:\n{"summary": "Broken street lamp.", "relevance": "RELEVANT"}\nHope this helps!'
    is_valid, data, err = parse_vision_json(raw)
    assert is_valid is True
    assert data["summary"] == "Broken street lamp."


def test_parse_vision_json_invalid():
    raw = "Not JSON at all"
    is_valid, data, err = parse_vision_json(raw)
    assert is_valid is False
    assert data is None
    assert "JSONDecodeError" in err


def test_validate_vision_schema_valid():
    valid_data = {
        "summary": "Deep pothole on road lane.",
        "relevance": "RELEVANT",
        "detected_issue": "pothole",
        "suggested_category": "roads",
        "category_matches_report": True,
        "contradiction_detected": False,
        "attributes": [{"name": "standing_water", "value": False, "confidence": 0.9}],
        "quality": {"usability": "USABLE"},
        "confidence": 0.95
    }
    is_compliant, errors = validate_vision_schema(valid_data)
    assert is_compliant is True
    assert len(errors) == 0


def test_validate_vision_schema_invalid():
    # Missing required fields, invalid relevance, confidence out of range
    invalid_data = {
        "summary": "Some text",
        "relevance": "NOT_A_VALID_RELEVANCE",
        "quality": {"usability": "INVALID_QUALITY"},
        "confidence": 1.85,
        "suggested_category": "unknown_cat_xyz"
    }
    is_compliant, errors = validate_vision_schema(invalid_data)
    assert is_compliant is False
    assert any("relevance" in e.lower() for e in errors)
    assert any("quality" in e.lower() or "usability" in e.lower() for e in errors)
    assert any("confidence" in e.lower() for e in errors)
    assert any("suggested_category" in e.lower() for e in errors)


# =====================================================================
# 5. Dataset Loader and Pilot Benchmark Adherence
# =====================================================================

def test_vision_pilot_dataset_loader():
    loader = VisionDatasetLoader()
    assert loader.total_cases == 50

    # Test filtering by canonical categories
    road_cases = loader.filter_cases(category_bucket="roads")
    assert len(road_cases) == 5

    garbage_cases = loader.filter_cases(category_bucket="garbage")
    assert len(garbage_cases) == 5

    drainage_cases = loader.filter_cases(category_bucket="drainage")
    assert len(drainage_cases) == 5

    water_cases = loader.filter_cases(category_bucket="water")
    assert len(water_cases) == 5

    streetlight_cases = loader.filter_cases(category_bucket="streetlights")
    assert len(streetlight_cases) == 5

    footpath_cases = loader.filter_cases(category_bucket="footpaths")
    assert len(footpath_cases) == 5

    degraded_cases = loader.filter_cases(case_type="degraded_quality")
    assert len(degraded_cases) == 8

    irrelevant_cases = loader.filter_cases(case_type="irrelevant")
    assert len(irrelevant_cases) == 6

    contradictory_cases = loader.filter_cases(case_type="contradictory")
    assert len(contradictory_cases) == 3

    ambiguous_cases = loader.filter_cases(case_type="ambiguous")
    assert len(ambiguous_cases) == 3


def test_vision_dataset_case_query():
    loader = VisionDatasetLoader()
    case_001 = loader.get_case("VIS-PILOT-001")
    assert case_001 is not None
    assert case_001.case_id == "VIS-PILOT-001"
    assert case_001.associated_report.category == "roads"
    assert case_001.ground_truth.canonical_category == "roads"
    assert case_001.ground_truth.relevance == "RELEVANT"
    assert case_001.placeholder is False


def test_vision_asset_availability_audit():
    loader = VisionDatasetLoader()
    status = loader.check_asset_availability()
    assert status["total_cases"] == 50
    # All 50 real assets have now been curated and verified
    assert status["available_count"] == 50
    assert status["missing_count"] == 0
    assert len(status["missing_cases"]) == 0


# =====================================================================
# 6. Vision Evaluation Metrics Computation
# =====================================================================

def test_calculate_vision_metrics():
    mock_records = [
        # Case 1: Accurate road pothole
        {
            "success": True,
            "latency_ms": 1500.0,
            "raw_text": json.dumps({
                "summary": "Pothole visible on roadway.",
                "relevance": "RELEVANT",
                "detected_issue": "pothole",
                "suggested_category": "roads",
                "category_matches_report": True,
                "contradiction_detected": False,
                "attributes": [{"name": "standing_water", "value": False}],
                "quality": {"usability": "USABLE"},
                "confidence": 0.90
            }),
            "ground_truth": {
                "relevance": "RELEVANT",
                "canonical_category": "roads",
                "contradiction": False,
                "usability": "USABLE"
            }
        },
        # Case 2: Accurate irrelevant detection
        {
            "success": True,
            "latency_ms": 1200.0,
            "raw_text": json.dumps({
                "summary": "Living room sofa indoor.",
                "relevance": "IRRELEVANT",
                "detected_issue": None,
                "suggested_category": "other",
                "category_matches_report": False,
                "contradiction_detected": True,
                "attributes": [],
                "quality": {"usability": "USABLE"},
                "confidence": 0.95
            }),
            "ground_truth": {
                "relevance": "IRRELEVANT",
                "canonical_category": "other",
                "contradiction": True,
                "usability": "USABLE"
            }
        },
        # Case 3: Contradiction accurately flagged
        {
            "success": True,
            "latency_ms": 1800.0,
            "raw_text": json.dumps({
                "summary": "Dumpster overflow despite road complaint.",
                "relevance": "RELEVANT",
                "detected_issue": "garbage overflow",
                "suggested_category": "garbage",
                "category_matches_report": False,
                "contradiction_detected": True,
                "attributes": [],
                "quality": {"usability": "USABLE"},
                "confidence": 0.85
            }),
            "ground_truth": {
                "relevance": "RELEVANT",
                "canonical_category": "garbage",
                "contradiction": True,
                "usability": "USABLE"
            }
        }
    ]

    metrics = calculate_vision_metrics(mock_records)
    assert metrics.total_evaluated == 3
    assert metrics.successful_inferences == 3
    assert metrics.failed_inferences == 0
    assert metrics.json_validity_rate == 1.0
    assert metrics.schema_conformance_rate == 1.0
    assert metrics.relevance_accuracy == 1.0
    assert metrics.contradiction_precision == 1.0
    assert metrics.contradiction_recall == 1.0
    assert metrics.usability_accuracy == 1.0
    assert metrics.latency_mean_ms == 1500.0
    assert metrics.latency_p50_ms == 1500.0


# =====================================================================
# 7. Evaluation Runner Skeleton & Missing Asset Guarding
# =====================================================================

def test_runner_skips_missing_image_asset(tmp_path):
    loader = VisionDatasetLoader(images_dir=tmp_path)
    runner = VisionEvaluationRunner(
        model_name="qwen2.5vl:7b",
        dataset_loader=loader
    )

    case = loader.get_case("VIS-PILOT-001")
    assert case is not None

    result = runner.evaluate_case(case)
    # Image file does not exist in tmp_path, must cleanly skip without attempting network call
    assert result.status == "SKIPPED_MISSING_IMAGE"
    assert "missing on disk" in result.error_message


def test_runner_benchmark_execution_with_missing_images(tmp_path):
    loader = VisionDatasetLoader(images_dir=tmp_path)
    runner = VisionEvaluationRunner(
        model_name="qwen2.5vl:3b",
        dataset_loader=loader
    )

    report = runner.run_benchmark(max_cases=3)
    assert report.model == "qwen2.5vl:3b"
    assert report.total_cases_configured == 3
    assert report.cases_evaluated == 0
    assert report.cases_skipped_missing_image == 3
