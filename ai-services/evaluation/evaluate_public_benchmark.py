#!/usr/bin/env python3
"""
CivicSense Public Benchmark Evaluation Harness — Stage 1 (Development Partition)

Evaluates the CivicSense similarity and autonomous triage pipeline against the
600-record immutable public benchmark.

Stage 1 Restrictions:
- Strictly locked to the development partition (240 records across Batches 01-12).
- Prohibits evaluation of the held-out test partition (locked until Stage 4).
- Production-faithful inference adapter using SimilarityEngine and the exact
  autonomous triage policy from agentTriageService.js.
- Evaluates candidate retrieval & ranking strictly on eligible ground-truth duplicate cases.
- Evaluates 3-class triage accuracy, Macro-F1, Confusion Matrix, False-Link Rate (FLR),
  epistemological tiers, relational provenance, category-stratified metrics, and latency.

Outputs:
- ai-services/evaluation/reports/dev_predictions.json
- ai-services/evaluation/reports/dev_metrics.json
- ai-services/evaluation/reports/dev_metrics.csv
"""

import os
import sys
import time
import json
import csv
import hashlib
import argparse
from pathlib import Path
from typing import Dict, List, Any, Optional, Tuple
from collections import defaultdict

import numpy as np
import joblib

# Ensure ai-services root is in Python path
BASE_DIR = Path(__file__).resolve().parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from api.similarity.engine import SimilarityEngine
from api.similarity.schemas import (
    ReportRepresentation,
    ReportCoordinate,
    RankedCandidate,
    RankResponse
)

# Canonical CivicSense categories
CANONICAL_CATEGORIES = [
    "roads",
    "footpaths",
    "streetlights",
    "garbage",
    "water",
    "drainage",
    "other"
]

# Canonical triage decision labels
CANONICAL_TRIAGE_MAP = {
    "ATTACH_TO_EXISTING_INCIDENT": "ATTACH_TO_EXISTING_INCIDENT",
    "LIKELY_DUPLICATE": "ATTACH_TO_EXISTING_INCIDENT",
    "POTENTIALLY_NEW_INCIDENT": "POTENTIALLY_NEW_INCIDENT",
    "MANUAL_REVIEW_REQUIRED": "MANUAL_REVIEW_REQUIRED",
    "AMBIGUOUS": "MANUAL_REVIEW_REQUIRED",
    "LOW_CONFIDENCE": "MANUAL_REVIEW_REQUIRED"
}

TRIAGE_CLASSES = [
    "ATTACH_TO_EXISTING_INCIDENT",
    "POTENTIALLY_NEW_INCIDENT",
    "MANUAL_REVIEW_REQUIRED"
]

EXPECTED_FROZEN_CONFIG_SHA256 = "f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557"
DEFAULT_FROZEN_CONFIG_PATH = BASE_DIR / "evaluation" / "configs" / "frozen_stage_3_config.json"
EXPECTED_FROZEN_CALIBRATOR_SHA256 = "e2d1e4dafa5e9d9a05dbd5b76d5acb00a4c9ac2d174182d103f49d07193f28a2"
DEFAULT_FROZEN_CALIBRATOR_PATH = BASE_DIR / "evaluation" / "configs" / "frozen_isotonic_calibrator.joblib"
HELD_OUT_AUDIT_LOG_PATH = BASE_DIR / "evaluation" / "reports" / "held_out_access_audit.log"


def load_frozen_configuration(config_path: Path) -> Tuple[Dict[str, Any], str]:
    """
    Loads and validates the frozen experiment configuration file.
    Verifies canonical JSON SHA-256 hash against the pre-registered candidate checksum.
    """
    if not config_path.exists():
        raise FileNotFoundError(f"Frozen configuration file missing: {config_path}")

    with open(config_path, "r", encoding="utf-8") as f:
        config = json.load(f)

    canonical_json = json.dumps(config, sort_keys=True).encode("utf-8")
    computed_hash = hashlib.sha256(canonical_json).hexdigest()

    if computed_hash != EXPECTED_FROZEN_CONFIG_SHA256:
        raise ValueError(
            f"Configuration Integrity Error: Computed SHA-256 '{computed_hash}' does not match "
            f"expected frozen checksum '{EXPECTED_FROZEN_CONFIG_SHA256}'."
        )

    return config, computed_hash


def load_frozen_calibrator(calibrator_path: Optional[Path]) -> Tuple[Optional[Any], Optional[str]]:
    """
    Loads and validates the frozen Isotonic Regression calibration artifact.
    Verifies raw binary SHA-256 hash against the pre-registered candidate checksum.
    Returns: (calibrator_model, computed_hash)
    """
    if calibrator_path is None or not calibrator_path.exists():
        return None, None

    artifact_bytes = calibrator_path.read_bytes()
    computed_hash = hashlib.sha256(artifact_bytes).hexdigest()

    if computed_hash != EXPECTED_FROZEN_CALIBRATOR_SHA256:
        raise ValueError(
            f"Calibrator Integrity Error: Computed SHA-256 '{computed_hash}' does not match "
            f"expected frozen checksum '{EXPECTED_FROZEN_CALIBRATOR_SHA256}'."
        )

    calibrator = joblib.load(calibrator_path)
    return calibrator, computed_hash


class ProductionTriageAdapter:
    """
    Adapter executing production triage policy matching server/src/services/agentTriageService.js.
    Supports parameterized thresholds and multi-signal weights from frozen experiment configuration.
    """
    def __init__(
        self,
        similarity_engine: SimilarityEngine,
        duplicate_min_score: float = 0.75,
        duplicate_max_distance_meters: float = 100.0,
        ambiguous_min_score: float = 0.50,
        novel_max_score: float = 0.50,
        weights: Optional[Dict[str, float]] = None,
        max_dist_meters: float = 500.0,
        temporal_half_life: float = 7.0
    ):
        self.engine = similarity_engine
        self.duplicate_min_score = duplicate_min_score
        self.duplicate_max_distance_meters = duplicate_max_distance_meters
        self.ambiguous_min_score = ambiguous_min_score
        self.novel_max_score = novel_max_score
        self.weights = weights
        self.max_dist_meters = max_dist_meters
        self.temporal_half_life = temporal_half_life

    def triage_case(
        self,
        case: Dict[str, Any]
    ) -> Dict[str, Any]:
        """
        Executes candidate retrieval, similarity ranking, and production triage decision.
        """
        cid = case["case_id"]
        t_rep_data = case["target_report"]
        t_coords = t_rep_data.get("coordinates")
        
        rep_coord = None
        has_valid_coords = False
        if (
            t_coords and
            t_coords.get("latitude") is not None and
            t_coords.get("longitude") is not None and
            not (t_coords.get("latitude") == 0 and t_coords.get("longitude") == 0)
        ):
            try:
                lat = float(t_coords["latitude"])
                lon = float(t_coords["longitude"])
                if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
                    rep_coord = ReportCoordinate(latitude=lat, longitude=lon)
                    has_valid_coords = True
            except (ValueError, TypeError):
                has_valid_coords = False

        target_rep = ReportRepresentation(
            id=cid,
            title=t_rep_data.get("title", ""),
            description=t_rep_data.get("description", ""),
            category=t_rep_data.get("category", "other"),
            address=t_rep_data.get("address"),
            coordinates=rep_coord,
            timestamp=t_rep_data.get("timestamp")
        )

        ctx = case.get("active_context") or case.get("context_features") or {}
        nearby_reports = ctx.get("nearby_reports", [])

        candidate_reps: List[ReportRepresentation] = []
        cand_incident_map: Dict[str, Optional[str]] = {}

        for nr in nearby_reports:
            n_coords = nr.get("coordinates")
            nr_coord = None
            if (
                n_coords and
                n_coords.get("latitude") is not None and
                n_coords.get("longitude") is not None and
                not (n_coords.get("latitude") == 0 and n_coords.get("longitude") == 0)
            ):
                try:
                    c_lat = float(n_coords["latitude"])
                    c_lon = float(n_coords["longitude"])
                    if -90.0 <= c_lat <= 90.0 and -180.0 <= c_lon <= 180.0:
                        nr_coord = ReportCoordinate(latitude=c_lat, longitude=c_lon)
                except (ValueError, TypeError):
                    nr_coord = None

            c_rep = ReportRepresentation(
                id=nr.get("id", ""),
                title=nr.get("title", ""),
                description=nr.get("description", ""),
                category=nr.get("category", "other"),
                address=nr.get("address"),
                coordinates=nr_coord,
                timestamp=nr.get("timestamp")
            )
            candidate_reps.append(c_rep)
            cand_incident_map[nr.get("id")] = nr.get("incidentId")

        # Measure inference execution time
        t_start = time.perf_counter()
        ranked: List[RankedCandidate] = []
        if candidate_reps:
            if self.weights is not None:
                for cand in candidate_reps:
                    if cand.id == target_rep.id:
                        continue
                    score_res = self.engine.score_pair(
                        report_a=target_rep,
                        report_b=cand,
                        max_dist_meters=self.max_dist_meters,
                        temporal_half_life=self.temporal_half_life,
                        weights=self.weights
                    )
                    ranked_cand = RankedCandidate(
                        candidate_id=cand.id,
                        composite_score=score_res.scores.composite_score,
                        tier=score_res.tier,
                        component_scores=score_res.scores,
                        distance_meters=score_res.distance_meters,
                        delta_days=score_res.delta_days,
                        reasons=score_res.reasons,
                        safety_flags=score_res.safety_flags,
                        vision_contribution_status=score_res.safety_flags.vision_status
                    )
                    ranked.append(ranked_cand)
                ranked.sort(key=lambda x: x.composite_score, reverse=True)
            else:
                try:
                    rank_res = self.engine.rank_candidates(
                        target_rep,
                        candidate_reps,
                        max_dist_meters=self.max_dist_meters,
                        temporal_half_life=self.temporal_half_life
                    )
                except TypeError:
                    rank_res = self.engine.rank_candidates(target_rep, candidate_reps)
                ranked = rank_res.ranked_candidates
        latency_ms = (time.perf_counter() - t_start) * 1000.0

        top_cand = ranked[0] if ranked else None
        top_score = top_cand.composite_score if top_cand else 0.0
        top_dist = top_cand.distance_meters if top_cand else None
        has_dist_evidence = (
            top_dist is not None and
            not (isinstance(top_dist, float) and (top_dist != top_dist))
        )

        # Apply Production Autonomous Triage Policy
        decision = None
        reason = ""
        linked_incident_id = None
        top_candidate_id = top_cand.candidate_id if top_cand else None

        # Check: Missing / Invalid Coordinates
        # Production behavior: missing coordinates make auto-link unsafe, routing report to MANUAL_REVIEW_REQUIRED
        if not has_valid_coords:
            decision = "MANUAL_REVIEW_REQUIRED"
            reason = "Report lacks verified geographic coordinates; requires manual supervisory verification."
        
        # Check 5A: Likely Duplicate (ATTACH_TO_EXISTING_INCIDENT)
        elif (
            top_cand and
            top_score >= self.duplicate_min_score and
            has_dist_evidence and
            top_dist <= self.duplicate_max_distance_meters
        ):
            cand_cat = next((cr.category for cr in candidate_reps if cr.id == top_cand.candidate_id), "")
            cat_match = (
                cand_cat.lower() == target_rep.category.lower() or
                self.engine.compute_category_similarity(cand_cat, target_rep.category) >= 0.5
            )
            if cat_match:
                decision = "ATTACH_TO_EXISTING_INCIDENT"
                linked_incident_id = cand_incident_map.get(top_cand.candidate_id)
                reason = f"High-confidence duplicate detected (similarity: {top_score:.2f}, distance: {round(top_dist)}m, category match: '{target_rep.category}')."
            else:
                decision = "MANUAL_REVIEW_REQUIRED"
                reason = f"High similarity ({top_score:.2f}) but category mismatch ('{target_rep.category}' vs '{cand_cat}'); requires operator review."

        # Check 5B: Ambiguous (MANUAL_REVIEW_REQUIRED)
        elif (
            any(rc.composite_score >= self.ambiguous_min_score for rc in ranked) or
            (top_cand and top_score >= self.duplicate_min_score and (not has_dist_evidence or top_dist > self.duplicate_max_distance_meters))
        ):
            decision = "MANUAL_REVIEW_REQUIRED"
            if top_cand and top_score >= self.duplicate_min_score and top_dist and top_dist > self.duplicate_max_distance_meters:
                reason = f"High semantic similarity ({top_score:.2f}) but distance ({round(top_dist)}m) exceeds safe auto-link threshold of {self.duplicate_max_distance_meters}m."
            else:
                reason = "Candidate similarity in ambiguous range [0.50 - 0.75); manual supervisory verification recommended."

        # Check 5C: Potentially New Incident (POTENTIALLY_NEW_INCIDENT)
        else:
            decision = "POTENTIALLY_NEW_INCIDENT"
            reason = "All candidates below similarity threshold; no matching active incident found within spatial radius."

        return {
            "case_id": cid,
            "decision": decision,
            "reason": reason,
            "top_candidate_id": top_candidate_id,
            "top_score": top_score,
            "top_distance_meters": top_dist,
            "linked_incident_id": linked_incident_id,
            "ranked_candidates": [
                {
                    "candidate_id": rc.candidate_id,
                    "composite_score": rc.composite_score,
                    "distance_meters": rc.distance_meters,
                    "text_score": rc.component_scores.text_score,
                    "geo_score": rc.component_scores.geo_score,
                    "category_score": rc.component_scores.category_score,
                    "time_score": rc.component_scores.time_score
                }
                for rc in ranked
            ],
            "latency_ms": latency_ms
        }


def log_held_out_access_attempt(action: str, partition: str, authorized: bool, reason: str = ""):
    """Logs any attempt to access or evaluate the held-out test partition."""
    HELD_OUT_AUDIT_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    ts = time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
    entry = f"[{ts}] ACTION={action} PARTITION={partition} AUTHORIZED={authorized} REASON={reason}\n"
    with open(HELD_OUT_AUDIT_LOG_PATH, "a", encoding="utf-8") as f:
        f.write(entry)


def load_partition_cases(
    dataset_dir: Path,
    partition: str = "dev",
    authorized_partitions: Optional[Tuple[str, ...]] = None,
    stage_4_authorized: bool = False
) -> List[Dict[str, Any]]:
    """
    Loads benchmark cases strictly matching the requested partition across all 12 batches.
    Validates dataset integrity and enforces partition isolation.
    """
    allowed = authorized_partitions if authorized_partitions is not None else ("dev",)

    if partition == "held_out_test":
        log_held_out_access_attempt("LOAD_PARTITION", partition, stage_4_authorized, "Stage 1/2/3 unauthorized load attempt")
        if not stage_4_authorized:
            raise ValueError(
                f"Stage 1 Authorization Error: Evaluation on '{partition}' is forbidden. "
                "Stage 1 is strictly restricted to the 'dev' partition. "
                "The held-out test partition remains locked until Stage 4."
            )

    if partition not in allowed:
        raise ValueError(
            f"Stage 1 Authorization Error: Evaluation on '{partition}' is forbidden. "
            f"Allowed partitions under current mode: {allowed}. "
            "The held-out test partition remains locked until Stage 4."
        )

    expected_counts = {
        "dev": 240,
        "calibration": 120,
        "held_out_test": 240
    }

    cases = []
    total_batch_files = 12

    for b in range(1, total_batch_files + 1):
        b_str = f"{b:02d}"
        fpath = dataset_dir / f"civic_eval_public_batch_{b_str}_50.json"
        if not fpath.exists():
            raise FileNotFoundError(f"Missing benchmark batch file: {fpath}")

        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)

        batch_cases = data.get("cases", [])
        for c in batch_cases:
            c_part = c.get("dataset_partition")
            if c_part == partition:
                c_copy = dict(c)
                c_copy["batch_index"] = b_str
                cases.append(c_copy)

    exp_count = expected_counts.get(partition, 240)
    if len(cases) != exp_count:
        raise ValueError(
            f"Partition Integrity Failure: Expected exactly {exp_count} {partition} records, found {len(cases)}."
        )

    return cases


def evaluate_benchmark(
    dataset_dir: Path,
    output_dir: Path,
    partition: str = "dev",
    backend: str = "sentence_transformers",
    model_name: str = "all-MiniLM-L6-v2",
    config_path: Optional[Path] = None,
    calibrator_path: Optional[Path] = None,
    stage_4_authorized: bool = False
) -> Tuple[Dict[str, Any], List[Dict[str, Any]]]:
    """
    Executes the public benchmark evaluation harness.
    """
    config_hash = None
    config_dict = None
    dup_min_score = 0.75
    dup_max_dist = 100.0
    ambig_min_score = 0.50
    novel_max_score = 0.50
    weights = None
    spatial_radius = 500.0
    temporal_half_life = 7.0

    if config_path is not None:
        config_dict, config_hash = load_frozen_configuration(config_path)
        backend = config_dict.get("backend", backend)
        model_name = config_dict.get("model_name", model_name)
        weights = config_dict.get("weights")
        thresh = config_dict.get("thresholds", {})
        dup_min_score = thresh.get("duplicateMinScore", dup_min_score)
        dup_max_dist = thresh.get("duplicateMaxDistanceMeters", dup_max_dist)
        ambig_min_score = thresh.get("ambiguousMinScore", ambig_min_score)
        novel_max_score = thresh.get("novelMaxScore", novel_max_score)
        spatial_radius = config_dict.get("spatial_candidate_query_radius_meters", spatial_radius)
        temporal_half_life = config_dict.get("temporal_decay_half_life_days", temporal_half_life)

    # Load frozen calibrator if available
    calibrator = None
    calibrator_hash = None
    if calibrator_path is None and DEFAULT_FROZEN_CALIBRATOR_PATH.exists():
        calibrator_path = DEFAULT_FROZEN_CALIBRATOR_PATH

    if calibrator_path is not None:
        calibrator, calibrator_hash = load_frozen_calibrator(calibrator_path)

    # Determine authorized partitions
    authorized_partitions = ("dev", "calibration")
    if stage_4_authorized or os.environ.get("CIVICSENSE_STAGE_4_AUTHORIZED") == "1":
        authorized_partitions = ("dev", "calibration", "held_out_test")

    print("=" * 80)
    print("CIVICSENSE PUBLIC BENCHMARK EVALUATION — STABILIZED HARNESS")
    print("=" * 80)
    print(f"Partition:               {partition.upper()} (Authorized: {partition in authorized_partitions})")
    print(f"Dataset Directory:       {dataset_dir}")
    print(f"Similarity Backend:      {backend}")
    print(f"Model Name:              {model_name}")
    if config_hash:
        print(f"Frozen Config Hash:      {config_hash}")
        print(f"Duplicate Distance Max:  {dup_max_dist} m")
    if calibrator_hash:
        print(f"Frozen Calibrator Hash:  {calibrator_hash}")
    print(f"Timestamp:               {time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime())}")
    print("-" * 80)

    # 1. Load cases
    cases = load_partition_cases(
        dataset_dir=dataset_dir,
        partition=partition,
        authorized_partitions=authorized_partitions,
        stage_4_authorized=stage_4_authorized
    )
    print(f"Successfully loaded and verified {len(cases)} {partition} records across 12 batches.")

    # 2. Initialize production similarity engine and triage adapter
    engine = SimilarityEngine.get_instance(backend=backend, model_name=model_name)
    adapter = ProductionTriageAdapter(
        similarity_engine=engine,
        duplicate_min_score=dup_min_score,
        duplicate_max_distance_meters=dup_max_dist,
        ambiguous_min_score=ambig_min_score,
        novel_max_score=novel_max_score,
        weights=weights,
        max_dist_meters=spatial_radius,
        temporal_half_life=temporal_half_life
    )
    print(f"Production inference adapter initialized. Model: {engine.model_name}, Backend: {engine.backend}")

    # 3. Process cases and collect predictions
    predictions: List[Dict[str, Any]] = []
    latencies: List[float] = []

    # Evaluation accumulators
    confusion = {exp: {pred: 0 for pred in TRIAGE_CLASSES} for exp in TRIAGE_CLASSES}
    modality_stats = defaultdict(lambda: {
        "total": 0,
        "correct": 0,
        "pred_attach": 0,
        "pred_new": 0,
        "pred_review": 0
    })
    epistemic_stats = defaultdict(lambda: {"total": 0, "correct": 0})
    relational_stats = defaultdict(lambda: {"total": 0, "correct": 0})
    category_confusion = {
        cat: {exp: {pred: 0 for pred in TRIAGE_CLASSES} for exp in TRIAGE_CLASSES}
        for cat in CANONICAL_CATEGORIES
    }

    # Retrieval tracking for CLEAR_DUPLICATE
    retrieval_ranks: List[Optional[int]] = []
    clear_dup_count = 0
    ineligible_retrieval_count = 0
    false_links_count = 0
    non_duplicate_count = 0

    print("\nExecuting production triage evaluation across 240 dev cases...")
    for idx, c in enumerate(cases):
        cid = c["case_id"]
        mod = c["modality_type"]
        meta = c.get("metadata", {})
        epistemic_tier = meta.get("ground_truth_epistemology", "UNKNOWN")
        relational_nature = (
            "NATURAL_MUNICIPAL_RECORD"
            if epistemic_tier in {"CONFIRMED_MUNICIPAL", "PROVISIONAL_NEGATIVE", "EMPIRICAL_DEFECT"}
            else "SYNTHETIC_RELATIONAL_PROBE"
        )
        target_cat = c["target_report"].get("category", "other").lower()
        if target_cat not in CANONICAL_CATEGORIES:
            target_cat = "other"

        gt = c["ground_truth"]
        expected_raw = gt.get("expected_triage_decision")
        expected = CANONICAL_TRIAGE_MAP.get(expected_raw, expected_raw)

        # Run production inference
        triage_out = adapter.triage_case(c)
        pred_decision = triage_out["decision"]
        lat_ms = triage_out["latency_ms"]
        latencies.append(lat_ms)

        is_correct = (pred_decision == expected)

        # Update confusion matrix
        if expected in confusion and pred_decision in confusion[expected]:
            confusion[expected][pred_decision] += 1
            category_confusion[target_cat][expected][pred_decision] += 1

        # Modality stats
        mod_entry = modality_stats[mod]
        mod_entry["total"] += 1
        if is_correct:
            mod_entry["correct"] += 1
        if pred_decision == "ATTACH_TO_EXISTING_INCIDENT":
            mod_entry["pred_attach"] += 1
        elif pred_decision == "POTENTIALLY_NEW_INCIDENT":
            mod_entry["pred_new"] += 1
        elif pred_decision == "MANUAL_REVIEW_REQUIRED":
            mod_entry["pred_review"] += 1

        # Epistemic & Relational stats
        epistemic_stats[epistemic_tier]["total"] += 1
        if is_correct:
            epistemic_stats[epistemic_tier]["correct"] += 1

        relational_stats[relational_nature]["total"] += 1
        if is_correct:
            relational_stats[relational_nature]["correct"] += 1

        # Candidate retrieval evaluation strictly for CLEAR_DUPLICATE
        retrieval_eval = None
        if mod == "CLEAR_DUPLICATE":
            clear_dup_count += 1
            expected_matches = [
                em.get("candidate_id") for em in gt.get("expected_similarity_matches", [])
            ]
            ranked_cands = triage_out["ranked_candidates"]
            rank_found = None
            for r_idx, rc in enumerate(ranked_cands):
                if rc["candidate_id"] in expected_matches:
                    rank_found = r_idx + 1
                    break
            retrieval_ranks.append(rank_found)
            retrieval_eval = {
                "eligible": True,
                "ground_truth_matches": expected_matches,
                "rank_found": rank_found,
                "retrieved_at_1": rank_found == 1,
                "retrieved_at_3": rank_found is not None and rank_found <= 3,
                "retrieved_at_5": rank_found is not None and rank_found <= 5
            }
        else:
            ineligible_retrieval_count += 1
            non_duplicate_count += 1
            retrieval_eval = {
                "eligible": False,
                "reason": "Non-duplicate modality has no target ground-truth duplicate candidate."
            }
            if pred_decision == "ATTACH_TO_EXISTING_INCIDENT":
                false_links_count += 1

        top_raw_score = triage_out["top_score"]
        calibrated_prob = None
        if calibrator is not None:
            calibrated_prob = float(calibrator.predict(np.array([top_raw_score], dtype=np.float64))[0])
            calibrated_prob = max(0.0, min(1.0, round(calibrated_prob, 4)))

        # Record prediction record
        pred_record = {
            "case_id": cid,
            "batch": c.get("batch_index"),
            "modality_type": mod,
            "epistemological_evidence_tier": epistemic_tier,
            "relational_nature": relational_nature,
            "canonical_category": target_cat,
            "expected_decision": expected,
            "predicted_decision": pred_decision,
            "is_correct": is_correct,
            "reason": triage_out["reason"],
            "top_candidate_id": triage_out["top_candidate_id"],
            "top_score": top_raw_score,
            "calibrated_duplicate_probability": calibrated_prob,
            "top_distance_meters": triage_out["top_distance_meters"],
            "linked_incident_id": triage_out["linked_incident_id"],
            "candidate_retrieval": retrieval_eval,
            "latency_ms": round(lat_ms, 2)
        }
        predictions.append(pred_record)

    # 4. Compute Comprehensive Metrics
    total_cases = len(cases)
    total_correct = sum(
        1 for p in predictions if p["is_correct"]
    )
    overall_accuracy = total_correct / total_cases

    # 3x3 Per-Class Precision, Recall, F1
    per_class_metrics = {}
    class_f1_sum = 0.0
    for cls in TRIAGE_CLASSES:
        tp = confusion[cls][cls]
        fp = sum(confusion[other][cls] for other in TRIAGE_CLASSES if other != cls)
        fn = sum(confusion[cls][other] for other in TRIAGE_CLASSES if other != cls)
        support = sum(confusion[cls].values())

        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        class_f1_sum += f1

        per_class_metrics[cls] = {
            "true_positives": tp,
            "false_positives": fp,
            "false_negatives": fn,
            "support": support,
            "precision": round(prec, 4),
            "recall": round(rec, 4),
            "f1": round(f1, 4)
        }
    macro_f1 = class_f1_sum / len(TRIAGE_CLASSES)

    # Candidate Retrieval Metrics (CLEAR_DUPLICATE N=24)
    recall_at_1 = sum(1 for r in retrieval_ranks if r == 1) / len(retrieval_ranks) if retrieval_ranks else 0.0
    recall_at_3 = sum(1 for r in retrieval_ranks if r is not None and r <= 3) / len(retrieval_ranks) if retrieval_ranks else 0.0
    recall_at_5 = sum(1 for r in retrieval_ranks if r is not None and r <= 5) / len(retrieval_ranks) if retrieval_ranks else 0.0
    mrr = sum(1.0 / r for r in retrieval_ranks if r is not None) / len(retrieval_ranks) if retrieval_ranks else 0.0

    # False-Link Rate (FLR)
    # Denominator: Non-duplicate cases in development partition (N=216)
    flr = false_links_count / non_duplicate_count if non_duplicate_count > 0 else 0.0

    # Per-Category Metrics & Unweighted Category Macro-F1
    category_metrics = {}
    cat_macro_f1_sum = 0.0
    active_cats = 0
    for cat in CANONICAL_CATEGORIES:
        cat_conf = category_confusion[cat]
        cat_total = sum(sum(cat_conf[exp].values()) for exp in TRIAGE_CLASSES)
        cat_correct = sum(cat_conf[cls][cls] for cls in TRIAGE_CLASSES)
        cat_acc = cat_correct / cat_total if cat_total > 0 else 0.0

        # Class F1s within category
        cat_class_f1_sum = 0.0
        for cls in TRIAGE_CLASSES:
            tp = cat_conf[cls][cls]
            fp = sum(cat_conf[other][cls] for other in TRIAGE_CLASSES if other != cls)
            fn = sum(cat_conf[cls][other] for other in TRIAGE_CLASSES if other != cls)
            prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
            rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
            f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
            cat_class_f1_sum += f1
        cat_f1 = cat_class_f1_sum / len(TRIAGE_CLASSES)

        category_metrics[cat] = {
            "support": cat_total,
            "correct": cat_correct,
            "accuracy": round(cat_acc, 4),
            "macro_f1": round(cat_f1, 4)
        }
        if cat_total > 0:
            cat_macro_f1_sum += cat_f1
            active_cats += 1

    category_macro_f1 = cat_macro_f1_sum / active_cats if active_cats > 0 else 0.0

    # High-resolution Latency Profiling
    sorted_latencies = sorted(latencies)
    latency_profile = {
        "min_ms": round(sorted_latencies[0], 2),
        "max_ms": round(sorted_latencies[-1], 2),
        "mean_ms": round(sum(latencies) / len(latencies), 2),
        "p50_ms": round(sorted_latencies[int(len(sorted_latencies) * 0.50)], 2),
        "p95_ms": round(sorted_latencies[int(len(sorted_latencies) * 0.95)], 2),
        "p99_ms": round(sorted_latencies[int(len(sorted_latencies) * 0.99)], 2),
        "throughput_cases_per_sec": round(len(latencies) / (sum(latencies) / 1000.0), 2)
    }

    # Compute extended pre-registered summary metrics
    auto_decisions = [p for p in predictions if p["predicted_decision"] in ["ATTACH_TO_EXISTING_INCIDENT", "POTENTIALLY_NEW_INCIDENT"]]
    auto_correct = [p for p in auto_decisions if p["predicted_decision"] == p["expected_decision"]]
    auto_prec = len(auto_correct) / len(auto_decisions) if auto_decisions else 0.0

    manual_decisions = [p for p in predictions if p["predicted_decision"] == "MANUAL_REVIEW_REQUIRED"]
    review_routing_rate = len(manual_decisions) / total_cases if total_cases > 0 else 0.0

    dup_cases = [p for p in predictions if p["modality_type"] == "CLEAR_DUPLICATE"]
    dup_attached = [p for p in dup_cases if p["predicted_decision"] == "ATTACH_TO_EXISTING_INCIDENT"]
    duplicate_recall = len(dup_attached) / len(dup_cases) if dup_cases else 0.0

    # Compute probability calibration metrics if calibrator was applied
    probability_calibration = None
    calib_brier = None
    calib_ece = None
    if calibrator is not None:
        probs_arr = np.array([p["calibrated_duplicate_probability"] for p in predictions], dtype=np.float64)
        labels_arr = np.array([1 if p["modality_type"] == "CLEAR_DUPLICATE" else 0 for p in predictions], dtype=np.int32)
        calib_brier = float(np.mean((probs_arr - labels_arr) ** 2))

        bin_edges = np.linspace(0.0, 1.0, 11)
        ece = 0.0
        bins_info = []
        for i in range(10):
            low, high = bin_edges[i], bin_edges[i + 1]
            mask = (probs_arr >= low) & (probs_arr <= high if i == 9 else probs_arr < high)
            n_in_bin = int(np.sum(mask))
            if n_in_bin > 0:
                bin_conf = float(np.mean(probs_arr[mask]))
                bin_acc = float(np.mean(labels_arr[mask]))
                ece += (n_in_bin / len(labels_arr)) * abs(bin_acc - bin_conf)
                bins_info.append({
                    "bin": f"[{low:.1f}, {high:.1f})",
                    "count": n_in_bin,
                    "confidence": round(bin_conf, 4),
                    "accuracy": round(bin_acc, 4),
                    "gap": round(abs(bin_acc - bin_conf), 4)
                })
            else:
                bins_info.append({
                    "bin": f"[{low:.1f}, {high:.1f})",
                    "count": 0,
                    "confidence": round((low + high) / 2, 4),
                    "accuracy": 0.0,
                    "gap": 0.0
                })
        calib_ece = float(ece)
        probability_calibration = {
            "calibrator_artifact_sha256": calibrator_hash,
            "brier_score": round(calib_brier, 4),
            "ece": round(calib_ece, 4),
            "bins": bins_info
        }

    # Assemble Master Metrics Object
    metrics = {
        "evaluation_metadata": {
            "benchmark_scope": "CivicSense Immutable 600-Record Public Benchmark",
            "evaluated_partition": partition,
            "stage": "Stage 3 Stabilized Evaluation Harness",
            "records_evaluated": total_cases,
            "backend": backend,
            "model_name": model_name,
            "candidate_configuration_sha256": config_hash,
            "calibrator_artifact_sha256": calibrator_hash,
            "policy_thresholds": {
                "duplicateMinScore": adapter.duplicate_min_score,
                "duplicateMaxDistanceMeters": adapter.duplicate_max_distance_meters,
                "ambiguousMinScore": adapter.ambiguous_min_score,
                "novelMaxScore": adapter.novel_max_score
            },
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        },
        "summary": {
            "overall_accuracy": round(overall_accuracy, 4),
            "macro_f1": round(macro_f1, 4),
            "duplicate_recall": round(duplicate_recall, 4),
            "duplicate_recall_count": len(dup_attached),
            "duplicate_total_count": len(dup_cases),
            "category_macro_f1": round(category_macro_f1, 4),
            "false_link_rate": round(flr, 4),
            "false_links_count": false_links_count,
            "non_duplicate_denominator": non_duplicate_count,
            "autonomous_precision": round(auto_prec, 4),
            "autonomous_decisions_count": len(auto_decisions),
            "autonomous_correct_count": len(auto_correct),
            "manual_review_routing_rate": round(review_routing_rate, 4),
            "manual_review_count": len(manual_decisions),
            "candidate_configuration_sha256": config_hash,
            "calibrator_artifact_sha256": calibrator_hash,
            "brier_score": round(calib_brier, 4) if calib_brier is not None else None,
            "expected_calibration_error": round(calib_ece, 4) if calib_ece is not None else None
        },
        "probability_calibration": probability_calibration,
        "candidate_retrieval_ranking": {
            "eligible_modality": "CLEAR_DUPLICATE",
            "eligible_count": clear_dup_count,
            "ineligible_count": ineligible_retrieval_count,
            "recall_at_1": round(recall_at_1, 4),
            "recall_at_3": round(recall_at_3, 4),
            "recall_at_5": round(recall_at_5, 4),
            "mrr": round(mrr, 4)
        },
        "confusion_matrix": confusion,
        "per_class_metrics": per_class_metrics,
        "modality_performance": {
            mod: {
                "support": d["total"],
                "correct": d["correct"],
                "accuracy": round(d["correct"] / d["total"], 4) if d["total"] > 0 else 0.0,
                "distribution": {
                    "pred_attach": d["pred_attach"],
                    "pred_new": d["pred_new"],
                    "pred_review": d["pred_review"]
                }
            }
            for mod, d in sorted(modality_stats.items())
        },
        "epistemological_performance": {
            tier: {
                "support": d["total"],
                "correct": d["correct"],
                "accuracy": round(d["correct"] / d["total"], 4) if d["total"] > 0 else 0.0
            }
            for tier, d in sorted(epistemic_stats.items())
        },
        "relational_provenance_performance": {
            nature: {
                "support": d["total"],
                "correct": d["correct"],
                "accuracy": round(d["correct"] / d["total"], 4) if d["total"] > 0 else 0.0
            }
            for nature, d in sorted(relational_stats.items())
        },
        "category_performance": category_metrics,
        "latency_profile": latency_profile
    }

    # 5. Save Outputs
    output_dir.mkdir(parents=True, exist_ok=True)

    pred_file = output_dir / f"{partition}_predictions.json"
    with open(pred_file, "w", encoding="utf-8") as f:
        json.dump(predictions, f, indent=2)
    print(f"\n[Saved] Raw predictions saved to: {pred_file}")

    metrics_file = output_dir / f"{partition}_metrics.json"
    with open(metrics_file, "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)
    print(f"[Saved] Metrics summary saved to:  {metrics_file}")

    # Generate Tabular CSV Summary
    csv_file = output_dir / f"{partition}_metrics.csv"
    with open(csv_file, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["Section", "Metric", "Value", "Notes"])
        writer.writerow(["Summary", "Partition Evaluated", partition.upper(), "Stage 1 Authorization"])
        writer.writerow(["Summary", "Records Evaluated", total_cases, "Strict Dev Partition"])
        writer.writerow(["Summary", "Overall Accuracy", f"{overall_accuracy*100:.2f}%", f"{total_correct}/{total_cases}"])
        writer.writerow(["Summary", "Macro-F1", f"{macro_f1:.4f}", "Unweighted Class Mean"])
        writer.writerow(["Summary", "Category Macro-F1", f"{category_macro_f1:.4f}", "7 Canonical Categories"])
        writer.writerow(["Summary", "False-Link Rate (FLR)", f"{flr*100:.2f}%", f"{false_links_count}/{non_duplicate_count}"])
        writer.writerow([])

        writer.writerow(["Candidate Retrieval", "Eligible Modality", "CLEAR_DUPLICATE", "Defensible Ground Truth Only"])
        writer.writerow(["Candidate Retrieval", "Eligible Cases (N)", clear_dup_count, "24 Chicago Duplicate Pairs"])
        writer.writerow(["Candidate Retrieval", "Ineligible Cases (N)", ineligible_retrieval_count, "Marked N/A (Non-Duplicates)"])
        writer.writerow(["Candidate Retrieval", "Recall@1", f"{recall_at_1*100:.2f}%", "Top-1 retrieval accuracy"])
        writer.writerow(["Candidate Retrieval", "Recall@3", f"{recall_at_3*100:.2f}%", "Top-3 retrieval accuracy"])
        writer.writerow(["Candidate Retrieval", "Recall@5", f"{recall_at_5*100:.2f}%", "Top-5 retrieval accuracy"])
        writer.writerow(["Candidate Retrieval", "MRR", f"{mrr:.4f}", "Mean Reciprocal Rank"])
        writer.writerow([])

        writer.writerow(["Per-Class Metrics", "Class", "Precision", "Recall", "F1-Score", "Support"])
        for cls, d in per_class_metrics.items():
            writer.writerow(["Per-Class Metrics", cls, f"{d['precision']:.4f}", f"{d['recall']:.4f}", f"{d['f1']:.4f}", d["support"]])
        writer.writerow([])

        writer.writerow(["Per-Modality Performance", "Modality", "Support", "Correct", "Accuracy", "Pred Attach", "Pred New", "Pred Review"])
        for mod, d in metrics["modality_performance"].items():
            dist = d["distribution"]
            writer.writerow(["Per-Modality Performance", mod, d["support"], d["correct"], f"{d['accuracy']*100:.2f}%", dist["pred_attach"], dist["pred_new"], dist["pred_review"]])
        writer.writerow([])

        writer.writerow(["Epistemological Tiers", "Tier", "Support", "Correct", "Accuracy"])
        for tier, d in metrics["epistemological_performance"].items():
            writer.writerow(["Epistemological Tiers", tier, d["support"], d["correct"], f"{d['accuracy']*100:.2f}%"])
        writer.writerow([])

        writer.writerow(["Relational Provenance", "Nature", "Support", "Correct", "Accuracy"])
        for nature, d in metrics["relational_provenance_performance"].items():
            writer.writerow(["Relational Provenance", nature, d["support"], d["correct"], f"{d['accuracy']*100:.2f}%"])
        writer.writerow([])

        writer.writerow(["Category Performance", "Category", "Support", "Correct", "Accuracy", "Macro-F1"])
        for cat, d in metrics["category_performance"].items():
            writer.writerow(["Category Performance", cat, d["support"], d["correct"], f"{d['accuracy']*100:.2f}%", f"{d['macro_f1']:.4f}"])
        writer.writerow([])

        writer.writerow(["Latency Profile", "Metric", "Value (ms)", "Throughput"])
        writer.writerow(["Latency Profile", "Median (p50)", f"{latency_profile['p50_ms']} ms", ""])
        writer.writerow(["Latency Profile", "95th Percentile (p95)", f"{latency_profile['p95_ms']} ms", ""])
        writer.writerow(["Latency Profile", "99th Percentile (p99)", f"{latency_profile['p99_ms']} ms", ""])
        writer.writerow(["Latency Profile", "Mean", f"{latency_profile['mean_ms']} ms", f"{latency_profile['throughput_cases_per_sec']} cases/s"])

    print(f"[Saved] CSV summary saved to:      {csv_file}")
    print("-" * 80)

    # 6. Print Console Summary
    print("\nEVALUATION RESULTS SUMMARY:")
    print(f"  Overall Accuracy:            {overall_accuracy*100:.2f}% ({total_correct}/{total_cases})")
    print(f"  Macro-F1 (3 Classes):        {macro_f1:.4f}")
    print(f"  Category Macro-F1:           {category_macro_f1:.4f}")
    print(f"  False-Link Rate (FLR):       {flr*100:.2f}% ({false_links_count}/{non_duplicate_count})")
    print(f"  Recall@1 (CLEAR_DUPLICATE):  {recall_at_1*100:.2f}% ({int(recall_at_1 * clear_dup_count)}/{clear_dup_count})")
    print(f"  Recall@3 (CLEAR_DUPLICATE):  {recall_at_3*100:.2f}%")
    print(f"  Recall@5 (CLEAR_DUPLICATE):  {recall_at_5*100:.2f}%")
    print(f"  MRR:                         {mrr:.4f}")
    print(f"  Latency (p50 / p95 / Mean):  {latency_profile['p50_ms']} ms / {latency_profile['p95_ms']} ms / {latency_profile['mean_ms']} ms")
    print("=" * 80)

    return metrics, predictions


def main():
    parser = argparse.ArgumentParser(
        description="CivicSense Benchmark Evaluation Harness — Stage 3 Stabilized Runner"
    )
    parser.add_argument(
        "--partition",
        type=str,
        default="dev",
        choices=["dev", "calibration", "held_out_test"],
        help="Dataset partition to evaluate ('dev', 'calibration', or 'held_out_test')."
    )
    parser.add_argument(
        "--config-path",
        type=str,
        default=str(DEFAULT_FROZEN_CONFIG_PATH) if DEFAULT_FROZEN_CONFIG_PATH.exists() else None,
        help="Path to frozen experiment configuration JSON file."
    )
    parser.add_argument(
        "--calibrator-path",
        type=str,
        default=str(DEFAULT_FROZEN_CALIBRATOR_PATH) if DEFAULT_FROZEN_CALIBRATOR_PATH.exists() else None,
        help="Path to frozen isotonic calibrator joblib file."
    )
    parser.add_argument(
        "--stage-4-authorized",
        action="store_true",
        default=False,
        help="Explicit authorization flag required to evaluate the held_out_test partition."
    )
    parser.add_argument(
        "--backend",
        type=str,
        default="sentence_transformers",
        choices=["sentence_transformers", "tfidf"],
        help="Similarity text backend."
    )
    parser.add_argument(
        "--model-name",
        type=str,
        default="all-MiniLM-L6-v2",
        help="Dense embedding model name."
    )
    parser.add_argument(
        "--dataset-dir",
        type=str,
        default=str(BASE_DIR / "evaluation" / "dataset"),
        help="Path to evaluation dataset directory."
    )
    parser.add_argument(
        "--output-dir",
        type=str,
        default=str(BASE_DIR / "evaluation" / "reports"),
        help="Path to evaluation reports directory."
    )
    args = parser.parse_args()

    evaluate_benchmark(
        dataset_dir=Path(args.dataset_dir),
        output_dir=Path(args.output_dir),
        partition=args.partition,
        backend=args.backend,
        model_name=args.model_name,
        config_path=Path(args.config_path) if args.config_path else None,
        calibrator_path=Path(args.calibrator_path) if args.calibrator_path else None,
        stage_4_authorized=args.stage_4_authorized
    )


if __name__ == "__main__":
    main()

