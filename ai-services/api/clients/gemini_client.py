"""
CivicSense Production Google Gemini Client

Provides a lightweight, direct HTTPS client for Google Gemini LLM and VLM inference
using the official Google Gemini REST API (v1beta).
Supports text generation, JSON-constrained outputs, and multimodal (vision) inference
with Base64-encoded image payloads.
Independent from heavy external SDKs; operates via requests over HTTPS.
"""

import time
import base64
import requests
from typing import Dict, Any, Optional, List
from api.clients.ollama_client import GenerationResult
from api.config import (
    GEMINI_API_KEY,
    GEMINI_MODEL,
    GEMINI_TIMEOUT_SECONDS,
    GEMINI_BASE_URL,
)


def detect_image_mime_type(b64_str: str) -> str:
    """
    Detects image MIME type from Base64 image data without loading image libraries.
    Supported CivicSense formats: image/jpeg, image/png, image/webp.
    """
    if not b64_str or not isinstance(b64_str, str):
        return "image/jpeg"
    try:
        clean = b64_str.strip()
        if "," in clean and clean.startswith("data:"):
            clean = clean.split(",", 1)[1].strip()
        header = base64.b64decode(clean[:32], validate=False)
        if header.startswith(b"\xff\xd8\xff"):
            return "image/jpeg"
        if header.startswith(b"\x89PNG\r\n\x1a\n"):
            return "image/png"
        if header.startswith(b"RIFF") and len(header) >= 12 and header[8:12] == b"WEBP":
            return "image/webp"
    except Exception:
        pass
    return "image/jpeg"


class ProductionGeminiClient:
    """Production client for Google Gemini REST API over HTTPS."""

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        timeout: Optional[int] = None,
        base_url: Optional[str] = None,
    ):
        self.api_key = (api_key if api_key is not None else GEMINI_API_KEY).strip()
        self.model = (model if model is not None else GEMINI_MODEL).strip()
        self.timeout = timeout if timeout is not None else GEMINI_TIMEOUT_SECONDS
        self.base_url = (base_url if base_url is not None else GEMINI_BASE_URL).rstrip("/")

    def check_health(self) -> bool:
        """
        Verifies that the Gemini API is reachable and the API key is valid.
        Queries model metadata endpoint (GET /models/{model}) which performs NO inference
        and consumes zero token quota.
        """
        if not self.api_key:
            return False

        endpoint = f"{self.base_url}/models/{self.model}"
        headers = {
            "x-goog-api-key": self.api_key,
        }
        try:
            res = requests.get(endpoint, headers=headers, timeout=5)
            return res.status_code == 200
        except Exception:
            return False

    def generate(
        self,
        model: Optional[str] = None,
        prompt: str = "",
        system_prompt: Optional[str] = None,
        format_type: str = "json",
        options: Optional[Dict[str, Any]] = None,
        images: Optional[List[str]] = None,
    ) -> GenerationResult:
        """
        Submits a non-streaming generation request to Google Gemini REST API.
        Captures wall-clock latency, token usage, and handles network or quota failures.
        Supports optional multimodal images list (base64-encoded strings).
        """
        effective_model = model or self.model

        if not self.api_key:
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=0.0,
                error_message="GEMINI_API_KEY is not configured on server",
            )

        # Build parts list
        parts: List[Dict[str, Any]] = []

        # Add multimodal image parts if provided
        if images:
            for img_b64 in images:
                if not img_b64 or not isinstance(img_b64, str):
                    continue
                clean_b64 = img_b64.strip()
                if "," in clean_b64 and clean_b64.startswith("data:"):
                    clean_b64 = clean_b64.split(",", 1)[1].strip()
                mime_type = detect_image_mime_type(clean_b64)
                parts.append({
                    "inlineData": {
                        "mimeType": mime_type,
                        "data": clean_b64,
                    }
                })

        # Add text prompt part
        if prompt:
            parts.append({"text": prompt})

        contents = [{"role": "user", "parts": parts}]

        payload: Dict[str, Any] = {
            "contents": contents,
        }

        # System instructions
        if system_prompt:
            payload["systemInstruction"] = {
                "parts": [{"text": system_prompt}]
            }

        # Generation config (JSON mode, temperature, topP, maxTokens)
        generation_config: Dict[str, Any] = {}
        if format_type == "json":
            generation_config["responseMimeType"] = "application/json"

        if options:
            if "temperature" in options:
                generation_config["temperature"] = float(options["temperature"])
            if "top_p" in options or "topP" in options:
                generation_config["topP"] = float(options.get("top_p", options.get("topP")))
            if "num_predict" in options or "max_tokens" in options:
                generation_config["maxOutputTokens"] = int(options.get("num_predict", options.get("max_tokens")))

        if generation_config:
            payload["generationConfig"] = generation_config

        endpoint = f"{self.base_url}/models/{effective_model}:generateContent"
        headers = {
            "Content-Type": "application/json",
            "x-goog-api-key": self.api_key,
        }

        start_time = time.perf_counter()
        try:
            response = requests.post(
                endpoint,
                json=payload,
                headers=headers,
                timeout=self.timeout,
            )
            duration_ms = (time.perf_counter() - start_time) * 1000

            if response.status_code == 200:
                data = response.json()
                candidates = data.get("candidates", [])
                if not candidates:
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(duration_ms, 2),
                        error_message="Gemini returned no candidates (possible safety filter block)",
                    )

                candidate = candidates[0]
                content = candidate.get("content", {})
                content_parts = content.get("parts", [])
                if not content_parts:
                    finish_reason = candidate.get("finishReason", "UNKNOWN")
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(duration_ms, 2),
                        error_message=f"Gemini response has no text parts (finishReason: {finish_reason})",
                    )

                raw_text = content_parts[0].get("text", "")
                usage = data.get("usageMetadata", {})
                prompt_tokens = usage.get("promptTokenCount", 0)
                completion_tokens = usage.get("candidatesTokenCount", 0)

                return GenerationResult(
                    success=True,
                    model=effective_model,
                    raw_text=raw_text,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    total_duration_ms=round(duration_ms, 2),
                    latency_ms=round(duration_ms, 2),
                )

            elif response.status_code == 429:
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message="Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted.",
                )

            elif response.status_code in (401, 403):
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API authentication failed (HTTP {response.status_code}). Verify GEMINI_API_KEY.",
                )

            elif response.status_code == 400:
                err_data = response.json().get("error", {}) if response.headers.get("content-type", "").startswith("application/json") else {}
                err_msg = err_data.get("message", response.text[:200])
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API bad request (HTTP 400): {err_msg}",
                )

            else:
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API error (HTTP {response.status_code})",
                )

        except requests.exceptions.Timeout:
            duration_ms = (time.perf_counter() - start_time) * 1000
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Gemini inference timed out after {self.timeout}s",
            )
        except requests.exceptions.ConnectionError:
            duration_ms = (time.perf_counter() - start_time) * 1000
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=round(duration_ms, 2),
                error_message="Could not connect to Gemini API endpoint",
            )
        except Exception as e:
            duration_ms = (time.perf_counter() - start_time) * 1000
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Unexpected Gemini client error: {type(e).__name__}",
            )
