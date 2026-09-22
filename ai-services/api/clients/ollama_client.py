"""
CivicSense Production Ollama Client

Provides a robust HTTP client for Ollama LLM and VLM inference.
Supports text and multimodal (vision) non-streaming generation with
structured JSON, options, latency tracking, and error isolation.
Independent from evaluation-layer abstractions.
"""

import time
import requests
from typing import Dict, Any, Optional, List
from pydantic import BaseModel, Field


class GenerationResult(BaseModel):
    """Encapsulates the raw and parsed result of an Ollama generation call."""
    success: bool
    model: str
    raw_text: str = ""
    prompt_tokens: int = 0
    completion_tokens: int = 0
    total_duration_ms: float = 0.0
    latency_ms: float = 0.0
    error_message: Optional[str] = None


class ProductionOllamaClient:
    """Production client for local or remote Ollama HTTP daemon."""

    def __init__(self, base_url: str = "http://localhost:11434", timeout: int = 45):
        self.base_url = base_url.rstrip("/")
        self.timeout = timeout

    def check_health(self) -> bool:
        """Verifies that the Ollama daemon is reachable."""
        try:
            res = requests.get(f"{self.base_url}/api/version", timeout=5)
            return res.status_code == 200
        except Exception:
            return False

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
        }
        if system_prompt:
            payload["system"] = system_prompt
        if options:
            payload["options"] = options
        if images:
            payload["images"] = images

        start_time = time.perf_counter()
        try:
            response = requests.post(
                endpoint,
                json=payload,
                timeout=self.timeout
            )
            duration_ms = (time.perf_counter() - start_time) * 1000

            if response.status_code != 200:
                return GenerationResult(
                    success=False,
                    model=model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"HTTP {response.status_code}: {response.text}",
                )

            data = response.json()
            raw_response = data.get("response", "")

            # Ollama reports nanoseconds for durations
            total_duration_ms = data.get("total_duration", 0) / 1e6

            return GenerationResult(
                success=True,
                model=model,
                raw_text=raw_response,
                prompt_tokens=data.get("prompt_eval_count", 0),
                completion_tokens=data.get("eval_count", 0),
                total_duration_ms=round(total_duration_ms, 2),
                latency_ms=round(duration_ms, 2),
            )

        except requests.exceptions.Timeout:
            duration_ms = (time.perf_counter() - start_time) * 1000
            return GenerationResult(
                success=False,
                model=model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Inference request timed out after {self.timeout}s",
            )
        except requests.exceptions.ConnectionError:
            duration_ms = (time.perf_counter() - start_time) * 1000
            return GenerationResult(
                success=False,
                model=model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Could not connect to Ollama daemon at {self.base_url}",
            )
        except Exception as e:
            duration_ms = (time.perf_counter() - start_time) * 1000
            return GenerationResult(
                success=False,
                model=model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Unexpected client exception: {str(e)}",
            )
