#!/usr/bin/env python3
"""
CivicSense — AI Model Evaluation CLI Entry Point

Usage:
  python ai-services/evaluation/run_evaluation.py [--smoke-test] [--models MODEL [MODEL ...]]

Examples:
  # Smoke test across all 3 models (2 cases each)
  python ai-services/evaluation/run_evaluation.py --smoke-test

  # Full benchmark evaluation across all 3 models
  python ai-services/evaluation/run_evaluation.py

  # Evaluate a specific model
  python ai-services/evaluation/run_evaluation.py --models llama3.2:3b
"""

import sys
import argparse
from pathlib import Path

# Ensure ai-services is in sys.path
BASE_DIR = Path(__file__).resolve().parent
AI_SERVICES_DIR = BASE_DIR.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from evaluation.config import (
    OLLAMA_BASE_URL,
    TARGET_MODELS,
    DATASET_PATH,
    REPORTS_DIR,
)
from evaluation.evaluators.runner import EvaluationRunner


def parse_args():
    parser = argparse.ArgumentParser(
        description="CivicSense AI Model Evaluation CLI — Benchmarks Ollama models on civic complaint classification."
    )
    parser.add_argument(
        "--models",
        nargs="+",
        default=TARGET_MODELS,
        help=f"List of Ollama models to evaluate (default: {' '.join(TARGET_MODELS)})",
    )
    parser.add_argument(
        "--smoke-test",
        action="store_true",
        help="Run a quick smoke test with 2 test cases per model to verify pipeline connectivity",
    )
    parser.add_argument(
        "--smoke-count",
        type=int,
        default=2,
        help="Number of cases to use in smoke test mode (default: 2)",
    )
    parser.add_argument(
        "--endpoint",
        type=str,
        default=OLLAMA_BASE_URL,
        help=f"Ollama base API URL (default: {OLLAMA_BASE_URL})",
    )
    parser.add_argument(
        "--dataset",
        type=str,
        default=str(DATASET_PATH),
        help=f"Path to benchmark cases JSON dataset (default: {DATASET_PATH})",
    )
    return parser.parse_args()


def main():
    if sys.platform == "win32":
        try:
            sys.stdout.reconfigure(encoding='utf-8', errors='replace')
            sys.stderr.reconfigure(encoding='utf-8', errors='replace')
        except Exception:
            pass

    args = parse_args()

    print("=" * 70)
    print("      CivicSense -- Phase 2: AI Model Evaluation Framework")
    print("=" * 70)
    print(f"Ollama Endpoint : {args.endpoint}")
    print(f"Target Models   : {', '.join(args.models)}")
    print(f"Dataset Path    : {args.dataset}")
    print(f"Mode            : {'Smoke Test (' + str(args.smoke_count) + ' cases)' if args.smoke_test else 'Full Benchmark'}")
    print("=" * 70)

    runner = EvaluationRunner(
        base_url=args.endpoint,
        dataset_path=Path(args.dataset),
        reports_dir=REPORTS_DIR,
    )

    summary = runner.execute_all(
        models=args.models,
        smoke_test=args.smoke_test,
        smoke_count=args.smoke_count,
    )

    if "error" in summary:
        print(f"\n[FATAL ERROR]: {summary['error']}")
        sys.exit(1)

    print("\n" + "=" * 70)
    print("                     EVALUATION COMPLETE")
    print("=" * 70)
    print(f"JSON Report Saved : {summary.get('json_report_path')}")
    print(f"Markdown Report   : {summary.get('markdown_report_path')}")
    print("=" * 70)

    # Print summary table in console
    print("\nSUMMARY TABLE:")
    print("-" * 88)
    print(f"{'Model':<18} | {'Accuracy':<9} | {'Macro-F1':<9} | {'Schema OK':<10} | {'Mean Latency':<13} | {'Throughput':<12}")
    print("-" * 88)
    for m_name, res in summary["results"].items():
        m = res["metrics"]
        acc = f"{m.get('category_accuracy', 0) * 100:.1f}%"
        f1 = f"{m.get('macro_f1', 0):.3f}"
        schema = f"{m.get('schema_compliance_rate', 0) * 100:.1f}%"
        mean_lat = f"{m.get('latency_stats', {}).get('mean_ms', 0):.0f} ms"
        thrup = f"{m.get('token_stats', {}).get('completion_tokens_per_sec', 0):.1f} tok/s"
        print(f"{m_name:<18} | {acc:<9} | {f1:<9} | {schema:<10} | {mean_lat:<13} | {thrup:<12}")
    print("-" * 88)


if __name__ == "__main__":
    main()
