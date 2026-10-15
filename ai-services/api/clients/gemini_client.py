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
import logging
import re
import requests
from typing import Dict, Any, Optional, List, Tuple
from api.clients.ollama_client import GenerationResult
from api.config import (
    GEMINI_API_KEY,
    GEMINI_MODEL,
    GEMINI_TIMEOUT_SECONDS,
    GEMINI_BASE_URL,
)

logger = logging.getLogger(__name__)


def sanitize_gemini_error_message(raw_msg: str) -> str:
    """
    Sanitizes raw error message from Google Gemini API response:
    - Normalizes whitespace and newlines
    - Redacts potential API keys or authorization tokens
    - Redacts Base64 image payloads if echoed
    - Caps output length to 200 characters
    """
    if not raw_msg or not isinstance(raw_msg, str):
        return "Unknown error"

    clean = re.sub(r"[\r\n\t]+", " ", raw_msg).strip()

    # Redact Google API keys (AIza...)
    clean = re.sub(r"AIza[0-9A-Za-z\-_]{35}", "[REDACTED_API_KEY]", clean)
    # Redact general auth/key patterns
    clean = re.sub(r"(?i)(?:key|token|secret|password|bearer)[=:\s]+[A-Za-z0-9_\-\.]+", "[REDACTED]", clean)
    # Redact large base64 chunks if accidentally echoed
    clean = re.sub(r"[A-Za-z0-9+/=]{40,}", "[REDACTED_PAYLOAD]", clean)

    clean = clean.strip()
    if len(clean) > 200:
        clean = clean[:197] + "..."
    return clean or "Unknown error"


def extract_gemini_error_details(response: requests.Response) -> Tuple[Optional[int], Optional[str], str]:
    """
    Extracts allowlisted error fields from Google Gemini REST error response:
    - error.code (int)
    - error.status (str: safe alphanumeric/underscore)
    - error.message (sanitized string capped at 200 chars)
    """
    err_code: Optional[int] = None
    err_status: Optional[str] = None
    raw_msg = ""

    content_type = response.headers.get("content-type", "")
    if "application/json" in content_type:
        try:
            data = response.json()
            if isinstance(data, dict):
                error_obj = data.get("error")
                if isinstance(error_obj, dict):
                    raw_code = error_obj.get("code")
                    if isinstance(raw_code, int):
                        err_code = raw_code
                    raw_status = error_obj.get("status")
                    if isinstance(raw_status, str):
                        err_status = re.sub(r"[^A-Za-z0-9_]", "", raw_status)[:50]
                    raw_msg = str(error_obj.get("message", ""))
        except Exception:
            pass

    if not raw_msg:
        raw_msg = response.text[:200] if response.text else "N/A"

    sanitized_msg = sanitize_gemini_error_message(raw_msg)
    return err_code, err_status, sanitized_msg


def classify_connection_error(exc: Exception) -> Tuple[str, str]:
    """
    Classifies a requests.exceptions.ConnectionError into a safe diagnostic category
    and extracts the underlying exception class name without exposing raw messages,
    hostnames with embedded credentials, or payload data.

    Diagnostic categories:
    - connection_refused
    - dns_resolution_failure
    - tls_failure
    - proxy_error
    - other_connection_failure

    Returns: (diagnostic_category, underlying_exception_class)
    """
    if not isinstance(exc, Exception):
        return "other_connection_failure", "Unknown"

    # Traverse to find the innermost or most specific underlying exception
    underlying: Exception = exc
    if exc.args and isinstance(exc.args[0], Exception):
        underlying = exc.args[0]
        if hasattr(underlying, "reason") and isinstance(getattr(underlying, "reason"), Exception):
            underlying = getattr(underlying, "reason")
    elif getattr(exc, "__cause__", None) and isinstance(exc.__cause__, Exception):
        underlying = exc.__cause__
    elif getattr(exc, "__context__", None) and isinstance(exc.__context__, Exception):
        underlying = exc.__context__

    underlying_class = type(underlying).__name__
    underlying_class = re.sub(r"[^A-Za-z0-9_]", "", underlying_class)[:50] or "ConnectionError"

    exc_str = f"{type(exc).__name__} {type(underlying).__name__} {str(exc)} {str(underlying)}".lower()

    if any(k in exc_str for k in ("refused", "111", "10061", "connectionrefused", "newconnectionerror")):
        category = "connection_refused"
    elif any(k in exc_str for k in ("nameresolution", "gaierror", "getaddrinfo", "not known", "nodename", "dns")):
        category = "dns_resolution_failure"
    elif any(k in exc_str for k in ("ssl", "tls", "certificate", "handshake", "cert")):
        category = "tls_failure"
    elif "proxy" in exc_str:
        category = "proxy_error"
    else:
        category = "other_connection_failure"

    return category, underlying_class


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
                    logger.warning(
                        "Gemini generateContent returned 0 candidates: model=%s latency_ms=%.1f (possible safety filter block)",
                        effective_model,
                        duration_ms,
                    )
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
                    safe_reason = re.sub(r"[^A-Za-z0-9_]", "", str(finish_reason))[:50]
                    logger.warning(
                        "Gemini generateContent response has no text parts: model=%s latency_ms=%.1f finishReason=%s",
                        effective_model,
                        duration_ms,
                        safe_reason,
                    )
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

            # Handle non-200 responses with sanitized structured logging
            err_code, err_status, sanitized_msg = extract_gemini_error_details(response)
            logger.warning(
                "Gemini generateContent HTTP error: model=%s http_status=%d latency_ms=%.1f err_code=%s err_status=%s message=%s",
                effective_model,
                response.status_code,
                duration_ms,
                err_code if err_code is not None else "none",
                err_status or "none",
                sanitized_msg,
            )

            status_suffix = f" [{err_status}]" if err_status else ""
            if response.status_code == 429:
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted.{status_suffix} Details: {sanitized_msg}",
                )

            elif response.status_code in (401, 403):
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API authentication failed (HTTP {response.status_code}). Verify GEMINI_API_KEY. Details: {sanitized_msg}",
                )

            elif response.status_code == 400:
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API bad request (HTTP 400): {sanitized_msg}",
                )

            else:
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(duration_ms, 2),
                    error_message=f"Gemini API error (HTTP {response.status_code}): {sanitized_msg}",
                )

        except requests.exceptions.Timeout as e:
            duration_ms = (time.perf_counter() - start_time) * 1000
            logger.warning(
                "Gemini generateContent network timeout: model=%s exception_class=%s latency_ms=%.1f configured_timeout_s=%d",
                effective_model,
                type(e).__name__,
                duration_ms,
                self.timeout,
            )
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Gemini inference timed out after {self.timeout}s",
            )
        except requests.exceptions.ConnectionError as e:
            duration_ms = (time.perf_counter() - start_time) * 1000
            diag_category, underlying_type = classify_connection_error(e)
            logger.warning(
                "Gemini generateContent connection error: model=%s exception_class=%s underlying_class=%s category=%s latency_ms=%.1f",
                effective_model,
                type(e).__name__,
                underlying_type,
                diag_category,
                duration_ms,
            )
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Could not connect to Gemini API endpoint ({diag_category})",
            )
        except Exception as e:
            duration_ms = (time.perf_counter() - start_time) * 1000
            logger.error(
                "Gemini generateContent unexpected error: model=%s exception_class=%s latency_ms=%.1f",
                effective_model,
                type(e).__name__,
                duration_ms,
            )
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=round(duration_ms, 2),
                error_message=f"Unexpected Gemini client error: {type(e).__name__}",
            )
