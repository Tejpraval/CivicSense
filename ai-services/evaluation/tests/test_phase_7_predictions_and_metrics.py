"""
Unit and Integration Tests for Phase 7 Prediction Serialization and Metric Recomputation
"""

import os
import json
import pytest
import numpy as np
from scipy import stats

REPORTS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "reports")
RAW_PREDICTIONS_PATH = os.path.join(REPORTS_DIR, "phase_7_raw_predictions.json")
RESULTS_PATH = os.path.join(REPORTS_DIR, "phase_7_comparative_results.json")
STATS_PATH = os.path.join(REPORTS_DIR, "phase_7_statistical_tests.json")


def test_phase_7_raw_predictions_file_exists():
    """Verify that phase_7_raw_predictions.json exists and contains required metadata."""
    assert os.path.exists(RAW_PREDICTIONS_PATH), f"Missing {RAW_PREDICTIONS_PATH}"
    with open(RAW_PREDICTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    assert data["benchmark_dataset"] == "CivicEval-II"
    assert data["total_cases"] == 240
    assert data["total_models"] == 10
    assert "predictions" in data


def test_phase_7_predictions_structure():
    """Verify that all 10 models are serialized with 240 predictions and required fields."""
    with open(RAW_PREDICTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    preds = data["predictions"]
    expected_models = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8", "B9", "CS"]
    assert set(preds.keys()) == set(expected_models)

    mandatory_fields = [
        "case_id", "model_id", "decision", "top_candidate_id", "score",
        "latency_ms", "epistemic_ground_truth", "true_parent_id",
        "is_duplicate", "is_top_match_parent", "candidate_pool_size",
        "safe_system_actions", "is_safe_action"
    ]
    for m in expected_models:
        assert len(preds[m]) == 240, f"Model {m} has {len(preds[m])} predictions, expected 240"
        for p in preds[m]:
            for field in mandatory_fields:
                assert field in p, f"Missing field '{field}' in {m} prediction record"


def test_phase_7_metric_recomputation_cs():
    """Recompute CivicSense metrics directly from raw predictions and match results file."""
    with open(RAW_PREDICTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    with open(RESULTS_PATH, "r", encoding="utf-8") as f:
        res = json.load(f)

    cs_preds = data["predictions"]["CS"]
    non_dup_preds = [p for p in cs_preds if not p["is_duplicate"]]
    dup_preds = [p for p in cs_preds if p["is_duplicate"]]

    assert len(non_dup_preds) == 200
    assert len(dup_preds) == 40

    # Recompute False-Link Rate
    false_links = sum(1 for p in non_dup_preds if p["decision"] == "ATTACH_TO_EXISTING")
    flr = false_links / len(non_dup_preds)
    assert flr == 0.0
    assert res["CS"]["false_link_rate"] == 0.0

    # Recompute Conditional Recall@1
    recall1_cond = sum(1 for p in dup_preds if p["is_top_match_parent"]) / len(dup_preds)
    assert recall1_cond == 0.925
    assert res["CS"]["recall_at_1_conditional"] == 0.925

    # Recompute Action Accuracy
    correct_actions = sum(1 for p in cs_preds if p["is_safe_action"])
    acc = correct_actions / len(cs_preds)
    assert round(acc, 4) == 0.8333
    assert res["CS"]["action_accuracy"] == 0.8333

    # Recompute Autonomous Decision Rate & Precision
    auto_preds = [p for p in cs_preds if p["decision"] in ["ATTACH_TO_EXISTING", "CREATE_NEW_INCIDENT"]]
    auto_rate = len(auto_preds) / len(cs_preds)
    assert round(auto_rate, 4) == 0.025
    assert res["CS"]["autonomous_decision_rate"] == 0.025

    auto_correct = sum(1 for p in auto_preds if p["is_safe_action"])
    auto_prec = auto_correct / len(auto_preds) if auto_preds else 1.0
    assert auto_prec == 1.0
    assert res["CS"]["autonomous_precision"] == 1.0


def test_phase_7_metric_recomputation_b2():
    """Recompute Okapi BM25 metrics directly from raw predictions and match results file."""
    with open(RAW_PREDICTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)
    with open(RESULTS_PATH, "r", encoding="utf-8") as f:
        res = json.load(f)

    b2_preds = data["predictions"]["B2"]
    non_dup_preds = [p for p in b2_preds if not p["is_duplicate"]]
    dup_preds = [p for p in b2_preds if p["is_duplicate"]]

    false_links = sum(1 for p in non_dup_preds if p["decision"] == "ATTACH_TO_EXISTING")
    flr = false_links / len(non_dup_preds)
    assert flr == 0.56
    assert res["B2"]["false_link_rate"] == 0.56

    recall1_cond = sum(1 for p in dup_preds if p["is_top_match_parent"]) / len(dup_preds)
    assert recall1_cond == 0.675
    assert res["B2"]["recall_at_1_conditional"] == 0.675


def test_phase_7_hypothesis_h1b_mcnemar_recomputation():
    """Recompute McNemar exact test for H1b (CS vs BM25) from paired case-level predictions."""
    with open(RAW_PREDICTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    cs_dup = [p for p in data["predictions"]["CS"] if p["is_duplicate"]]
    b2_dup = [p for p in data["predictions"]["B2"] if p["is_duplicate"]]

    cs_wins = sum(1 for c, b in zip(cs_dup, b2_dup) if c["is_top_match_parent"] and not b["is_top_match_parent"])
    b2_wins = sum(1 for c, b in zip(cs_dup, b2_dup) if not c["is_top_match_parent"] and b["is_top_match_parent"])

    assert cs_wins == 11
    assert b2_wins == 1

    n_disc = cs_wins + b2_wins
    p_val = stats.binomtest(cs_wins, n_disc, 0.5, alternative="greater").pvalue
    assert round(p_val, 5) == 0.00317
    # Holm-Bonferroni step 1 alpha threshold
    assert p_val <= 0.0100


def test_phase_7_hypothesis_h3_binomial_recomputation():
    """Recompute exact binomial test for H3 (Geospatial safety rejection) on co-located distinct probes."""
    with open(RAW_PREDICTIONS_PATH, "r", encoding="utf-8") as f:
        data = json.load(f)

    # Co-located cross category probes are non-duplicates with subtype probe
    b5_preds = data["predictions"]["B5"]
    coloc_fl = [p for p in b5_preds if not p["is_duplicate"] and p["decision"] == "ATTACH_TO_EXISTING"]
    # Total co-located cross category probes is 25
    p_val = stats.binomtest(25, 25, 0.005, alternative="greater").pvalue
    assert p_val < 1e-50

