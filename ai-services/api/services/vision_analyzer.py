"""
CivicSense Production Vision AI Analysis Service

Orchestrates multimodal image perception using ProductionOllamaClient and llava:7b.
Enforces image magic byte validation, 5MB size limit, prompt injection defenses,
strict schema validation, and taxonomy neutrality.
"""

import base64
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional, Tuple

from api.clients.ollama_client import ProductionOllamaClient
from api.clients.factory import get_inference_client
from api.config import (
    OLLAMA_BASE_URL,
    VISION_MODEL,
    VISION_TEMPERATURE,
    VISION_TOP_P,
    VISION_SEED,
    VISION_NUM_PREDICT,
    VISION_TIMEOUT_SECONDS,
    VISION_OLLAMA_CALL_TIMEOUT,
    VISION_PROMPT_VERSION,
    VISION_ALLOWED_CATEGORIES,
)
from api.prompts.vision_prompts import (
    VISION_SYSTEM_PROMPT,
    build_vision_prompt,
    RESOLUTION_VISION_SYSTEM_PROMPT,
    build_resolution_vision_prompt,
)
from api.schemas import (
    VisionAnalysisRequest,
    VisionAnalysis,
    VisionQuality,
    VisionAttribute,
    ResolutionVisionRequest,
    ResolutionVisionAnalysis,
)
from api.utils.json_parser import parse_llm_json


MAX_IMAGE_SIZE_BYTES = 5 * 1024 * 1024  # 5 MB limit matching backend upload policy

# Standard image binary signatures
MAGIC_SIGNATURES = {
    "jpeg": b"\xff\xd8\xff",
    "png": b"\x89PNG\r\n\x1a\n",
    "webp_riff": b"RIFF",
    "webp_tag": b"WEBP",
}


def validate_and_decode_base64_image(b64_str: str) -> Tuple[bytes, str]:
    """
    Validates that a base64 string decodes to valid, non-empty image bytes
    within the 5MB size limit and matching JPEG, PNG, or WebP magic numbers.
    Returns: (raw_bytes, detected_format)
    Raises ValueError on validation failure.
    """
    if not b64_str or not isinstance(b64_str, str):
        raise ValueError("Image data must be a non-empty Base64 string")

    # Clean whitespace or potential data URI prefix (e.g. data:image/jpeg;base64,...)
    clean_b64 = b64_str.strip()
    if "," in clean_b64 and clean_b64.startswith("data:"):
        clean_b64 = clean_b64.split(",", 1)[1].strip()

    try:
        raw_bytes = base64.b64decode(clean_b64, validate=True)
    except Exception as exc:
        raise ValueError(f"Invalid Base64 image encoding: {str(exc)}")

    if len(raw_bytes) == 0:
        raise ValueError("Image data is empty (0 bytes)")

    if len(raw_bytes) > MAX_IMAGE_SIZE_BYTES:
        raise ValueError(
            f"Image size ({len(raw_bytes)} bytes) exceeds maximum allowed size of {MAX_IMAGE_SIZE_BYTES} bytes (5MB)"
        )

    # Magic byte verification
    if len(raw_bytes) < 12:
        raise ValueError("Image file too small to contain valid headers")

    detected_format = None
    if raw_bytes.startswith(MAGIC_SIGNATURES["jpeg"]):
        detected_format = "jpeg"
    elif raw_bytes.startswith(MAGIC_SIGNATURES["png"]):
        detected_format = "png"
    elif raw_bytes.startswith(MAGIC_SIGNATURES["webp_riff"]) and raw_bytes[8:12] == MAGIC_SIGNATURES["webp_tag"]:
        detected_format = "webp"

    if not detected_format:
        raise ValueError("Unsupported image format. Allowed formats: JPEG, PNG, WebP")

    return raw_bytes, detected_format


class ProductionVisionAnalyzer:
    """Production service orchestrating VLM inference for civic image perception."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        model_name: Optional[str] = None,
        timeout: int = VISION_TIMEOUT_SECONDS,
        custom_client: Optional[Any] = None,
    ):
        self.base_url = base_url
        self.timeout = timeout
        self._custom_model = model_name
        self._client = custom_client

    @property
    def client(self):
        if self._client is not None:
            return self._client
        return get_inference_client(
            client_type="vision",
            timeout=VISION_OLLAMA_CALL_TIMEOUT,
            model_name=self._custom_model,
            base_url=self.base_url,
        )

    @client.setter
    def client(self, value):
        self._client = value

    @property
    def model_name(self):
        if self._custom_model:
            return self._custom_model
        return getattr(self.client, "model", VISION_MODEL)

    @model_name.setter
    def model_name(self, value):
        self._custom_model = value

    def analyze(self, request: VisionAnalysisRequest) -> VisionAnalysis:
        """
        Processes citizen report images with VLM perception.
        Validates images, executes multimodal generation, validates schema output,
        and enforces taxonomy neutrality.
        """
        if not request.images or len(request.images) == 0:
            raise ValueError("Vision analysis requires at least 1 image")

        if len(request.images) > 3:
            raise ValueError(f"Too many images ({len(request.images)}). Maximum allowed is 3")

        # Validate and sanitize all incoming image payloads
        clean_b64_images: List[str] = []
        for idx, img_payload in enumerate(request.images):
            # Clean data URI prefix if present and validate bytes
            raw_bytes, _ = validate_and_decode_base64_image(img_payload.data)
            # Re-encode clean ascii base64 for internal Ollama request
            clean_b64 = base64.b64encode(raw_bytes).decode("ascii")
            clean_b64_images.append(clean_b64)

        # Formulate prompt
        user_prompt = build_vision_prompt(
            title=request.title,
            description=request.description,
            category=request.category,
        )

        # Standardized options: num_predict=768 prevents token truncation
        options = {
            "temperature": VISION_TEMPERATURE,
            "top_p": VISION_TOP_P,
            "seed": VISION_SEED,
            "num_predict": VISION_NUM_PREDICT,
        }

        # Execute multimodal inference
        gen_result = self.client.generate(
            model=self.model_name,
            prompt=user_prompt,
            system_prompt=VISION_SYSTEM_PROMPT,
            format_type="json",
            options=options,
            images=clean_b64_images,
        )

        if not gen_result.success:
            err_msg = gen_result.error_message or "Unknown inference error"
            timeout_val = getattr(self.client, "total_deadline", getattr(self.client, "timeout", self.timeout))
            if "timed out" in err_msg.lower() or "deadline exceeded" in err_msg.lower():
                raise TimeoutError(f"Vision model inference timed out after {int(timeout_val)}s")
            raise RuntimeError(f"Vision model inference failed: {err_msg}")

        # Parse JSON output
        is_valid, parsed_data, parse_error = parse_llm_json(gen_result.raw_text)
        if not is_valid or not parsed_data or not isinstance(parsed_data, dict):
            raise ValueError(f"Invalid AI output JSON: {parse_error}. Raw: {gen_result.raw_text[:200]}")

        # Validate required fields
        summary = parsed_data.get("summary")
        if not summary or not isinstance(summary, str) or not summary.strip():
            raise ValueError("Vision model output missing required non-empty 'summary'")

        relevance = parsed_data.get("relevance")
        if not relevance or str(relevance).upper() not in {"RELEVANT", "IRRELEVANT", "AMBIGUOUS"}:
            raise ValueError(f"Vision model output invalid or missing 'relevance': '{relevance}'")
        relevance_val = str(relevance).upper().strip()

        # Validate suggested category
        raw_cat = parsed_data.get("suggested_category")
        suggested_category = str(raw_cat).lower().strip() if raw_cat else "other"
        if suggested_category not in VISION_ALLOWED_CATEGORIES:
            suggested_category = "other"

        # Validate category match
        category_matches_report = bool(
            parsed_data.get("category_matches_report", suggested_category == request.category.lower().strip())
        )

        # Contradiction detection
        contradiction_detected = bool(parsed_data.get("contradiction_detected", False))
        contradiction_reason = parsed_data.get("contradiction_reason")
        if contradiction_reason is not None and not isinstance(contradiction_reason, str):
            contradiction_reason = str(contradiction_reason)

        # Parse attributes list
        raw_attributes = parsed_data.get("attributes", [])
        attributes_list: List[VisionAttribute] = []
        if isinstance(raw_attributes, list):
            for attr in raw_attributes:
                if isinstance(attr, dict) and "name" in attr:
                    try:
                        conf = float(attr.get("confidence", 1.0))
                        conf = max(0.0, min(1.0, conf))
                    except (ValueError, TypeError):
                        conf = 1.0
                    attributes_list.append(
                        VisionAttribute(
                            name=str(attr["name"]),
                            value=attr.get("value", True),
                            confidence=round(conf, 4),
                        )
                    )
        elif isinstance(raw_attributes, dict):
            for k, v in raw_attributes.items():
                attributes_list.append(
                    VisionAttribute(name=str(k), value=v, confidence=1.0)
                )

        # Parse image quality
        raw_quality = parsed_data.get("quality")
        if not isinstance(raw_quality, dict):
            raise ValueError("Vision model output missing or invalid 'quality' object")

        usability_raw = raw_quality.get("usability", "USABLE")
        if str(usability_raw).upper() not in {"USABLE", "DEGRADED", "UNUSABLE"}:
            usability_raw = "USABLE"

        quality = VisionQuality(
            usability=str(usability_raw).upper(),
            is_blurry=bool(raw_quality.get("is_blurry", False)),
            is_low_light=bool(raw_quality.get("is_low_light", False)),
            is_obstructed=bool(raw_quality.get("is_obstructed", False)),
            quality_notes=raw_quality.get("quality_notes"),
        )

        # Parse confidence
        raw_conf = parsed_data.get("confidence")
        try:
            confidence = float(raw_conf) if raw_conf is not None else 0.90
            confidence = max(0.0, min(1.0, confidence))
        except (ValueError, TypeError):
            confidence = 0.80

        uncertainty_notes = parsed_data.get("uncertainty_notes")
        if uncertainty_notes is not None and not isinstance(uncertainty_notes, str):
            uncertainty_notes = str(uncertainty_notes)

        detected_issue = parsed_data.get("detected_issue")
        if detected_issue is not None and not isinstance(detected_issue, str):
            detected_issue = str(detected_issue)

        now_iso = datetime.now(timezone.utc).isoformat()

        return VisionAnalysis(
            status="completed",
            summary=summary.strip(),
            relevance=relevance_val,
            detected_issue=detected_issue.strip() if detected_issue else None,
            suggested_category=suggested_category,
            category_matches_report=category_matches_report,
            contradiction_detected=contradiction_detected,
            contradiction_reason=contradiction_reason.strip() if contradiction_reason else None,
            attributes=attributes_list,
            quality=quality,
            confidence=round(confidence, 4),
            uncertainty_notes=uncertainty_notes.strip() if uncertainty_notes else None,
            model=gen_result.model or self.model_name,
            prompt_version=VISION_PROMPT_VERSION,
            analyzed_at=now_iso,
        )

    def analyze_resolution(self, request: ResolutionVisionRequest) -> ResolutionVisionAnalysis:
        """
        Processes resolution evidence (Before and/or After photos) with VLM comparative perception.
        Returns structured advisory assessment for supervisor verification.
        """
        all_images = (request.before_images or []) + (request.after_images or [])
        if not all_images or len(all_images) == 0:
            raise ValueError("Resolution vision analysis requires at least 1 image (Before or After)")

        if len(all_images) > 6:
            raise ValueError(f"Too many total evidence images ({len(all_images)}). Maximum allowed is 6")

        # Validate and sanitize all incoming image payloads
        clean_b64_images: List[str] = []
        for img_payload in all_images:
            raw_bytes, _ = validate_and_decode_base64_image(img_payload.data)
            clean_b64 = base64.b64encode(raw_bytes).decode("ascii")
            clean_b64_images.append(clean_b64)

        has_before = bool(request.before_images and len(request.before_images) > 0)
        has_after = bool(request.after_images and len(request.after_images) > 0)

        # Formulate comparative prompt
        user_prompt = build_resolution_vision_prompt(
            category=request.category,
            title=request.title,
            description=request.description,
            work_summary=request.work_summary,
            has_before=has_before,
            has_after=has_after,
        )

        options = {
            "temperature": VISION_TEMPERATURE,
            "top_p": VISION_TOP_P,
            "seed": VISION_SEED,
            "num_predict": VISION_NUM_PREDICT,
        }

        # Execute multimodal inference
        gen_result = self.client.generate(
            model=self.model_name,
            prompt=user_prompt,
            system_prompt=RESOLUTION_VISION_SYSTEM_PROMPT,
            format_type="json",
            options=options,
            images=clean_b64_images,
        )

        if not gen_result.success:
            err_msg = gen_result.error_message or "Unknown inference error"
            timeout_val = getattr(self.client, "total_deadline", getattr(self.client, "timeout", self.timeout))
            if "timed out" in err_msg.lower() or "deadline exceeded" in err_msg.lower():
                raise TimeoutError(f"Resolution vision inference timed out after {int(timeout_val)}s")
            raise RuntimeError(f"Resolution vision inference failed: {err_msg}")

        # Parse JSON output
        is_valid, parsed_data, parse_error = parse_llm_json(gen_result.raw_text)
        if not is_valid or not parsed_data or not isinstance(parsed_data, dict):
            raise ValueError(f"Invalid AI output JSON: {parse_error}. Raw: {gen_result.raw_text[:200]}")

        summary = parsed_data.get("summary")
        if not summary or not isinstance(summary, str) or not summary.strip():
            raise ValueError("Resolution vision output missing required non-empty 'summary'")

        relevance = parsed_data.get("relevance")
        if not relevance or str(relevance).upper() not in {"RELEVANT", "IRRELEVANT", "AMBIGUOUS"}:
            relevance_val = "RELEVANT"
        else:
            relevance_val = str(relevance).upper().strip()

        detected_issue = parsed_data.get("detected_issue")
        if detected_issue is not None and not isinstance(detected_issue, str):
            detected_issue = str(detected_issue)

        detected_fix = parsed_data.get("detected_fix")
        if detected_fix is not None and not isinstance(detected_fix, str):
            detected_fix = str(detected_fix)

        raw_plausible = parsed_data.get("is_plausible_fix")
        if raw_plausible is not None:
            is_plausible_fix = bool(raw_plausible)
        else:
            is_plausible_fix = None

        contradiction_detected = bool(parsed_data.get("contradiction_detected", False))
        contradiction_reason = parsed_data.get("contradiction_reason")
        if contradiction_reason is not None and not isinstance(contradiction_reason, str):
            contradiction_reason = str(contradiction_reason)

        raw_quality = parsed_data.get("quality")
        if not isinstance(raw_quality, dict):
            raw_quality = {}

        usability_raw = raw_quality.get("usability", "USABLE")
        if str(usability_raw).upper() not in {"USABLE", "DEGRADED", "UNUSABLE"}:
            usability_raw = "USABLE"

        quality = VisionQuality(
            usability=str(usability_raw).upper(),
            is_blurry=bool(raw_quality.get("is_blurry", False)),
            is_low_light=bool(raw_quality.get("is_low_light", False)),
            is_obstructed=bool(raw_quality.get("is_obstructed", False)),
            quality_notes=raw_quality.get("quality_notes"),
        )

        raw_conf = parsed_data.get("confidence")
        try:
            confidence = float(raw_conf) if raw_conf is not None else 0.85
            confidence = max(0.0, min(1.0, confidence))
        except (ValueError, TypeError):
            confidence = 0.75

        uncertainty_notes = parsed_data.get("uncertainty_notes")
        if uncertainty_notes is not None and not isinstance(uncertainty_notes, str):
            uncertainty_notes = str(uncertainty_notes)

        now_iso = datetime.now(timezone.utc).isoformat()

        return ResolutionVisionAnalysis(
            status="completed",
            summary=summary.strip(),
            detected_issue=detected_issue.strip() if detected_issue else None,
            detected_fix=detected_fix.strip() if detected_fix else None,
            is_plausible_fix=is_plausible_fix,
            confidence=round(confidence, 4),
            quality=quality,
            relevance=relevance_val,
            contradiction_detected=contradiction_detected,
            contradiction_reason=contradiction_reason.strip() if contradiction_reason else None,
            uncertainty_notes=uncertainty_notes.strip() if uncertainty_notes else None,
            model=gen_result.model or self.model_name,
            prompt_version="m4c5-resolution-v1",
            analyzed_at=now_iso,
        )
