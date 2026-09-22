#!/usr/bin/env python3
"""
CivicSense — Vision AI Model Evaluation CLI Entry Point

Usage:
  python ai-services/evaluation/run_vision_evaluation.py [--check-assets] [--models MODEL [MODEL ...]]

Examples:
  # Check image asset availability across the 50 pilot cases:
  python ai-services/evaluation/run_vision_evaluation.py --check-assets

  # Smoke test with primary candidate:
  python ai-services/evaluation/run_vision_evaluation.py --models qwen2.5-vl:7b --max-cases 2

  # Benchmark across candidate models:
  python ai-services/evaluation/run_vision_evaluation.py --models qwen2.5-vl:7b qwen2.5-vl:3b llama3.2-vision:11b
"""

import sys
import argparse
from pathlib import Path

# Ensure ai-services is in sys.path
BASE_DIR = Path(__file__).resolve().parent
AI_SERVICES_DIR = BASE_DIR.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from evaluation.vision_config import (
    OLLAMA_BASE_URL,
    TARGET_VISION_MODELS,
    PRIMARY_VISION_MODEL,
    EFFICIENCY_VISION_MODEL,
    REFERENCE_VISION_MODEL,
    VISION_DATASET_PATH,
    VISION_IMAGES_DIR,
)
from evaluation.clients.ollama_client import OllamaClient
from evaluation.dataset.vision_dataset import VisionDatasetLoader
from evaluation.evaluators.vision_runner import VisionEvaluationRunner


def parse_args():
    parser = argparse.ArgumentParser(
        description="CivicSense Vision AI Model Evaluation CLI — Benchmarks candidate VLMs on civic photo evidence."
    )
    parser.add_argument(
        "--models",
        nargs="+",
        default=[PRIMARY_VISION_MODEL],
        help=f"List of Ollama vision models to evaluate (default: {PRIMARY_VISION_MODEL}). Candidates: {TARGET_VISION_MODELS}",
    )
    parser.add_argument(
        "--check-assets",
        action="store_true",
        help="Inspect physical image asset availability across the benchmark dataset without running inference",
    )
    parser.add_argument(
        "--max-cases",
        type=int,
        default=None,
        help="Maximum number of cases to evaluate per model",
    )
    parser.add_argument(
        "--endpoint",
        default=OLLAMA_BASE_URL,
        help=f"Ollama daemon base URL (default: {OLLAMA_BASE_URL})",
    )
    return parser.parse_args()


def main():
    args = parse_args()
    loader = VisionDatasetLoader(VISION_DATASET_PATH, VISION_IMAGES_DIR)

    if args.check_assets:
        print("\n========================================================")
        print("CivicSense Vision AI — Benchmark Asset Availability Audit")
        print("========================================================")
        status = loader.check_asset_availability()
        print(f"Dataset Path   : {loader.dataset_path}")
        print(f"Images Root    : {loader.images_dir}")
        print(f"Total Cases    : {status['total_cases']}")
        print(f"Available Files: {status['available_count']}")
        print(f"Missing Files  : {status['missing_count']}")
        print("--------------------------------------------------------")
        if status["missing_count"] > 0:
            print("Missing Image Assets (Placeholders):")
            for m in status["missing_cases"][:10]:
                print(f"  [{m['case_id']}] {m['image_file']} ({m['category']}) - Focus: {m['evaluation_focus']}")
            if status["missing_count"] > 10:
                print(f"  ... and {status['missing_count'] - 10} more.")
        print("========================================================\n")
        return 0

    print("\n========================================================")
    print("CivicSense Vision AI — Benchmark Evaluation Runner")
    print("========================================================")
    print(f"Target Models : {args.models}")
    print(f"Ollama Daemon : {args.endpoint}")
    print(f"Dataset Total : {loader.total_cases} cases")

    client = OllamaClient(base_url=args.endpoint)
    is_healthy, health_msg = client.check_health()
    if not is_healthy:
        print(f"\n[ERROR] Ollama connection failed: {health_msg}")
        return 1

    installed_models = client.list_models()
    print(f"Ollama Status : {health_msg}")
    print(f"Installed Tags: {installed_models if installed_models else 'None'}")
    print("========================================================\n")

    benchmark_reports = []

    for model_name in args.models:
        print(f"\n--------------------------------------------------------")
        print(f"Evaluating Model: {model_name}")
        print(f"--------------------------------------------------------")
        runner = VisionEvaluationRunner(
            model_name=model_name,
            base_url=args.endpoint,
            dataset_loader=loader,
        )

        is_installed = any(
            m == model_name or m == f"{model_name}:latest" or model_name == f"{m}:latest"
            for m in installed_models
        )

        if not is_installed:
            reason = f"Candidate model '{model_name}' is not installed in local Ollama daemon."
            print(f"Status: NOT_RUN")
            print(f"Reason: {reason}")
            report = runner.create_not_run_report(reason=reason)
            out_path = runner.save_report(report)
            print(f"Report: {out_path}")
            benchmark_reports.append(report)
            continue

        report = runner.run_benchmark(max_cases=args.max_cases)
        out_path = runner.save_report(report)
        benchmark_reports.append(report)

        print(f"Status: COMPLETED")
        print(f"  Total Configured   : {report.total_cases_configured}")
        print(f"  Evaluated          : {report.cases_evaluated}")
        print(f"  Skipped (No Img)   : {report.cases_skipped_missing_image}")
        print(f"  JSON Validity      : {report.metrics.json_validity_rate * 100:.1f}%")
        print(f"  Schema Conformance : {report.metrics.schema_conformance_rate * 100:.1f}%")
        print(f"  Relevance Accuracy : {report.metrics.relevance_accuracy * 100:.1f}%")
        print(f"  Category Macro-F1  : {report.metrics.category_macro_f1:.4f}")
        print(f"  Contradiction F1   : {report.metrics.contradiction_f1:.4f}")
        print(f"  Usability Accuracy : {report.metrics.usability_accuracy * 100:.1f}%")
        print(f"  Latency P50        : {report.metrics.latency_p50_ms:.1f} ms")
        print(f"  Latency P90        : {report.metrics.latency_p90_ms:.1f} ms")
        print(f"  Latency P95        : {report.metrics.latency_p95_ms:.1f} ms")
        print(f"  Report Saved       : {out_path}")

    # Consolidated Comparison Summary Table
    print("\n==========================================================================================")
    print("CivicSense Vision AI — Benchmark Candidates Comparison Summary")
    print("==========================================================================================")
    header = f"{'Model':<22} | {'Status':<9} | {'Cases':<5} | {'JSON%':<6} | {'Schema%':<7} | {'Cat F1':<6} | {'P50 (ms)':<8} | {'P95 (ms)':<8}"
    print(header)
    print("-" * len(header))
    for rep in benchmark_reports:
        if rep.status == "NOT_RUN":
            print(f"{rep.model:<22} | {'NOT_RUN':<9} | {rep.total_cases_configured:<5} | {'N/A':<6} | {'N/A':<7} | {'N/A':<6} | {'N/A':<8} | {'N/A':<8}")
        else:
            m = rep.metrics
            print(f"{rep.model:<22} | {rep.status:<9} | {rep.cases_evaluated:<5} | {m.json_validity_rate * 100:<5.1f}% | {m.schema_conformance_rate * 100:<6.1f}% | {m.category_macro_f1:<6.4f} | {m.latency_p50_ms:<8.1f} | {m.latency_p95_ms:<8.1f}")
    print("==========================================================================================\n")

    return 0


if __name__ == "__main__":
    sys.exit(main())
