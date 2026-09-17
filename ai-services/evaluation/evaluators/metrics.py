"""
CivicSense Model Evaluation Metrics

Calculates classification accuracy, per-category Precision/Recall/F1, Macro-F1,
schema compliance, JSON validity, priority agreement, and latency statistics.
"""

import json
import re
import statistics
from typing import Dict, List, Any, Optional, Tuple
from evaluation.config import ALL_ALLOWED_CATEGORIES, ALLOWED_PRIORITIES


def parse_and_validate_json(raw_text: str) -> Tuple[bool, Optional[Dict[str, Any]], str]:
    """
    Attempts to parse JSON from raw model output.
    Handles potential markdown code-block wrapping gracefully.
    Returns: (is_valid, parsed_dict, error_message)
    """
    if not raw_text or not raw_text.strip():
        return False, None, "Empty response body"

    cleaned = raw_text.strip()
    # Strip markdown fence if present
    if cleaned.startswith("```"):
        lines = cleaned.splitlines()
        if lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].startswith("```"):
            lines = lines[:-1]
        cleaned = "\n".join(lines).strip()

    # Try direct parse
    try:
        data = json.loads(cleaned)
        if isinstance(data, dict):
            return True, data, ""
        return False, None, f"Parsed JSON is not an object: type is {type(data).__name__}"
    except json.JSONDecodeError as e:
        # Attempt regex fallback to extract first {...} block
        match = re.search(r"\{.*\}", cleaned, re.DOTALL)
        if match:
            try:
                data = json.loads(match.group(0))
                if isinstance(data, dict):
                    return True, data, "Parsed after extracting JSON block from output"
            except json.JSONDecodeError:
                pass
        return False, None, f"JSONDecodeError: {str(e)}"


def validate_schema(data: Dict[str, Any]) -> Tuple[bool, List[str]]:
    """
    Validates that the parsed dictionary adheres to the CivicSense complaint schema.
    Returns: (is_compliant, list_of_errors)
    """
    errors = []
    if not isinstance(data, dict):
        return False, ["Root is not a JSON object"]

    # Category validation
    category = data.get("category")
    if not category:
        errors.append("Missing required field 'category'")
    elif not isinstance(category, str):
        errors.append("Field 'category' must be a string")
    elif category.lower().strip() not in ALL_ALLOWED_CATEGORIES:
        errors.append(f"Invalid category '{category}'. Must be one of {ALL_ALLOWED_CATEGORIES}")

    # Priority validation
    priority = data.get("priority")
    if not priority:
        errors.append("Missing required field 'priority'")
    elif not isinstance(priority, str):
        errors.append("Field 'priority' must be a string")
    elif priority.lower().strip() not in ALLOWED_PRIORITIES:
        errors.append(f"Invalid priority '{priority}'. Must be one of {ALLOWED_PRIORITIES}")

    # Reasoning validation (optional but expected)
    reasoning = data.get("reasoning")
    if reasoning is not None and not isinstance(reasoning, str):
        errors.append("Field 'reasoning' must be a string if provided")

    return len(errors) == 0, errors


def compute_metrics(records: List[Dict[str, Any]]) -> Dict[str, Any]:
    """
    Aggregates metrics for a single model run across all test cases.
    """
    total_cases = len(records)
    if total_cases == 0:
        return {"error": "No records to compute metrics for"}

    successful_requests = sum(1 for r in records if r["api_success"])
    valid_json_count = sum(1 for r in records if r["is_valid_json"])
    compliant_schema_count = sum(1 for r in records if r["is_schema_compliant"])

    valid_json_rate = round(valid_json_count / total_cases, 4)
    schema_compliance_rate = round(compliant_schema_count / total_cases, 4)

    # Category classification stats
    y_true_cat = [r["expected_category"].lower() for r in records]
    y_pred_cat = [
        r["parsed_category"].lower() if r.get("parsed_category") else None
        for r in records
    ]

    correct_cat_count = sum(
        1 for true, pred in zip(y_true_cat, y_pred_cat) if true == pred
    )
    category_accuracy = round(correct_cat_count / total_cases, 4)

    # Per-category metrics (Precision, Recall, F1)
    unique_categories = sorted(list(set(y_true_cat)))
    per_category_metrics = {}
    f1_list = []

    confusion_errors = []

    for cat in unique_categories:
        tp = sum(1 for t, p in zip(y_true_cat, y_pred_cat) if t == cat and p == cat)
        fp = sum(1 for t, p in zip(y_true_cat, y_pred_cat) if t != cat and p == cat)
        fn = sum(1 for t, p in zip(y_true_cat, y_pred_cat) if t == cat and p != cat)

        precision = tp / (tp + fp) if (tp + fp) > 0 else 0.0
        recall = tp / (tp + fn) if (tp + fn) > 0 else 0.0
        f1 = (2 * precision * recall) / (precision + recall) if (precision + recall) > 0 else 0.0

        support = sum(1 for t in y_true_cat if t == cat)
        per_category_metrics[cat] = {
            "support": support,
            "tp": tp,
            "fp": fp,
            "fn": fn,
            "precision": round(precision, 4),
            "recall": round(recall, 4),
            "f1": round(f1, 4),
        }
        f1_list.append(f1)

    macro_f1 = round(statistics.mean(f1_list), 4) if f1_list else 0.0

    # Collect mismatch instances for error summary
    for r in records:
        exp_c = r["expected_category"].lower()
        pred_c = r.get("parsed_category", "NONE")
        if pred_c:
            pred_c = pred_c.lower()
        else:
            pred_c = "NONE"
        if exp_c != pred_c:
            confusion_errors.append({
                "case_id": r["case_id"],
                "expected_category": exp_c,
                "predicted_category": pred_c,
                "text_snippet": r["text"][:80] + ("..." if len(r["text"]) > 80 else ""),
                "notes": r.get("notes", "")
            })

    # Priority agreement stats
    y_true_pri = [r["expected_priority"].lower() for r in records]
    y_pred_pri = [
        r["parsed_priority"].lower() if r.get("parsed_priority") else None
        for r in records
    ]
    correct_pri_count = sum(
        1 for true, pred in zip(y_true_pri, y_pred_pri) if true == pred
    )
    priority_agreement_rate = round(correct_pri_count / total_cases, 4)

    # Priority mismatch breakdown
    priority_errors = []
    for r in records:
        exp_p = r["expected_priority"].lower()
        pred_p = r.get("parsed_priority", "NONE")
        if pred_p:
            pred_p = pred_p.lower()
        else:
            pred_p = "NONE"
        if exp_p != pred_p:
            priority_errors.append({
                "case_id": r["case_id"],
                "expected_priority": exp_p,
                "predicted_priority": pred_p,
                "text_snippet": r["text"][:80] + ("..." if len(r["text"]) > 80 else ""),
            })

    # Latency statistics
    latencies = [r["latency_ms"] for r in records if r["api_success"] and r["latency_ms"] > 0]
    latency_stats = {}
    if latencies:
        latencies_sorted = sorted(latencies)
        p95_index = min(int(0.95 * len(latencies_sorted)), len(latencies_sorted) - 1)
        latency_stats = {
            "mean_ms": round(statistics.mean(latencies), 2),
            "median_ms": round(statistics.median(latencies), 2),
            "p95_ms": round(latencies_sorted[p95_index], 2),
            "min_ms": round(min(latencies), 2),
            "max_ms": round(max(latencies), 2),
            "sample_count": len(latencies),
        }

    # Token throughput statistics
    prompt_tokens_total = sum(r.get("prompt_tokens", 0) for r in records)
    completion_tokens_total = sum(r.get("completion_tokens", 0) for r in records)
    total_latency_sec = sum(r["latency_ms"] for r in records if r["api_success"]) / 1000.0
    completion_throughput = round(completion_tokens_total / total_latency_sec, 2) if total_latency_sec > 0 else 0.0

    token_stats = {
        "prompt_tokens_total": prompt_tokens_total,
        "completion_tokens_total": completion_tokens_total,
        "total_tokens": prompt_tokens_total + completion_tokens_total,
        "completion_tokens_per_sec": completion_throughput,
    }

    return {
        "total_cases": total_cases,
        "successful_requests": successful_requests,
        "failed_requests": total_cases - successful_requests,
        "valid_json_rate": valid_json_rate,
        "valid_json_count": valid_json_count,
        "schema_compliance_rate": schema_compliance_rate,
        "schema_compliance_count": compliant_schema_count,
        "category_accuracy": category_accuracy,
        "category_correct_count": correct_cat_count,
        "macro_f1": macro_f1,
        "per_category": per_category_metrics,
        "category_errors": confusion_errors,
        "priority_agreement_rate": priority_agreement_rate,
        "priority_correct_count": correct_pri_count,
        "priority_errors": priority_errors,
        "latency_stats": latency_stats,
        "token_stats": token_stats,
    }
