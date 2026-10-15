"""
CivicSense Inference Provider Factory

Resolves and instantiates the configured LLM / VLM inference client
(Google Gemini or Ollama) based on environment configuration.
Ensures provider selection is explicit, verifiable, and defaults cleanly.
"""

import os
from typing import Optional, Union, Any
from api.config import (
    AI_PROVIDER,
    GEMINI_API_KEY,
    GEMINI_MODEL,
    GEMINI_VISION_MODEL,
    GEMINI_TIMEOUT_SECONDS,
    GEMINI_BASE_URL,
    OLLAMA_BASE_URL,
    OLLAMA_MODEL,
    VISION_MODEL,
    VISION_OLLAMA_CALL_TIMEOUT,
    CIVICFIX_OLLAMA_CALL_TIMEOUT,
)
from api.clients.ollama_client import ProductionOllamaClient
from api.clients.gemini_client import ProductionGeminiClient


def resolve_active_provider() -> str:
    """
    Resolves the active AI inference provider ('gemini' or 'ollama').
    - 'gemini': Explicitly selected via AI_PROVIDER='gemini'. Requires GEMINI_API_KEY.
    - 'ollama': Explicitly selected via AI_PROVIDER='ollama'.
    - 'auto': Automatically selects 'gemini' if GEMINI_API_KEY is configured, else 'ollama'.
    """
    provider = os.getenv("AI_PROVIDER", AI_PROVIDER).lower().strip()
    if provider in ("gemini", "google"):
        return "gemini"
    if provider == "ollama":
        return "ollama"
    # auto fallback logic
    api_key = os.getenv("GEMINI_API_KEY", GEMINI_API_KEY).strip()
    if api_key:
        return "gemini"
    return "ollama"


def get_inference_client(
    client_type: str = "text",
    timeout: Optional[int] = None,
    model_name: Optional[str] = None,
    base_url: Optional[str] = None,
) -> Union[ProductionGeminiClient, ProductionOllamaClient]:
    """
    Factory function returning the configured inference client (Gemini or Ollama).

    Args:
        client_type: 'text', 'vision', or 'civicfix'
        timeout: Optional override for request timeout in seconds
        model_name: Optional override for model name
        base_url: Optional override for API base URL
    """
    provider = resolve_active_provider()

    if provider == "gemini":
        default_model = GEMINI_VISION_MODEL if client_type == "vision" else GEMINI_MODEL
        model = model_name or default_model
        gemini_base_url = os.getenv("GEMINI_BASE_URL", GEMINI_BASE_URL).rstrip("/")
        if base_url and base_url.strip() and base_url.strip().rstrip("/") != OLLAMA_BASE_URL.strip().rstrip("/"):
            gemini_base_url = base_url.strip().rstrip("/")
        return ProductionGeminiClient(
            api_key=os.getenv("GEMINI_API_KEY", GEMINI_API_KEY),
            model=model,
            timeout=timeout or GEMINI_TIMEOUT_SECONDS,
            base_url=gemini_base_url,
        )

    # Provider is Ollama
    default_timeout = (
        VISION_OLLAMA_CALL_TIMEOUT if client_type == "vision"
        else (CIVICFIX_OLLAMA_CALL_TIMEOUT if client_type == "civicfix" else 25)
    )
    return ProductionOllamaClient(
        base_url=base_url or OLLAMA_BASE_URL,
        timeout=timeout or default_timeout,
    )
