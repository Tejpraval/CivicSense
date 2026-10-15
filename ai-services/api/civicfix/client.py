"""
CivicFix LLM Client Abstraction

Provides a provider-agnostic LLM interface for the CivicFix workflow intelligence pipeline.
Reuses CivicSense's OllamaClient and environment configuration (OLLAMA_BASE_URL, OLLAMA_MODEL).
"""

from typing import Optional, Protocol, Any
from api.clients.ollama_client import ProductionOllamaClient as OllamaClient
from api.clients.factory import get_inference_client
from api.config import OLLAMA_BASE_URL, OLLAMA_MODEL, CIVICFIX_OLLAMA_CALL_TIMEOUT


class LLMClientProtocol(Protocol):
    def generate_response(self, system_prompt: str, user_prompt: str, temperature: float = 0.0) -> str:
        """Generates a text/JSON response given system and user prompts."""
        ...


class CivicFixLLMClient:
    """Production LLM client utilizing configurable inference client (Gemini or Ollama)."""

    def __init__(
        self,
        base_url: str = OLLAMA_BASE_URL,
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
