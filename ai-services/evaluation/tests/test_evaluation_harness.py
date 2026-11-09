"""
Test Suite for Stage 1 Evaluation Harness (evaluate_public_benchmark.py)

Validates:
1. Strict partition isolation (only 'dev' authorized in Stage 1; test/calibration blocked).
2. Development dataset completeness (exactly 240 dev records across 12 batches).
3. ProductionTriageAdapter fidelity to agentTriageService.js.
4. Candidate retrieval eligibility constraints (N=24 CLEAR_DUPLICATE eligible, 216 ineligible).
5. False-link rate denominator integrity (N=216 non-duplicates).
6. Consistency and completeness of generated evaluation report artifacts.
"""

import sys
import json
import pytest
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from evaluation.evaluate_public_benchmark import (
    load_partition_cases,
    ProductionTriageAdapter,
    CANONICAL_CATEGORIES,
    TRIAGE_CLASSES
)


class MockSimilarityEngine:
    """Mock similarity engine to test adapter decision routing deterministically."""
    def __init__(self, top_score=0.85, top_dist=20.0, other_scores=None, cat_sim=1.0):
        self.top_score = top_score
        self.top_dist = top_dist
        self.other_scores = other_scores or []
        self.cat_sim = cat_sim
        self.backend = "mock"
        self.model_name = "mock-v1"

    def compute_category_similarity(self, cat_a, cat_b):
        return self.cat_sim

    def rank_candidates(self, target_rep, candidate_reps):
        class MockRankedCandidate:
            def __init__(self, cid, score, dist):
                self.candidate_id = cid
                self.composite_score = score
                self.distance_meters = dist
                class MockComponentScores:
                    text_score = 0.8
                    geo_score = 0.9
                    category_score = 1.0
                    time_score = 0.8
                self.component_scores = MockComponentScores()

        candidates = []
        if candidate_reps:
            candidates.append(MockRankedCandidate(candidate_reps[0].id, self.top_score, self.top_dist))
            for i, score in enumerate(self.other_scores):
                candidates.append(MockRankedCandidate(f"other_{i}", score, 50.0))

        class MockRankResponse:
            ranked_candidates = candidates

        return MockRankResponse()


def test_partition_isolation_rejection():
    """Verify that attempting to load held_out_test or calibration raises an authorization error."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    with pytest.raises(ValueError, match="Stage 1 Authorization Error"):
        load_partition_cases(dataset_dir, partition="held_out_test")

    with pytest.raises(ValueError, match="Stage 1 Authorization Error"):
        load_partition_cases(dataset_dir, partition="calibration")


def test_dev_partition_loading():
    """Verify that exactly 240 dev records are loaded across all 12 public batches."""
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    cases = load_partition_cases(dataset_dir, partition="dev")
    assert len(cases) == 240, f"Expected 240 dev cases, found {len(cases)}"
    for c in cases:
        assert c.get("dataset_partition") == "dev"


def test_triage_adapter_likely_duplicate():
    """Verify Check 5A: high score + close distance + matching category routes to ATTACH."""
    engine = MockSimilarityEngine(top_score=0.88, top_dist=15.0, cat_sim=1.0)
    adapter = ProductionTriageAdapter(similarity_engine=engine)

    case = {
        "case_id": "TEST-DUP-01",
        "target_report": {
            "title": "Pothole on street",
            "description": "Deep pothole",
            "category": "roads",
            "coordinates": {"latitude": 41.8781, "longitude": -87.6298}
        },
        "active_context": {
            "nearby_reports": [
                {
                    "id": "CAND-01",
                    "title": "Pothole nearby",
                    "category": "roads",
                    "coordinates": {"latitude": 41.8782, "longitude": -87.6299},
                    "incidentId": "INC-01"
                }
            ]
        }
    }
    res = adapter.triage_case(case)
    assert res["decision"] == "ATTACH_TO_EXISTING_INCIDENT"
    assert res["linked_incident_id"] == "INC-01"


def test_triage_adapter_distance_exceeded():
    """Verify Check 5B: high score but distance > 100m routes to MANUAL_REVIEW_REQUIRED."""
    engine = MockSimilarityEngine(top_score=0.88, top_dist=250.0, cat_sim=1.0)
    adapter = ProductionTriageAdapter(similarity_engine=engine)

    case = {
        "case_id": "TEST-DIST-01",
        "target_report": {
            "title": "Pothole on street",
            "category": "roads",
            "coordinates": {"latitude": 41.8781, "longitude": -87.6298}
        },
        "active_context": {
            "nearby_reports": [
                {
                    "id": "CAND-01",
                    "title": "Pothole nearby",
                    "category": "roads",
                    "coordinates": {"latitude": 41.8795, "longitude": -87.6320},
                    "incidentId": "INC-01"
                }
            ]
        }
    }
    res = adapter.triage_case(case)
    assert res["decision"] == "MANUAL_REVIEW_REQUIRED"
    assert "exceeds safe auto-link threshold" in res["reason"]


def test_triage_adapter_ambiguous_range():
    """Verify Check 5B: candidate in ambiguous range [0.50, 0.75) routes to MANUAL_REVIEW_REQUIRED."""
    engine = MockSimilarityEngine(top_score=0.62, top_dist=10.0, cat_sim=1.0)
    adapter = ProductionTriageAdapter(similarity_engine=engine)

    case = {
        "case_id": "TEST-AMBIG-01",
        "target_report": {
            "title": "Broken pavement",
            "category": "roads",
            "coordinates": {"latitude": 41.8781, "longitude": -87.6298}
        },
        "active_context": {
            "nearby_reports": [
                {
                    "id": "CAND-01",
                    "title": "Pothole nearby",
                    "category": "roads",
                    "coordinates": {"latitude": 41.8781, "longitude": -87.6298},
                    "incidentId": "INC-01"
                }
            ]
        }
    }
    res = adapter.triage_case(case)
    assert res["decision"] == "MANUAL_REVIEW_REQUIRED"
    assert "ambiguous range" in res["reason"]


def test_triage_adapter_novel_incident():
    """Verify Check 5C: all candidates < 0.50 route to POTENTIALLY_NEW_INCIDENT."""
    engine = MockSimilarityEngine(top_score=0.25, top_dist=300.0, cat_sim=0.0)
    adapter = ProductionTriageAdapter(similarity_engine=engine)

    case = {
        "case_id": "TEST-NOVEL-01",
        "target_report": {
            "title": "Fallen tree limb",
            "category": "other",
            "coordinates": {"latitude": 41.8781, "longitude": -87.6298}
        },
        "active_context": {
            "nearby_reports": [
                {
                    "id": "CAND-01",
                    "title": "Water leak",
                    "category": "water",
                    "coordinates": {"latitude": 41.8800, "longitude": -87.6350},
                    "incidentId": "INC-01"
                }
            ]
        }
    }
    res = adapter.triage_case(case)
    assert res["decision"] == "POTENTIALLY_NEW_INCIDENT"


def test_triage_adapter_missing_coordinates():
    """Verify that missing or invalid coordinates route safely to MANUAL_REVIEW_REQUIRED."""
    engine = MockSimilarityEngine(top_score=0.90, top_dist=0.0, cat_sim=1.0)
    adapter = ProductionTriageAdapter(similarity_engine=engine)

    case = {
        "case_id": "TEST-DEFECT-01",
        "target_report": {
            "title": "Pothole on street",
            "category": "roads",
            "coordinates": None
        },
        "active_context": {
            "nearby_reports": []
        }
    }
    res = adapter.triage_case(case)
    assert res["decision"] == "MANUAL_REVIEW_REQUIRED"
    assert "lacks verified geographic coordinates" in res["reason"]


def test_report_artifacts_integrity():
    """Verify that dev_metrics.json, dev_predictions.json, and dev_metrics.csv are well-formed."""
    reports_dir = BASE_DIR / "evaluation" / "reports"
    pred_path = reports_dir / "dev_predictions.json"
    metrics_path = reports_dir / "dev_metrics.json"
    csv_path = reports_dir / "dev_metrics.csv"

    assert pred_path.exists(), "Missing dev_predictions.json"
    assert metrics_path.exists(), "Missing dev_metrics.json"
    assert csv_path.exists(), "Missing dev_metrics.csv"

    with open(pred_path, "r", encoding="utf-8") as f:
        preds = json.load(f)
    assert len(preds) == 240, f"Expected 240 predictions, found {len(preds)}"

    with open(metrics_path, "r", encoding="utf-8") as f:
        m = json.load(f)

    # Validate high-level structure
    assert m["evaluation_metadata"]["records_evaluated"] == 240
    assert m["evaluation_metadata"]["evaluated_partition"] == "dev"
    assert m["summary"]["non_duplicate_denominator"] == 216
    assert m["summary"]["false_link_rate"] == 0.0
    assert m["candidate_retrieval_ranking"]["eligible_count"] == 24
    assert m["candidate_retrieval_ranking"]["ineligible_count"] == 216
    assert m["candidate_retrieval_ranking"]["recall_at_1"] == 1.0
    assert m["candidate_retrieval_ranking"]["mrr"] == 1.0

    # Validate confusion matrix
    cm = m["confusion_matrix"]
    assert cm["ATTACH_TO_EXISTING_INCIDENT"]["ATTACH_TO_EXISTING_INCIDENT"] == 21
    assert cm["ATTACH_TO_EXISTING_INCIDENT"]["MANUAL_REVIEW_REQUIRED"] == 3
    assert cm["POTENTIALLY_NEW_INCIDENT"]["POTENTIALLY_NEW_INCIDENT"] == 106
    assert cm["POTENTIALLY_NEW_INCIDENT"]["MANUAL_REVIEW_REQUIRED"] == 47
    assert cm["MANUAL_REVIEW_REQUIRED"]["MANUAL_REVIEW_REQUIRED"] == 63

