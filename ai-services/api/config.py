"""
CivicSense Production AI Service Configuration

Defines environment configurations, model selection, endpoint URLs, and canonical category definitions for production inference.
"""

import os

ENV = os.getenv("ENV", os.getenv("NODE_ENV", "development")).lower()
IS_PRODUCTION = ENV in ("production", "prod")

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")
AI_SERVICE_PORT = int(os.getenv("AI_SERVICE_PORT", "8000"))
AI_SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "")

# Inference Provider Configuration ('gemini', 'ollama', or 'auto')
AI_PROVIDER = os.getenv("AI_PROVIDER", "auto").lower().strip()

# Google Gemini API Configuration (Official REST API over HTTPS)
GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite").strip()
GEMINI_VISION_MODEL = os.getenv("GEMINI_VISION_MODEL", GEMINI_MODEL).strip()
_default_fallback = (
    ("gemini-2.5-flash" if GEMINI_MODEL != "gemini-2.5-flash" else "gemini-2.5-flash-lite")
    if IS_PRODUCTION and not os.getenv("PYTEST_CURRENT_TEST")
    else ""
)
GEMINI_FALLBACK_MODEL = os.getenv("GEMINI_FALLBACK_MODEL", _default_fallback).strip()
GEMINI_TIMEOUT_SECONDS = int(os.getenv("GEMINI_TIMEOUT_SECONDS", "30"))
GEMINI_CONNECT_TIMEOUT_SECONDS = float(os.getenv("GEMINI_CONNECT_TIMEOUT_SECONDS", "5.0"))
GEMINI_BASE_URL = os.getenv("GEMINI_BASE_URL", "https://generativelanguage.googleapis.com/v1beta").rstrip("/")
GEMINI_MAX_RETRIES = int(os.getenv("GEMINI_MAX_RETRIES", "3"))
GEMINI_BASE_DELAY_SECONDS = float(os.getenv("GEMINI_BASE_DELAY_SECONDS", "1.0"))
GEMINI_MAX_DELAY_SECONDS = float(os.getenv("GEMINI_MAX_DELAY_SECONDS", "8.0"))
GEMINI_CIRCUIT_BREAKER_FAILURES = int(os.getenv("GEMINI_CIRCUIT_BREAKER_FAILURES", "5"))
GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS = float(os.getenv("GEMINI_CIRCUIT_BREAKER_RECOVERY_SECONDS", "30.0"))
GEMINI_TOTAL_DEADLINE_SECONDS = float(os.getenv("GEMINI_TOTAL_DEADLINE_SECONDS", "45.0"))

# OpenAI-Compatible Provider Configuration (Groq, xAI Grok, OpenRouter, OpenAI)
GROQ_API_KEY = os.getenv("GROQ_API_KEY", "").strip()
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_BASE_URL = os.getenv("OPENAI_BASE_URL", "https://api.groq.com/openai/v1").rstrip("/")
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "llama-3.3-70b-versatile").strip()
OPENAI_VISION_MODEL = os.getenv("OPENAI_VISION_MODEL", "meta-llama/llama-4-scout-17b-16e-instruct").strip()
OPENAI_TIMEOUT_SECONDS = int(os.getenv("OPENAI_TIMEOUT_SECONDS", "30"))

# Canonical 6 production categories (matching backend validation & frontend constants)
CANONICAL_CATEGORIES = [
    "roads",
    "garbage",
    "water",
    "streetlights",
    "drainage",
    "footpaths",
]

PROMPT_VERSION = "classification-v1"

# Vision AI Configuration (Selected primary: llava:7b; Documented fallback candidate: qwen2.5vl:7b)
VISION_MODEL = os.getenv("VISION_MODEL", "llava:7b")
VISION_TEMPERATURE = float(os.getenv("VISION_TEMPERATURE", "0.1"))
VISION_TOP_P = float(os.getenv("VISION_TOP_P", "0.9"))
VISION_SEED = int(os.getenv("VISION_SEED", "42"))
VISION_NUM_PREDICT = int(os.getenv("VISION_NUM_PREDICT", "768"))
VISION_TIMEOUT_SECONDS = int(os.getenv("VISION_TIMEOUT_SECONDS", "28"))
VISION_OLLAMA_CALL_TIMEOUT = int(os.getenv("VISION_OLLAMA_CALL_TIMEOUT", "25"))
VISION_PROMPT_VERSION = "vision-v1"
VISION_ALLOWED_CATEGORIES = CANONICAL_CATEGORIES + ["other"]

# CivicFix Pipeline Timeouts & RAG Backend
CIVICFIX_OLLAMA_CALL_TIMEOUT = int(os.getenv("CIVICFIX_OLLAMA_CALL_TIMEOUT", "16"))
CIVICFIX_PIPELINE_TIMEOUT_SECONDS = int(os.getenv("CIVICFIX_PIPELINE_TIMEOUT_SECONDS", "52"))
CIVICFIX_TIMEOUT_SECONDS = int(os.getenv("CIVICFIX_TIMEOUT_SECONDS", "55"))
CIVICFIX_RAG_BACKEND = os.getenv(
    "CIVICFIX_RAG_BACKEND",
    "tfidf" if IS_PRODUCTION and not os.getenv("PYTEST_CURRENT_TEST") else "sentence_transformers"
).lower().strip()

# Visual Evidence Fusion Trust Thresholds
VISUAL_LOW_CONFIDENCE_THRESHOLD = float(os.getenv("VISUAL_LOW_CONFIDENCE_THRESHOLD", "0.60"))
VISUAL_CONTRADICTION_THRESHOLD = float(os.getenv("VISUAL_CONTRADICTION_THRESHOLD", "0.75"))
