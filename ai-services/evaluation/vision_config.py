"""
CivicSense Vision AI Evaluation Framework Configuration

Defines configuration parameters, target VLM candidate models, dataset paths,
canonical categories, and inference options for Vision AI evaluation.
"""

import os
from pathlib import Path

# Base Paths
BASE_DIR = Path(__file__).resolve().parent
AI_SERVICES_DIR = BASE_DIR.parent
VISION_DATASET_PATH = BASE_DIR / "dataset" / "vision_pilot_cases.json"
VISION_IMAGES_DIR = BASE_DIR / "dataset" / "images"
VISION_REPORTS_DIR = BASE_DIR / "reports"

# Ensure reports and images directories exist
VISION_REPORTS_DIR.mkdir(parents=True, exist_ok=True)
VISION_IMAGES_DIR.mkdir(parents=True, exist_ok=True)

# Ollama Endpoint Configuration
OLLAMA_BASE_URL = os.getenv("OLLAMA_BASE_URL", "http://localhost:11434")
VISION_REQUEST_TIMEOUT_SECONDS = int(os.getenv("VISION_OLLAMA_TIMEOUT", "90"))

# Target Vision-Language Models for Evaluation (Phase 4A Candidates)
PRIMARY_VISION_MODEL = "qwen2.5vl:7b"       # Primary evaluation candidate (accuracy & deep scene understanding)
EFFICIENCY_VISION_MODEL = "qwen2.5vl:3b"    # Efficiency candidate (low VRAM & rapid latency)
REFERENCE_VISION_MODEL = "llava:7b"         # Reference candidate (open multimodal baseline)

TARGET_VISION_MODELS = [
    EFFICIENCY_VISION_MODEL,
    PRIMARY_VISION_MODEL,
    REFERENCE_VISION_MODEL,
]

# Canonical 6 Municipal Categories (matching CivicSense backend & frontend taxonomy)
CANONICAL_CATEGORIES = [
    "roads",
    "garbage",
    "water",
    "streetlights",
    "drainage",
    "footpaths",
]

# Explicit fallback for out-of-scope, non-civic, or unclassifiable scenes
FALLBACK_CATEGORY = "other"
ALL_ALLOWED_CATEGORIES = CANONICAL_CATEGORIES + [FALLBACK_CATEGORY]

# Evaluation Relevance Labels
VALID_RELEVANCE_VALUES = ["RELEVANT", "IRRELEVANT", "AMBIGUOUS"]

# Evaluation Usability / Quality Labels
VALID_USABILITY_VALUES = ["USABLE", "DEGRADED", "UNUSABLE"]

# Inference Generation Parameters for reproducible evaluation
VISION_GENERATION_OPTIONS = {
    "temperature": 0.1,      # Low temperature for deterministic factual extraction
    "top_p": 0.9,
    "seed": 42,              # Fixed seed where supported
    "num_predict": 512,      # Adequate token budget for structured JSON with attribute list
}

# Prompt Version identifier
VISION_PROMPT_VERSION = "vision-evaluation-v1"
