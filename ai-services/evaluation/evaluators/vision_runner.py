"""
CivicSense Vision AI Evaluation Runner Skeleton

Executes benchmark evaluations across candidate Vision-Language Models (VLMs).
Supports configurable model selection (e.g. Qwen2.5-VL-7B, Qwen2.5-VL-3B, Llama-3.2-Vision),
image loading, prompt construction, non-streaming Ollama inference, metric computation,
and JSON result persistence.
"""

import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Dict, List, Optional, Any
from pydantic import BaseModel, Field

from evaluation.clients.ollama_client import OllamaClient, GenerationResult
from evaluation.dataset.vision_dataset import VisionDatasetLoader, VisionTestCase
from evaluation.utils.image_utils import encode_image_file_to_base64
from evaluation.prompts.vision_prompts import (
    VISION_SYSTEM_PROMPT,
    build_vision_evaluation_prompt,
)
from evaluation.evaluators.vision_metrics import (
    calculate_vision_metrics,
    parse_vision_json,
    VisionMetricsSummary,
)
from evaluation.vision_config import (
    OLLAMA_BASE_URL,
    PRIMARY_VISION_MODEL,
    VISION_REPORTS_DIR,
    VISION_GENERATION_OPTIONS,
    VISION_PROMPT_VERSION,
)


class VisionCaseEvaluationResult(BaseModel):
    case_id: str
    image_file: str
    status: str  # "SUCCESS", "FAILED", "SKIPPED_MISSING_IMAGE"
    model: str
    latency_ms: float = 0.0
    raw_response: str = ""
    parsed_response: Optional[Dict[str, Any]] = None
    error_message: Optional[str] = None
    ground_truth: Dict[str, Any] = Field(default_factory=dict)


class VisionEvaluationReport(BaseModel):
    evaluation_id: str
    timestamp: str
    model: str
    status: str = "COMPLETED"  # "COMPLETED", "NOT_RUN", "PARTIAL"
    reason: Optional[str] = None
    total_cases_configured: int
    cases_evaluated: int
    cases_skipped_missing_image: int
    metrics: VisionMetricsSummary
    case_results: List[VisionCaseEvaluationResult]


class VisionEvaluationRunner:
    """Configurable evaluation runner for Vision-Language Models."""

    def __init__(
        self,
        model_name: str = PRIMARY_VISION_MODEL,
        base_url: str = OLLAMA_BASE_URL,
        dataset_loader: Optional[VisionDatasetLoader] = None,
        timeout: int = 90,
    ):
        self.model_name = model_name
        self.base_url = base_url
        self.client = OllamaClient(base_url=base_url, timeout=timeout)
        self.dataset_loader = dataset_loader or VisionDatasetLoader()

    def evaluate_case(self, case: VisionTestCase) -> VisionCaseEvaluationResult:
        """
        Runs inference on a single test case.
        If the physical image asset does not exist on disk, cleanly marks as SKIPPED.
        """
        img_path = case.resolve_image_path(self.dataset_loader.images_dir)

        if not case.image_exists(self.dataset_loader.images_dir):
            return VisionCaseEvaluationResult(
                case_id=case.case_id,
                image_file=case.image_file,
                status="SKIPPED_MISSING_IMAGE",
                model=self.model_name,
                error_message=f"Image asset missing on disk: {img_path.name}",
                ground_truth=case.ground_truth.model_dump(),
            )

        try:
            # 1. Encode image to base64
            base64_img = encode_image_file_to_base64(img_path)

            # 2. Construct prompt
            user_prompt = build_vision_evaluation_prompt(
                title=case.associated_report.title,
                description=case.associated_report.description,
                category=case.associated_report.category,
            )

            # 3. Call Ollama VLM
            gen_result: GenerationResult = self.client.generate_vision(
                model=self.model_name,
                prompt=user_prompt,
                images=[base64_img],
                system_prompt=VISION_SYSTEM_PROMPT,
                format_type="json",
                options=VISION_GENERATION_OPTIONS,
            )

            if not gen_result.success:
                return VisionCaseEvaluationResult(
                    case_id=case.case_id,
                    image_file=case.image_file,
                    status="FAILED",
                    model=self.model_name,
                    latency_ms=gen_result.latency_ms,
                    error_message=gen_result.error_message or "Inference call failed",
                    ground_truth=case.ground_truth.model_dump(),
                )

            # 4. Parse structured response
            if not gen_result.raw_text or not gen_result.raw_text.strip():
                return VisionCaseEvaluationResult(
                    case_id=case.case_id,
                    image_file=case.image_file,
                    status="FAILED",
                    model=self.model_name,
                    latency_ms=gen_result.latency_ms,
                    raw_response="",
                    parsed_response=None,
                    error_message="Empty response body (GBNF grammar abort / token repeat abort)",
                    ground_truth=case.ground_truth.model_dump(),
                )

            is_valid, parsed_data, parse_err = parse_vision_json(gen_result.raw_text)

            return VisionCaseEvaluationResult(
                case_id=case.case_id,
                image_file=case.image_file,
                status="SUCCESS" if is_valid else "FAILED",
                model=self.model_name,
                latency_ms=gen_result.latency_ms,
                raw_response=gen_result.raw_text,
                parsed_response=parsed_data if is_valid else None,
                error_message=parse_err if not is_valid else None,
                ground_truth=case.ground_truth.model_dump(),
            )

        except Exception as exc:
            return VisionCaseEvaluationResult(
                case_id=case.case_id,
                image_file=case.image_file,
                status="FAILED",
                model=self.model_name,
                error_message=f"Unexpected evaluation error: {str(exc)}",
                ground_truth=case.ground_truth.model_dump(),
            )

    def run_benchmark(
        self,
        cases: Optional[List[VisionTestCase]] = None,
        max_cases: Optional[int] = None,
    ) -> VisionEvaluationReport:
        """
        Executes evaluation over benchmark cases, calculates metrics, and compiles report.
        """
        target_cases = cases or (self.dataset_loader.dataset.cases if self.dataset_loader.dataset else [])
        if max_cases is not None:
            target_cases = target_cases[:max_cases]

        case_results: List[VisionCaseEvaluationResult] = []
        metric_inputs: List[Dict[str, Any]] = []

        skipped_count = 0
        for idx, case in enumerate(target_cases):
            res = self.evaluate_case(case)
            case_results.append(res)
            print(f"  [{idx+1}/{len(target_cases)}] Case {case.case_id} ({case.associated_report.category}) -> {res.status} ({res.latency_ms:.0f}ms)")

            if res.status == "SKIPPED_MISSING_IMAGE":
                skipped_count += 1
            else:
                metric_inputs.append({
                    "success": res.status == "SUCCESS",
                    "latency_ms": res.latency_ms,
                    "raw_text": res.raw_response,
                    "ground_truth": res.ground_truth,
                })

        metrics = calculate_vision_metrics(metric_inputs)

        report = VisionEvaluationReport(
            evaluation_id=f"vis-eval-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}",
            timestamp=datetime.now(timezone.utc).isoformat(),
            model=self.model_name,
            total_cases_configured=len(target_cases),
            cases_evaluated=len(target_cases) - skipped_count,
            cases_skipped_missing_image=skipped_count,
            metrics=metrics,
            case_results=case_results,
        )

        return report

    def create_not_run_report(self, reason: str) -> VisionEvaluationReport:
        """Creates a structured evaluation report recording that the model was NOT_RUN."""
        target_cases = self.dataset_loader.dataset.cases if self.dataset_loader.dataset else []
        return VisionEvaluationReport(
            evaluation_id=f"vis-eval-{datetime.now(timezone.utc).strftime('%Y%m%d-%H%M%S')}",
            timestamp=datetime.now(timezone.utc).isoformat(),
            model=self.model_name,
            status="NOT_RUN",
            reason=reason,
            total_cases_configured=len(target_cases),
            cases_evaluated=0,
            cases_skipped_missing_image=0,
            metrics=VisionMetricsSummary(),
            case_results=[],
        )

    def save_report(
        self,
        report: VisionEvaluationReport,
        output_dir: Optional[Path] = None,
    ) -> Path:
        """Persists the evaluation report to JSON file."""
        target_dir = Path(output_dir) if output_dir else VISION_REPORTS_DIR
        target_dir.mkdir(parents=True, exist_ok=True)
        safe_model_name = self.model_name.replace(":", "_").replace("/", "_")
        filename = f"{report.evaluation_id}_{safe_model_name}.json"
        out_path = target_dir / filename
        out_path.write_text(report.model_dump_json(indent=2), encoding="utf-8")
        return out_path
