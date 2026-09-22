#!/usr/bin/env python3
"""
Controlled Diagnostic Script for Vision AI Evaluation Harness Compatibility (M4.2a)

Evaluates 4 representative pilot cases across 4 diagnostic variations:
- TEST A: Baseline configuration exactly as benchmarked (format="json", temp=0.1, top_p=0.9, seed=42, num_predict=512)
- TEST B: No format constraint (format=None), same prompt and options
- TEST C1: format=None, temp=0.2
- TEST C2: format=None, temp=0.2, repeat_penalty=1.1
- TEST C3: format="json", temp=0.2, repeat_penalty=1.1
- TEST D: Chat API vs Generate API comparison if relevant
"""

import sys
import json
import time
import requests
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
AI_SERVICES_DIR = BASE_DIR.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from evaluation.dataset.vision_dataset import VisionDatasetLoader
from evaluation.utils.image_utils import encode_image_file_to_base64
from evaluation.prompts.vision_prompts import build_vision_evaluation_prompt, VISION_SYSTEM_PROMPT
from evaluation.evaluators.vision_metrics import parse_vision_json, validate_vision_schema

loader = VisionDatasetLoader()
TEST_CASES = ["VIS-PILOT-001", "VIS-PILOT-003", "VIS-PILOT-006", "VIS-PILOT-041"]

def run_single_probe(case_id: str, test_label: str, format_type: str = None, options: dict = None):
    case = loader.get_case(case_id)
    img_path = case.resolve_image_path(loader.images_dir)
    b64_img = encode_image_file_to_base64(img_path)
    prompt = build_vision_evaluation_prompt(case.associated_report.title, case.associated_report.description, case.associated_report.category)

    payload = {
        "model": "qwen2.5vl:3b",
        "prompt": prompt,
        "system": VISION_SYSTEM_PROMPT,
        "stream": False,
        "options": options or {},
        "images": [b64_img],
    }
    if format_type is not None:
        payload["format"] = format_type

    start = time.perf_counter()
    try:
        resp = requests.post("http://localhost:11434/api/generate", json=payload, timeout=60)
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        http_status = resp.status_code
        try:
            body = resp.json()
        except Exception:
            body = {"raw": resp.text}
    except Exception as exc:
        latency_ms = round((time.perf_counter() - start) * 1000, 2)
        http_status = 0
        body = {"error": str(exc)}

    raw_response = body.get("response", "") if isinstance(body, dict) else ""
    ollama_error = body.get("error", None) if isinstance(body, dict) else str(body)
    done_reason = body.get("done_reason") if isinstance(body, dict) else None
    prompt_tokens = body.get("prompt_eval_count", 0) if isinstance(body, dict) else 0
    eval_tokens = body.get("eval_count", 0) if isinstance(body, dict) else 0

    is_valid_json, parsed, parse_err = parse_vision_json(raw_response)
    schema_ok, schema_errs = validate_vision_schema(parsed) if is_valid_json else (False, ["Not valid JSON"])

    return {
        "case_id": case_id,
        "test_label": test_label,
        "format": format_type,
        "options": options,
        "http_status": http_status,
        "latency_ms": latency_ms,
        "done_reason": done_reason,
        "prompt_tokens": prompt_tokens,
        "eval_tokens": eval_tokens,
        "raw_response_len": len(raw_response),
        "raw_response_preview": raw_response[:200] if raw_response else "",
        "ollama_error": ollama_error,
        "is_valid_json": is_valid_json,
        "schema_ok": schema_ok,
        "schema_errs": schema_errs[:2] if schema_errs else [],
    }

def main():
    print(f"=== Starting Diagnostic Run on {len(TEST_CASES)} cases ===")
    results = []

    configs = [
        ("TEST_A (Official Benchmark)", "json", {"temperature": 0.1, "top_p": 0.9, "seed": 42, "num_predict": 512}),
        ("TEST_B (No Format / No GBNF)", None, {"temperature": 0.1, "top_p": 0.9, "seed": 42, "num_predict": 512}),
        ("TEST_C1 (No Format, Temp=0.2)", None, {"temperature": 0.2, "top_p": 0.9, "seed": 42, "num_predict": 512}),
        ("TEST_C2 (No Format, Temp=0.2, RepPenalty=1.1)", None, {"temperature": 0.2, "top_p": 0.9, "seed": 42, "num_predict": 512, "repeat_penalty": 1.1}),
        ("TEST_C3 (Format=json, Temp=0.2, RepPenalty=1.1)", "json", {"temperature": 0.2, "top_p": 0.9, "seed": 42, "num_predict": 512, "repeat_penalty": 1.1}),
    ]

    for case_id in TEST_CASES:
        print(f"\n--- Testing Case {case_id} ---")
        for label, fmt, opts in configs:
            res = run_single_probe(case_id, label, fmt, opts)
            results.append(res)
            print(f"  {label:<45} | HTTP {res['http_status']} | Latency: {res['latency_ms']}ms | OutLen: {res['raw_response_len']} | JSON: {res['is_valid_json']} | Schema: {res['schema_ok']} | Err: {res['ollama_error']}")

    out_file = BASE_DIR / "reports" / "diagnostic_m4_2a_results.json"
    out_file.write_text(json.dumps(results, indent=2), encoding="utf-8")
    print(f"\nSaved diagnostic results to: {out_file}")

if __name__ == "__main__":
    main()
