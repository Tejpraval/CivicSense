"""
CivicSense Phase 5.3 Stage 3.3: Isotonic Calibration Artifact Export and Freeze

This script reproducibly reconstructs and exports the Development-fitted Isotonic
Regression calibrator used for duplicate probability estimation in Phase 5.3 Stage 2.

Protocol Constraints:
- Fits strictly on Development partition (N=240).
- Zero calibration or held-out records used for fitting.
- Target definition: CLEAR_DUPLICATE = 1; all other modalities = 0.
- Serializes using joblib to ai-services/evaluation/configs/frozen_isotonic_calibrator.joblib.
- Verifies exact numerical equivalence against historical Stage 2 outputs (Brier=0.0250, ECE=0.0250).
"""

import sys
import os
import json
import time
import hashlib
from pathlib import Path
from typing import Dict, Any, List, Tuple, Optional

import numpy as np
import joblib
from sklearn.isotonic import IsotonicRegression

# Path Setup
SCRIPT_DIR = Path(__file__).resolve().parent
EVAL_DIR = SCRIPT_DIR.parent
AI_SERVICES_DIR = EVAL_DIR.parent
CONFIGS_DIR = EVAL_DIR / "configs"
DATASET_DIR = EVAL_DIR / "dataset"
REPORTS_DIR = EVAL_DIR / "reports"

sys.path.insert(0, str(AI_SERVICES_DIR))

from api.similarity.engine import SimilarityEngine
from api.similarity.schemas import ReportRepresentation, ReportCoordinate, RankedCandidate


def compute_calibration_metrics(
    probs: np.ndarray,
    labels: np.ndarray,
    n_bins: int = 10
) -> Tuple[float, float, List[Dict[str, Any]]]:
    """Computes Brier score, ECE, and reliability diagram bins using 10 equal-width bins."""
    brier = float(np.mean((probs - labels) ** 2))
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bins_info = []

    for i in range(n_bins):
        low, high = bin_edges[i], bin_edges[i + 1]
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


def load_partition_records(dataset_dir: Path, partition: str) -> List[Dict[str, Any]]:
    """Loads benchmark cases strictly matching the requested partition across all 12 batches."""
    if partition not in ("dev", "calibration"):
        raise PermissionError(f"Unauthorized partition access attempt: {partition}")

    cases = []
    for b in range(1, 13):
        fpath = dataset_dir / f"civic_eval_public_batch_{b:02d}_50.json"
        if not fpath.exists():
            raise FileNotFoundError(f"Missing dataset batch file: {fpath}")
        with open(fpath, "r", encoding="utf-8") as f:
            data = json.load(f)
        for c in data.get("cases", []):
            if c.get("dataset_partition") == partition:
                c_copy = dict(c)
                c_copy["batch_index"] = f"{b:02d}"
                cases.append(c_copy)
    return cases


def case_to_representations(
    case: Dict[str, Any]
) -> Tuple[ReportRepresentation, List[ReportRepresentation], Dict[str, Optional[str]]]:
    """Converts a benchmark case to ReportRepresentation schemas."""
    cid = case["case_id"]
    t_rep_data = case["target_report"]
    t_coords = t_rep_data.get("coordinates")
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
    cand_reps: List[ReportRepresentation] = []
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


def compute_case_top_score(
    engine: SimilarityEngine,
    case: Dict[str, Any]
) -> float:
    """Computes the exact top composite similarity score for a case using default production weights."""
    target_rep, cand_reps, _ = case_to_representations(case)
    if not cand_reps:
        return 0.0

    rank_res = engine.rank_candidates(target_rep, cand_reps)
    if rank_res.ranked_candidates:
        return float(rank_res.ranked_candidates[0].composite_score)
    return 0.0


def export_and_freeze_calibrator() -> Dict[str, Any]:
    print("=" * 80)
    print("CIVICSENSE PHASE 5.3 STAGE 3.3: ISOTONIC CALIBRATOR EXPORT & FREEZE")
    print("=" * 80)

    # 1. Load Development Partition
    print("\n[Step 1] Loading Development partition cases (N=240)...")
    dev_cases = load_partition_records(DATASET_DIR, "dev")
    if len(dev_cases) != 240:
        raise ValueError(f"Integrity Error: Expected 240 Development records, found {len(dev_cases)}")

    # 2. Initialize Engine
    print("[Step 2] Initializing SentenceTransformer similarity engine (all-MiniLM-L6-v2)...")
    engine = SimilarityEngine.get_instance(backend="sentence_transformers", model_name="all-MiniLM-L6-v2")

    # 3. Extract Development Scores and Binary Duplicate Targets
    print("[Step 3] Scoring Development partition cases...")
    dev_scores = []
    dev_labels = []
    for c in dev_cases:
        y_true = 1 if c.get("modality_type") == "CLEAR_DUPLICATE" else 0
        score = compute_case_top_score(engine, c)
        dev_scores.append(score)
        dev_labels.append(y_true)

    dev_scores_arr = np.array(dev_scores, dtype=np.float64)
    dev_labels_arr = np.array(dev_labels, dtype=np.int32)

    dup_count = int(np.sum(dev_labels_arr))
    non_dup_count = len(dev_labels_arr) - dup_count
    print(f"Development samples: Total={len(dev_scores_arr)}, CLEAR_DUPLICATE={dup_count}, Non-Duplicate={non_dup_count}")
    if dup_count != 24 or non_dup_count != 216:
        raise ValueError(f"Integrity Error: Expected 24 duplicates / 216 non-duplicates, got {dup_count}/{non_dup_count}")

    # 4. Fit Isotonic Regression (PAVA monotonic regression on [0, 1])
    print("[Step 4] Fitting IsotonicRegression(out_of_bounds='clip', y_min=0.0, y_max=1.0)...")
    iso_model = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0)
    iso_model.fit(dev_scores_arr, dev_labels_arr)

    # 5. Serialize Artifact
    CONFIGS_DIR.mkdir(parents=True, exist_ok=True)
    calibrator_artifact_path = CONFIGS_DIR / "frozen_isotonic_calibrator.joblib"
    print(f"[Step 5] Serializing frozen calibrator to: {calibrator_artifact_path}")
    joblib.dump(iso_model, calibrator_artifact_path, compress=3)

    # Compute SHA-256
    artifact_bytes = calibrator_artifact_path.read_bytes()
    artifact_sha256 = hashlib.sha256(artifact_bytes).hexdigest()
    print(f"Artifact SHA-256: {artifact_sha256}")

    # 6. Verify Artifact Reload
    print("[Step 6] Testing artifact reload and self-consistency...")
    reloaded_model: IsotonicRegression = joblib.load(calibrator_artifact_path)
    reloaded_dev_probs = reloaded_model.predict(dev_scores_arr)
    orig_dev_probs = iso_model.predict(dev_scores_arr)
    if not np.allclose(reloaded_dev_probs, orig_dev_probs, atol=1e-12):
        raise RuntimeError("Integrity Error: Reloaded calibrator outputs differ from in-memory model!")

    # 7. Equivalence Verification on Calibration Partition (N=120)
    print("\n[Step 7] Running Stage 2 Equivalence Verification on Calibration partition (N=120)...")
    calib_cases = load_partition_records(DATASET_DIR, "calibration")
    if len(calib_cases) != 120:
        raise ValueError(f"Integrity Error: Expected 120 Calibration records, found {len(calib_cases)}")

    calib_scores = []
    calib_labels = []
    calib_cids = []
    for c in calib_cases:
        calib_cids.append(c["case_id"])
        y_true = 1 if c.get("modality_type") == "CLEAR_DUPLICATE" else 0
        score = compute_case_top_score(engine, c)
        calib_scores.append(score)
        calib_labels.append(y_true)

    calib_scores_arr = np.array(calib_scores, dtype=np.float64)
    calib_labels_arr = np.array(calib_labels, dtype=np.int32)

    calib_probs = reloaded_model.predict(calib_scores_arr)
    calib_brier, calib_ece, calib_bins = compute_calibration_metrics(calib_probs, calib_labels_arr)

    print(f"Empirical Brier Score: {calib_brier:.4f} (Expected: 0.0250)")
    print(f"Empirical ECE:         {calib_ece:.4f} (Expected: 0.0250)")

    if abs(calib_brier - 0.0250) > 1e-4:
        raise ValueError(f"Equivalence Failure: Reconstructed Brier {calib_brier} != 0.0250")
    if abs(calib_ece - 0.0250) > 1e-4:
        raise ValueError(f"Equivalence Failure: Reconstructed ECE {calib_ece} != 0.0250")

    # Verify Known Error Cases
    known_cases = {
        "CE-DUP-0253": {"expected_y": 1, "expected_prob": 0.0, "tolerance": 1e-3},
        "CE-AMB-0202": {"expected_y": 0, "expected_prob": 1.0, "tolerance": 1e-3},
        "CE-AMB-0204": {"expected_y": 0, "expected_prob": 1.0, "tolerance": 1e-3}
    }
    case_verifications = {}
    for cid, spec in known_cases.items():
        idx = calib_cids.index(cid)
        actual_score = float(calib_scores_arr[idx])
        actual_prob = float(calib_probs[idx])
        actual_y = int(calib_labels_arr[idx])
        matched = (actual_y == spec["expected_y"]) and abs(actual_prob - spec["expected_prob"]) <= spec["tolerance"]
        case_verifications[cid] = {
            "score": round(actual_score, 4),
            "calibrated_prob": round(actual_prob, 4),
            "expected_prob": spec["expected_prob"],
            "true_y": actual_y,
            "verified": matched
        }
        print(f"Case {cid}: score={actual_score:.4f}, prob={actual_prob:.4f}, expected_prob={spec['expected_prob']}, verified={matched}")
        if not matched:
            raise ValueError(f"Equivalence Failure for case {cid}: {case_verifications[cid]}")

    # 8. Write Machine-Readable Manifest
    manifest_path = CONFIGS_DIR / "calibrator_freeze_manifest.json"
    manifest = {
        "manifest_metadata": {
            "artifact_name": "frozen_isotonic_calibrator.joblib",
            "artifact_relative_path": "ai-services/evaluation/configs/frozen_isotonic_calibrator.joblib",
            "sha256": artifact_sha256,
            "created_at": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "status": "FROZEN_STAGE_3_3_CALIBRATOR"
        },
        "training_provenance": {
            "fitted_partition": "dev",
            "total_samples": len(dev_scores_arr),
            "duplicate_samples": dup_count,
            "non_duplicate_samples": non_dup_count,
            "target_mapping": "CLEAR_DUPLICATE = 1; all other modalities = 0",
            "model_architecture": "sklearn.isotonic.IsotonicRegression",
            "hyperparameters": {
                "out_of_bounds": "clip",
                "y_min": 0.0,
                "y_max": 1.0,
                "increasing": True
            }
        },
        "historical_equivalence_verification": {
            "target_partition": "calibration (N=120)",
            "brier_score": calib_brier,
            "expected_calibration_error": calib_ece,
            "ece_bin_strategy": "10 equal-width bins on [0.0, 1.0]",
            "bins": calib_bins,
            "known_error_cases": case_verifications
        }
    }

    with open(manifest_path, "w", encoding="utf-8") as f:
        json.dump(manifest, f, indent=2)
    print(f"\n[Saved] Calibrator freeze manifest: {manifest_path}")

    print("\n" + "=" * 80)
    print("STAGE 3.3 CALIBRATOR EXPORT & FREEZE: SUCCESS (PASS)")
    print("=" * 80)

    return manifest


if __name__ == "__main__":
    export_and_freeze_calibrator()
