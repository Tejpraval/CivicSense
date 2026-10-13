#!/usr/bin/env python3
"""
CivicSense AI Production Host Smoke Test & Preflight Verification Script

Validates:
1. FastAPI liveness (/health)
2. FastAPI readiness (/health/ready)
3. Ollama daemon connectivity on loopback (/api/version)
4. Persistent model presence in local catalog (llava:7b, llama3.2:3b)
5. Service-to-service token authentication invariants (rejects missing/invalid tokens)

Usage:
    python scripts/smoke_test.py [--url http://localhost:8000] [--ollama-url http://localhost:11434]
"""

import sys
import os
import argparse
import json
import requests

REQUIRED_MODELS = [
    os.getenv("VISION_MODEL", "llava:7b"),
    os.getenv("OLLAMA_MODEL", "llama3.2:3b")
]


def log_result(step_num: int, title: str, passed: bool, detail: str = ""):
    status_str = "[PASS]" if passed else "[FAIL]"
    print(f"Step {step_num}: {status_str} - {title}")
    if detail:
        print(f"        {detail}")


def run_smoke_test(api_url: str, ollama_url: str, token: str) -> bool:
    print("=" * 70)
    print("CivicSense AI Infrastructure Smoke Test & Preflight Gate")
    print(f"Target FastAPI URL:  {api_url}")
    print(f"Target Ollama URL:   {ollama_url}")
    print(f"Token Configured:    {'YES (Masked)' if token else 'NO (Unset)'}")
    print("=" * 70)

    overall_success = True

    # --------------------------------------------------------------------------
    # Step 1: FastAPI Liveness Probe
    # --------------------------------------------------------------------------
    try:
        res = requests.get(f"{api_url}/health", timeout=5)
        if res.status_code == 200:
            data = res.json()
            is_valid = data.get("success") is True and data.get("status") == "operational"
            has_no_leak = "ollamaBaseUrl" not in data
            passed = is_valid and has_no_leak
            log_result(
                1,
                "FastAPI Liveness (/health)",
                passed,
                f"Status: {res.status_code}, Model: {data.get('configuredModel')}, Vision: {data.get('configuredVisionModel')}"
            )
            if not passed:
                overall_success = False
        else:
            log_result(1, "FastAPI Liveness (/health)", False, f"Unexpected HTTP status {res.status_code}")
            overall_success = False
    except Exception as e:
        log_result(1, "FastAPI Liveness (/health)", False, f"Connection failed: {str(e)}")
        overall_success = False

    # --------------------------------------------------------------------------
    # Step 2: FastAPI Readiness Probe
    # --------------------------------------------------------------------------
    try:
        res = requests.get(f"{api_url}/health/ready", timeout=8)
        if res.status_code == 200:
            data = res.json()
            passed = data.get("ready") is True and data.get("ollamaConnected") is True
            log_result(
                2,
                "FastAPI Readiness (/health/ready)",
                passed,
                f"Status: 200 OK, Ready: {data.get('ready')}, Ollama Connected: {data.get('ollamaConnected')}"
            )
            if not passed:
                overall_success = False
        elif res.status_code == 503:
            log_result(
                2,
                "FastAPI Readiness (/health/ready)",
                False,
                f"Status: 503 Service Unavailable — Ollama daemon unreachable"
            )
            overall_success = False
        else:
            log_result(2, "FastAPI Readiness (/health/ready)", False, f"Unexpected HTTP status {res.status_code}")
            overall_success = False
    except Exception as e:
        log_result(2, "FastAPI Readiness (/health/ready)", False, f"Connection failed: {str(e)}")
        overall_success = False

    # --------------------------------------------------------------------------
    # Step 3: Ollama Daemon Direct Inspection
    # --------------------------------------------------------------------------
    try:
        ver_res = requests.get(f"{ollama_url}/api/version", timeout=5)
        if ver_res.status_code == 200:
            ver_data = ver_res.json()
            log_result(3, "Ollama Daemon Direct Connectivity", True, f"Ollama Version: {ver_data.get('version', 'unknown')}")
        else:
            log_result(3, "Ollama Daemon Direct Connectivity", False, f"HTTP {ver_res.status_code}")
            overall_success = False

        tags_res = requests.get(f"{ollama_url}/api/tags", timeout=10)
        if tags_res.status_code == 200:
            models = [m.get("name", "") for m in tags_res.json().get("models", [])]
            missing_models = [req for req in REQUIRED_MODELS if not any(req in m for m in models)]
            if missing_models:
                log_result(
                    4,
                    "Production Model Catalog Inspection",
                    False,
                    f"Missing models: {missing_models}. Present: {models}"
                )
                overall_success = False
            else:
                log_result(
                    4,
                    "Production Model Catalog Inspection",
                    True,
                    f"All required models present: {REQUIRED_MODELS}"
                )
        else:
            log_result(4, "Production Model Catalog Inspection", False, f"HTTP {tags_res.status_code}")
            overall_success = False
    except Exception as e:
        log_result(3, "Ollama Daemon Inspection", False, f"Could not reach Ollama at {ollama_url}: {str(e)}")
        overall_success = False

    # --------------------------------------------------------------------------
    # Step 5: Service-to-Service Authentication Invariants
    # --------------------------------------------------------------------------
    sample_payload = {
        "title": "Smoke Test Pothole",
        "description": "Verification of service token authentication.",
        "location": {"latitude": 12.9, "longitude": 77.6}
    }

    # Test 5A: Missing token must be rejected (401) on both classify and vision endpoints
    try:
        unauth_classify = requests.post(f"{api_url}/api/v1/classify", json=sample_payload, timeout=5)
        unauth_vision = requests.post(f"{api_url}/api/v1/vision/analyze", json={"images": []}, timeout=5)
        if unauth_classify.status_code == 401 and unauth_vision.status_code == 401:
            log_result(5, "Auth Security: Missing Token Rejection (/classify, /vision)", True, "HTTP 401 Unauthorized received across protected endpoints")
        else:
            log_result(5, "Auth Security: Missing Token Rejection", False, f"Classify: {unauth_classify.status_code}, Vision: {unauth_vision.status_code}")
            overall_success = False
    except Exception as e:
        log_result(5, "Auth Security: Missing Token Rejection", False, str(e))
        overall_success = False


    # Test 5B: Invalid token must be rejected (403)
    try:
        bad_token_res = requests.post(
            f"{api_url}/api/v1/classify",
            json=sample_payload,
            headers={"Authorization": "Bearer deliberately-wrong-token-12345"},
            timeout=5
        )
        if bad_token_res.status_code == 403:
            log_result(6, "Auth Security: Invalid Token Rejection", True, "HTTP 403 Forbidden received as expected")
        else:
            log_result(6, "Auth Security: Invalid Token Rejection", False, f"Expected 403, got {bad_token_res.status_code}")
            overall_success = False
    except Exception as e:
        log_result(6, "Auth Security: Invalid Token Rejection", False, str(e))
        overall_success = False

    # Test 5C: Valid token check (if token is provided)
    if token:
        try:
            valid_res = requests.post(
                f"{api_url}/api/v1/classify",
                json=sample_payload,
                headers={"Authorization": f"Bearer {token}"},
                timeout=25
            )
            if valid_res.status_code in (200, 503):
                # 200 = inference succeeded; 503 = auth succeeded but local model is still loading/offline
                detail = "HTTP 200 OK — Inference authenticated" if valid_res.status_code == 200 else "HTTP 503 — Token accepted, model offline"
                log_result(7, "Auth Security: Valid Token Verification", True, detail)
            else:
                log_result(7, "Auth Security: Valid Token Verification", False, f"HTTP {valid_res.status_code}: {valid_res.text}")
                overall_success = False
        except Exception as e:
            log_result(7, "Auth Security: Valid Token Verification", False, str(e))
            overall_success = False
    else:
        print("Step 7: [SKIP] - Valid Token Verification (AI_SERVICE_TOKEN not provided in environment)")

    print("=" * 70)
    print(f"Smoke Test Verdict: {'READY / PASSED' if overall_success else 'FAILED / ACTION REQUIRED'}")
    print("=" * 70)
    return overall_success


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="CivicSense AI Host Smoke Test")
    parser.add_argument("--url", default=os.getenv("AI_SERVICE_URL", "http://localhost:8000"), help="FastAPI Base URL")
    parser.add_argument("--ollama-url", default=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"), help="Ollama Base URL")
    parser.add_argument("--token", default=os.getenv("AI_SERVICE_TOKEN", ""), help="Service Authorization Token")

    args = parser.parse_args()
    success = run_smoke_test(api_url=args.url.rstrip("/"), ollama_url=args.ollama_url.rstrip("/"), token=args.token)
    sys.exit(0 if success else 1)
