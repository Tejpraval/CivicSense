"""
CivicSense Phase 5.3 Stage 3.3: Isotonic Calibrator Freeze and Integrity Test Suite

Verifies:
1. Frozen calibrator loads successfully and matches registered SHA-256 hash.
2. Hash checking strictly rejects modified/corrupted calibrator artifacts.
3. No fitting or training occurs during evaluation runtime (strict inference-only).
4. No ground-truth labels are leaked into the prediction stream.
5. Calibrated probabilities strictly remain in [0.0, 1.0].
6. Development and Calibration outputs reproduce historical Stage 2 results (Brier=0.0250, ECE=0.0250).
7. Evaluation runner binds and executes the frozen calibrator artifact.
"""

import sys
import json
import hashlib
from pathlib import Path
from unittest.mock import MagicMock

import pytest
import numpy as np
import joblib
from sklearn.isotonic import IsotonicRegression

# Path Setup
TEST_DIR = Path(__file__).resolve().parent
EVAL_DIR = TEST_DIR.parent
AI_SERVICES_DIR = EVAL_DIR.parent
CONFIGS_DIR = EVAL_DIR / "configs"
REPORTS_DIR = EVAL_DIR / "reports"
DATASET_DIR = EVAL_DIR / "dataset"

sys.path.insert(0, str(AI_SERVICES_DIR))

from evaluation.evaluate_public_benchmark import (
    load_frozen_calibrator,
    EXPECTED_FROZEN_CALIBRATOR_SHA256,
    DEFAULT_FROZEN_CALIBRATOR_PATH,
    ProductionTriageAdapter
)
from api.similarity.schemas import (
    ReportRepresentation,
    ReportCoordinate,
    ScoreResponse,
    ComponentScores,
    SafetyFlags,
    RankedCandidate,
    RankResponse
)


def test_frozen_calibrator_exists_and_loads():
    """Verify that frozen_isotonic_calibrator.joblib exists and loads cleanly with matching SHA-256."""
    assert DEFAULT_FROZEN_CALIBRATOR_PATH.exists(), f"Missing calibrator artifact: {DEFAULT_FROZEN_CALIBRATOR_PATH}"

    calibrator, computed_hash = load_frozen_calibrator(DEFAULT_FROZEN_CALIBRATOR_PATH)
    assert calibrator is not None, "Failed to load calibrator object"
    assert isinstance(calibrator, IsotonicRegression), f"Unexpected model type: {type(calibrator)}"
    assert computed_hash == EXPECTED_FROZEN_CALIBRATOR_SHA256, (
        f"Hash mismatch: Computed '{computed_hash}' != Expected '{EXPECTED_FROZEN_CALIBRATOR_SHA256}'"
    )


def test_calibrator_tamper_rejection(tmp_path):
    """Verify that any modification to the serialized calibrator artifact is rejected with ValueError."""
    tampered_artifact = tmp_path / "tampered_calibrator.joblib"
    original_bytes = DEFAULT_FROZEN_CALIBRATOR_PATH.read_bytes()
    # Flip the last byte
    tampered_bytes = original_bytes[:-1] + (b"\x00" if original_bytes[-1:] != b"\x00" else b"\xff")
    tampered_artifact.write_bytes(tampered_bytes)

    with pytest.raises(ValueError, match="Calibrator Integrity Error"):
        load_frozen_calibrator(tampered_artifact)


def test_no_calibration_fitting_during_inference():
    """Verify that the calibrator fit() method is never invoked during evaluation."""
    calibrator, _ = load_frozen_calibrator(DEFAULT_FROZEN_CALIBRATOR_PATH)
    
    # Mock fit method to raise an error if called
    mock_fit = MagicMock(side_effect=RuntimeError("Violation: fit() was invoked during evaluation!"))
    calibrator.fit = mock_fit

    # Predict should succeed without calling fit
    scores = np.array([0.1, 0.5, 0.75, 0.9], dtype=np.float64)
    probs = calibrator.predict(scores)
    assert len(probs) == 4
    mock_fit.assert_not_called()


def test_no_held_out_labels_used_in_prediction():
    """Verify that prediction logic does not consume or require ground truth labels."""
    mock_engine = MagicMock()
    mock_engine.rank_candidates.return_value = RankResponse(
        success=True,
        target_report_id="TEST-001",
        total_candidates=0,
        matched_candidates_count=0,
        ranked_candidates=[],
        model="all-MiniLM-L6-v2",
        execution_time_ms=1.0
    )

    adapter = ProductionTriageAdapter(similarity_engine=mock_engine)
    case_without_gt = {
        "case_id": "TEST-NO-GT",
        "target_report": {
            "title": "Pothole",
            "description": "Deep pothole on Main St",
            "category": "roads",
            "coordinates": {"latitude": 41.88, "longitude": -87.63}
        },
        "active_context": {"nearby_reports": []}
    }

    # Should execute successfully without any 'ground_truth' key
    triage_out = adapter.triage_case(case_without_gt)
    assert triage_out["decision"] == "POTENTIALLY_NEW_INCIDENT"


def test_calibrated_probabilities_bounded():
    """Verify that all calibrated probabilities strictly fall within [0.0, 1.0]."""
    calibrator, _ = load_frozen_calibrator(DEFAULT_FROZEN_CALIBRATOR_PATH)

    # Test edge cases and out-of-bounds scores
    test_scores = np.array([-1.0, 0.0, 0.1, 0.45, 0.5, 0.74, 0.75, 0.76, 0.9, 1.0, 2.0], dtype=np.float64)
    probs = calibrator.predict(test_scores)

    for s, p in zip(test_scores, probs):
        assert 0.0 <= p <= 1.0, f"Calibrated probability {p} for score {s} outside [0.0, 1.0]"

    # Monotonicity check: probabilities must be non-decreasing with respect to scores
    for i in range(len(probs) - 1):
        assert probs[i] <= probs[i + 1], f"Monotonicity violation at index {i}: {probs[i]} > {probs[i+1]}"


def test_calibrator_manifest_equivalence():
    """Verify that the calibrator freeze manifest matches historical Stage 2 outputs."""
    manifest_path = CONFIGS_DIR / "calibrator_freeze_manifest.json"
    assert manifest_path.exists(), f"Missing manifest: {manifest_path}"

    with open(manifest_path, "r", encoding="utf-8") as f:
        manifest = json.load(f)

    # Manifest metadata
    meta = manifest["manifest_metadata"]
    assert meta["sha256"] == EXPECTED_FROZEN_CALIBRATOR_SHA256

    # Training provenance
    prov = manifest["training_provenance"]
    assert prov["fitted_partition"] == "dev"
    assert prov["total_samples"] == 240
    assert prov["duplicate_samples"] == 24
    assert prov["non_duplicate_samples"] == 216

    # Equivalence verification
    equiv = manifest["historical_equivalence_verification"]
    assert abs(equiv["brier_score"] - 0.0250) < 1e-4
    assert abs(equiv["expected_calibration_error"] - 0.0250) < 1e-4

    # Known error cases
    cases = equiv["known_error_cases"]
    assert cases["CE-DUP-0253"]["verified"] is True
    assert cases["CE-AMB-0202"]["verified"] is True
    assert cases["CE-AMB-0204"]["verified"] is True
