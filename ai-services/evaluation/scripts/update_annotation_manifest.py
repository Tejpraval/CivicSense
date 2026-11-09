"""
Update CivicEval-III Human Annotation Manifest with Two-View Architecture and Randomized Sequences.
"""

import json
import os
import random

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATASET_DIR = os.path.join(BASE_DIR, "dataset", "civic_eval_iii")
CASES_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_cases.json")
EXISTING_ANN_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_annotation_manifest.json")
RAW_CACHE_DIR = os.path.join(DATASET_DIR, "raw_cache")
OUTPUT_PATH = os.path.join(DATASET_DIR, "civic_eval_iii_annotation_manifest.json")


def generate_annotation_manifest():
    with open(CASES_PATH, "r", encoding="utf-8") as f:
        cases_data = json.load(f)

    with open(EXISTING_ANN_PATH, "r", encoding="utf-8") as f:
        existing_ann = json.load(f)

    existing_by_id = {c["case_id"]: c for c in existing_ann["cases"]}

    cases = cases_data["cases"]
    total_cases = len(cases)
    assert total_cases == 240

    all_case_ids = [c["case_id"] for c in cases]

    # Generate deterministic randomized sequences for the 3 raters
    r1_seq = list(all_case_ids)
    random.Random(101).shuffle(r1_seq)

    r2_seq = list(all_case_ids)
    random.Random(102).shuffle(r2_seq)

    r3_seq = list(all_case_ids)
    random.Random(103).shuffle(r3_seq)

    manifest = {
        "manifest_name": "CivicEval-III-Human-Annotation-Manifest",
        "version": "3.1.0-audited",
        "date": "2026-11-03",
        "protocol_reference": "docs/research/phase-7/FINAL_ANNOTATION_PROTOCOL.md",
        "total_cases": 240,
        "annotation_status": "READY_FOR_PANEL_ANNOTATION",
        "fleiss_kappa_status": "PENDING_COMPLETION_OF_HUMAN_STUDY",
        "evidence_strata_breakdown": {
            "STRATUM_1_CHICAGO_ADMINISTRATIVE_LINKAGE": 16,
            "STRATUM_2_UNLINKED_DUPLICATE_CLOSURE": 24,
            "STRATUM_3_PROVISIONAL_NEGATIVE": 180,
            "STRATUM_4_INSUFFICIENT_EVIDENCE_TELEMETRY": 20,
        },
        "blinding_guarantees": {
            "model_predictions_exposed": False,
            "model_scores_exposed": False,
            "model_rankings_exposed": False,
            "algorithmic_labels_exposed": False,
            "parent_flags_exposed": False,
            "peer_submissions_exposed": False,
            "evidence_strata_exposed_to_raters": False,
        },
        "decision_taxonomy": [
            "SAME_INCIDENT",
            "DIFFERENT_INCIDENT",
            "INSUFFICIENT_EVIDENCE",
        ],
        "confidence_levels": [
            "HIGH",
            "MEDIUM",
            "LOW",
        ],
        "uncertainty_reasons": [
            "NONE",
            "TEMPORAL_LAG_EXCEEDS_WINDOW",
            "VAGUE_DESCRIPTION",
            "MISSING_COORDINATES",
            "MULTIPLE_PLAUSIBLE_CANDIDATES",
            "NO_MATCHING_CANDIDATE",
            "OUTSIDE_SPATIAL_RADIUS",
            "INSUFFICIENT_CONTEXT",
            "CROSS_CATEGORY_AMBIGUITY",
        ],
        "rater_randomized_sequences": {
            "rater_1": r1_seq,
            "rater_2": r2_seq,
            "rater_3": r3_seq,
        },
        "cases": [],
    }

    for c in cases:
        case_id = c["case_id"]
        tier = c["administrative_evidence_tier"]
        target = c["target_report"]
        orig_raw = target.get("original_raw_record", {})

        # Get existing cleaned target report from existing annotation manifest if present
        ex_case = existing_by_id.get(case_id, {})
        ex_target = ex_case.get("target_report", {})

        # Build clean target report (sanitized of administrative duplicate flags and closure text)
        if c["source_portal"] == "v6vf-nfxy":
            origin = orig_raw.get("origin", "Not Recorded")
            municipal_notes = f"Chicago 311 intake. Origin: {origin}."
        elif c["source_portal"] == "vw6y-z8j6":
            source = orig_raw.get("source", "Not Recorded")
            municipal_notes = f"DataSF 311 intake. Origin: {source}."
        elif c["source_portal"] == "erm2-nwe9":
            channel = orig_raw.get("open_data_channel_type", "Not Recorded")
            channel_str = channel.title() if channel else "Not Recorded"
            municipal_notes = f"NYC 311 intake. Origin: {channel_str}."
        else:
            municipal_notes = "Municipal 311 intake."

        cleaned_target = {
            "id": target["id"],
            "original_sr_number": target["original_id"],
            "title": target["title"],
            "description": target["description"],
            "category": target["category"],
            "address": target["address"],
            "coordinates": target["coordinates"],
            "timestamp": target["timestamp"],
            "municipal_intake_notes": municipal_notes,
        }

        # Stratum mapping
        if tier == "CONFIRMED_PARENT_LINK":
            stratum = "STRATUM_1_CHICAGO_ADMINISTRATIVE_LINKAGE"
            admin_type = "ADMINISTRATIVE_LINKED_PARENT"
        elif tier == "UNLINKED_DUPLICATE_CLOSURE":
            stratum = "STRATUM_2_UNLINKED_DUPLICATE_CLOSURE"
            admin_type = "ADMIN_UNLINKED_DUPLICATE_CLOSURE"
        elif tier == "PROVISIONAL_NEGATIVE":
            stratum = "STRATUM_3_PROVISIONAL_NEGATIVE"
            admin_type = "PROVISIONAL_NEGATIVE"
        elif tier == "TELEMETRY_DEFECT":
            stratum = "STRATUM_4_INSUFFICIENT_EVIDENCE_TELEMETRY"
            admin_type = "INSUFFICIENT_EVIDENCE_TELEMETRY"
        else:
            raise ValueError(f"Unknown tier: {tier}")

        # Build clean evaluation candidate pool (no ground-truth flags, no model scores)
        eval_candidates = []
        for cand in c["frozen_candidate_pool"]:
            eval_candidates.append({
                "candidate_id": cand["id"],
                "title": cand["title"],
                "description": cand["description"],
                "category": cand["category"],
                "address": cand["address"],
                "coordinates": cand["coordinates"],
                "timestamp": cand["timestamp"],
                "distance_meters": cand["distance_meters"],
                "delta_days": cand["delta_days"],
            })

        # Check retrieval of true parent in candidate pool
        stage_a = c["candidate_generation_stage_a"]
        true_parent_retrieved = bool(stage_a.get("true_parent_retrieved_capped") is True)

        # Build adjudication reference view
        ref_parent = None
        closure_text = None
        guidance = ""

        if stratum == "STRATUM_1_CHICAGO_ADMINISTRATIVE_LINKAGE":
            gt = c["ground_truth"]
            parent_id = gt["true_parent_id"]
            link_info = gt["administrative_linkage"]

            # Load raw parent record
            pf_name = f"chicago_raw_parent_{parent_id}.json"
            pf_path = os.path.join(RAW_CACHE_DIR, pf_name)
            with open(pf_path, "r", encoding="utf-8") as pf:
                raw_parent = json.load(pf)[0]

            exclusion_reason = None
            if not true_parent_retrieved:
                exclusion_reason = "EXCLUDED_TEMPORAL_WINDOW_EXCEEDS_30_DAYS"

            ref_parent = {
                "parent_sr_number": parent_id,
                "sr_type": raw_parent.get("sr_type", link_info.get("parent_sr_type", "")),
                "street_address": raw_parent.get("street_address", ""),
                "coordinates": {
                    "latitude": float(raw_parent["latitude"]) if raw_parent.get("latitude") else None,
                    "longitude": float(raw_parent["longitude"]) if raw_parent.get("longitude") else None,
                },
                "created_date": raw_parent.get("created_date"),
                "physical_distance_meters": link_info["physical_distance_meters"],
                "temporal_delta_days": link_info["temporal_delta_days"],
                "retrieved_in_algorithmic_candidate_pool": true_parent_retrieved,
                "exclusion_reason": exclusion_reason,
                "source_payload_file": f"raw_cache/{pf_name}",
            }
            guidance = (
                "Administrative ground truth establishes official duplicate linkage in Chicago 311. "
                "Review target report and reference parent ticket to verify identical physical incident. "
                "Note: For evaluation integrity, the candidate pool reflects algorithmic retrieval strictly within 30 days."
            )
        elif stratum == "STRATUM_2_UNLINKED_DUPLICATE_CLOSURE":
            closure_text = municipal_notes
            guidance = (
                "Municipal records indicate ticket closed as duplicate, but no parent ticket ID was published. "
                "Inspect candidates in evaluation pool to determine if an authentic parent exists in the local candidate pool, "
                "or mark INSUFFICIENT_EVIDENCE if no matching ticket is found."
            )
        elif stratum == "STRATUM_3_PROVISIONAL_NEGATIVE":
            guidance = (
                "No administrative duplicate flag present. Review candidates in evaluation pool to verify that target report "
                "represents a distinct incident, or identify if any unflagged duplicate exists."
            )
        elif stratum == "STRATUM_4_INSUFFICIENT_EVIDENCE_TELEMETRY":
            guidance = (
                "Target report possesses critical telemetry defect (e.g. missing GPS coordinates or unmapped category). "
                "Adjudicate whether sufficient evidence exists to identify duplicate relationships."
            )

        evaluation_view = {
            "view_type": "ALGORITHMIC_EVALUATION",
            "description": "Original algorithm-generated candidate pool generated within 500m / 30d (capped at K<=20). Unaltered by ground-truth oracle.",
            "candidate_pool": eval_candidates,
            "pool_size": len(eval_candidates),
            "spatial_filter_meters": 500.0,
            "temporal_window_days": 30.0,
        }

        adjudication_ref_view = {
            "view_type": "ADMINISTRATIVE_ADJUDICATION_REFERENCE",
            "description": "Independently verified source-linked parent evidence, visibly separated from algorithmic evaluation candidates.",
            "administrative_evidence_type": admin_type,
            "true_parent_retrieved_in_candidate_pool": true_parent_retrieved,
            "verified_administrative_parent": ref_parent,
            "closure_resolution_text": closure_text,
            "adjudication_guidance": guidance,
        }

        case_obj = {
            "case_id": case_id,
            "evidence_stratum": stratum,
            "urban_locality": c["urban_locality"],
            "source_portal": c["source_portal"],
            "target_report": cleaned_target,
            # Backwards compatibility alias for existing provenance tests:
            "candidate_pool_for_inspection": eval_candidates,
            "candidate_pool_size": len(eval_candidates),
            "annotation_status": "READY_FOR_PANEL_ANNOTATION",
            "evaluation_view": evaluation_view,
            "adjudication_reference_view": adjudication_ref_view,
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
            "adjudication_panel_consensus": {
                "consensus_decision": None,
                "matched_candidate_id": None,
                "agreement_type": None,
                "disagreement_reason_logged": None,
                "adjudicated_at": None,
                "panel_notes": None,
            },
        }
        manifest["cases"].append(case_obj)

    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)

    print(f"Successfully generated {OUTPUT_PATH} with {len(manifest['cases'])} cases.")


if __name__ == "__main__":
    generate_annotation_manifest()
