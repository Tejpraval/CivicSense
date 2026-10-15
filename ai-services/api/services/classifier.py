"""
CivicSense Production AI Classification Service

Orchestrates model inference using OllamaClient and Vignesh's evaluated prompt templates.
Enforces strict category validation, JSON parsing, and confidence scoring.
"""

from typing import Optional, Any
from api.clients.ollama_client import ProductionOllamaClient as OllamaClient
from api.clients.factory import get_inference_client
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
    """Production classification service using configurable LLM inference (Gemini or Ollama)."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        model_name: Optional[str] = None,
        timeout: int = 30,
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
            client_type="text",
            timeout=self.timeout,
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
        return getattr(self.client, "model", OLLAMA_MODEL)

    @model_name.setter
    def model_name(self, value):
        self._custom_model = value

    def classify_report(self, request: ClassificationRequest) -> ClassificationAnalysis:
        """
        Submits report text to inference provider, parses structured JSON output, and validates results.
        Raises ValueError if model output is malformed, category is unallowed, or confidence is invalid.
        """
        # Combine title and description for comprehensive classification input
        complaint_text = f"{request.title}. {request.description}".strip()
        user_prompt = build_evaluation_prompt(complaint_text)

        # Call non-streaming generation
        gen_result = self.client.generate(
            model=self.model_name,
            prompt=user_prompt,
            system_prompt=SYSTEM_PROMPT,
            format_type="json"
        )

        if not gen_result.success:
            raise RuntimeError(f"AI inference failed: {gen_result.error_message or 'Unknown error'}")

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
            model=gen_result.model or self.model_name,
            promptVersion=PROMPT_VERSION
        )
