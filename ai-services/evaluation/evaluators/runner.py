"""
CivicSense Evaluation Runner

Executes benchmark suites across configured Ollama models, collects granular
execution traces, calculates comparative metrics, and generates both JSON
and Markdown evaluation artifacts.
"""

import json
import time
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Any

from evaluation.config import (
    OLLAMA_BASE_URL,
    TARGET_MODELS,
    DATASET_PATH,
    REPORTS_DIR,
    GENERATION_OPTIONS,
)
from evaluation.clients.ollama_client import OllamaClient
from evaluation.prompts.classification_prompts import SYSTEM_PROMPT, build_evaluation_prompt
from evaluation.evaluators.metrics import (
    parse_and_validate_json,
    validate_schema,
    compute_metrics,
)


class EvaluationRunner:
    """Orchestrates model evaluation runs and report generation."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        dataset_path: Path = DATASET_PATH,
        reports_dir: Path = REPORTS_DIR,
    ):
        self.client = OllamaClient(base_url=base_url)
        self.dataset_path = dataset_path
        self.reports_dir = reports_dir
        self.reports_dir.mkdir(parents=True, exist_ok=True)

    def load_dataset(self) -> Dict[str, Any]:
        """Loads benchmark cases from the JSON dataset file."""
        if not self.dataset_path.exists():
            raise FileNotFoundError(f"Benchmark dataset not found at {self.dataset_path}")
        with open(self.dataset_path, "r", encoding="utf-8") as f:
            return json.load(f)

    def run_model(
        self,
        model_name: str,
        cases: List[Dict[str, Any]],
        verbose: bool = True,
    ) -> Dict[str, Any]:
        """
        Runs all benchmark cases against a single model.
        Returns detailed record traces and aggregated metrics.
        """
        if verbose:
            print(f"\n---> Evaluating model: {model_name} ({len(cases)} cases) <---")

        records: List[Dict[str, Any]] = []

        for idx, case in enumerate(cases, 1):
            case_id = case["id"]
            complaint_text = case["text"]
            expected_cat = case["expected_category"]
            expected_pri = case["expected_priority"]
            case_type = case.get("type", "clear")
            notes = case.get("notes", "")

            user_prompt = build_evaluation_prompt(complaint_text)

            gen_result = self.client.generate(
                model=model_name,
                prompt=user_prompt,
                system_prompt=SYSTEM_PROMPT,
                format_type="json",
            )

            is_valid_json = False
            is_schema_compliant = False
            schema_errors: List[str] = []
            parsed_data: Optional[Dict[str, Any]] = None
            parsed_cat: Optional[str] = None
            parsed_pri: Optional[str] = None
            parsed_reason: Optional[str] = None

            if gen_result.success:
                is_valid_json, parsed_data, json_err = parse_and_validate_json(gen_result.raw_text)
                if is_valid_json and parsed_data:
                    is_schema_compliant, schema_errors = validate_schema(parsed_data)
                    if is_schema_compliant:
                        parsed_cat = parsed_data.get("category", "").lower().strip()
                        parsed_pri = parsed_data.get("priority", "").lower().strip()
                        parsed_reason = parsed_data.get("reasoning", "")
                    else:
                        # Even if schema isn't fully compliant, preserve category/priority if present
                        raw_cat = parsed_data.get("category")
                        if isinstance(raw_cat, str):
                            parsed_cat = raw_cat.lower().strip()
                        raw_pri = parsed_data.get("priority")
                        if isinstance(raw_pri, str):
                            parsed_pri = raw_pri.lower().strip()
                        parsed_reason = str(parsed_data.get("reasoning", ""))
                else:
                    schema_errors.append(f"JSON validation failed: {json_err}")
            else:
                schema_errors.append(f"Generation API failed: {gen_result.error_message}")

            record = {
                "case_id": case_id,
                "text": complaint_text,
                "expected_category": expected_cat,
                "expected_priority": expected_pri,
                "type": case_type,
                "notes": notes,
                "api_success": gen_result.success,
                "status_code": gen_result.status_code,
                "latency_ms": gen_result.latency_ms,
                "prompt_tokens": gen_result.prompt_tokens,
                "completion_tokens": gen_result.completion_tokens,
                "raw_response": gen_result.raw_text,
                "error_message": gen_result.error_message,
                "is_valid_json": is_valid_json,
                "is_schema_compliant": is_schema_compliant,
                "schema_errors": schema_errors,
                "parsed_category": parsed_cat,
                "parsed_priority": parsed_pri,
                "parsed_reasoning": parsed_reason,
            }
            records.append(record)

            if verbose:
                status_char = "[OK]" if (parsed_cat == expected_cat and parsed_pri == expected_pri) else "[DIFF]"
                cat_match = f"cat={parsed_cat or 'NONE'}"
                pri_match = f"pri={parsed_pri or 'NONE'}"
                print(f"  [{idx:02d}/{len(cases):02d}] {case_id} {status_char} (exp: {expected_cat}/{expected_pri} | got: {cat_match}/{pri_match}) [{gen_result.latency_ms:.0f}ms]")

        metrics = compute_metrics(records)

        return {
            "model": model_name,
            "metrics": metrics,
            "records": records,
        }

    def execute_all(
        self,
        models: Optional[List[str]] = None,
        smoke_test: bool = False,
        smoke_count: int = 2,
    ) -> Dict[str, Any]:
        """
        Runs the full or smoke evaluation workflow across all requested models.
        """
        target_models = models or TARGET_MODELS

        # 1. Check Ollama health
        is_healthy, health_msg = self.client.check_health()
        if not is_healthy:
            return {
                "error": f"Ollama health check failed: {health_msg}",
                "timestamp": datetime.now().isoformat(),
            }

        # 2. Verify target models
        available_models, missing_models = self.client.verify_models(target_models)
        if not available_models:
            return {
                "error": f"None of the target models {target_models} are installed in Ollama. Missing: {missing_models}",
                "timestamp": datetime.now().isoformat(),
            }

        # 3. Load dataset
        raw_dataset = self.load_dataset()
        cases = raw_dataset.get("cases", [])
        if smoke_test:
            cases = cases[:smoke_count]

        # 4. Evaluate each model
        results_by_model: Dict[str, Any] = {}
        for m in available_models:
            model_eval = self.run_model(m, cases, verbose=True)
            results_by_model[m] = model_eval

        summary = {
            "timestamp": datetime.now().isoformat(),
            "ollama_endpoint": self.client.base_url,
            "health_status": health_msg,
            "target_models": target_models,
            "available_models": available_models,
            "missing_models": missing_models,
            "smoke_test": smoke_test,
            "total_benchmark_cases": len(cases),
            "generation_options": GENERATION_OPTIONS,
            "dataset_metadata": raw_dataset.get("metadata", {}),
            "results": results_by_model,
        }

        # 5. Generate and save reports
        ts_str = datetime.now().strftime("%Y%m%d_%H%M%S")
        json_filename = f"evaluation_report_{ts_str}.json"
        md_filename = f"evaluation_report_{ts_str}.md"

        json_path = self.reports_dir / json_filename
        md_path = self.reports_dir / md_filename
        latest_md_path = self.reports_dir / "latest_report.md"
        latest_json_path = self.reports_dir / "latest_report.json"

        # Save JSON
        with open(json_path, "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2)
        with open(latest_json_path, "w", encoding="utf-8") as f:
            json.dump(summary, f, indent=2)

        # Generate & save Markdown
        md_content = self._render_markdown_report(summary)
        with open(md_path, "w", encoding="utf-8") as f:
            f.write(md_content)
        with open(latest_md_path, "w", encoding="utf-8") as f:
            f.write(md_content)

        summary["json_report_path"] = str(json_path)
        summary["markdown_report_path"] = str(md_path)

        return summary

    def _render_markdown_report(self, summary: Dict[str, Any]) -> str:
        """Renders an executive Markdown comparison report."""
        lines = []
        lines.append("# CivicSense — Phase 2: AI Model Evaluation Report")
        lines.append("")
        lines.append(f"**Execution Timestamp:** `{summary['timestamp']}`  ")
        lines.append(f"**Ollama Endpoint:** `{summary['ollama_endpoint']}`  ")
        lines.append(f"**Dataset Cases Evaluated:** `{summary['total_benchmark_cases']}`  ")
        lines.append(f"**Mode:** `{'Smoke Test' if summary['smoke_test'] else 'Full Benchmark'}`  ")
        lines.append("")

        if summary.get("missing_models"):
            lines.append(f"> ⚠️ **Notice:** The following requested models were not found locally in Ollama: `{summary['missing_models']}`")
            lines.append("")

        lines.append("## 1. Executive Summary & Model Comparison")
        lines.append("")
        lines.append("| Model | Param Size | Cat. Accuracy | Macro-F1 | Schema Valid | Priority Agree | Mean Latency | p95 Latency |")
        lines.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |")

        for m_name, data in summary["results"].items():
            metrics = data["metrics"]
            lat = metrics.get("latency_stats", {})
            mean_lat = f"{lat.get('mean_ms', 0):.0f} ms"
            p95_lat = f"{lat.get('p95_ms', 0):.0f} ms"
            acc = f"{metrics.get('category_accuracy', 0) * 100:.1f}%"
            f1 = f"{metrics.get('macro_f1', 0):.3f}"
            schema = f"{metrics.get('schema_compliance_rate', 0) * 100:.1f}%"
            pri = f"{metrics.get('priority_agreement_rate', 0) * 100:.1f}%"

            # Derive approx parameter size label
            param_label = "Unknown"
            if "3b" in m_name.lower():
                param_label = "3.2B"
            elif "7b" in m_name.lower():
                param_label = "7.6B"
            elif "llama3:latest" in m_name.lower() or "8b" in m_name.lower():
                param_label = "8.0B"

            lines.append(f"| **`{m_name}`** | {param_label} | {acc} | {f1} | {schema} | {pri} | {mean_lat} | {p95_lat} |")

        lines.append("")
        lines.append("---")
        lines.append("")

        # 2. Detailed Breakdown per Model
        lines.append("## 2. Detailed Performance by Model")
        lines.append("")

        for m_name, data in summary["results"].items():
            metrics = data["metrics"]
            lines.append(f"### Model: `{m_name}`")
            lines.append("")
            lines.append(f"- **API Requests:** {metrics['successful_requests']} successful / {metrics['failed_requests']} failed")
            lines.append(f"- **Valid JSON Rate:** {metrics['valid_json_rate'] * 100:.1f}% ({metrics['valid_json_count']}/{metrics['total_cases']})")
            lines.append(f"- **Schema Compliance Rate:** {metrics['schema_compliance_rate'] * 100:.1f}% ({metrics['schema_compliance_count']}/{metrics['total_cases']})")
            lines.append(f"- **Category Accuracy:** {metrics['category_accuracy'] * 100:.1f}% ({metrics['category_correct_count']}/{metrics['total_cases']})")
            lines.append(f"- **Macro-F1 Score:** {metrics['macro_f1']:.4f}")
            lines.append(f"- **Priority Agreement:** {metrics['priority_agreement_rate'] * 100:.1f}% ({metrics['priority_correct_count']}/{metrics['total_cases']})")
            lines.append("")

            # Per-category table
            lines.append("#### Per-Category Classification Breakdown")
            lines.append("")
            lines.append("| Category | Support | True Positives | False Positives | False Negatives | Precision | Recall | F1-Score |")
            lines.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |")

            for cat, cat_stat in metrics.get("per_category", {}).items():
                p = f"{cat_stat['precision']:.3f}"
                r = f"{cat_stat['recall']:.3f}"
                f = f"{cat_stat['f1']:.3f}"
                lines.append(f"| `{cat}` | {cat_stat['support']} | {cat_stat['tp']} | {cat_stat['fp']} | {cat_stat['fn']} | {p} | {r} | {f} |")

            lines.append("")

            # Error cases if any
            cat_errors = metrics.get("category_errors", [])
            if cat_errors:
                lines.append("#### Notable Misclassifications")
                lines.append("")
                lines.append("| Case ID | Expected | Predicted | Excerpt |")
                lines.append("| :--- | :--- | :--- | :--- |")
                for err in cat_errors[:5]:
                    lines.append(f"| `{err['case_id']}` | `{err['expected_category']}` | `{err['predicted_category']}` | {err['text_snippet']} |")
                if len(cat_errors) > 5:
                    lines.append(f"*... and {len(cat_errors) - 5} more misclassifications.*")
                lines.append("")

            lines.append("---")
            lines.append("")

        # 3. Latency & Resource Analysis
        lines.append("## 3. Latency & Resource Utilization")
        lines.append("")
        lines.append("| Model | Min Latency | Median Latency | Mean Latency | p95 Latency | Completion Throughput |")
        lines.append("| :--- | :--- | :--- | :--- | :--- | :--- | :--- |")
        for m_name, data in summary["results"].items():
            lat = data["metrics"].get("latency_stats", {})
            tok = data["metrics"].get("token_stats", {})
            thrup = f"{tok.get('completion_tokens_per_sec', 0):.1f} tok/s" if tok else "N/A"
            lines.append(
                f"| `{m_name}` | {lat.get('min_ms', 0):.0f} ms | {lat.get('median_ms', 0):.0f} ms | {lat.get('mean_ms', 0):.0f} ms | {lat.get('p95_ms', 0):.0f} ms | {thrup} |"
            )
        lines.append("")

        # 4. Benchmark Limitations
        lines.append("## 4. Benchmark Limitations & Context")
        lines.append("")
        lines.append("1. **Sample Size:** This benchmark contains a targeted development set (28 cases) designed to test category coverage, Indian English idioms, and edge cases. While sufficient for comparative model differentiation, it is not a statistically exhaustive evaluation.")
        lines.append("2. **Local Hardware Dependency:** Inferences were executed locally on the host machine. Absolute latency values reflect host CPU/GPU utilization and may vary across production server environments.")
        lines.append("3. **Non-destructive Evaluation:** No production models, server controllers, or database records were modified during this benchmark.")
        lines.append("4. **Production Selection Caution:** Model selection for production should balance accuracy against memory footprint and latency targets under concurrent user loads.")
        lines.append("")

        return "\n".join(lines)
