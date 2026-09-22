"""
CivicFix LLM Client Abstraction

Provides a provider-agnostic LLM interface for the CivicFix workflow intelligence pipeline.
Reuses CivicSense's OllamaClient and environment configuration (OLLAMA_BASE_URL, OLLAMA_MODEL).
"""

from typing import Optional, Protocol
from api.clients.ollama_client import ProductionOllamaClient as OllamaClient
from api.config import OLLAMA_BASE_URL, OLLAMA_MODEL, CIVICFIX_OLLAMA_CALL_TIMEOUT


class LLMClientProtocol(Protocol):
    def generate_response(self, system_prompt: str, user_prompt: str, temperature: float = 0.0) -> str:
        """Generates a text/JSON response given system and user prompts."""
        ...


class CivicFixLLMClient:
    """Production LLM client utilizing OllamaClient with configurable parameters."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
        model_name: str = OLLAMA_MODEL,
        timeout: int = CIVICFIX_OLLAMA_CALL_TIMEOUT,
        custom_client: Optional[OllamaClient] = None
    ):
        self.base_url = base_url
        self.model_name = model_name
        self.timeout = timeout
        self.client = custom_client or OllamaClient(base_url=self.base_url, timeout=self.timeout)

    def generate_response(self, system_prompt: str, user_prompt: str, temperature: float = 0.0) -> str:
        """
        Executes non-streaming generation request via OllamaClient.
        Raises RuntimeError if client connection fails or status is non-200.
        """
        options = {"temperature": temperature}
        result = self.client.generate(
            model=self.model_name,
            prompt=user_prompt,
            system_prompt=system_prompt,
            format_type="json",
            options=options
        )

        if not result.success:
            raise RuntimeError(
                f"CivicFix LLM inference failed (model: {self.model_name}): {result.error_message or 'Unknown error'}"
            )

        return result.raw_text
