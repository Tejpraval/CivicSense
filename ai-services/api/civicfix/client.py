"""
CivicFix LLM Client Abstraction

Provides a provider-agnostic LLM interface for the CivicFix workflow intelligence pipeline.
Reuses CivicSense's OllamaClient and environment configuration (OLLAMA_BASE_URL, OLLAMA_MODEL).
"""

import os
import logging
from typing import Optional, Protocol, Any
from api.clients.ollama_client import ProductionOllamaClient
from api.clients.gemini_client import ProductionGeminiClient
from api.clients.factory import get_inference_client
from api.config import OLLAMA_BASE_URL, OLLAMA_MODEL, CIVICFIX_OLLAMA_CALL_TIMEOUT

# Expose OllamaClient alias for backward compatibility with existing tests
OllamaClient = ProductionOllamaClient

logger = logging.getLogger(__name__)


class LLMClientProtocol(Protocol):
    def generate_response(self, system_prompt: str, user_prompt: str, temperature: float = 0.0) -> str:
        """Generates a text/JSON response given system and user prompts."""
        ...


class CivicFixLLMClient:
    """Production LLM client utilizing configurable inference client (Gemini or Ollama)."""

    def __init__(
        self,
        base_url: Optional[str] = None,
        model_name: Optional[str] = None,
        timeout: int = CIVICFIX_OLLAMA_CALL_TIMEOUT,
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
            client_type="civicfix",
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

    def generate_response(self, system_prompt: str, user_prompt: str, temperature: float = 0.0) -> str:
        """
        Executes non-streaming generation request via primary client (Gemini or Ollama).
        If primary Gemini client fails due to transient outage, circuit breaker, or quota,
        attempts independent local provider (Ollama) if configured and reachable.
        Raises RuntimeError if both providers fail. Never reports success if no analysis occurred.
        """
        options = {"temperature": temperature}
        result = self.client.generate(
            model=self.model_name,
            prompt=user_prompt,
            system_prompt=system_prompt,
            format_type="json",
            options=options
        )

        # If primary client is Gemini and failed, try independent local Ollama provider if configured
        if not result.success and isinstance(self.client, ProductionGeminiClient):
            ollama_url = os.getenv("OLLAMA_BASE_URL", OLLAMA_BASE_URL).strip()
            if ollama_url:
                try:
                    logger.info("Primary Gemini provider unavailable for CivicFix; trying local Ollama: %s", ollama_url)
                    ollama_client = ProductionOllamaClient(
                        base_url=ollama_url,
                        timeout=self.timeout
                    )
                    local_model = os.getenv("OLLAMA_MODEL", OLLAMA_MODEL)
                    fallback_result = ollama_client.generate(
                        model=local_model,
                        prompt=user_prompt,
                        system_prompt=system_prompt,
                        format_type="json",
                        options=options
                    )
                    if fallback_result.success:
                        logger.info("CivicFix completed via independent local provider (%s)", local_model)
                        return fallback_result.raw_text
                except Exception as fb_err:
                    logger.debug("Local Ollama fallback unavailable: %s", fb_err)

        if not result.success:
            raise RuntimeError(
                f"CivicFix LLM inference failed (model: {self.model_name}): {result.error_message or 'Unknown error'}"
            )

        return result.raw_text
