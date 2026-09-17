"""
CivicSense Evaluation Framework Configuration

Defines configuration parameters, target Ollama models, canonical categories,
and evaluation thresholds verified against the CivicSense repository schema.
"""

import os
from pathlib import Path

# Paths
BASE_DIR = Path(__file__).resolve().parent
DATASET_PATH = BASE_DIR / "dataset" / "benchmark_cases.json"
REPORTS_DIR = BASE_DIR / "reports"

# Ollama Endpoint
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
REQUEST_TIMEOUT_SECONDS = int(os.getenv("OLLAMA_TIMEOUT", "60"))

# Target models to evaluate (verified locally)
TARGET_MODELS = [
    "llama3.2:3b",
    "llama3:latest",
    "qwen2.5-coder:7b",
]

# Canonical CivicSense Categories (verified from frontend/src/constants/categories.js and server/src/middleware/validate.js)
CANONICAL_CATEGORIES = [
    "roads",
    "garbage",
    "water",
    "streetlights",
    "drainage",
    "footpaths",
]

# Explicit fallback for out-of-scope, noise, or unclassifiable complaints
FALLBACK_CATEGORY = "other"
ALL_ALLOWED_CATEGORIES = CANONICAL_CATEGORIES + [FALLBACK_CATEGORY]

# Priority levels (verified from CivicSense workflow specifications)
ALLOWED_PRIORITIES = [
    "low",
    "medium",
    "high",
    "urgent",
]

# Inference Generation Parameters for deterministic and reproducible evaluation
GENERATION_OPTIONS = {
    "temperature": 0.1,      # Low temperature for deterministic classification
    "top_p": 0.9,
    "seed": 42,              # Fixed seed for reproducibility where supported
    "num_predict": 256,       # Output token ceiling for structured JSON response
}
