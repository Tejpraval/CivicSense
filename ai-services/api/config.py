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
