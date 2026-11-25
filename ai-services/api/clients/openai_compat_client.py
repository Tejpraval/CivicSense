"""
CivicSense Production OpenAI-Compatible Client

Supports Groq, xAI Grok, OpenRouter, OpenAI, and any OpenAI-compatible
/v1/chat/completions endpoint for text and multimodal (vision) inference.
"""

import time
import logging
import requests
from typing import Dict, Any, Optional, List
from api.clients.ollama_client import GenerationResult
from api.clients.gemini_client import detect_image_mime_type, sanitize_gemini_error_message

logger = logging.getLogger(__name__)


class ProductionOpenAICompatibleClient:
    """Production HTTPS client for OpenAI-compatible Chat Completions APIs (e.g., Groq, Grok, OpenAI)."""

    def __init__(
        self,
        api_key: str = "",
        model: str = "llama-3.3-70b-versatile",
        base_url: str = "https://api.groq.com/openai/v1",
        timeout: int = 30,
        max_retries: int = 2,
        base_delay: float = 1.0,
        sleep_fn: Optional[Any] = None,
    ):
        self.api_key = (api_key or "").strip()
        self.model = (model or "llama-3.3-70b-versatile").strip()
        self.base_url = (base_url or "https://api.groq.com/openai/v1").rstrip("/")
        self.timeout = int(timeout)
        self.max_retries = max(0, int(max_retries))
        self.base_delay = float(base_delay)
        self.sleep_fn = sleep_fn if sleep_fn is not None else time.sleep

    def check_health(self) -> bool:
        """Verifies API key and endpoint reachability via GET /models (consumes zero token quota)."""
        if not self.api_key:
            return False
        try:
            res = requests.get(
                f"{self.base_url}/models",
                headers={"Authorization": f"Bearer {self.api_key}"},
                timeout=(5.0, 5.0),
            )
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
        """Executes a non-streaming chat completion request with bounded retries on 429/5xx."""
        effective_model = (model or self.model).strip()
        if not self.api_key:
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=0.0,
                error_message="API key is not configured for OpenAI-compatible provider",
            )

        messages: List[Dict[str, Any]] = []
        if system_prompt:
            messages.append({"role": "system", "content": system_prompt})

        if images:
            user_content: List[Dict[str, Any]] = []
            if prompt:
                user_content.append({"type": "text", "text": prompt})
            for img_b64 in images:
                if not img_b64 or not isinstance(img_b64, str):
                    continue
                clean_b64 = img_b64.strip()
                if "," in clean_b64 and clean_b64.startswith("data:"):
                    clean_b64 = clean_b64.split(",", 1)[1].strip()
                mime_type = detect_image_mime_type(clean_b64)
                user_content.append({
                    "type": "image_url",
                    "image_url": {"url": f"data:{mime_type};base64,{clean_b64}"},
                })
            messages.append({"role": "user", "content": user_content})
        else:
            messages.append({"role": "user", "content": prompt or ""})

        payload: Dict[str, Any] = {
            "model": effective_model,
            "messages": messages,
        }
        if format_type == "json":
            payload["response_format"] = {"type": "json_object"}

        if options:
            if "temperature" in options:
                payload["temperature"] = float(options["temperature"])
            if "top_p" in options or "topP" in options:
                payload["top_p"] = float(options.get("top_p", options.get("topP")))
            if "num_predict" in options or "max_tokens" in options:
                payload["max_tokens"] = int(options.get("num_predict", options.get("max_tokens")))

        endpoint = f"{self.base_url}/chat/completions"
        headers = {
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
        }

        start_time = time.perf_counter()
        total_attempts = 1 + self.max_retries

        for attempt in range(total_attempts):
            try:
                res = requests.post(
                    endpoint,
                    json=payload,
                    headers=headers,
                    timeout=(5.0, float(self.timeout)),
                )
                latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

                if res.status_code == 200:
                    data = res.json()
                    choices = data.get("choices") or []
                    content = ""
                    if choices and isinstance(choices[0], dict):
                        msg = choices[0].get("message") or {}
                        content = msg.get("content") or ""
                    usage = data.get("usage") or {}
                    return GenerationResult(
                        success=True,
                        model=effective_model,
                        raw_text=content,
                        prompt_tokens=int(usage.get("prompt_tokens", 0) or 0),
                        completion_tokens=int(usage.get("completion_tokens", 0) or 0),
                        total_duration_ms=latency_ms,
                        latency_ms=latency_ms,
                    )

                err_msg = ""
                try:
                    err_json = res.json()
                    if isinstance(err_json, dict) and isinstance(err_json.get("error"), dict):
                        err_msg = str(err_json["error"].get("message", ""))
                except Exception:
                    pass
                if not err_msg:
                    err_msg = res.text[:200] if res.text else f"HTTP {res.status_code}"
                sanitized = sanitize_gemini_error_message(err_msg)

                if res.status_code in (429, 500, 502, 503, 504) and attempt + 1 < total_attempts:
                    delay = self.base_delay * (2 ** attempt)
                    logger.warning(
                        "OpenAI-compatible API transient HTTP %d (attempt %d/%d); retrying in %.1fs",
                        res.status_code,
                        attempt + 1,
                        total_attempts,
                        delay,
                    )
                    self.sleep_fn(delay)
                    continue

                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=latency_ms,
                    error_message=f"Inference API error (HTTP {res.status_code}): {sanitized}",
                )
            except requests.exceptions.Timeout:
                latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
                if attempt + 1 < total_attempts:
                    self.sleep_fn(self.base_delay * (2 ** attempt))
                    continue
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=latency_ms,
                    error_message=f"Inference API request timed out after {self.timeout}s",
                )
            except Exception as exc:
                latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=latency_ms,
                    error_message=f"Inference API connection error: {type(exc).__name__}",
                )

        return GenerationResult(
            success=False,
            model=effective_model,
            latency_ms=round((time.perf_counter() - start_time) * 1000.0, 2),
            error_message="Inference API retries exhausted",
        )
