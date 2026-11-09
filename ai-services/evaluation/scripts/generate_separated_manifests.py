"""
Generate Physically Segregated Stage A (Blind) and Stage B (Reference) Manifests for CivicEval-III.
"""

import copy
import json
import os
import re

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATASET_DIR = os.path.join(BASE_DIR, "dataset", "civic_eval_iii")
ANN_MANIFEST_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_annotation_manifest.json")

STAGE_A_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_stage_a_manifest.json")
STAGE_B_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_stage_b_reference_manifest.json")


def generate_separated_manifests():
    with open(ANN_MANIFEST_PATH, "r", encoding="utf-8") as f:
        master = json.load(f)

    # 1. Build Stage A Blind Manifest
    stage_a = {
        "manifest_name": "CivicEval-III-Stage-A-Blind-Annotation-Manifest",
        "protocol_stage": "STAGE_A_BLIND_INDEPENDENT_ANNOTATION",
        "version": "1.0.0-blind",
        "date": "2026-11-03",
        "protocol_reference": "docs/research/phase-7/FINAL_ANNOTATION_PROTOCOL.md",
        "total_cases": master["total_cases"],
        "annotation_status": "READY_FOR_PANEL_ANNOTATION",
        "blinding_invariants": {
            "model_predictions_exposed": False,
            "administrative_parent_evidence_exposed": False,
            "evidence_strata_exposed": False,
            "peer_submissions_exposed": False,
        },
        "decision_taxonomy": master["decision_taxonomy"],
        "confidence_levels": master["confidence_levels"],
        "uncertainty_reasons": master["uncertainty_reasons"],
        "rater_randomized_sequences": master["rater_randomized_sequences"],
        "cases": [],
    }

    # 2. Build Stage B Reference Manifest
    stage_b = {
        "manifest_name": "CivicEval-III-Stage-B-Adjudication-Reference-Manifest",
        "protocol_stage": "STAGE_B_EVIDENCE_ASSISTED_ADJUDICATION",
        "version": "1.0.0-reference",
        "date": "2026-11-03",
        "protocol_reference": "docs/research/phase-7/FINAL_ANNOTATION_PROTOCOL.md",
        "total_cases": master["total_cases"],
        "activation_prerequisite": "All 3 independent Stage A submissions must be locked before Stage B activation",
        "adjudication_status": "PENDING_STAGE_A_COMPLETION",
        "evidence_strata_breakdown": master["evidence_strata_breakdown"],
        "cases": [],
    }

    for c in master["cases"]:
        cid = c["case_id"]
        ev = c["evaluation_view"]
        adj = c["adjudication_reference_view"]

        # Stage A Case: strictly target report and evaluation candidate pool
        # ZERO reference view, ZERO strata, ZERO parent flags, ZERO administrative duplicate text
        sanitized_target = copy.deepcopy(c["target_report"])
        notes = sanitized_target.get("municipal_intake_notes", "")
        if notes:
            # Strip administrative duplicate flags and resolution text
            notes_clean = re.sub(r"\s*Admin Duplicate Flag:\s*(True|False)\.?", "", notes, flags=re.IGNORECASE)
            notes_clean = re.sub(r"\s*Status:\s*[^.]+\.", "", notes_clean, flags=re.IGNORECASE)
            notes_clean = re.sub(r"\s*Status Notes:\s*[^.]+(\.|$)", "", notes_clean, flags=re.IGNORECASE)
            notes_clean = re.sub(r"\s*Resolution Description:\s*[^.]+(\.|$)", "", notes_clean, flags=re.IGNORECASE)
            notes_clean = re.sub(r"\s*Duplicate[^\.]*(\.|$)", "", notes_clean, flags=re.IGNORECASE)
            notes_clean = re.sub(r"\s+", " ", notes_clean).strip()
            if not notes_clean.endswith("."):
                notes_clean += "."
            sanitized_target["municipal_intake_notes"] = notes_clean

        stage_a_case = {
            "case_id": cid,
            "urban_locality": c["urban_locality"],
            "target_report": sanitized_target,
            "candidate_pool": ev["candidate_pool"],
            "candidate_pool_size": ev["pool_size"],
            "ratings": {
                "rater_1": {
                    "decision": None,
                    "matched_candidate_id": None,
                    "confidence": None,
                    "supporting_evidence": None,
                    "uncertainty_or_disagreement_reason": None,
                    "submitted_at": None,
                },
                "rater_2": {
                    "decision": None,
                    "matched_candidate_id": None,
                    "confidence": None,
                    "supporting_evidence": None,
                    "uncertainty_or_disagreement_reason": None,
                    "submitted_at": None,
                },
                "rater_3": {
                    "decision": None,
                    "matched_candidate_id": None,
                    "confidence": None,
                    "supporting_evidence": None,
                    "uncertainty_or_disagreement_reason": None,
                    "submitted_at": None,
                },
            },
            "locked_status": {
                "rater_1": False,
                "rater_2": False,
                "rater_3": False,
            },
        }
        stage_a["cases"].append(stage_a_case)

        # Stage B Case: reference parent evidence and consensus record
        stage_b_case = {
            "case_id": cid,
            "urban_locality": c["urban_locality"],
            "source_portal": c["source_portal"],
            "evidence_stratum": c["evidence_stratum"],
            "administrative_evidence_type": adj["administrative_evidence_type"],
            "true_parent_retrieved_in_candidate_pool": adj["true_parent_retrieved_in_candidate_pool"],
            "verified_administrative_parent": adj.get("verified_administrative_parent"),
            "closure_resolution_text": adj.get("closure_resolution_text"),
            "adjudication_guidance": adj.get("adjudication_guidance"),
            "adjudication_panel_consensus": {
                "consensus_decision": None,
                "matched_candidate_id": None,
                "agreement_type": None,
                "disagreement_reason_logged": None,
                "adjudicated_at": None,
                "panel_notes": None,
            },
        }
        stage_b["cases"].append(stage_b_case)

    with open(STAGE_A_PATH, "w", encoding="utf-8") as f:
        json.dump(stage_a, f, indent=2)

    with open(STAGE_B_PATH, "w", encoding="utf-8") as f:
        json.dump(stage_b, f, indent=2)

    print(f"Generated Stage A Blind Manifest: {STAGE_A_PATH} ({len(stage_a['cases'])} cases)")
    print(f"Generated Stage B Reference Manifest: {STAGE_B_PATH} ({len(stage_b['cases'])} cases)")


if __name__ == "__main__":
    generate_separated_manifests()
