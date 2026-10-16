"""
CivicSense Similarity Microservice Configuration

Defines embedding model identifier, multi-signal weights, spatial radius,
temporal decay parameters, and score classification tiers.

M4B.2 Benchmark Provenance:
- Weights and thresholds were established during the M4B.2 evaluation across 130 benchmark cases.
- In M4B.2, a 1-day half-life showed peak binary F1, while 7 days was selected as the operational
  candidate for lingering municipal infrastructure defects.
- These parameters are configurable via environment variables and remain subject to recalibration.
"""

import os
from typing import Dict

# Text Similarity Backend: "tfidf" (lightweight free-tier default) or "sentence_transformers"
SIMILARITY_TEXT_BACKEND = os.getenv("SIMILARITY_TEXT_BACKEND", "tfidf").lower().strip()

# TF-IDF Model Identifier (transparent metadata reporting)
SIMILARITY_TFIDF_MODEL_NAME = os.getenv("SIMILARITY_TFIDF_MODEL_NAME", "tfidf-ngram-v1")

# Embedding Model (384-dimensional dense semantic representations for sentence_transformers backend)
SIMILARITY_EMBEDDING_MODEL = os.getenv("SIMILARITY_EMBEDDING_MODEL", "all-MiniLM-L6-v2")

# Cache capacity for pre-computed dense embeddings (LRU in-memory store)
SIMILARITY_EMBEDDING_CACHE_SIZE = int(os.getenv("SIMILARITY_EMBEDDING_CACHE_SIZE", "5000"))

# Spatial Matching Configuration (Meters)
# M4B.2 evaluated 150m-200m as optimal operating range
SIMILARITY_MAX_DISTANCE_METERS = float(os.getenv("SIMILARITY_MAX_DISTANCE_METERS", "200.0"))

# Temporal Decay Configuration
# Exponential half-life in days (M4B.2 operational candidate)
SIMILARITY_TEMPORAL_HALF_LIFE_DAYS = float(os.getenv("SIMILARITY_TEMPORAL_HALF_LIFE_DAYS", "7.0"))

# Multi-Signal Weights (M4B.2 calibrated baseline)
# When GPS is missing, geo weight dynamically redistributes to text (70%) and category (30%)
SIMILARITY_DEFAULT_WEIGHTS: Dict[str, float] = {
    "text": float(os.getenv("SIMILARITY_WEIGHT_TEXT", "0.35")),
    "geo": float(os.getenv("SIMILARITY_WEIGHT_GEO", "0.30")),
    "category": float(os.getenv("SIMILARITY_WEIGHT_CATEGORY", "0.15")),
    "time": float(os.getenv("SIMILARITY_WEIGHT_TIME", "0.10")),
    "vision": float(os.getenv("SIMILARITY_WEIGHT_VISION", "0.10")),
}

# Score Stratification Tiers (Recommendation thresholds for municipal authorities)
SIMILARITY_HIGH_CONFIDENCE_THRESHOLD = float(os.getenv("SIMILARITY_HIGH_CONFIDENCE_THRESHOLD", "0.75"))
SIMILARITY_POSSIBLE_RELATIONSHIP_THRESHOLD = float(os.getenv("SIMILARITY_POSSIBLE_RELATIONSHIP_THRESHOLD", "0.55"))

# Vision Corroboration Safety Gate
SIMILARITY_VISION_MIN_CONFIDENCE = float(os.getenv("SIMILARITY_VISION_MIN_CONFIDENCE", "0.60"))
