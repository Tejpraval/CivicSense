"""
CivicSense Vision AI Evaluation Metrics

Calculates quantitative performance metrics for vision model benchmark runs:
1. Category Agreement (Precision, Recall, Macro-F1)
2. Relevance Detection (Accuracy, Precision, Recall, F1)
3. Contradiction Detection (Precision, Recall, F1)
4. Usability Assessment Accuracy
5. Structured JSON Schema Conformance Rate
6. Latency Statistics (Mean, Median P50, P90, P95)
7. Attribute Extraction & Hallucination Rate
"""

import json
import re
import statistics
from typing import Dict, List, Any, Optional, Tuple
from pydantic import BaseModel, Field

from evaluation.vision_config import CANONICAL_CATEGORIES, ALL_ALLOWED_CATEGORIES


class VisionMetricsSummary(BaseModel):
    total_evaluated: int = 0
    successful_inferences: int = 0
    failed_inferences: int = 0
    json_validity_rate: float = 0.0
    schema_conformance_rate: float = 0.0

    # Relevance Metrics (RELEVANT vs IRRELEVANT/AMBIGUOUS)
    relevance_accuracy: float = 0.0
    relevance_precision: float = 0.0
    relevance_recall: float = 0.0
    relevance_f1: float = 0.0

    # Category Agreement (on RELEVANT cases where expected_category is defined)
    category_macro_f1: float = 0.0
    category_accuracy: float = 0.0
    per_category_metrics: Dict[str, Dict[str, float]] = Field(default_factory=dict)

    # Contradiction Detection
    contradiction_precision: float = 0.0
    contradiction_recall: float = 0.0
    contradiction_f1: float = 0.0

    # Usability Classification
    usability_accuracy: float = 0.0

    # Latency Statistics (in milliseconds)
    latency_mean_ms: float = 0.0
    latency_p50_ms: float = 0.0
    latency_p90_ms: float = 0.0
    latency_p95_ms: float = 0.0

    # Attribute Metrics
    avg_attributes_extracted: float = 0.0


def parse_vision_json(raw_text: str) -> Tuple[bool, Optional[Dict[str, Any]], str]:
    """
    Parses and sanitizes raw JSON output from VLM.
    Strips markdown code fences and extracts the primary JSON object.
    """
    if not raw_text or not raw_text.strip():
        return False, None, "Empty response body"

    cleaned = raw_text.strip()
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            return True, data, ""
        return False, None, f"Parsed JSON is not an object: {type(data).__name__}"
    except json.JSONDecodeError as exc:
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                data = json.loads(match.group(0))
                if isinstance(data, dict):
                    return True, data, "Extracted JSON from regex block"
            except json.JSONDecodeError:
                pass
        return False, None, f"JSONDecodeError: {str(exc)}"


def validate_vision_schema(data: Dict[str, Any]) -> Tuple[bool, List[str]]:
    """
    Validates that the parsed dictionary conforms to the required VisionAnalysisResult contract.
    """
    errors = []
    if not isinstance(data, dict):
        return False, ["Root must be a JSON object"]

    required_fields = ["summary", "relevance", "quality", "confidence"]
    for rf in required_fields:
        if rf not in data:
            errors.append(f"Missing required field '{rf}'")

    relevance = data.get("relevance")
    if relevance not in {"RELEVANT", "IRRELEVANT", "AMBIGUOUS"}:
        errors.append(f"Invalid relevance value: '{relevance}'")

    suggested_cat = data.get("suggested_category")
    if suggested_cat is not None and suggested_cat.lower() not in ALL_ALLOWED_CATEGORIES:
        errors.append(f"Unallowed suggested_category '{suggested_cat}'")

    quality = data.get("quality")
    if not isinstance(quality, dict) or "usability" not in quality:
        errors.append("Field 'quality' must be an object containing 'usability'")
    elif quality.get("usability") not in {"USABLE", "DEGRADED", "UNUSABLE"}:
        errors.append(f"Invalid usability value: '{quality.get('usability')}'")

    confidence = data.get("confidence")
    if confidence is not None:
        try:
            c_val = float(confidence)
            if not (0.0 <= c_val <= 1.0):
                errors.append(f"Confidence score {c_val} out of range [0.0, 1.0]")
        except (ValueError, TypeError):
            errors.append(f"Confidence value is non-numeric: {confidence}")

    return len(errors) == 0, errors


def calculate_vision_metrics(evaluation_records: List[Dict[str, Any]]) -> VisionMetricsSummary:
    """
    Computes all Vision AI benchmark metrics from a list of case evaluation records.
    Each record contains:
      - 'ground_truth': VisionGroundTruth dict
      - 'model_result': GenerationResult dict (or parsed data)
      - 'latency_ms': float
      - 'success': bool
    """
    summary = VisionMetricsSummary()
    summary.total_evaluated = len(evaluation_records)

    if not evaluation_records:
        return summary

    latencies = []
    json_valid_count = 0
    schema_conform_count = 0

    # Relevance counts: TP, FP, TN, FN (RELEVANT is positive class)
    rel_tp, rel_fp, rel_tn, rel_fn = 0, 0, 0, 0

    # Category agreement counts
    cat_true = []
    cat_pred = []

    # Contradiction counts: positive class is contradiction=True
    con_tp, con_fp, con_tn, con_fn = 0, 0, 0, 0

    # Usability counts
    usability_matches = 0
    total_usability_evaluated = 0

    total_attributes_count = 0

    for rec in evaluation_records:
        if not rec.get("success", False):
            summary.failed_inferences += 1
            continue

        summary.successful_inferences += 1
        lat_ms = rec.get("latency_ms", 0.0)
        if lat_ms > 0:
            latencies.append(lat_ms)

        raw_text = rec.get("raw_text", "")
        is_valid_json, parsed_data, _ = parse_vision_json(raw_text)

        if is_valid_json and parsed_data:
            json_valid_count += 1
            is_compliant, _ = validate_vision_schema(parsed_data)
            if is_compliant:
                schema_conform_count += 1

            gt = rec.get("ground_truth", {})

            # 1. Relevance Assessment
            gt_rel = gt.get("relevance", "RELEVANT")
            pred_rel = parsed_data.get("relevance", "AMBIGUOUS")

            if gt_rel == "RELEVANT":
                if pred_rel == "RELEVANT":
                    rel_tp += 1
                else:
                    rel_fn += 1
            else:
                if pred_rel == "RELEVANT":
                    rel_fp += 1
                else:
                    rel_tn += 1

            # 2. Category Agreement (evaluate when ground truth defines a canonical category)
            expected_cat = gt.get("canonical_category")
            if expected_cat:
                pred_cat = (parsed_data.get("suggested_category") or "other").lower()
                cat_true.append(expected_cat.lower())
                cat_pred.append(pred_cat)

            # 3. Contradiction Detection
            gt_contra = bool(gt.get("contradiction", False))
            pred_contra = bool(parsed_data.get("contradiction_detected", False))

            if gt_contra and pred_contra:
                con_tp += 1
            elif not gt_contra and pred_contra:
                con_fp += 1
            elif gt_contra and not pred_contra:
                con_fn += 1
            else:
                con_tn += 1

            # 4. Usability Agreement
            expected_usability = gt.get("usability")
            pred_usability = parsed_data.get("quality", {}).get("usability")
            if expected_usability:
                total_usability_evaluated += 1
                if expected_usability == pred_usability:
                    usability_matches += 1

            # 5. Attributes
            attrs = parsed_data.get("attributes", [])
            if isinstance(attrs, list):
                total_attributes_count += len(attrs)

    # Rates
    succ = summary.successful_inferences
    if succ > 0:
        summary.json_validity_rate = round(json_valid_count / succ, 4)
        summary.schema_conformance_rate = round(schema_conform_count / succ, 4)
        summary.avg_attributes_extracted = round(total_attributes_count / succ, 2)

    # Relevance Metrics
    total_rel = rel_tp + rel_fp + rel_tn + rel_fn
    if total_rel > 0:
        summary.relevance_accuracy = round((rel_tp + rel_tn) / total_rel, 4)
        prec_denom = rel_tp + rel_fp
        rec_denom = rel_tp + rel_fn
        prec = (rel_tp / prec_denom) if prec_denom > 0 else 0.0
        rec = (rel_tp / rec_denom) if rec_denom > 0 else 0.0
        summary.relevance_precision = round(prec, 4)
        summary.relevance_recall = round(rec, 4)
        f1_denom = prec + rec
        summary.relevance_f1 = round((2 * prec * rec / f1_denom) if f1_denom > 0 else 0.0, 4)

    # Category Macro-F1
    if cat_true:
        correct_cats = sum(1 for t, p in zip(cat_true, cat_pred) if t == p)
        summary.category_accuracy = round(correct_cats / len(cat_true), 4)

        f1_scores = []
        unique_labels = sorted(list(set(cat_true + cat_pred)))
        for lbl in unique_labels:
            tp = sum(1 for t, p in zip(cat_true, cat_pred) if t == lbl and p == lbl)
            fp = sum(1 for t, p in zip(cat_true, cat_pred) if t != lbl and p == lbl)
            fn = sum(1 for t, p in zip(cat_true, cat_pred) if t == lbl and p != lbl)
            p = (tp / (tp + fp)) if (tp + fp) > 0 else 0.0
            r = (tp / (tp + fn)) if (tp + fn) > 0 else 0.0
            f1 = (2 * p * r / (p + r)) if (p + r) > 0 else 0.0
            summary.per_category_metrics[lbl] = {
                "precision": round(p, 4),
                "recall": round(r, 4),
                "f1": round(f1, 4),
            }
            f1_scores.append(f1)
        summary.category_macro_f1 = round(statistics.mean(f1_scores), 4) if f1_scores else 0.0

    # Contradiction F1
    c_p_denom = con_tp + con_fp
    c_r_denom = con_tp + con_fn
    c_prec = (con_tp / c_p_denom) if c_p_denom > 0 else 0.0
    c_rec = (con_tp / c_r_denom) if c_r_denom > 0 else 0.0
    summary.contradiction_precision = round(c_prec, 4)
    summary.contradiction_recall = round(c_rec, 4)
    c_f1_d = c_prec + c_rec
    summary.contradiction_f1 = round((2 * c_prec * c_rec / c_f1_d) if c_f1_d > 0 else 0.0, 4)

    # Usability Accuracy
    if total_usability_evaluated > 0:
        summary.usability_accuracy = round(usability_matches / total_usability_evaluated, 4)

    # Latencies
    if latencies:
        sorted_lat = sorted(latencies)
        n = len(sorted_lat)
        summary.latency_mean_ms = round(statistics.mean(latencies), 2)
        summary.latency_p50_ms = round(sorted_lat[int(0.50 * n)], 2)
        summary.latency_p90_ms = round(sorted_lat[min(int(0.90 * n), n - 1)], 2)
        summary.latency_p95_ms = round(sorted_lat[min(int(0.95 * n), n - 1)], 2)

    return summary
