"""
Test Suite for Stage 3 Evaluation Harness Stabilization & Pre-Registration Freeze
(test_stage_3_harness_freeze.py)

Validates:
1. Frozen experiment configuration integrity and deterministic SHA-256 hash.
2. Machine-readable metric pre-registration schema, completeness, and hash linkage.
3. Dataset immutability, batch checksums, partition counts, and cross-partition isolation.
4. Active consumption of all frozen configuration parameters by the evaluation harness.
5. Strict held-out access protection safeguards, rejection mechanisms, and audit logging.
6. Stage 1 and Stage 2 script held-out isolation enforcement.
"""

import os
import sys
import json
import hashlib
import tempfile
import pytest
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from evaluation.evaluate_public_benchmark import (
    load_partition_cases,
    load_frozen_configuration,
    ProductionTriageAdapter,
    EXPECTED_FROZEN_CONFIG_SHA256,
    DEFAULT_FROZEN_CONFIG_PATH,
    HELD_OUT_AUDIT_LOG_PATH
)
from evaluation.scripts.run_stage_2_calibration import load_partition as stage_2_load_partition
from api.similarity.schemas import ScoreResponse, ComponentScores, SafetyFlags

EXPECTED_BATCH_HASHES = {
    "civic_eval_public_batch_01_50.json": "cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf",
    "civic_eval_public_batch_02_50.json": "a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7",
    "civic_eval_public_batch_03_50.json": "33250a72fee29f719471fe8d99beb18e126e31e8fc04473d8d7b45ec41560e7d",
    "civic_eval_public_batch_04_50.json": "6ba186cddc8988c206803472a5d026ef4229b302b4fe972736e0769f9c7ffd61",
    "civic_eval_public_batch_05_50.json": "414aa072c9172cf54951d8121efcf5007884aa110b6ce47b4cb7c6061cac09af",
    "civic_eval_public_batch_06_50.json": "8fff125fd4de7236e646111859b580c775eb8e40403cc2b7ef4ffbaa2a43ead8",
    "civic_eval_public_batch_07_50.json": "d68ecb9b43732af98f616b7f389f4a2b4a455bd5eefc33321966b2f368448a9b",
    "civic_eval_public_batch_08_50.json": "5418e54cf87a079d8f94766d9e6df051b36095112e3abadef4e8cdf3c25176c1",
    "civic_eval_public_batch_09_50.json": "dfb6089897909262400d9cf985d0fc18d898a26dc2ead2d05407282da3222b24",
    "civic_eval_public_batch_10_50.json": "634bb2dbd607e0fc61fab568e3a3ed3191c0ff8ac91b60424e9d6a030cb2266d",
    "civic_eval_public_batch_11_50.json": "067138f9df61c831bfd71e0cae63ac70b35c2aae2d6335444bba1346cf47d9fc",
    "civic_eval_public_batch_12_50.json": "1aa0ef3ebe5b71c72517028e010e12c178cbf20c1814a524bcbabbfe831d8d94",
}


def test_frozen_configuration_sha256():
    """Verify that the frozen configuration file exists and matches the exact pre-registered checksum."""
    assert DEFAULT_FROZEN_CONFIG_PATH.exists(), f"Missing config file: {DEFAULT_FROZEN_CONFIG_PATH}"
    config, computed_hash = load_frozen_configuration(DEFAULT_FROZEN_CONFIG_PATH)

    assert computed_hash == EXPECTED_FROZEN_CONFIG_SHA256, (
        f"Hash mismatch: computed {computed_hash} != expected {EXPECTED_FROZEN_CONFIG_SHA256}"
    )
    assert computed_hash == "f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557"

    # Verify key parameters
    assert config["model_name"] == "all-MiniLM-L6-v2"
    assert config["weights"]["text"] == 0.35
    assert config["weights"]["geo"] == 0.30
    assert config["weights"]["category"] == 0.15
    assert config["weights"]["time"] == 0.10
    assert config["weights"]["vision"] == 0.10
    assert config["thresholds"]["duplicateMinScore"] == 0.75
    assert config["thresholds"]["duplicateMaxDistanceMeters"] == 75.0
    assert config["thresholds"]["ambiguousMinScore"] == 0.50
    assert config["thresholds"]["novelMaxScore"] == 0.50
    assert config["spatial_candidate_query_radius_meters"] == 500.0
    assert config["temporal_decay_half_life_days"] == 7.0


def test_frozen_configuration_tamper_rejection():
    """Verify that any tampering with configuration values is detected and rejected."""
    with open(DEFAULT_FROZEN_CONFIG_PATH, "r", encoding="utf-8") as f:
        tampered = json.load(f)

    # Tamper with distance ceiling: 75.0 -> 80.0
    tampered["thresholds"]["duplicateMaxDistanceMeters"] = 80.0

    with tempfile.NamedTemporaryFile("w", suffix=".json", delete=False) as tmp:
        json.dump(tampered, tmp)
        tmp_path = Path(tmp.name)

    try:
        with pytest.raises(ValueError, match="Configuration Integrity Error"):
            load_frozen_configuration(tmp_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink()


def test_metric_preregistration_completeness():
    """Verify that the metric pre-registration artifact is complete, linked, and unambiguous."""
    prereg_path = BASE_DIR / "evaluation" / "configs" / "metric_preregistration.json"
    assert prereg_path.exists(), f"Missing metric pre-registration file: {prereg_path}"

    with open(prereg_path, "r", encoding="utf-8") as f:
        data = json.load(f)

    meta = data["preregistration_metadata"]
    assert meta["status"] == "FROZEN_PRE_REGISTRATION"
    assert meta["frozen_configuration_sha256"] == EXPECTED_FROZEN_CONFIG_SHA256
    assert meta["target_held_out_partition"] == "held_out_test (N=240)"

    metrics = data["metrics"]
    required_metric_categories = [
        "classification_metrics",
        "operational_safety_metrics",
        "duplicate_sensitivity_metrics",
        "retrieval_ranking_metrics",
        "probability_calibration_metrics",
        "computational_latency_metrics"
    ]
    for cat in required_metric_categories:
        assert cat in metrics, f"Missing metric category: {cat}"

    # Specific pre-registered metric presence checks
    assert "overall_classification_accuracy" in metrics["classification_metrics"]
    assert "macro_f1" in metrics["classification_metrics"]
    assert "false_link_rate" in metrics["operational_safety_metrics"]
    assert "autonomous_decision_precision" in metrics["operational_safety_metrics"]
    assert "manual_review_routing_rate" in metrics["operational_safety_metrics"]
    assert "duplicate_recall" in metrics["duplicate_sensitivity_metrics"]
    assert "candidate_retrieval_recall_at_1" in metrics["retrieval_ranking_metrics"]
    assert "candidate_retrieval_mrr" in metrics["retrieval_ranking_metrics"]
    assert "brier_score" in metrics["probability_calibration_metrics"]
    assert "expected_calibration_error" in metrics["probability_calibration_metrics"]
    assert "p50_latency_ms" in metrics["computational_latency_metrics"]
    assert "p95_latency_ms" in metrics["computational_latency_metrics"]


def test_dataset_batch_checksums_and_counts():
    """Verify that all 12 dataset batch files match their immutable SHA-256 checksums."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    total_records = 0
    partition_counts = {"dev": 0, "calibration": 0, "held_out_test": 0}
    all_case_ids = set()

    for fname, expected_hash in EXPECTED_BATCH_HASHES.items():
        fpath = dataset_dir / fname
        assert fpath.exists(), f"Missing batch file: {fpath}"

        with open(fpath, "rb") as f:
            computed_hash = hashlib.sha256(f.read()).hexdigest()
        assert computed_hash == expected_hash, f"Hash mismatch for {fname}: {computed_hash} != {expected_hash}"

        with open(fpath, "r", encoding="utf-8") as f:
            batch_data = json.load(f)

        cases = batch_data.get("cases", [])
        assert len(cases) == 50, f"Batch {fname} has {len(cases)} cases, expected 50"
        total_records += len(cases)

        for c in cases:
            cid = c["case_id"]
            assert cid not in all_case_ids, f"Duplicate case ID found: {cid}"
            all_case_ids.add(cid)

            part = c["dataset_partition"]
            assert part in partition_counts, f"Unknown partition: {part}"
            partition_counts[part] += 1

    assert total_records == 600, f"Expected 600 total records, found {total_records}"
    assert partition_counts["dev"] == 240, f"Expected 240 dev records, found {partition_counts['dev']}"
    assert partition_counts["calibration"] == 120, f"Expected 120 calib records, found {partition_counts['calibration']}"
    assert partition_counts["held_out_test"] == 240, f"Expected 240 test records, found {partition_counts['held_out_test']}"
    assert len(all_case_ids) == 600


def test_held_out_partition_safeguard_and_logging():
    """Verify that unauthorized requests to load held_out_test are rejected and logged to the audit log."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"

    # Ensure log file exists or can be written
    if HELD_OUT_AUDIT_LOG_PATH.exists():
        initial_log_len = len(HELD_OUT_AUDIT_LOG_PATH.read_text(encoding="utf-8"))
    else:
        initial_log_len = 0

    # Unauthorized access attempt must raise ValueError (or PermissionError)
    with pytest.raises(ValueError, match="Stage 1 Authorization Error"):
        load_partition_cases(dataset_dir, partition="held_out_test", stage_4_authorized=False)

    # Verify audit log entry was recorded
    assert HELD_OUT_AUDIT_LOG_PATH.exists()
    current_log = HELD_OUT_AUDIT_LOG_PATH.read_text(encoding="utf-8")
    assert len(current_log) > initial_log_len
    assert "ACTION=LOAD_PARTITION PARTITION=held_out_test AUTHORIZED=False" in current_log


def test_stage_2_script_held_out_rejection():
    """Verify that Stage 2 calibration script also strictly rejects held_out_test."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    with pytest.raises(ValueError, match="Stage 2 Authorization Error"):
        stage_2_load_partition(dataset_dir, partition="held_out_test")


def test_harness_parameter_consumption():
    """Verify that the evaluation harness actively consumes the frozen parameters, altering behavior."""
    class MockEngine:
        def __init__(self):
            self.backend = "mock"
            self.model_name = "mock-v1"

        def compute_category_similarity(self, cat_a, cat_b):
            return 1.0

        def score_pair(self, report_a, report_b, max_dist_meters=None, temporal_half_life=None, weights=None):
            return ScoreResponse(
                success=True,
                scores=ComponentScores(
                    composite_score=0.78,
                    text_score=0.8,
                    geo_score=0.8,
                    category_score=1.0,
                    time_score=0.8,
                    vision_score=0.0
                ),
                tier="HIGH_CONFIDENCE_CANDIDATE",
                distance_meters=85.0,  # Between 75m and 100m!
                delta_days=1.0,
                reasons=[],
                safety_flags=SafetyFlags(vision_status="ABSENT"),
                model="mock-v1",
                execution_time_ms=1.0
            )

    engine = MockEngine()

    case = {
        "case_id": "TEST-DISTANCE-SENSITIVITY",
        "target_report": {
            "title": "Coyote Complaint",
            "description": "Coyote seen",
            "category": "other",
            "coordinates": {"latitude": 41.9054, "longitude": -87.7702}
        },
        "active_context": {
            "nearby_reports": [
                {
                    "id": "CAND-01",
                    "title": "Coyote Complaint",
                    "category": "other",
                    "coordinates": {"latitude": 41.9054, "longitude": -87.7712},
                    "incidentId": "INC-01"
                }
            ]
        }
    }

    # Under 100m ceiling (baseline): 85m <= 100m -> ATTACH_TO_EXISTING_INCIDENT
    adapter_100m = ProductionTriageAdapter(
        similarity_engine=engine,
        duplicate_min_score=0.75,
        duplicate_max_distance_meters=100.0,
        weights={"text": 0.35, "geo": 0.30, "category": 0.15, "time": 0.10, "vision": 0.10}
    )
    res_100m = adapter_100m.triage_case(case)
    assert res_100m["decision"] == "ATTACH_TO_EXISTING_INCIDENT", "Failed: 100m should allow auto-link"

    # Under 75m ceiling (frozen config): 85m > 75m -> MANUAL_REVIEW_REQUIRED!
    config, _ = load_frozen_configuration(DEFAULT_FROZEN_CONFIG_PATH)
    adapter_75m = ProductionTriageAdapter(
        similarity_engine=engine,
        duplicate_min_score=config["thresholds"]["duplicateMinScore"],
        duplicate_max_distance_meters=config["thresholds"]["duplicateMaxDistanceMeters"],
        ambiguous_min_score=config["thresholds"]["ambiguousMinScore"],
        novel_max_score=config["thresholds"]["novelMaxScore"],
        weights=config["weights"],
        max_dist_meters=config["spatial_candidate_query_radius_meters"],
        temporal_half_life=config["temporal_decay_half_life_days"]
    )
    res_75m = adapter_75m.triage_case(case)
    assert res_75m["decision"] == "MANUAL_REVIEW_REQUIRED", (
        f"Failed: 75m ceiling was not applied! Result was {res_75m['decision']}"
    )
    assert "exceeds safe auto-link threshold of 75.0m" in res_75m["reason"]
