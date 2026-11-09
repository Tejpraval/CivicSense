"""
Public Blinding and Invariant Verification Suite for CivicEval-III Stage A Blind Manifest.

Verifies:
1. Stage A manifest exists and contains exactly N=240 cases.
2. Complete semantic blinding: ZERO administrative duplicate flags, closure notes, or resolution text.
3. Candidate pools are strictly sorted by geospatial distance with zero oracle indicators.
4. Forbidden ground-truth keys are completely excluded.
5. Rater randomized sequences are distinct and uncorrelated.
"""

import json
import os
import pytest

DATASET_DIR = os.path.join(
    os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "dataset", "civic_eval_iii"
)
STAGE_A_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_stage_a_manifest.json")
SCHEMA_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_schema.json")
MANIFEST_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_manifest.json")


@pytest.fixture(scope="module")
def stage_a_manifest():
    assert os.path.exists(STAGE_A_PATH), f"Missing {STAGE_A_PATH}"
    with open(STAGE_A_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


def test_stage_a_manifest_metadata_and_invariants(stage_a_manifest):
    """Verify top-level manifest structure and blinding invariant flags."""
    assert stage_a_manifest["manifest_name"] == "CivicEval-III-Stage-A-Blind-Annotation-Manifest"
    assert stage_a_manifest["protocol_stage"] == "STAGE_A_BLIND_INDEPENDENT_ANNOTATION"
    assert stage_a_manifest["total_cases"] == 240
    assert len(stage_a_manifest["cases"]) == 240

    invariants = stage_a_manifest["blinding_invariants"]
    assert invariants["model_predictions_exposed"] is False
    assert invariants["administrative_parent_evidence_exposed"] is False
    assert invariants["evidence_strata_exposed"] is False
    assert invariants["peer_submissions_exposed"] is False

    tax = stage_a_manifest["decision_taxonomy"]
    assert tax == ["SAME_INCIDENT", "DIFFERENT_INCIDENT", "INSUFFICIENT_EVIDENCE"]

    conf = stage_a_manifest["confidence_levels"]
    assert conf == ["HIGH", "MEDIUM", "LOW"]


def test_stage_a_semantic_blinding_intake_notes(stage_a_manifest):
    """
    Verify complete semantic blinding across all 240 target reports:
    Ensures zero administrative duplicate flags, zero closure notes, and zero resolution text.
    """
    forbidden_tokens = [
        "admin duplicate flag",
        "duplicate",
        "is_duplicate",
        "status notes",
        "resolution description",
        "rfa #",
        "cad #",
        "case_resolved",
        "case_is_a_duplicate",
        "building-wide condition already reported",
    ]

    for case in stage_a_manifest["cases"]:
        cid = case["case_id"]
        target = case["target_report"]
        notes = target.get("municipal_intake_notes", "")

        assert notes != "", f"Case {cid} has empty municipal_intake_notes"

        notes_lower = notes.lower()
        for tok in forbidden_tokens:
            assert tok not in notes_lower, (
                f"Semantic blinding breach in {cid}: municipal_intake_notes contains '{tok}' -> {notes}"
            )

        # Verify standardized origin format
        assert notes.endswith("."), f"Case {cid} notes must end with a period: {notes}"
        assert "311 intake. Origin:" in notes, (
            f"Case {cid} notes must contain standardized '311 intake. Origin:' format -> {notes}"
        )


def test_stage_a_forbidden_ground_truth_keys(stage_a_manifest):
    """Verify that Stage A cases exclude all Stage B reference and ground-truth keys."""
    forbidden_keys = [
        "adjudication_reference_view",
        "verified_administrative_parent",
        "true_parent_retrieved_in_candidate_pool",
        "evidence_stratum",
        "administrative_evidence_type",
        "closure_resolution_text",
        "adjudication_guidance",
        "adjudication_panel_consensus",
        "ground_truth",
        "epistemic_ground_truth",
        "administrative_evidence_tier",
    ]

    for case in stage_a_manifest["cases"]:
        cid = case["case_id"]
        for k in forbidden_keys:
            assert k not in case, f"Forbidden Stage B / ground-truth key '{k}' found in Stage A case {cid}"

        target = case["target_report"]
        for k in forbidden_keys:
            assert k not in target, f"Forbidden Stage B key '{k}' found in target report of {cid}"


def test_stage_a_candidate_pool_invariants(stage_a_manifest):
    """Verify candidate pools are non-empty, strictly distance-ordered, and contain no oracle labels."""
    forbidden_cand_keys = [
        "is_true_parent",
        "model_score",
        "rank",
        "retrieved_in_algorithmic_candidate_pool",
    ]

    for case in stage_a_manifest["cases"]:
        cid = case["case_id"]
        pool = case.get("candidate_pool", [])
        assert len(pool) <= 20, f"Case {cid} exceeds maximum pool capacity (K<=20): {len(pool)}"
        assert case["candidate_pool_size"] == len(pool)

        distances = [c["distance_meters"] for c in pool]
        assert distances == sorted(distances), f"Candidate pool in {cid} is not sorted by distance: {distances}"

        for idx, cand in enumerate(pool):
            assert cand["candidate_id"].startswith(f"INC-C-{cid}-"), (
                f"Candidate ID in {cid} does not follow synthetic surrogate format: {cand['candidate_id']}"
            )
            for fk in forbidden_cand_keys:
                assert fk not in cand, f"Forbidden oracle key '{fk}' in candidate {cand['candidate_id']} of {cid}"

            # Verify no parent ticket IDs leak into candidate text
            cand_text = (cand.get("title", "") + " " + cand.get("description", "")).lower()
            assert "sr26-" not in cand_text, f"Chicago parent SR number leaked in candidate {cand['candidate_id']}"
            assert "duplicate" not in cand_text, f"'duplicate' keyword leaked in candidate {cand['candidate_id']}"


def test_stage_a_rater_randomized_sequences(stage_a_manifest):
    """Verify deterministic, uncorrelated pseudorandom case presentation sequences for all 3 raters."""
    seqs = stage_a_manifest["rater_randomized_sequences"]
    assert set(seqs.keys()) == {"rater_1", "rater_2", "rater_3"}

    r1, r2, r3 = seqs["rater_1"], seqs["rater_2"], seqs["rater_3"]
    assert len(r1) == 240 and len(r2) == 240 and len(r3) == 240
    assert set(r1) == set(r2) == set(r3)

    assert r1 != r2
    assert r1 != r3
    assert r2 != r3

    # Pairwise adjacency correlation must be near chance (<=3)
    r1_pairs = set(zip(r1[:-1], r1[1:]))
    r2_pairs = set(zip(r2[:-1], r2[1:]))
    r3_pairs = set(zip(r3[:-1], r3[1:]))

    assert len(r1_pairs.intersection(r2_pairs)) <= 3
    assert len(r2_pairs.intersection(r3_pairs)) <= 3
    assert len(r1_pairs.intersection(r3_pairs)) <= 3


def test_stage_a_ratings_initialization(stage_a_manifest):
    """Verify that rating submissions are properly initialized to None with locked_status=False."""
    required_rating_keys = [
        "decision", "matched_candidate_id", "confidence",
        "supporting_evidence", "uncertainty_or_disagreement_reason", "submitted_at"
    ]

    for case in stage_a_manifest["cases"]:
        cid = case["case_id"]
        ratings = case["ratings"]
        locked = case["locked_status"]

        for rater in ["rater_1", "rater_2", "rater_3"]:
            assert rater in ratings, f"Missing {rater} in {cid}.ratings"
            assert locked[rater] is False, f"Expected {cid}.locked_status.{rater} to be False"
            for k in required_rating_keys:
                assert k in ratings[rater]
                assert ratings[rater][k] is None, f"Expected {cid}.{rater}.{k} to be None, got {ratings[rater][k]}"
