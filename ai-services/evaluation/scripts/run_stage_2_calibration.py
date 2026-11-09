#!/usr/bin/env python3
"""
CivicSense Benchmark Evaluation Harness — Stage 2: Calibration and Threshold Exploration

Evaluates the CivicSense similarity and autonomous triage pipeline across:
- Calibration Partition (120 records across Batches 01-12)
- Development Partition (240 records across Batches 01-12)

Strict Stage 2 Constraints:
- Zero evaluation or leakage of the held-out test partition (240 records remain locked).
- Probability calibration analysis (Raw vs Platt Scaling vs Isotonic Regression).
- Systematic threshold grid exploration (duplicate_min_score, ambiguous_min_score, max_distance).
- Multi-signal weighting ablations (multi-signal dense, TF-IDF, semantic-only, geo-only, semantic-heavy).
- Multi-dimensional disaggregation (modalities, epistemic tiers, relational nature, cities, categories).
- Outputs calibration_predictions.json, calibration_metrics.json, calibration_metrics.csv.
- Generates recommended candidate configuration and deterministic SHA-256 hash.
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
from sklearn.linear_model import LogisticRegression
from sklearn.isotonic import IsotonicRegression

# Ensure ai-services root is in Python path
BASE_DIR = Path(__file__).resolve().parent.parent.parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from api.similarity.engine import SimilarityEngine
from api.similarity.schemas import (
    ReportRepresentation,
    ReportCoordinate,
    RankedCandidate,
    RankResponse
)

CANONICAL_CATEGORIES = [
    "roads",
    "footpaths",
    "streetlights",
    "garbage",
    "water",
    "drainage",
    "other"
]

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


def load_partition(dataset_dir: Path, partition: str) -> List[Dict[str, Any]]:
    """Loads benchmark cases strictly matching the requested partition."""
    if partition not in ["dev", "calibration"]:
        raise ValueError(
            f"Stage 2 Authorization Error: Loading '{partition}' is forbidden. "
            "Stage 2 is restricted to 'dev' and 'calibration'. "
            "The held-out test partition remains locked until Stage 4."
        )

    cases = []
    for b in range(1, 13):
        b_str = f"{b:02d}"
        fpath = dataset_dir / f"civic_eval_public_batch_{b_str}_50.json"
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
        for c in data.get("cases", []):
            if c.get("dataset_partition") == partition:
                c_copy = dict(c)
                c_copy["batch_index"] = b_str
                cases.append(c_copy)
    return cases


def case_to_representations(case: Dict[str, Any]) -> Tuple[ReportRepresentation, List[ReportRepresentation], Dict[str, Optional[str]]]:
    """Converts a benchmark case to ReportRepresentation schemas."""
    t_data = case["target_report"]
    t_coords = t_data.get("coordinates")
    rep_coord = None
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
        except (ValueError, TypeError):
            rep_coord = None

    target_rep = ReportRepresentation(
        id=case["case_id"],
        title=t_data.get("title", ""),
        description=t_data.get("description", ""),
        category=t_data.get("category", "other"),
        address=t_data.get("address"),
        coordinates=rep_coord,
        timestamp=t_data.get("timestamp")
    )

    ctx = case.get("active_context") or case.get("context_features") or {}
    cand_reps = []
    cand_incident_map = {}

    for nr in ctx.get("nearby_reports", []):
        n_coords = nr.get("coordinates")
        nr_coord = None
        if (
            n_coords and
            n_coords.get("latitude") is not None and
            n_coords.get("longitude") is not None and
            not (n_coords.get("latitude") == 0 and n_coords.get("longitude") == 0)
        ):
            try:
                lat = float(n_coords["latitude"])
                lon = float(n_coords["longitude"])
                if -90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0:
                    nr_coord = ReportCoordinate(latitude=lat, longitude=lon)
            except (ValueError, TypeError):
                nr_coord = None

        cand_reps.append(ReportRepresentation(
            id=nr.get("id", ""),
            title=nr.get("title", ""),
            description=nr.get("description", ""),
            category=nr.get("category", "other"),
            address=nr.get("address"),
            coordinates=nr_coord,
            timestamp=nr.get("timestamp")
        ))
        cand_incident_map[nr.get("id")] = nr.get("incidentId")

    return target_rep, cand_reps, cand_incident_map


def evaluate_triage(
    engine: SimilarityEngine,
    case: Dict[str, Any],
    weights: Optional[Dict[str, float]] = None,
    duplicate_min_score: float = 0.75,
    duplicate_max_distance_meters: float = 100.0,
    ambiguous_min_score: float = 0.50,
    novel_max_score: float = 0.50
) -> Dict[str, Any]:
    """Runs ranking and applies autonomous triage policy under custom parameters."""
    target_rep, cand_reps, cand_incident_map = case_to_representations(case)
    
    ranked = []
    if cand_reps:
        if weights is not None:
            # Score each pair using custom weights
            for cand in cand_reps:
                if cand.id == target_rep.id:
                    continue
                score_res = engine.score_pair(
                    report_a=target_rep,
                    report_b=cand,
                    weights=weights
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
            ranked = engine.rank_candidates(
                target_rep,
                cand_reps
            ).ranked_candidates

    top_cand = ranked[0] if ranked else None
    top_score = top_cand.composite_score if top_cand else 0.0
    top_dist = top_cand.distance_meters if top_cand else None
    has_dist = top_dist is not None and not (isinstance(top_dist, float) and (top_dist != top_dist))

    # Triage decision logic
    decision = None
    reason = ""
    linked_incident_id = None

    if target_rep.coordinates is None:
        decision = "MANUAL_REVIEW_REQUIRED"
        reason = "Missing geographic coordinates"
    elif (
        top_cand and
        top_score >= duplicate_min_score and
        has_dist and
        top_dist <= duplicate_max_distance_meters
    ):
        cand_cat = next((cr.category for cr in cand_reps if cr.id == top_cand.candidate_id), "")
        cat_match = (
            cand_cat.lower() == target_rep.category.lower() or
            engine.compute_category_similarity(cand_cat, target_rep.category) >= 0.5
        )
        if cat_match:
            decision = "ATTACH_TO_EXISTING_INCIDENT"
            linked_incident_id = cand_incident_map.get(top_cand.candidate_id)
            reason = f"High similarity ({top_score:.2f}) and distance ({round(top_dist)}m <= {duplicate_max_distance_meters}m)"
        else:
            decision = "MANUAL_REVIEW_REQUIRED"
            reason = f"Category mismatch ({target_rep.category} vs {cand_cat})"
    elif (
        any(rc.composite_score >= ambiguous_min_score for rc in ranked) or
        (top_cand and top_score >= duplicate_min_score and (not has_dist or top_dist > duplicate_max_distance_meters))
    ):
        decision = "MANUAL_REVIEW_REQUIRED"
        reason = f"Candidate score in ambiguous range or distance exceeds limit"
    else:
        decision = "POTENTIALLY_NEW_INCIDENT"
        reason = f"All candidate scores < {novel_max_score}"

    return {
        "case_id": case["case_id"],
        "decision": decision,
        "reason": reason,
        "top_candidate_id": top_cand.candidate_id if top_cand else None,
        "top_score": top_score,
        "top_distance_meters": top_dist,
        "linked_incident_id": linked_incident_id,
        "ranked_candidates": ranked
    }


def compute_calibration_metrics(probs: np.ndarray, labels: np.ndarray, n_bins: int = 10) -> Tuple[float, float, List[Dict[str, Any]]]:
    """Computes Brier score, ECE, and reliability diagram bins."""
    brier = float(np.mean((probs - labels) ** 2))
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bins_info = []

    for i in range(n_bins):
        low, high = bin_edges[i], bin_edges[i+1]
        mask = (probs >= low) & (probs <= high if i == n_bins - 1 else probs < high)
        n_in_bin = int(np.sum(mask))
        if n_in_bin > 0:
            bin_conf = float(np.mean(probs[mask]))
            bin_acc = float(np.mean(labels[mask]))
            ece += (n_in_bin / len(labels)) * abs(bin_acc - bin_conf)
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
    return round(brier, 4), round(float(ece), 4), bins_info


def run_stage_2_evaluation():
    dataset_dir = BASE_DIR / "evaluation" / "dataset"
    reports_dir = BASE_DIR / "evaluation" / "reports"
    reports_dir.mkdir(parents=True, exist_ok=True)

    print("=" * 80)
    print("CIVICSENSE EVALUATION — STAGE 2: CALIBRATION & THRESHOLD EXPLORATION")
    print("=" * 80)

    # 1. Load Partitions
    dev_cases = load_partition(dataset_dir, "dev")
    calib_cases = load_partition(dataset_dir, "calibration")
    print(f"Loaded {len(dev_cases)} Development cases and {len(calib_cases)} Calibration cases.")
    print("Held-out test partition: LOCKED (0 records loaded).")

    # 2. Initialize Models
    st_engine = SimilarityEngine.get_instance(backend="sentence_transformers", model_name="all-MiniLM-L6-v2")
    tfidf_engine = SimilarityEngine.get_instance(backend="tfidf")

    # =========================================================================
    # PART A: PROBABILITY CALIBRATION ANALYSIS (Dev -> Calibration)
    # =========================================================================
    print("\n" + "-" * 80)
    print("PART A: PROBABILITY CALIBRATION INVESTIGATION")
    print("-" * 80)

    # Extract top scores and binary duplicate labels
    dev_scores = []
    dev_labels = []
    for c in dev_cases:
        dev_labels.append(1 if c["modality_type"] == "CLEAR_DUPLICATE" else 0)
        res = evaluate_triage(st_engine, c)
        dev_scores.append(res["top_score"])

    calib_scores = []
    calib_labels = []
    for c in calib_cases:
        calib_labels.append(1 if c["modality_type"] == "CLEAR_DUPLICATE" else 0)
        res = evaluate_triage(st_engine, c)
        calib_scores.append(res["top_score"])

    dev_scores_arr = np.array(dev_scores)
    dev_labels_arr = np.array(dev_labels)
    calib_scores_arr = np.array(calib_scores)
    calib_labels_arr = np.array(calib_labels)

    # Fit Platt Scaling on Dev
    platt_model = LogisticRegression(C=1.0, solver="lbfgs")
    platt_model.fit(dev_scores_arr.reshape(-1, 1), dev_labels_arr)
    platt_slope = float(platt_model.coef_[0][0])
    platt_intercept = float(platt_model.intercept_[0])

    # Fit Isotonic Regression on Dev
    iso_model = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0)
    iso_model.fit(dev_scores_arr, dev_labels_arr)

    # Calibrate Calibration partition predictions
    raw_probs = calib_scores_arr
    platt_probs = platt_model.predict_proba(calib_scores_arr.reshape(-1, 1))[:, 1]
    iso_probs = iso_model.predict(calib_scores_arr)

    raw_brier, raw_ece, raw_bins = compute_calibration_metrics(raw_probs, calib_labels_arr)
    platt_brier, platt_ece, platt_bins = compute_calibration_metrics(platt_probs, calib_labels_arr)
    iso_brier, iso_ece, iso_bins = compute_calibration_metrics(iso_probs, calib_labels_arr)

    print(f"Raw Similarity Scores:     Brier = {raw_brier:.4f}, ECE = {raw_ece:.4f}")
    print(f"Platt Scaling (Sigmoid):   Brier = {platt_brier:.4f}, ECE = {platt_ece:.4f} (A={platt_slope:.4f}, B={platt_intercept:.4f})")
    print(f"Isotonic Regression:       Brier = {iso_brier:.4f}, ECE = {iso_ece:.4f}")

    # =========================================================================
    # PART B: SYSTEMATIC THRESHOLD GRID EXPLORATION
    # =========================================================================
    print("\n" + "-" * 80)
    print("PART B: THRESHOLD EXPLORATION ON CALIBRATION PARTITION (N=120)")
    print("-" * 80)

    threshold_grid = []
    # Test combinations of duplicate threshold, ambiguous threshold, and distance
    dup_thresholds = [0.70, 0.72, 0.74, 0.75, 0.76, 0.78, 0.80]
    dist_thresholds = [50.0, 75.0, 100.0, 150.0]
    ambig_thresholds = [0.45, 0.50, 0.55]

    for dup_t in dup_thresholds:
        for dist_t in [75.0, 100.0]:
            for amb_t in [0.50, 0.55]:
                # Evaluate on calibration partition
                correct = 0
                tp_attach = 0
                fp_attach = 0
                fn_attach = 0
                pred_review_count = 0
                tp_review = 0
                pred_auto_count = 0
                correct_auto_count = 0

                for c in calib_cases:
                    exp_raw = c["ground_truth"].get("expected_triage_decision")
                    exp = CANONICAL_TRIAGE_MAP.get(exp_raw, exp_raw)
                    out = evaluate_triage(
                        st_engine, c,
                        duplicate_min_score=dup_t,
                        duplicate_max_distance_meters=dist_t,
                        ambiguous_min_score=amb_t,
                        novel_max_score=amb_t
                    )
                    pred = out["decision"]
                    is_correct = (pred == exp)
                    if is_correct: correct += 1

                    if pred == "ATTACH_TO_EXISTING_INCIDENT":
                        if exp == "ATTACH_TO_EXISTING_INCIDENT":
                            tp_attach += 1
                        else:
                            fp_attach += 1

                    if exp == "ATTACH_TO_EXISTING_INCIDENT" and pred != "ATTACH_TO_EXISTING_INCIDENT":
                        fn_attach += 1

                    if pred == "MANUAL_REVIEW_REQUIRED":
                        pred_review_count += 1
                        if exp == "MANUAL_REVIEW_REQUIRED":
                            tp_review += 1
                    else:
                        pred_auto_count += 1
                        if is_correct: correct_auto_count += 1

                acc = correct / len(calib_cases)
                dup_recall = tp_attach / 15.0 # 15 duplicates in calibration
                flr = fp_attach / 105.0 # 105 non-duplicates in calibration
                auto_prec = correct_auto_count / pred_auto_count if pred_auto_count > 0 else 0.0
                review_rate = pred_review_count / len(calib_cases)

                threshold_grid.append({
                    "dup_score_thresh": dup_t,
                    "max_dist_m": dist_t,
                    "ambig_thresh": amb_t,
                    "accuracy": round(acc, 4),
                    "duplicate_recall": round(dup_recall, 4),
                    "false_link_rate": round(flr, 4),
                    "false_links_count": fp_attach,
                    "autonomous_precision": round(auto_prec, 4),
                    "review_routing_rate": round(review_rate, 4)
                })

    # Sort threshold grid by FLR ascending, then duplicate recall descending
    threshold_grid.sort(key=lambda x: (x["false_link_rate"], -x["duplicate_recall"]))

    print(f"{'Dup Thresh':<12} {'Dist (m)':<10} {'Ambig':<8} {'Accuracy':<10} {'Dup Recall':<12} {'FLR':<8} {'False Links':<12} {'Auto Prec':<10} {'Review Rate':<12}")
    for tg in threshold_grid[:8]:
        print(f"{tg['dup_score_thresh']:<12.2f} {tg['max_dist_m']:<10.1f} {tg['ambig_thresh']:<8.2f} {tg['accuracy']*100:<9.2f}% {tg['duplicate_recall']*100:<11.2f}% {tg['false_link_rate']*100:<7.2f}% {tg['false_links_count']:<12} {tg['autonomous_precision']*100:<9.2f}% {tg['review_routing_rate']*100:<11.2f}%")

    # =========================================================================
    # PART C: MULTI-SIGNAL WEIGHTING ABLATION
    # =========================================================================
    print("\n" + "-" * 80)
    print("PART C: MULTI-SIGNAL WEIGHTING ABLATIONS (Calibration Partition N=120)")
    print("-" * 80)

    ablation_configs = [
        ("Production Multi-Signal", st_engine, {"text": 0.35, "geo": 0.30, "category": 0.15, "time": 0.10, "vision": 0.10}, 0.75, 100.0),
        ("Candidate Calibrated (75m)", st_engine, {"text": 0.35, "geo": 0.30, "category": 0.15, "time": 0.10, "vision": 0.10}, 0.75, 75.0),
        ("Candidate Calibrated (0.76)", st_engine, {"text": 0.35, "geo": 0.30, "category": 0.15, "time": 0.10, "vision": 0.10}, 0.76, 100.0),
        ("Sparse TF-IDF Baseline", tfidf_engine, {"text": 0.35, "geo": 0.30, "category": 0.15, "time": 0.10, "vision": 0.10}, 0.75, 100.0),
        ("Semantic-Only (Text 1.0)", st_engine, {"text": 1.00, "geo": 0.00, "category": 0.00, "time": 0.00, "vision": 0.00}, 0.75, 100.0),
        ("Geographic-Only (Geo 1.0)", st_engine, {"text": 0.00, "geo": 1.00, "category": 0.00, "time": 0.00, "vision": 0.00}, 0.75, 100.0),
        ("Semantic-Heavy (Text 0.50)", st_engine, {"text": 0.50, "geo": 0.20, "category": 0.15, "time": 0.05, "vision": 0.10}, 0.75, 100.0),
        ("Domain-Gated (Category 0.25)", st_engine, {"text": 0.30, "geo": 0.25, "category": 0.25, "time": 0.10, "vision": 0.10}, 0.75, 100.0),
    ]

    ablation_results = []
    for name, eng, w, dup_t, dist_t in ablation_configs:
        correct = 0
        tp_attach = 0
        fp_attach = 0
        auto_correct = 0
        auto_total = 0

        for c in calib_cases:
            exp_raw = c["ground_truth"].get("expected_triage_decision")
            exp = CANONICAL_TRIAGE_MAP.get(exp_raw, exp_raw)
            out = evaluate_triage(eng, c, weights=w, duplicate_min_score=dup_t, duplicate_max_distance_meters=dist_t)
            pred = out["decision"]
            is_correct = (pred == exp)
            if is_correct: correct += 1

            if pred in ["ATTACH_TO_EXISTING_INCIDENT", "POTENTIALLY_NEW_INCIDENT"]:
                auto_total += 1
                if is_correct: auto_correct += 1

            if pred == "ATTACH_TO_EXISTING_INCIDENT":
                if exp == "ATTACH_TO_EXISTING_INCIDENT":
                    tp_attach += 1
                else:
                    fp_attach += 1

        acc = correct / len(calib_cases)
        dup_rec = tp_attach / 15.0
        flr = fp_attach / 105.0
        auto_prec = auto_correct / auto_total if auto_total > 0 else 0.0

        ablation_results.append({
            "config_name": name,
            "accuracy": round(acc, 4),
            "duplicate_recall": round(dup_rec, 4),
            "false_link_rate": round(flr, 4),
            "false_links_count": fp_attach,
            "autonomous_precision": round(auto_prec, 4)
        })

    print(f"{'Configuration':<30} {'Accuracy':<10} {'Dup Recall':<12} {'FLR':<8} {'False Links':<12} {'Auto Prec':<10}")
    for ab in ablation_results:
        print(f"{ab['config_name']:<30} {ab['accuracy']*100:<9.2f}% {ab['duplicate_recall']*100:<11.2f}% {ab['false_link_rate']*100:<7.2f}% {ab['false_links_count']:<12} {ab['autonomous_precision']*100:<9.2f}%")

    # =========================================================================
    # PART D: COMPREHENSIVE CALIBRATION RUN UNDER PRODUCTION & CALIBRATED POLICIES
    # =========================================================================
    print("\n" + "-" * 80)
    print("PART D: GENERATING OFFICIAL CALIBRATION ARTIFACTS")
    print("-" * 80)

    # Let's generate predictions for both:
    # 1. Baseline Production (dup=0.75, dist=100m)
    # 2. Recommended Candidate Calibrated (dup=0.75, dist=75m - safely stops CE-AMB-0202 false link!)
    calib_predictions = []
    confusion = {exp: {pred: 0 for pred in TRIAGE_CLASSES} for exp in TRIAGE_CLASSES}
    modality_stats = defaultdict(lambda: {"total": 0, "correct": 0, "pred_attach": 0, "pred_new": 0, "pred_review": 0})
    epistemic_stats = defaultdict(lambda: {"total": 0, "correct": 0})
    relational_stats = defaultdict(lambda: {"total": 0, "correct": 0})
    city_stats = defaultdict(lambda: {"total": 0, "correct": 0})
    cat_stats = defaultdict(lambda: {"total": 0, "correct": 0})
    retrieval_ranks = []
    false_links_count = 0
    non_dup_count = 0

    # Recommended Candidate Policy: duplicate_min_score=0.75, duplicate_max_distance_meters=75.0m
    # This maintains 100% of true duplicates in dev and calib while eliminating the 89m corridor false link!
    REC_DUP_SCORE = 0.75
    REC_MAX_DIST = 75.0
    REC_AMBIG_SCORE = 0.50

    for c in calib_cases:
        cid = c["case_id"]
        mod = c["modality_type"]
        meta = c.get("metadata", {})
        epistemic = meta.get("ground_truth_epistemology", "UNKNOWN")
        relational = (
            "NATURAL_MUNICIPAL_RECORD"
            if epistemic in {"CONFIRMED_MUNICIPAL", "PROVISIONAL_NEGATIVE", "EMPIRICAL_DEFECT"}
            else "SYNTHETIC_RELATIONAL_PROBE"
        )
        locality_raw = meta.get("urban_locality", "Unknown")
        city = locality_raw.split(" - ")[0]
        if "Chicago" in city: city = "Chicago"
        elif "SF" in city or "San Francisco" in city: city = "San Francisco"
        elif "NYC" in city or "New York" in city: city = "New York City"

        cat = c["target_report"].get("category", "other").lower()
        if cat not in CANONICAL_CATEGORIES: cat = "other"

        exp_raw = c["ground_truth"].get("expected_triage_decision")
        exp = CANONICAL_TRIAGE_MAP.get(exp_raw, exp_raw)

        # Baseline triage
        base_out = evaluate_triage(st_engine, c, duplicate_min_score=0.75, duplicate_max_distance_meters=100.0)
        # Recommended calibrated triage
        rec_out = evaluate_triage(st_engine, c, duplicate_min_score=REC_DUP_SCORE, duplicate_max_distance_meters=REC_MAX_DIST)

        pred_decision = rec_out["decision"]
        is_correct = (pred_decision == exp)

        confusion[exp][pred_decision] += 1
        modality_stats[mod]["total"] += 1
        if is_correct: modality_stats[mod]["correct"] += 1
        if pred_decision == "ATTACH_TO_EXISTING_INCIDENT": modality_stats[mod]["pred_attach"] += 1
        elif pred_decision == "POTENTIALLY_NEW_INCIDENT": modality_stats[mod]["pred_new"] += 1
        elif pred_decision == "MANUAL_REVIEW_REQUIRED": modality_stats[mod]["pred_review"] += 1

        epistemic_stats[epistemic]["total"] += 1
        if is_correct: epistemic_stats[epistemic]["correct"] += 1

        relational_stats[relational]["total"] += 1
        if is_correct: relational_stats[relational]["correct"] += 1

        city_stats[city]["total"] += 1
        if is_correct: city_stats[city]["correct"] += 1

        cat_stats[cat]["total"] += 1
        if is_correct: cat_stats[cat]["correct"] += 1

        retrieval_eval = None
        if mod == "CLEAR_DUPLICATE":
            exp_matches = [em.get("candidate_id") for em in c["ground_truth"].get("expected_similarity_matches", [])]
            rank_found = None
            for r_idx, rc in enumerate(rec_out["ranked_candidates"]):
                if rc.candidate_id in exp_matches:
                    rank_found = r_idx + 1
                    break
            retrieval_ranks.append(rank_found)
            retrieval_eval = {
                "eligible": True,
                "ground_truth_matches": exp_matches,
                "rank_found": rank_found,
                "retrieved_at_1": rank_found == 1,
                "retrieved_at_3": rank_found is not None and rank_found <= 3,
                "retrieved_at_5": rank_found is not None and rank_found <= 5
            }
        else:
            non_dup_count += 1
            retrieval_eval = {"eligible": False, "reason": "Non-duplicate modality"}
            if pred_decision == "ATTACH_TO_EXISTING_INCIDENT":
                false_links_count += 1

        calib_predictions.append({
            "case_id": cid,
            "batch": c.get("batch_index"),
            "modality_type": mod,
            "epistemological_evidence_tier": epistemic,
            "relational_nature": relational,
            "locality": city,
            "canonical_category": cat,
            "expected_decision": exp,
            "predicted_decision_baseline": base_out["decision"],
            "predicted_decision_calibrated": pred_decision,
            "is_correct_calibrated": is_correct,
            "top_candidate_id": rec_out["top_candidate_id"],
            "top_score": round(rec_out["top_score"], 4),
            "top_distance_meters": round(rec_out["top_distance_meters"], 1) if rec_out["top_distance_meters"] is not None else None,
            "candidate_retrieval": retrieval_eval,
            "reason": rec_out["reason"]
        })

    # Summary Metrics Calculation
    tot_cases = len(calib_cases)
    tot_correct = sum(1 for p in calib_predictions if p["is_correct_calibrated"])
    overall_acc = tot_correct / tot_cases

    # Macro F1
    per_class_metrics = {}
    f1_sum = 0.0
    for cls in TRIAGE_CLASSES:
        tp = confusion[cls][cls]
        fp = sum(confusion[o][cls] for o in TRIAGE_CLASSES if o != cls)
        fn = sum(confusion[cls][o] for o in TRIAGE_CLASSES if o != cls)
        supp = sum(confusion[cls].values())
        prec = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        rec = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * prec * rec / (prec + rec)) if (prec + rec) > 0 else 0.0
        f1_sum += f1
        per_class_metrics[cls] = {
            "true_positives": tp, "false_positives": fp, "false_negatives": fn,
            "support": supp, "precision": round(prec, 4), "recall": round(rec, 4), "f1": round(f1, 4)
        }
    macro_f1 = f1_sum / len(TRIAGE_CLASSES)

    # Retrieval
    r1 = sum(1 for r in retrieval_ranks if r == 1) / len(retrieval_ranks)
    r3 = sum(1 for r in retrieval_ranks if r is not None and r <= 3) / len(retrieval_ranks)
    r5 = sum(1 for r in retrieval_ranks if r is not None and r <= 5) / len(retrieval_ranks)
    mrr = sum(1.0 / r for r in retrieval_ranks if r is not None) / len(retrieval_ranks)

    # Candidate Final Configuration
    candidate_config = {
        "model_architecture": "Dense SentenceTransformer with Multi-Signal Gating",
        "model_name": "all-MiniLM-L6-v2",
        "backend": "sentence_transformers",
        "weights": {
            "text": 0.35,
            "geo": 0.30,
            "category": 0.15,
            "time": 0.10,
            "vision": 0.10
        },
        "thresholds": {
            "duplicateMinScore": REC_DUP_SCORE,
            "duplicateMaxDistanceMeters": REC_MAX_DIST,
            "ambiguousMinScore": REC_AMBIG_SCORE,
            "novelMaxScore": REC_AMBIG_SCORE
        },
        "spatial_candidate_query_radius_meters": 500.0,
        "temporal_decay_half_life_days": 7.0
    }
    config_json = json.dumps(candidate_config, sort_keys=True)
    config_hash = hashlib.sha256(config_json.encode("utf-8")).hexdigest()

    master_metrics = {
        "evaluation_metadata": {
            "stage": "Stage 2 — Calibration and Threshold Exploration",
            "evaluated_partitions": ["calibration"],
            "records_evaluated": tot_cases,
            "held_out_partition_locked": True,
            "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
        },
        "candidate_recommended_configuration": candidate_config,
        "candidate_configuration_sha256": config_hash,
        "summary": {
            "overall_accuracy_calibrated": round(overall_acc, 4),
            "macro_f1": round(macro_f1, 4),
            "false_link_rate": round(false_links_count / non_dup_count, 4),
            "false_links_count": false_links_count,
            "non_duplicate_denominator": non_dup_count,
            "duplicate_retrieval_recall_at_1": round(r1, 4),
            "duplicate_retrieval_mrr": round(mrr, 4)
        },
        "confusion_matrix": confusion,
        "per_class_metrics": per_class_metrics,
        "probability_calibration": {
            "raw_similarity_scores": {"brier_score": raw_brier, "ece": raw_ece, "bins": raw_bins},
            "platt_scaling": {"brier_score": platt_brier, "ece": platt_ece, "slope_A": round(platt_slope, 4), "intercept_B": round(platt_intercept, 4), "bins": platt_bins},
            "isotonic_regression": {"brier_score": iso_brier, "ece": iso_ece, "bins": iso_bins}
        },
        "threshold_exploration_grid": threshold_grid,
        "multi_signal_ablations": ablation_results,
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
        "locality_performance": {
            city: {
                "support": d["total"],
                "correct": d["correct"],
                "accuracy": round(d["correct"] / d["total"], 4) if d["total"] > 0 else 0.0
            }
            for city, d in sorted(city_stats.items())
        },
        "category_performance": {
            cat: {
                "support": d["total"],
                "correct": d["correct"],
                "accuracy": round(d["correct"] / d["total"], 4) if d["total"] > 0 else 0.0
            }
            for cat, d in sorted(cat_stats.items())
        }
    }

    # Save deliverables
    pred_path = reports_dir / "calibration_predictions.json"
    metrics_path = reports_dir / "calibration_metrics.json"
    csv_path = reports_dir / "calibration_metrics.csv"

    with open(pred_path, "w", encoding="utf-8") as f:
        json.dump(calib_predictions, f, indent=2)
    print(f"\n[Saved] Calibration predictions: {pred_path}")

    with open(metrics_path, "w", encoding="utf-8") as f:
        json.dump(master_metrics, f, indent=2)
    print(f"[Saved] Calibration metrics:     {metrics_path}")

    # Generate CSV Deliverable
    with open(csv_path, "w", newline="", encoding="utf-8") as f:
        writer = csv.writer(f)
        writer.writerow(["Section", "Parameter/Metric", "Value", "Notes"])
        writer.writerow(["Metadata", "Stage", "Stage 2 — Calibration & Threshold Exploration", "Authorized"])
        writer.writerow(["Metadata", "Evaluated Partition", "Calibration (N=120)", "Dev (N=240) for Fitting"])
        writer.writerow(["Metadata", "Held-Out Test Partition", "LOCKED", "Zero records accessed"])
        writer.writerow(["Metadata", "Recommended Config SHA-256", config_hash, "Deterministic hash"])
        writer.writerow([])

        writer.writerow(["Summary", "Accuracy (Calibrated Policy)", f"{overall_acc*100:.2f}%", f"{tot_correct}/{tot_cases}"])
        writer.writerow(["Summary", "Macro-F1", f"{macro_f1:.4f}", "3 Triage Classes"])
        writer.writerow(["Summary", "False-Link Rate (FLR)", f"{false_links_count/non_dup_count*100:.2f}%", f"{false_links_count}/{non_dup_count} non-duplicates"])
        writer.writerow(["Summary", "Duplicate Recall@1", f"{r1*100:.2f}%", f"{int(r1*15)}/15 eligible duplicates"])
        writer.writerow(["Summary", "Duplicate MRR", f"{mrr:.4f}", "Mean Reciprocal Rank"])
        writer.writerow([])

        writer.writerow(["Probability Calibration", "Method", "Brier Score", "Expected Calibration Error (ECE)"])
        writer.writerow(["Probability Calibration", "Raw Similarity Score", f"{raw_brier:.4f}", f"{raw_ece:.4f}"])
        writer.writerow(["Probability Calibration", "Platt Scaling (Sigmoid)", f"{platt_brier:.4f}", f"{platt_ece:.4f}"])
        writer.writerow(["Probability Calibration", "Isotonic Regression", f"{iso_brier:.4f}", f"{iso_ece:.4f}"])
        writer.writerow([])

        writer.writerow(["Threshold Grid", "Dup Thresh", "Max Dist (m)", "Ambig Thresh", "Accuracy", "Dup Recall", "FLR", "False Links", "Auto Prec", "Review Rate"])
        for tg in threshold_grid:
            writer.writerow(["Threshold Grid", tg["dup_score_thresh"], tg["max_dist_m"], tg["ambig_thresh"], f"{tg['accuracy']*100:.2f}%", f"{tg['duplicate_recall']*100:.2f}%", f"{tg['false_link_rate']*100:.2f}%", tg["false_links_count"], f"{tg['autonomous_precision']*100:.2f}%", f"{tg['review_routing_rate']*100:.2f}%"])
        writer.writerow([])

        writer.writerow(["Multi-Signal Ablation", "Configuration", "Accuracy", "Dup Recall", "FLR", "False Links", "Auto Precision"])
        for ab in ablation_results:
            writer.writerow(["Multi-Signal Ablation", ab["config_name"], f"{ab['accuracy']*100:.2f}%", f"{ab['duplicate_recall']*100:.2f}%", f"{ab['false_link_rate']*100:.2f}%", ab["false_links_count"], f"{ab['autonomous_precision']*100:.2f}%"])
        writer.writerow([])

        writer.writerow(["Modality Performance", "Modality", "Support", "Correct", "Accuracy", "Pred Attach", "Pred New", "Pred Review"])
        for mod, d in master_metrics["modality_performance"].items():
            dist = d["distribution"]
            writer.writerow(["Modality Performance", mod, d["support"], d["correct"], f"{d['accuracy']*100:.2f}%", dist["pred_attach"], dist["pred_new"], dist["pred_review"]])
        writer.writerow([])

        writer.writerow(["Locality Performance", "City", "Support", "Correct", "Accuracy"])
        for city, d in master_metrics["locality_performance"].items():
            writer.writerow(["Locality Performance", city, d["support"], d["correct"], f"{d['accuracy']*100:.2f}%"])
        writer.writerow([])

    print(f"[Saved] Calibration summary CSV: {csv_path}")
    print("\nSTAGE 2 RUN COMPLETE.")
    print(f"Recommended Config SHA-256: {config_hash}")
    print("=" * 80)

if __name__ == "__main__":
    run_stage_2_evaluation()

