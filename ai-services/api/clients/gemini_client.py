"""
CivicSense Production Google Gemini Client

Provides a lightweight, resilient HTTPS client for Google Gemini LLM and VLM inference
using the official Google Gemini REST API (v1beta).
Features:
- Bounded retries with exponential backoff and random jitter for transient errors (500, 502, 503, 504)
- Inspection and adherence to Retry-After headers
- Dedicated handling for HTTP 429 rate limits
- Immediate non-retry fast failure for non-transient errors (400, 401, 403, 404, 422)
- Separate connection (5s) and read timeouts
- Thread-safe circuit breaker preventing cascading failures during prolonged provider outages
- Sanitized, security-conscious structured error logging with zero secrets or raw payloads
"""

import time
import random
import threading
import base64
import logging
import re
import json
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
import requests
from typing import Dict, Any, Optional, List, Tuple
from api.clients.ollama_client import GenerationResult
from api.config import (
    GEMINI_API_KEY,
    GEMINI_MODEL,
    GEMINI_FALLBACK_MODEL,
    GEMINI_TIMEOUT_SECONDS,
    GEMINI_CONNECT_TIMEOUT_SECONDS,
    GEMINI_BASE_URL,
    GEMINI_MAX_RETRIES,
    GEMINI_BASE_DELAY_SECONDS,
    GEMINI_MAX_DELAY_SECONDS,
    GEMINI_CIRCUIT_BREAKER_FAILURES,
    GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS,
    GEMINI_TOTAL_DEADLINE_SECONDS,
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
    """
    if not isinstance(exc, Exception):
        return "other_connection_failure", "Unknown"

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


def parse_retry_after(header_val: Optional[str]) -> Optional[float]:
    """
    Parses Retry-After HTTP header value into seconds (float).
    Supports integer/float delta seconds or HTTP-date RFC 2822.
    Returns non-negative float seconds if valid, or None if invalid or past.
    """
    if not header_val or not isinstance(header_val, str):
        return None
    val = header_val.strip()
    if not val:
        return None

    # 1. Delta-seconds
    try:
        secs = float(val)
        return max(0.0, secs)
    except ValueError:
        pass

    # 2. HTTP-date format
    try:
        dt = parsedate_to_datetime(val)
        now = datetime.now(timezone.utc)
        delta = (dt - now).total_seconds()
        return max(0.0, delta)
    except Exception:
        return None


def parse_delay_value(val: Any) -> Optional[float]:
    """
    Parses a retryDelay field from string ('2.5s'), dict ({'seconds': 2, 'nanos': 500000000}), or numeric.
    Returns non-negative float seconds if valid, or None.
    """
    if val is None:
        return None
    if isinstance(val, (int, float)):
        return max(0.0, float(val))
    if isinstance(val, str):
        val_str = val.strip().lower()
        if val_str.endswith("s"):
            val_str = val_str[:-1].strip()
        try:
            return max(0.0, float(val_str))
        except ValueError:
            return None
    if isinstance(val, dict):
        try:
            secs = float(val.get("seconds", 0))
            nanos = float(val.get("nanos", 0))
            return max(0.0, secs + (nanos / 1e9))
        except (ValueError, TypeError):
            return None
    return None


def parse_delay_from_text(text: str) -> Optional[float]:
    """
    Extracts retry delay in seconds from text patterns like 'retry after 2.5s' or 'try again in 3s'.
    """
    if not text or not isinstance(text, str):
        return None
    m = re.search(r"(?:retry|backoff|wait|available)\s+(?:after|in)\s+([0-9]+(?:\.[0-9]+)?)\s*s", text, re.IGNORECASE)
    if m:
        try:
            return float(m.group(1))
        except ValueError:
            pass
    m2 = re.search(r"try again in\s+([0-9]+(?:\.[0-9]+)?)\s*s", text, re.IGNORECASE)
    if m2:
        try:
            return float(m2.group(1))
        except ValueError:
            pass
    m3 = re.search(r"reset\s+(?:after|in)\s+([0-9]+(?:\.[0-9]+)?)\s*s", text, re.IGNORECASE)
    if m3:
        try:
            return float(m3.group(1))
        except ValueError:
            pass
    return None


def extract_retry_guidance(response: Any) -> Optional[float]:
    """
    Extracts explicit retry delay guidance (in seconds) from an HTTP 429 response.
    Checks:
    1. HTTP 'Retry-After' header (delta-seconds or RFC 2822 HTTP-date)
    2. Google RPC RetryInfo in JSON body: error.details[].retryDelay (string e.g. '2.5s' or {seconds, nanos})
    3. Retry delay patterns in error message text (e.g. 'retry after 2.5s')
    Returns non-negative float seconds if explicit guidance exists, or None.
    """
    if response is None:
        return None

    # 1. Header check
    retry_after_hdr = None
    if hasattr(response, "headers") and response.headers:
        if isinstance(response.headers, dict):
            retry_after_hdr = response.headers.get("Retry-After") or response.headers.get("retry-after")
        elif hasattr(response.headers, "get"):
            retry_after_hdr = response.headers.get("Retry-After")
    parsed_header = parse_retry_after(retry_after_hdr)
    if parsed_header is not None and parsed_header > 0.0:
        return parsed_header

    # 2. JSON body check
    data = None
    try:
        if hasattr(response, "json") and callable(response.json):
            data = response.json()
        elif hasattr(response, "text") and isinstance(response.text, str) and response.text.strip().startswith("{"):
            data = json.loads(response.text)
    except Exception:
        data = None

    if isinstance(data, dict):
        error_obj = data.get("error", {})
        if isinstance(error_obj, dict):
            # 2a. Check details array for google.rpc.RetryInfo
            details = error_obj.get("details")
            if isinstance(details, list):
                for item in details:
                    if isinstance(item, dict):
                        delay_val = item.get("retryDelay")
                        if delay_val is not None:
                            parsed_delay = parse_delay_value(delay_val)
                            if parsed_delay is not None and parsed_delay > 0.0:
                                return parsed_delay

            # 2b. Direct retryDelay on error object
            if "retryDelay" in error_obj:
                parsed_delay = parse_delay_value(error_obj["retryDelay"])
                if parsed_delay is not None and parsed_delay > 0.0:
                    return parsed_delay

            # 2c. Check message in error object
            msg = str(error_obj.get("message", ""))
            regex_delay = parse_delay_from_text(msg)
            if regex_delay is not None and regex_delay > 0.0:
                return regex_delay

    # 3. Check raw response text if body wasn't JSON or message wasn't in error dict
    try:
        raw_text = getattr(response, "text", "")
        if raw_text and isinstance(raw_text, str):
            regex_delay = parse_delay_from_text(raw_text)
            if regex_delay is not None and regex_delay > 0.0:
                return regex_delay
    except Exception:
        pass

    return None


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


class GeminiCircuitBreaker:
    """
    Thread-safe circuit breaker protecting against repeated Gemini provider outages.
    Enforces a strict single-probe policy in HALF_OPEN to prevent concurrent probe stampedes.

    States:
    - CLOSED: Normal operation; requests pass through.
    - OPEN: Provider experiencing repeated failures (5xx, timeouts); fast-fails requests.
    - HALF_OPEN: Probe state allowing exactly one canary request after recovery timeout.
                 Concurrent requests fail fast while the canary probe is in-flight.
    """

    def __init__(
        self,
        failure_threshold: int = GEMINI_CIRCUIT_BREAKER_FAILURES,
        recovery_timeout: float = GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS,
    ):
        self.failure_threshold = failure_threshold
        self.recovery_timeout = recovery_timeout
        self._state = "CLOSED"
        self._consecutive_failures = 0
        self._last_failure_time = 0.0
        self._probe_in_progress = False
        self._lock = threading.Lock()

    @property
    def state(self) -> str:
        with self._lock:
            self._check_half_open_transition()
            return self._state

    @property
    def consecutive_failures(self) -> int:
        with self._lock:
            return self._consecutive_failures

    @property
    def probe_in_progress(self) -> bool:
        with self._lock:
            return self._probe_in_progress

    def _check_half_open_transition(self):
        """Transitions from OPEN to HALF_OPEN if recovery_timeout has elapsed."""
        if self._state == "OPEN":
            now = time.monotonic()
            if (now - self._last_failure_time) >= self.recovery_timeout:
                self._state = "HALF_OPEN"
                logger.info(
                    "Gemini circuit breaker transitioning from OPEN to HALF_OPEN (recovery timeout %.1fs elapsed)",
                    self.recovery_timeout,
                )

    def can_execute(self) -> bool:
        """
        Determines whether a new request is permitted to execute.
        Thread-safe single-probe policy:
        - CLOSED: All requests pass through.
        - OPEN: Transitions to HALF_OPEN if recovery_timeout has elapsed and acquires single probe.
        - HALF_OPEN: Exactly one canary probe acquires permission (_probe_in_progress=True).
                     All concurrent requests fail fast while the probe is in progress.
        """
        with self._lock:
            if self._state == "CLOSED":
                return True

            if self._state == "OPEN":
                now = time.monotonic()
                if (now - self._last_failure_time) >= self.recovery_timeout:
                    self._state = "HALF_OPEN"
                    self._probe_in_progress = True
                    logger.info(
                        "Gemini circuit breaker transitioning from OPEN to HALF_OPEN: canary probe acquired (recovery timeout %.1fs elapsed)",
                        self.recovery_timeout,
                    )
                    return True
                return False

            if self._state == "HALF_OPEN":
                if not self._probe_in_progress:
                    self._probe_in_progress = True
                    logger.info("Gemini circuit breaker in HALF_OPEN: canary probe acquired")
                    return True
                # Concurrent request while probe is in progress fails fast
                return False

            return False

    def record_success(self):
        """
        Records a successful response (HTTP 200).
        Closes the circuit, resets failure counter, and clears any active probe.
        """
        with self._lock:
            if self._state != "CLOSED":
                logger.info("Gemini circuit breaker reset to CLOSED after successful request/canary probe")
            self._state = "CLOSED"
            self._consecutive_failures = 0
            self._probe_in_progress = False

    def record_failure(self, status_code: Optional[int] = None):
        """
        Records an upstream provider failure (5xx, network timeout, connection reset).
        - If in HALF_OPEN: Failed canary probe immediately reopens the circuit to OPEN for recovery_timeout.
        - If in CLOSED: Increments failure counter; trips to OPEN if threshold reached.
        - If in OPEN: Updates last failure time.
        """
        with self._lock:
            now = time.monotonic()
            self._last_failure_time = now
            self._consecutive_failures += 1

            if self._state == "HALF_OPEN":
                self._state = "OPEN"
                self._probe_in_progress = False
                logger.warning(
                    "Gemini circuit breaker canary probe FAILED (status=%s): circuit REOPENED to OPEN for %.1fs recovery interval",
                    status_code if status_code is not None else "network_error",
                    self.recovery_timeout,
                )
                return

            if self._consecutive_failures >= self.failure_threshold:
                if self._state != "OPEN":
                    logger.warning(
                        "Gemini circuit breaker TRIPPED to OPEN: %d consecutive failures (status=%s, threshold=%d, recovery_timeout=%.1fs)",
                        self._consecutive_failures,
                        status_code if status_code is not None else "network_error",
                        self.failure_threshold,
                        self.recovery_timeout,
                    )
                self._state = "OPEN"
                self._probe_in_progress = False

    def reset(self):
        """Manually resets the circuit breaker to CLOSED (useful for testing and admin recovery)."""
        with self._lock:
            self._state = "CLOSED"
            self._consecutive_failures = 0
            self._last_failure_time = 0.0
            self._probe_in_progress = False


# Shared process-wide circuit breaker instance
GLOBAL_GEMINI_CIRCUIT_BREAKER = GeminiCircuitBreaker()


class ProductionGeminiClient:
    """
    Production client for Google Gemini REST API over HTTPS with resilient retries and backoff.

    Retry Budget & Deadline Semantics:
    - total_deadline (default: GEMINI_TOTAL_DEADLINE_SECONDS = 45.0s) serves as an end-to-end request
      retry budget ceiling across cumulative attempts, exponential backoff, Retry-After delays,
      connection establishment, and streamed response body reading.
    - Cooperative phase-level deadline checks ensure that if the remaining budget is exhausted during
      connection, backoff, or streaming chunk reads, requests abort immediately and trip the circuit breaker.
    - Architectural boundary: In synchronous Python requests/urllib3, socket timeouts bound individual
      network operations; underlying OS libc/Winsock DNS resolution (getaddrinfo) is a blocking system call.
      Thus total_deadline bounds the retry budget cooperatively at every execution phase.

    Circuit Breaker Configuration:
    - Failure threshold: GEMINI_CIRCUIT_BREAKER_FAILURES = 5 consecutive failures
    - Recovery window: GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS = 30.0s before HALF_OPEN probe
    """

    def __init__(
        self,
        api_key: Optional[str] = None,
        model: Optional[str] = None,
        timeout: Optional[int] = None,
        base_url: Optional[str] = None,
        max_retries: Optional[int] = None,
        base_delay: Optional[float] = None,
        max_delay: Optional[float] = None,
        connect_timeout: Optional[float] = None,
        total_deadline: Optional[float] = None,
        circuit_breaker: Optional[GeminiCircuitBreaker] = None,
        sleep_fn: Optional[Any] = None,
        fallback_model: Optional[str] = None,
    ):
        self.api_key = (api_key if api_key is not None else GEMINI_API_KEY).strip()
        self.model = (model if model is not None else GEMINI_MODEL).strip()
        self.fallback_model = (fallback_model if fallback_model is not None else GEMINI_FALLBACK_MODEL).strip()
        self.timeout = timeout if timeout is not None else GEMINI_TIMEOUT_SECONDS
        self.connect_timeout = (
            connect_timeout if connect_timeout is not None else GEMINI_CONNECT_TIMEOUT_SECONDS
        )
        self.total_deadline = float(
            total_deadline if total_deadline is not None else GEMINI_TOTAL_DEADLINE_SECONDS
        )
        self.base_url = (base_url if base_url is not None else GEMINI_BASE_URL).rstrip("/")
        self.max_retries = max_retries if max_retries is not None else GEMINI_MAX_RETRIES
        self.base_delay = base_delay if base_delay is not None else GEMINI_BASE_DELAY_SECONDS
        self.max_delay = max_delay if max_delay is not None else GEMINI_MAX_DELAY_SECONDS
        self.circuit_breaker = circuit_breaker if circuit_breaker is not None else GLOBAL_GEMINI_CIRCUIT_BREAKER
        self.sleep_fn = sleep_fn if sleep_fn is not None else time.sleep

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
            res = requests.get(endpoint, headers=headers, timeout=(self.connect_timeout, 5.0))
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
        If the primary model fails due to high demand (503), rate limit (429),
        or transient outage and a distinct fallback_model is configured, fails over
        automatically to the fallback model.
        """
        primary_model = (model or self.model).strip()
        result = self._generate_single_model(
            model=primary_model,
            prompt=prompt,
            system_prompt=system_prompt,
            format_type=format_type,
            options=options,
            images=images,
        )

        if not result.success and self.fallback_model and self.fallback_model != primary_model:
            err_lower = (result.error_message or "").lower()
            is_failover_eligible = any(
                k in err_lower
                for k in ("http 503", "http 429", "http 500", "http 502", "http 504", "http 404", "timed out", "deadline")
            )
            if is_failover_eligible and self.circuit_breaker.can_execute():
                logger.warning(
                    "Primary Gemini model %s failed; failing over to fallback model %s",
                    primary_model,
                    self.fallback_model,
                )
                fallback_result = self._generate_single_model(
                    model=self.fallback_model,
                    prompt=prompt,
                    system_prompt=system_prompt,
                    format_type=format_type,
                    options=options,
                    images=images,
                )
                if fallback_result.success:
                    return fallback_result

        return result

    def _generate_single_model(
        self,
        model: Optional[str] = None,
        prompt: str = "",
        system_prompt: Optional[str] = None,
        format_type: str = "json",
        options: Optional[Dict[str, Any]] = None,
        images: Optional[List[str]] = None,
    ) -> GenerationResult:
        """
        Executes a bounded-retry non-streaming generation request for a single Gemini model.
        """
        effective_model = model or self.model

        if not self.api_key:
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=0.0,
                error_message="GEMINI_API_KEY is not configured on server",
            )

        # 1. Circuit Breaker Fast-Fail Check
        if not self.circuit_breaker.can_execute():
            logger.warning(
                "Gemini generateContent fast-failed: circuit breaker is OPEN (consecutive_failures=%d)",
                self.circuit_breaker.consecutive_failures,
            )
            return GenerationResult(
                success=False,
                model=effective_model,
                latency_ms=0.0,
                error_message="Gemini API circuit breaker is OPEN due to repeated provider outages. Fast-failing request.",
            )

        # 2. Build parts list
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
        payload: Dict[str, Any] = {"contents": contents}

        # System instructions
        if system_prompt:
            payload["systemInstruction"] = {"parts": [{"text": system_prompt}]}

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
        overall_start_monotonic = time.monotonic()
        attempt = 0
        total_attempts = 1 + max(0, self.max_retries)

        while attempt < total_attempts:
            # Check overall request deadline before starting attempt
            elapsed_overall = time.monotonic() - overall_start_monotonic
            remaining_budget = self.total_deadline - elapsed_overall
            if remaining_budget <= 0.0:
                self.circuit_breaker.record_failure()
                logger.warning(
                    "Gemini generateContent overall deadline exceeded (%.1fs budget exhausted): model=%s attempt=%d/%d",
                    self.total_deadline,
                    effective_model,
                    attempt + 1,
                    total_attempts,
                )
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(elapsed_overall * 1000.0, 2),
                    error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted across {attempt + 1} attempts)",
                )

            # Calculate connect and read timeouts bounded by remaining budget
            if remaining_budget <= self.connect_timeout:
                effective_connect_timeout = max(0.2, remaining_budget * 0.5)
                effective_read_timeout = max(0.2, remaining_budget - effective_connect_timeout)
            else:
                effective_connect_timeout = self.connect_timeout
                effective_read_timeout = min(float(self.timeout), max(0.2, remaining_budget - effective_connect_timeout))

            attempt_start = time.perf_counter()
            is_last_attempt = (attempt == total_attempts - 1)

            try:
                response = requests.post(
                    endpoint,
                    json=payload,
                    headers=headers,
                    timeout=(effective_connect_timeout, effective_read_timeout),
                    stream=True,
                )
                attempt_duration_ms = (time.perf_counter() - attempt_start) * 1000
                total_duration_ms = (time.perf_counter() - start_time) * 1000

                # 200 OK: Request succeeded
                if response.status_code == 200:
                    self.circuit_breaker.record_success()

                    # Streamed response body reading with cooperative deadline enforcement
                    chunks = []
                    deadline_hit_in_read = False
                    if hasattr(response, "iter_content"):
                        try:
                            for chunk in response.iter_content(chunk_size=4096):
                                if (time.monotonic() - overall_start_monotonic) >= self.total_deadline:
                                    deadline_hit_in_read = True
                                    break
                                if chunk:
                                    chunks.append(chunk)
                        except requests.exceptions.Timeout:
                            raise

                    if deadline_hit_in_read:
                        if hasattr(response, "close"):
                            response.close()
                        self.circuit_breaker.record_failure()
                        elapsed_overall = time.monotonic() - overall_start_monotonic
                        logger.warning(
                            "Gemini generateContent deadline exceeded during response reading: model=%s elapsed=%.1fs deadline=%.1fs",
                            effective_model,
                            elapsed_overall,
                            self.total_deadline,
                        )
                        return GenerationResult(
                            success=False,
                            model=effective_model,
                            latency_ms=round(elapsed_overall * 1000.0, 2),
                            error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted during response reading)",
                        )

                    if chunks:
                        raw_bytes = b"".join(chunks)
                        try:
                            data = json.loads(raw_bytes.decode("utf-8", errors="replace"))
                        except Exception:
                            data = response.json() if hasattr(response, "json") else {}
                    else:
                        data = response.json() if hasattr(response, "json") else {}

                    candidates = data.get("candidates", [])
                    if not candidates:
                        logger.warning(
                            "Gemini generateContent returned 0 candidates: model=%s latency_ms=%.1f (possible safety filter block)",
                            effective_model,
                            total_duration_ms,
                        )
                        return GenerationResult(
                            success=False,
                            model=effective_model,
                            latency_ms=round(total_duration_ms, 2),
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
                            total_duration_ms,
                            safe_reason,
                        )
                        return GenerationResult(
                            success=False,
                            model=effective_model,
                            latency_ms=round(total_duration_ms, 2),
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
                        total_duration_ms=round(total_duration_ms, 2),
                        latency_ms=round(total_duration_ms, 2),
                    )

                # Non-200 responses with sanitized structured logging
                err_code, err_status, sanitized_msg = extract_gemini_error_details(response)
                if hasattr(response, "close"):
                    response.close()
                logger.warning(
                    "Gemini generateContent HTTP error: model=%s http_status=%d latency_ms=%.1f err_code=%s err_status=%s message=%s",
                    effective_model,
                    response.status_code,
                    total_duration_ms,
                    err_code if err_code is not None else "none",
                    err_status or "none",
                    sanitized_msg,
                )

                # Category 1: Non-retryable client errors (400, 401, 403, 404, 422)
                # Fail immediately without retry loops
                if response.status_code in (401, 403):
                    if self.circuit_breaker.state == "HALF_OPEN":
                        self.circuit_breaker.record_failure(response.status_code)
                    logger.warning(
                        "Gemini generateContent auth failure (HTTP %d): model=%s latency_ms=%.1f message=%s",
                        response.status_code,
                        effective_model,
                        total_duration_ms,
                        sanitized_msg,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(total_duration_ms, 2),
                        error_message=f"Gemini API authentication failed (HTTP {response.status_code}). Verify GEMINI_API_KEY. Details: {sanitized_msg}",
                    )

                if response.status_code == 404:
                    if self.circuit_breaker.state == "HALF_OPEN":
                        self.circuit_breaker.record_failure(response.status_code)
                    logger.warning(
                        "Gemini generateContent model not found (HTTP 404): model=%s latency_ms=%.1f message=%s",
                        effective_model,
                        total_duration_ms,
                        sanitized_msg,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(total_duration_ms, 2),
                        error_message=f"Gemini model '{effective_model}' not found or unsupported (HTTP 404). Details: {sanitized_msg}",
                    )

                if response.status_code in (400, 422):
                    if self.circuit_breaker.state == "HALF_OPEN":
                        self.circuit_breaker.record_failure(response.status_code)
                    logger.warning(
                        "Gemini generateContent bad request (HTTP %d): model=%s latency_ms=%.1f message=%s",
                        response.status_code,
                        effective_model,
                        total_duration_ms,
                        sanitized_msg,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(total_duration_ms, 2),
                        error_message=f"Gemini API bad request (HTTP {response.status_code}): {sanitized_msg}",
                    )

                # Category 2: HTTP 429 Rate Limit (Handled separately from 503)
                if response.status_code == 429:
                    parsed_retry_delay = extract_retry_guidance(response)

                    # Only retry if explicit retry guidance exists and is short (<= 10s) on first attempt
                    if attempt == 0 and parsed_retry_delay is not None and parsed_retry_delay <= 10.0:
                        delay = max(0.5, min(parsed_retry_delay, self.max_delay))
                        elapsed_overall = time.monotonic() - overall_start_monotonic
                        remaining_budget = self.total_deadline - elapsed_overall
                        if remaining_budget <= 1.0 or remaining_budget <= delay:
                            self.circuit_breaker.record_failure(response.status_code)
                            return GenerationResult(
                                success=False,
                                model=effective_model,
                                latency_ms=round(elapsed_overall * 1000.0, 2),
                                error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted during backoff for 429 retry)",
                            )
                        logger.warning(
                            "Gemini rate limit 429 with explicit retry guidance=%.1fs (attempt %d/%d). Retrying in %.2fs...",
                            parsed_retry_delay,
                            attempt + 1,
                            total_attempts,
                            delay,
                        )
                        self.sleep_fn(delay)
                        attempt += 1
                        continue

                    # If canary probe in HALF_OPEN encounters an unretryable 429, reopen circuit to avoid deadlock
                    if self.circuit_breaker.state == "HALF_OPEN":
                        self.circuit_breaker.record_failure(response.status_code)

                    status_suffix = f" [{err_status}]" if err_status else ""
                    logger.warning(
                        "Gemini generateContent rate limit 429 (unretryable): model=%s latency_ms=%.1f message=%s",
                        effective_model,
                        total_duration_ms,
                        sanitized_msg,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(total_duration_ms, 2),
                        error_message=f"Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted.{status_suffix} Details: {sanitized_msg}",
                    )

                # Category 3: Transient server errors (500, 502, 503, 504)
                if response.status_code in (500, 502, 503, 504):
                    if not is_last_attempt:
                        retry_after_hdr = response.headers.get("Retry-After")
                        parsed_delay = parse_retry_after(retry_after_hdr)
                        if parsed_delay is not None and parsed_delay > 0:
                            delay = min(self.max_delay, max(0.5, parsed_delay))
                        else:
                            backoff = self.base_delay * (2 ** attempt)
                            jitter = random.uniform(0.0, 0.5)
                            delay = min(self.max_delay, backoff + jitter)

                        elapsed_overall = time.monotonic() - overall_start_monotonic
                        remaining_budget = self.total_deadline - elapsed_overall
                        if remaining_budget <= 1.0 or remaining_budget <= delay:
                            self.circuit_breaker.record_failure(response.status_code)
                            logger.warning(
                                "Gemini generateContent deadline budget exhausted during backoff (elapsed=%.1fs, deadline=%.1fs, attempt=%d/%d)",
                                elapsed_overall,
                                self.total_deadline,
                                attempt + 1,
                                total_attempts,
                            )
                            return GenerationResult(
                                success=False,
                                model=effective_model,
                                latency_ms=round(elapsed_overall * 1000.0, 2),
                                error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted during backoff for attempt {attempt + 2})",
                            )

                        logger.warning(
                            "Gemini generateContent transient error (HTTP %d, attempt %d/%d): model=%s retrying in %.2fs message=%s",
                            response.status_code,
                            attempt + 1,
                            total_attempts,
                            effective_model,
                            delay,
                            sanitized_msg,
                        )
                        self.sleep_fn(delay)
                        attempt += 1
                        continue

                    # Retries exhausted for 5xx: record failure in circuit breaker
                    self.circuit_breaker.record_failure(response.status_code)
                    logger.warning(
                        "Gemini generateContent retries exhausted (HTTP %d after %d attempts): model=%s latency_ms=%.1f message=%s",
                        response.status_code,
                        total_attempts,
                        effective_model,
                        total_duration_ms,
                        sanitized_msg,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(total_duration_ms, 2),
                        error_message=f"Gemini API error (HTTP {response.status_code}): {sanitized_msg}",
                    )

                # Any other unclassified status code
                self.circuit_breaker.record_failure(response.status_code)
                logger.warning(
                    "Gemini generateContent unclassified status (HTTP %d): model=%s latency_ms=%.1f message=%s",
                    response.status_code,
                    effective_model,
                    total_duration_ms,
                    sanitized_msg,
                )
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(total_duration_ms, 2),
                    error_message=f"Gemini API error (HTTP {response.status_code}): {sanitized_msg}",
                )

            except requests.exceptions.Timeout as e:
                total_duration_ms = (time.perf_counter() - start_time) * 1000
                elapsed_overall = time.monotonic() - overall_start_monotonic
                remaining_budget = self.total_deadline - elapsed_overall
                is_connect = isinstance(e, requests.exceptions.ConnectTimeout)

                if elapsed_overall >= self.total_deadline or remaining_budget <= 1.0:
                    self.circuit_breaker.record_failure()
                    logger.warning(
                        "Gemini generateContent deadline budget exhausted after %s timeout (elapsed=%.1fs, deadline=%.1fs, attempt=%d/%d)",
                        "connection" if is_connect else "read",
                        elapsed_overall,
                        self.total_deadline,
                        attempt + 1,
                        total_attempts,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(elapsed_overall * 1000.0, 2),
                        error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted after {'connection' if is_connect else 'read'} timeout on attempt {attempt + 1})",
                    )

                if not is_last_attempt:
                    backoff = self.base_delay * (2 ** attempt)
                    jitter = random.uniform(0.0, 0.5)
                    delay = min(self.max_delay, backoff + jitter)

                    if remaining_budget <= delay:
                        self.circuit_breaker.record_failure()
                        logger.warning(
                            "Gemini generateContent deadline budget exhausted during backoff after timeout (elapsed=%.1fs, deadline=%.1fs, attempt=%d/%d)",
                            elapsed_overall,
                            self.total_deadline,
                            attempt + 1,
                            total_attempts,
                        )
                        return GenerationResult(
                            success=False,
                            model=effective_model,
                            latency_ms=round(elapsed_overall * 1000.0, 2),
                            error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted during backoff for attempt {attempt + 2})",
                        )

                    logger.warning(
                        "Gemini generateContent timeout on attempt %d/%d (model=%s, timeout=%.1fs). Retrying in %.2fs...",
                        attempt + 1,
                        total_attempts,
                        effective_model,
                        self.timeout,
                        delay,
                    )
                    self.sleep_fn(delay)
                    attempt += 1
                    continue

                self.circuit_breaker.record_failure()
                logger.warning(
                    "Gemini generateContent network timeout: model=%s exception_class=%s latency_ms=%.1f configured_timeout_s=%d",
                    effective_model,
                    type(e).__name__,
                    total_duration_ms,
                    self.timeout,
                )
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(total_duration_ms, 2),
                    error_message=f"Gemini inference timed out after {self.timeout}s",
                )

            except requests.exceptions.ConnectionError as e:
                total_duration_ms = (time.perf_counter() - start_time) * 1000
                diag_category, underlying_type = classify_connection_error(e)
                elapsed_overall = time.monotonic() - overall_start_monotonic
                remaining_budget = self.total_deadline - elapsed_overall

                if elapsed_overall >= self.total_deadline or remaining_budget <= 1.0:
                    self.circuit_breaker.record_failure()
                    logger.warning(
                        "Gemini generateContent deadline budget exhausted after connection error (elapsed=%.1fs, deadline=%.1fs, attempt=%d/%d)",
                        elapsed_overall,
                        self.total_deadline,
                        attempt + 1,
                        total_attempts,
                    )
                    return GenerationResult(
                        success=False,
                        model=effective_model,
                        latency_ms=round(elapsed_overall * 1000.0, 2),
                        error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted after connection error on attempt {attempt + 1})",
                    )

                if not is_last_attempt:
                    backoff = self.base_delay * (2 ** attempt)
                    jitter = random.uniform(0.0, 0.5)
                    delay = min(self.max_delay, backoff + jitter)

                    if remaining_budget <= delay:
                        self.circuit_breaker.record_failure()
                        logger.warning(
                            "Gemini generateContent deadline budget exhausted during backoff after connection error (elapsed=%.1fs, deadline=%.1fs, attempt=%d/%d)",
                            elapsed_overall,
                            self.total_deadline,
                            attempt + 1,
                            total_attempts,
                        )
                        return GenerationResult(
                            success=False,
                            model=effective_model,
                            latency_ms=round(elapsed_overall * 1000.0, 2),
                            error_message=f"Gemini API request deadline exceeded ({self.total_deadline:.1f}s budget exhausted during backoff for attempt {attempt + 2})",
                        )

                    logger.warning(
                        "Gemini generateContent connection error on attempt %d/%d (category=%s). Retrying in %.2fs...",
                        attempt + 1,
                        total_attempts,
                        diag_category,
                        delay,
                    )
                    self.sleep_fn(delay)
                    attempt += 1
                    continue

                self.circuit_breaker.record_failure()
                logger.warning(
                    "Gemini generateContent connection error: model=%s exception_class=%s underlying_class=%s category=%s latency_ms=%.1f",
                    effective_model,
                    type(e).__name__,
                    underlying_type,
                    diag_category,
                    total_duration_ms,
                )
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(total_duration_ms, 2),
                    error_message=f"Could not connect to Gemini API endpoint ({diag_category})",
                )

            except Exception as e:
                self.circuit_breaker.record_failure()
                total_duration_ms = (time.perf_counter() - start_time) * 1000
                logger.error(
                    "Gemini generateContent unexpected error: model=%s exception_class=%s latency_ms=%.1f",
                    effective_model,
                    type(e).__name__,
                    total_duration_ms,
                )
                return GenerationResult(
                    success=False,
                    model=effective_model,
                    latency_ms=round(total_duration_ms, 2),
                    error_message=f"Unexpected Gemini client error: {type(e).__name__}",
                )
