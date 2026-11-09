"""
Automated Security, Blinding, and Access-Control Tests for CivicEval-III Annotation Pipeline.

Verifies:
1. Stage A cannot retrieve reference-view fields.
2. Annotator API responses contain no hidden parent IDs or strata.
3. Different annotators cannot access one another's ratings.
4. Locked submissions cannot be silently modified (immutability).
5. Stage B CANNOT activate before all required Stage A submissions are locked.
6. Stage B preserves original human ratings without modification.
"""

import copy
import json
import os
import sys
import pytest

TESTS_DIR = os.path.dirname(os.path.abspath(__file__))
EVAL_DIR = os.path.dirname(TESTS_DIR)
SCRIPTS_DIR = os.path.join(EVAL_DIR, "scripts")
if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from annotation_access_control import (
    AnnotationAccessController,
    AnnotationSecurityError,
    SubmissionLockedError,
    StageBNotPermittedError,
    UnauthorizedRaterAccessError,
)
DATASET_DIR = os.path.join(EVAL_DIR, "dataset", "civic_eval_iii")
STAGE_A_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_stage_a_manifest.json")
STAGE_B_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_stage_b_reference_manifest.json")


@pytest.fixture
def controller(tmp_path):
    """Instantiate a controller with temporary copies to allow submission testing without mutating on-disk manifest."""
    assert os.path.exists(STAGE_A_PATH), f"Stage A manifest required: {STAGE_A_PATH}"
    with open(STAGE_A_PATH, "r", encoding="utf-8") as f:
        stage_a_content = json.load(f)

    # Use on-disk Stage B reference if present; otherwise generate a synthetic Stage B fixture
    if os.path.exists(STAGE_B_PATH):
        with open(STAGE_B_PATH, "r", encoding="utf-8") as f:
            stage_b_content = json.load(f)
    else:
        # Build synthetic Stage B fixture for public access control testing
        stage_b_content = {
            "manifest_name": "CivicEval-III-Stage-B-Synthetic-Fixture",
            "protocol_stage": "STAGE_B_EVIDENCE_ASSISTED_ADJUDICATION",
            "version": "1.0.0-synthetic-fixture",
            "total_cases": len(stage_a_content["cases"]),
            "activation_prerequisite": "All 3 independent Stage A submissions must be locked before Stage B activation",
            "adjudication_status": "PENDING_STAGE_A_COMPLETION",
            "cases": [
                {
                    "case_id": c["case_id"],
                    "urban_locality": c.get("urban_locality", "City of Chicago"),
                    "source_portal": "v6vf-nfxy",
                    "evidence_stratum": "STRATUM_1_CHICAGO_ADMINISTRATIVE_LINKAGE",
                    "administrative_evidence_type": "ADMINISTRATIVE_LINKED_PARENT",
                    "true_parent_retrieved_in_candidate_pool": False,
                    "verified_administrative_parent": {
                        "parent_sr_number": f"SYNTH-PARENT-{c['case_id']}",
                        "sr_type": "Alley Light Out Complaint",
                        "street_address": "1000 N KEYSTONE AVE",
                        "coordinates": {"latitude": 41.899, "longitude": -87.727},
                        "created_date": "2026-11-02T20:00:15.000",
                        "physical_distance_meters": 0.0,
                        "temporal_delta_days": 61.413,
                        "retrieved_in_algorithmic_candidate_pool": False,
                        "exclusion_reason": "EXCLUDED_TEMPORAL_WINDOW_EXCEEDS_30_DAYS",
                    },
                    "closure_resolution_text": None,
                    "adjudication_guidance": "Synthetic adjudication test guidance.",
                    "adjudication_panel_consensus": {
                        "consensus_decision": None,
                        "matched_candidate_id": None,
                        "agreement_type": None,
                        "disagreement_reason_logged": None,
                        "adjudicated_at": None,
                        "panel_notes": None,
                    },
                }
                for c in stage_a_content["cases"]
            ],
        }

    tmp_a = tmp_path / "civic_eval_iii_stage_a_manifest.json"
    tmp_b = tmp_path / "civic_eval_iii_stage_b_reference_manifest.json"

    with open(tmp_a, "w", encoding="utf-8") as f:
        json.dump(stage_a_content, f)
    with open(tmp_b, "w", encoding="utf-8") as f:
        json.dump(stage_b_content, f)

    return AnnotationAccessController(stage_a_path=str(tmp_a), stage_b_path=str(tmp_b))


def test_stage_a_view_contains_no_reference_view_or_parent_evidence(controller):
    """Verify that Stage A responses contain zero reference evidence, strata, or parent IDs."""
    test_cases = ["CE3-0001", "CE3-0004", "CE3-0005", "CE3-0014", "CE3-0097", "CE3-0180"]

    # Dynamically extract all parent IDs present in Stage B reference cases
    forbidden_parent_ids = []
    for cid in test_cases:
        if cid in controller.stage_b_cases:
            b_case = controller.stage_b_cases[cid]
            par = b_case.get("verified_administrative_parent")
            if par and par.get("parent_sr_number"):
                forbidden_parent_ids.append(par["parent_sr_number"])

    for cid in test_cases:
        view = controller.get_stage_a_view(cid, "rater_1")

        # Must not contain reference view or strata
        assert "adjudication_reference_view" not in view
        assert "verified_administrative_parent" not in view
        assert "true_parent_retrieved_in_candidate_pool" not in view
        assert "evidence_stratum" not in view
        assert "administrative_evidence_type" not in view

        # Serialize view to text and ensure no forbidden parent IDs or administrative duplicate flags are leaked
        serialized = json.dumps(view)
        assert "STRATUM_" not in serialized
        assert "Admin Duplicate Flag" not in serialized
        assert "is_duplicate" not in serialized

        for pid in forbidden_parent_ids:
            assert pid not in serialized, f"Forbidden parent ID {pid} leaked in Stage A view of {cid}!"

        # Candidate pool must not contain oracle flags or scores
        for cand in view["candidate_pool"]:
            assert "is_true_parent" not in cand
            assert "model_score" not in cand
            assert "rank" not in cand


def test_cross_rater_privacy_and_isolation(controller):
    """Verify that rater_1 view contains ZERO data or ratings from rater_2 or rater_3."""
    view_r1 = controller.get_stage_a_view("CE3-0001", "rater_1")
    serialized_r1 = json.dumps(view_r1)

    assert "rater_2" not in serialized_r1
    assert "rater_3" not in serialized_r1
    assert view_r1["rater_id"] == "rater_1"

    # Unauthorized rater ID must raise error
    with pytest.raises(UnauthorizedRaterAccessError):
        controller.get_stage_a_view("CE3-0001", "rater_4")

    with pytest.raises(UnauthorizedRaterAccessError):
        controller.get_stage_a_view("CE3-0001", "admin")


def test_submission_immutability_and_locking(controller):
    """Verify that once a rater submits their decision, it is permanently locked and immutable."""
    case_id = "CE3-0001"
    rater_id = "rater_1"

    submission = {
        "decision": "DIFFERENT_INCIDENT",
        "matched_candidate_id": None,
        "confidence": "HIGH",
        "supporting_evidence": "Candidate tickets refer to different street address.",
        "uncertainty_or_disagreement_reason": "NONE",
    }

    # First submission must succeed
    result = controller.submit_stage_a_rating(case_id, rater_id, submission)
    assert result["status"] == "LOCKED"

    # View reflects locked state
    view_after = controller.get_stage_a_view(case_id, rater_id)
    assert view_after["is_locked"] is True
    assert view_after["current_submission"]["decision"] == "DIFFERENT_INCIDENT"

    # Attempting to re-submit or modify must be REJECTED with SubmissionLockedError
    modified_submission = {
        "decision": "SAME_INCIDENT",
        "matched_candidate_id": "INC-C-CE3-0001-00",
        "confidence": "LOW",
        "supporting_evidence": "Changed my mind",
        "uncertainty_or_disagreement_reason": "NONE",
    }
    with pytest.raises(SubmissionLockedError):
        controller.submit_stage_a_rating(case_id, rater_id, modified_submission)


def test_stage_b_hard_gating_blocks_premature_activation(controller):
    """Verify that Stage B raises StageBNotPermittedError when Stage A is incomplete."""
    case_id = "CE3-0002"
    adjudicator_token = "PANEL_ADJUDICATOR_AUTH"

    # 0 of 3 raters locked -> MUST RAISE StageBNotPermittedError
    with pytest.raises(StageBNotPermittedError) as exc_info:
        controller.get_stage_b_view(case_id, adjudicator_token)
    assert "incomplete Stage A submissions" in str(exc_info.value)

    # 1 of 3 raters locked -> MUST STILL RAISE StageBNotPermittedError
    controller.submit_stage_a_rating(case_id, "rater_1", {
        "decision": "DIFFERENT_INCIDENT",
        "matched_candidate_id": None,
        "confidence": "HIGH",
        "supporting_evidence": "Distinct issue",
        "uncertainty_or_disagreement_reason": "NONE",
    })
    with pytest.raises(StageBNotPermittedError):
        controller.get_stage_b_view(case_id, adjudicator_token)

    # 2 of 3 raters locked -> MUST STILL RAISE StageBNotPermittedError
    controller.submit_stage_a_rating(case_id, "rater_2", {
        "decision": "DIFFERENT_INCIDENT",
        "matched_candidate_id": None,
        "confidence": "HIGH",
        "supporting_evidence": "Distinct issue",
        "uncertainty_or_disagreement_reason": "NONE",
    })
    with pytest.raises(StageBNotPermittedError):
        controller.get_stage_b_view(case_id, adjudicator_token)


def test_stage_b_activation_after_all_three_raters_locked(controller):
    """Verify that Stage B activates and presents reference evidence only when all 3 raters are locked."""
    case_id = "CE3-0004"  # Chicago long-lag case (parent excluded from Stage A)
    adjudicator_token = "PANEL_ADJUDICATOR_AUTH"

    # Lock all 3 raters
    controller.submit_stage_a_rating(case_id, "rater_1", {
        "decision": "DIFFERENT_INCIDENT",
        "matched_candidate_id": None,
        "confidence": "HIGH",
        "supporting_evidence": "No duplicate found in 30-day pool",
        "uncertainty_or_disagreement_reason": "NO_MATCHING_CANDIDATE",
    })
    controller.submit_stage_a_rating(case_id, "rater_2", {
        "decision": "DIFFERENT_INCIDENT",
        "matched_candidate_id": None,
        "confidence": "HIGH",
        "supporting_evidence": "Candidates in pool do not match",
        "uncertainty_or_disagreement_reason": "NO_MATCHING_CANDIDATE",
    })
    controller.submit_stage_a_rating(case_id, "rater_3", {
        "decision": "INSUFFICIENT_EVIDENCE",
        "matched_candidate_id": None,
        "confidence": "MEDIUM",
        "supporting_evidence": "Uncertain about historical tickets",
        "uncertainty_or_disagreement_reason": "INSUFFICIENT_CONTEXT",
    })

    assert controller.is_case_stage_a_locked(case_id) is True

    # Now Stage B activates successfully!
    stage_b_view = controller.get_stage_b_view(case_id, adjudicator_token)
    assert stage_b_view["case_id"] == case_id
    assert stage_b_view["agreement_pattern"] == "MAJORITY_2_1"

    # All 3 human ratings are preserved exactly
    ratings = stage_b_view["locked_human_ratings"]
    assert ratings["rater_1"]["decision"] == "DIFFERENT_INCIDENT"
    assert ratings["rater_2"]["decision"] == "DIFFERENT_INCIDENT"
    assert ratings["rater_3"]["decision"] == "INSUFFICIENT_EVIDENCE"

    # Reference evidence is now visible
    adj_ref = stage_b_view["adjudication_reference_view"]
    assert adj_ref["administrative_evidence_type"] == "ADMINISTRATIVE_LINKED_PARENT"
    assert adj_ref["true_parent_retrieved_in_candidate_pool"] is False

    # Long-lag parent is available for adjudicators
    parent_rec = adj_ref["verified_administrative_parent"]
    assert parent_rec is not None
    assert "parent_sr_number" in parent_rec
    assert len(parent_rec["parent_sr_number"]) > 0
    assert parent_rec["exclusion_reason"] == "EXCLUDED_TEMPORAL_WINDOW_EXCEEDS_30_DAYS"
    assert parent_rec["physical_distance_meters"] == 0.0
    assert abs(parent_rec["temporal_delta_days"] - 61.413) < 0.01


def test_stage_b_consensus_preserves_original_ratings(controller):
    """Verify that submitting Stage B consensus preserves the original 3 human ratings without alteration."""
    case_id = "CE3-0004"
    adjudicator_token = "PANEL_ADJUDICATOR_AUTH"

    # Submit Stage A
    for r in ["rater_1", "rater_2", "rater_3"]:
        controller.submit_stage_a_rating(case_id, r, {
            "decision": "DIFFERENT_INCIDENT",
            "matched_candidate_id": None,
            "confidence": "HIGH",
            "supporting_evidence": "Candidate pool negative",
            "uncertainty_or_disagreement_reason": "NONE",
        })

    consensus = {
        "consensus_decision": "SAME_INCIDENT",
        "matched_candidate_id": None,
        "agreement_type": "SPLIT_RESOLVED_BY_LEAD",
        "disagreement_reason_logged": "Administrative reference confirms duplicate with 61d lag outside 30d window",
        "panel_notes": "Adjudicated as administrative duplicate based on official Chicago parent ticket.",
    }

    result = controller.submit_stage_b_consensus(case_id, adjudicator_token, consensus)
    assert result["status"] == "ADJUDICATED"

    # Verify Stage A human ratings remain unchanged
    view_after = controller.get_stage_b_view(case_id, adjudicator_token)
    assert view_after["locked_human_ratings"]["rater_1"]["decision"] == "DIFFERENT_INCIDENT"
    assert view_after["locked_human_ratings"]["rater_2"]["decision"] == "DIFFERENT_INCIDENT"
    assert view_after["locked_human_ratings"]["rater_3"]["decision"] == "DIFFERENT_INCIDENT"
    assert view_after["adjudication_panel_consensus"]["consensus_decision"] == "SAME_INCIDENT"
