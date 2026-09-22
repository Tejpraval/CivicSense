"""
CivicSense Production AI Service Configuration

Defines environment configurations, model selection, endpoint URLs, and canonical category definitions for production inference.
"""

import os

OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
OLLAMA_MODEL = os.getenv("OLLAMA_MODEL", "llama3.2:3b")
AI_SERVICE_PORT = int(os.getenv("AI_SERVICE_PORT", "8000"))
AI_SERVICE_TOKEN = os.getenv("AI_SERVICE_TOKEN", "")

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
VISION_TIMEOUT_SECONDS = int(os.getenv("VISION_TIMEOUT_SECONDS", "45"))
VISION_PROMPT_VERSION = "vision-v1"
VISION_ALLOWED_CATEGORIES = CANONICAL_CATEGORIES + ["other"]

# Visual Evidence Fusion Trust Thresholds
VISUAL_LOW_CONFIDENCE_THRESHOLD = float(os.getenv("VISUAL_LOW_CONFIDENCE_THRESHOLD", "0.60"))
VISUAL_CONTRADICTION_THRESHOLD = float(os.getenv("VISUAL_CONTRADICTION_THRESHOLD", "0.75"))
