"""
CivicSense Production AI Classification Service

Orchestrates model inference using OllamaClient and Vignesh's evaluated prompt templates.
Enforces strict category validation, JSON parsing, and confidence scoring.
"""

from typing import Dict, Any, Optional
from evaluation.clients.ollama_client import OllamaClient
from evaluation.prompts.classification_prompts import SYSTEM_PROMPT, build_evaluation_prompt
from api.config import OLLAMA_BASE_URL, OLLAMA_MODEL, PROMPT_VERSION
from api.schemas import ClassificationRequest, ClassificationAnalysis
from api.utils.json_parser import parse_llm_json

# Strict 6 Canonical CivicSense Production Categories
CANONICAL_CATEGORIES = [
    "roads",
    "garbage",
    "water",
    "streetlights",
    "drainage",
    "footpaths",
]


class ProductionClassifier:
    """Production classification service using Ollama inference."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        model_name: str = OLLAMA_MODEL,
        timeout: int = 30
    ):
        self.client = OllamaClient(base_url=base_url, timeout=timeout)
        self.model_name = model_name

    def classify_report(self, request: ClassificationRequest) -> ClassificationAnalysis:
        """
        Submits report text to Ollama, parses structured JSON output, and validates results.
        Raises ValueError if model output is malformed, category is unallowed, or confidence is invalid.
        """
        # Combine title and description for comprehensive classification input
        complaint_text = f"{request.title}. {request.description}".strip()
        user_prompt = build_evaluation_prompt(complaint_text)

        # Call Ollama non-streaming generation
        gen_result = self.client.generate(
            model=self.model_name,
            prompt=user_prompt,
            system_prompt=SYSTEM_PROMPT,
            format_type="json"
        )

        if not gen_result.success:
            raise RuntimeError(f"Ollama inference failed: {gen_result.error_message or 'Unknown error'}")

        # Parse JSON
        is_valid, parsed_data, parse_error = parse_llm_json(gen_result.raw_text)
        if not is_valid or not parsed_data:
            raise ValueError(f"Invalid AI output JSON: {parse_error}. Raw response: {gen_result.raw_text[:200]}")

        # Extract and validate category
        raw_category = parsed_data.get("category")
        if not raw_category or not isinstance(raw_category, str):
            raise ValueError("AI response is missing required field 'category'")

        category = raw_category.lower().strip()
        if category not in CANONICAL_CATEGORIES:
            raise ValueError(
                f"AI returned unallowed category '{raw_category}'. Allowed canonical categories: {CANONICAL_CATEGORIES}"
            )

        # Extract and validate reasoning / normalizedDescription
        reasoning = parsed_data.get("reasoning") or parsed_data.get("normalizedDescription") or request.title
        if not isinstance(reasoning, str) or not reasoning.strip():
            reasoning = f"{request.title} ({category})"

        # Extract and validate confidence score
        raw_confidence = parsed_data.get("confidence")
        if raw_confidence is not None:
            try:
                confidence = float(raw_confidence)
            except (ValueError, TypeError):
                raise ValueError(f"AI response returned non-numeric confidence: {raw_confidence}")
        else:
            # Default model metadata confidence if model produces valid schema output without explicit confidence key
            confidence = 0.95 if gen_result.success else 0.50

        if not (0.0 <= confidence <= 1.0):
            raise ValueError(f"Confidence score {confidence} is out of range [0.0, 1.0]")

        return ClassificationAnalysis(
            category=category,
            confidence=round(confidence, 4),
            normalizedDescription=reasoning.strip(),
            attributes={},
            model=self.model_name,
            promptVersion=PROMPT_VERSION
        )
