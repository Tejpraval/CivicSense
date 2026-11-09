"""
Test Suite for Stage 2 Calibration and Threshold Exploration (run_stage_2_calibration.py)

Validates:
1. Strict partition isolation (calibration and dev allowed; held_out_test strictly rejected).
2. Calibration partition completeness (exactly 120 cases across Batches 01-12).
3. Candidate recommended configuration integrity and deterministic SHA-256 checksum.
4. Output report artifacts existence, schemas, and metrics consistency.
5. Probability calibration metrics validity (Brier score, ECE reduction).
6. Candidate retrieval eligibility constraints on calibration partition.
"""

import sys
import json
import hashlib
import pytest
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from evaluation.scripts.run_stage_2_calibration import (
    load_partition,
    evaluate_triage,
    compute_calibration_metrics
)


def test_partition_isolation():
    """Verify that attempting to load held_out_test raises an authorization error."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    with pytest.raises(ValueError, match="Stage 2 Authorization Error"):
        load_partition(dataset_dir, partition="held_out_test")


def test_calibration_partition_completeness():
    """Verify that exactly 120 calibration records are loaded across 12 batches."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    cases = load_partition(dataset_dir, partition="calibration")
    assert len(cases) == 120, f"Expected 120 calibration cases, found {len(cases)}"
    for c in cases:
        assert c.get("dataset_partition") == "calibration"


def test_candidate_configuration_sha256():
    """Verify that the candidate recommended configuration produces the exact deterministic hash."""
    reports_dir = BASE_DIR / "evaluation" / "reports"
    metrics_path = reports_dir / "calibration_metrics.json"
    assert metrics_path.exists(), "Missing calibration_metrics.json"

    with open(metrics_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    rec_config = data["candidate_recommended_configuration"]
    expected_hash = data["candidate_configuration_sha256"]

    computed_hash = hashlib.sha256(json.dumps(rec_config, sort_keys=True).encode("utf-8")).hexdigest()
    assert computed_hash == expected_hash, f"Hash mismatch: computed {computed_hash} vs expected {expected_hash}"
    assert computed_hash == "f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557"


def test_calibration_report_artifacts_integrity():
    """Verify that calibration_predictions.json, calibration_metrics.json, and calibration_metrics.csv are valid."""
    reports_dir = BASE_DIR / "evaluation" / "reports"
    pred_path = reports_dir / "calibration_predictions.json"
    metrics_path = reports_dir / "calibration_metrics.json"
    csv_path = reports_dir / "calibration_metrics.csv"

    assert pred_path.exists(), "Missing calibration_predictions.json"
    assert metrics_path.exists(), "Missing calibration_metrics.json"
    assert csv_path.exists(), "Missing calibration_metrics.csv"

    with open(pred_path, "r", encoding="utf-8") as f:
        preds = json.load(f)
    assert len(preds) == 120, f"Expected 120 prediction records, found {len(preds)}"

    with open(metrics_path, "r", encoding="utf-8") as f:
        m = json.load(f)

    assert m["evaluation_metadata"]["records_evaluated"] == 120
    assert m["evaluation_metadata"]["held_out_partition_locked"] is True
    assert m["summary"]["non_duplicate_denominator"] == 105
    assert m["summary"]["duplicate_retrieval_recall_at_1"] == 1.0
    assert m["summary"]["duplicate_retrieval_mrr"] == 1.0


def test_probability_calibration_metrics_validity():
    """Verify that probability calibration models reduce ECE and Brier score."""
    reports_dir = BASE_DIR / "evaluation" / "reports"
    metrics_path = reports_dir / "calibration_metrics.json"
    with open(metrics_path, "r", encoding="utf-8") as f:
        m = json.load(f)

    prob_cal = m["probability_calibration"]
    raw = prob_cal["raw_similarity_scores"]
    platt = prob_cal["platt_scaling"]
    iso = prob_cal["isotonic_regression"]

    # Verify that raw ECE is substantial and calibrated models reduce error
    assert raw["ece"] > 0.20, f"Expected high raw ECE, got {raw['ece']}"
    assert platt["brier_score"] < raw["brier_score"], "Platt scaling should reduce Brier score"
    assert iso["brier_score"] < raw["brier_score"], "Isotonic regression should reduce Brier score"
    assert iso["ece"] < raw["ece"], "Isotonic regression should reduce ECE"

