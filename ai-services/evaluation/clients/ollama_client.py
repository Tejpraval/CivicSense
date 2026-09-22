"""
Ollama HTTP API Client for CivicSense Evaluation

Provides robust, non-streaming communication with the local Ollama daemon,
including health checks, model verification, timeout management, latency tracking,
and graceful exception handling.
"""

import time
from typing import Dict, List, Optional, Tuple, Any
from dataclasses import dataclass, field
import requests

from evaluation.config import OLLAMA_BASE_URL, REQUEST_TIMEOUT_SECONDS, GENERATION_OPTIONS


@dataclass
class GenerationResult:
    """Encapsulates the raw output and metadata from a model inference request."""
    success: bool
    model: str
    raw_text: str = ""
    latency_ms: float = 0.0
    status_code: Optional[int] = None
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_duration_ns: int = 0
    error_message: Optional[str] = None
    raw_payload: Dict[str, Any] = field(default_factory=dict)


class OllamaClient:
    """Client for communicating with the local Ollama REST API."""

    def __init__(self, base_url: str = OLLAMA_BASE_URL, timeout: int = REQUEST_TIMEOUT_SECONDS):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def check_health(self) -> Tuple[bool, str]:
        """Verifies that the Ollama service is reachable."""
        endpoint = f"{self.base_url}/api/version"
        try:
            resp = requests.get(endpoint, timeout=self.timeout)
            if resp.status_code == 200:
                version = resp.json().get("version", "unknown")
                return True, f"Ollama is running (v{version})"
            return False, f"Ollama responded with status {resp.status_code}"
        except requests.exceptions.ConnectionError:
            return False, f"Could not connect to Ollama at {self.base_url}. Is Ollama running?"
        except Exception as e:
            return False, f"Ollama health check error: {str(e)}"

    def list_models(self) -> List[str]:
        """Returns the list of locally pulled Ollama models."""
        endpoint = f"{self.base_url}/api/tags"
        try:
            resp = requests.get(endpoint, timeout=self.timeout)
            if resp.status_code == 200:
                data = resp.json()
                models = [m.get("name", "") for m in data.get("models", [])]
                return models
            return []
        except Exception:
            return []

    def verify_models(self, target_models: List[str]) -> Tuple[List[str], List[str]]:
        """
        Verifies target models against locally installed models.
        Returns: (installed_models, missing_models)
        """
        installed = self.list_models()
        # Also support matching base names or tags
        available = []
        missing = []
        for tm in target_models:
            if tm in installed:
                available.append(tm)
            else:
                # Check for prefix or alias (e.g. llama3 vs llama3:latest)
                matching = [m for m in installed if m == tm or m == f"{tm}:latest" or tm == f"{m}:latest"]
                if matching:
                    available.append(matching[0])
                else:
                    missing.append(tm)
        return available, missing

    def generate(
        self,
        model: str,
        prompt: str,
        system_prompt: Optional[str] = None,
        format_type: str = "json",
        options: Optional[Dict[str, Any]] = None,
        images: Optional[List[str]] = None,
    ) -> GenerationResult:
        """
        Submits a non-streaming generation request to Ollama /api/generate.
        Captures wall-clock latency, token usage, and handles network or parse failures.
        Supports optional multimodal images list (base64-encoded strings).
        """
        endpoint = f"{self.base_url}/api/generate"
        payload = {
            "model": model,
            "prompt": prompt,
            "stream": False,
            "format": format_type,
            "options": options or GENERATION_OPTIONS,
        }
        if system_prompt:
            payload["system"] = system_prompt
        if images:
            payload["images"] = images

        start_time = time.perf_counter()
        try:
            response = requests.post(endpoint, json=payload, timeout=self.timeout)
            duration_ms = (time.perf_counter() - start_time) * 1000.0

            if response.status_code == 200:
                body = response.json()
                raw_text = body.get("response", "")
                return GenerationResult(
                    success=True,
                    model=model,
                    raw_text=raw_text,
                    latency_ms=round(duration_ms, 2),
                    status_code=response.status_code,
                    prompt_tokens=body.get("prompt_eval_count", 0),
                    completion_tokens=body.get("eval_count", 0),
                    total_duration_ns=body.get("total_duration", 0),
                    raw_payload=body,
                )
            else:
                return GenerationResult(
                    success=False,
                    model=model,
                    latency_ms=round(duration_ms, 2),
                    status_code=response.status_code,
                    error_message=f"HTTP {response.status_code}: {response.text}",
                )

        except requests.exceptions.Timeout:
            duration_ms = (time.perf_counter() - start_time) * 1000.0
            return GenerationResult(
                success=False,
                model=model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Request timed out after {self.timeout} seconds",
            )
        except requests.exceptions.ConnectionError:
            duration_ms = (time.perf_counter() - start_time) * 1000.0
            return GenerationResult(
                success=False,
                model=model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Connection refused at {self.base_url}",
            )
        except Exception as e:
            duration_ms = (time.perf_counter() - start_time) * 1000.0
            return GenerationResult(
                success=False,
                model=model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Unexpected client exception: {str(e)}",
            )

    def generate_vision(
        self,
        model: str,
        prompt: str,
        images: List[str],
        system_prompt: Optional[str] = None,
        format_type: str = "json",
        options: Optional[Dict[str, Any]] = None,
    ) -> GenerationResult:
        """
        Multimodal vision generation helper.
        Submits prompt alongside one or more base64-encoded images to Ollama.
        """
        return self.generate(
            model=model,
            prompt=prompt,
            system_prompt=system_prompt,
            format_type=format_type,
            options=options,
            images=images,
        )
