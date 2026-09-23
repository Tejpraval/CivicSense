"""
CivicSense Phase 4B — Similarity & Incident Linking Evaluation Engine

Evaluates multi-signal similarity matching across:
- Semantic text embeddings (all-MiniLM-L6-v2)
- Geospatial Haversine distance with decay functions
- Temporal delta with exponential decay
- Category compatibility
- Vision perception defect and attribute overlap

Computes precision, recall, F1, accuracy, confusion matrices, distance threshold sweeps,
temporal window sweeps, candidate retrieval Recall@K, and inference latency.
"""

import math
import time
from typing import List, Dict, Any, Tuple, Optional
from datetime import datetime
from sentence_transformers import SentenceTransformer
from sklearn.metrics.pairwise import cosine_similarity


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculates great-circle distance between two points in meters using Haversine formula."""
    R = 6371000.0  # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (math.sin(delta_phi / 2.0) ** 2 +
         math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2)
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c


class MultiSignalSimilarityEvaluator:
    """Evaluation harness for incident similarity scoring."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2"):
        self.model_name = model_name
        self.model = SentenceTransformer(model_name)

    def compute_text_similarity(self, text_a: str, text_b: str) -> float:
        """Computes cosine similarity of dense embeddings from all-MiniLM-L6-v2."""
        if not text_a or not text_b:
            return 0.0
        emb = self.model.encode([text_a, text_b], normalize_embeddings=True)
        sim = float(cosine_similarity([emb[0]], [emb[1]])[0][0])
        return max(0.0, min(1.0, sim))

    def compute_geo_similarity(self, coords_a: Optional[Dict[str, float]], coords_b: Optional[Dict[str, float]], max_dist_meters: float = 300.0) -> Tuple[float, Optional[float]]:
        """
        Computes geographic proximity score [0, 1] using distance decay.
        Returns: (score, distance_in_meters)
        """
        if not coords_a or not coords_b:
            return 0.5, None  # Neutral score when GPS is missing

        lat1, lon1 = coords_a.get("lat"), coords_a.get("lng")
        lat2, lon2 = coords_b.get("lat"), coords_b.get("lng")

        if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
            return 0.5, None

        # Exclude Null Island defaults (0, 0)
        if (abs(lat1) < 0.001 and abs(lon1) < 0.001) or (abs(lat2) < 0.001 and abs(lon2) < 0.001):
            return 0.5, None

        dist = haversine_distance(lat1, lon1, lat2, lon2)
        if dist > max_dist_meters:
            score = 0.0
        else:
            # Linear decay to zero at max_dist_meters
            score = max(0.0, 1.0 - (dist / max_dist_meters))
        return score, dist

    def compute_temporal_similarity(self, ts_a: str, ts_b: str, half_life_days: float = 7.0) -> Tuple[float, float]:
        """
        Computes temporal decay score [0, 1].
        Returns: (score, days_delta)
        """
        try:
            t1 = datetime.fromisoformat(ts_a.replace("Z", "+00:00"))
            t2 = datetime.fromisoformat(ts_b.replace("Z", "+00:00"))
            delta_days = abs((t2 - t1).total_seconds()) / 86400.0
            # Exponential decay: score = exp(-ln(2) * delta / half_life)
            score = math.exp(-0.693147 * delta_days / half_life_days)
            return max(0.0, min(1.0, score)), delta_days
        except Exception:
            return 0.5, 0.0

    def compute_category_similarity(self, cat_a: str, cat_b: str) -> float:
        """Category exact match / taxonomy match."""
        if not cat_a or not cat_b:
            return 0.0
        cat_a_clean = cat_a.lower().strip()
        cat_b_clean = cat_b.lower().strip()
        if cat_a_clean == cat_b_clean:
            return 1.0
        # Related domain clusters
        related_clusters = [
            {"roads", "footpaths"},
            {"drainage", "water"},
            {"garbage", "sanitation"}
        ]
        for cluster in related_clusters:
            if cat_a_clean in cluster and cat_b_clean in cluster:
                return 0.5
        return 0.0

    def compute_vision_similarity(self, vis_a: Optional[Dict[str, Any]], vis_b: Optional[Dict[str, Any]]) -> float:
        """
        Computes vision evidence corroboration score with safety gating:
        - UNUSABLE or confidence < 0.60 -> 0.0
        - Defect match + attribute overlap
        """
        if not vis_a or not vis_b:
            return 0.0

        u_a = vis_a.get("usability", "USABLE")
        u_b = vis_b.get("usability", "USABLE")
        conf_a = vis_a.get("confidence", 1.0)
        conf_b = vis_b.get("confidence", 1.0)

        # Safety rule: UNUSABLE or low confidence cannot support duplicate evidence
        if u_a == "UNUSABLE" or u_b == "UNUSABLE":
            return 0.0
        if conf_a < 0.60 or conf_b < 0.60:
            return 0.0

        issue_a = (vis_a.get("detected_issue") or "").lower().strip()
        issue_b = (vis_b.get("detected_issue") or "").lower().strip()

        if not issue_a or not issue_b:
            return 0.0

        # Defect text match
        defect_match = 1.0 if issue_a == issue_b or issue_a in issue_b or issue_b in issue_a else 0.5

        # Attribute overlap (Jaccard)
        attrs_a = {a["name"]: a["value"] for a in vis_a.get("attributes", []) if isinstance(a, dict)}
        attrs_b = {b["name"]: b["value"] for b in vis_b.get("attributes", []) if isinstance(b, dict)}

        if attrs_a and attrs_b:
            common_keys = set(attrs_a.keys()).intersection(set(attrs_b.keys()))
            if common_keys:
                matches = sum(1 for k in common_keys if attrs_a[k] == attrs_b[k])
                attr_sim = matches / len(common_keys)
            else:
                attr_sim = 0.5
        else:
            attr_sim = 0.5

        return round(0.6 * defect_match + 0.4 * attr_sim, 4)

    def evaluate_pair(
        self,
        case: Dict[str, Any],
        weights: Optional[Dict[str, float]] = None,
        max_dist_meters: float = 300.0,
        temporal_half_life: float = 7.0
    ) -> Dict[str, Any]:
        """Evaluates a single pair of reports and returns individual and composite scores."""
        r_a = case["report_a"]
        r_b = case["report_b"]

        default_weights = {
            "text": 0.35,
            "geo": 0.30,
            "category": 0.15,
            "time": 0.10,
            "vision": 0.10
        }
        w = weights or default_weights

        # 1. Text Similarity (normalized description preferred, fallback to title + description)
        text_a = f"{r_a.get('title', '')}. {r_a.get('normalized_description') or r_a.get('description', '')}"
        text_b = f"{r_b.get('title', '')}. {r_b.get('normalized_description') or r_b.get('description', '')}"
        s_text = self.compute_text_similarity(text_a, text_b)

        # 2. Geo Similarity
        s_geo, dist_meters = self.compute_geo_similarity(r_a.get("coordinates"), r_b.get("coordinates"), max_dist_meters)

        # 3. Temporal Similarity
        s_time, delta_days = self.compute_temporal_similarity(r_a["timestamp"], r_b["timestamp"], temporal_half_life)

        # 4. Category Similarity
        s_cat = self.compute_category_similarity(r_a["category"], r_b["category"])

        # 5. Vision Similarity
        s_vision = self.compute_vision_similarity(r_a.get("vision"), r_b.get("vision"))

        # Adjust weights dynamically if GPS is missing
        active_w = dict(w)
        if r_a.get("coordinates") is None or r_b.get("coordinates") is None:
            # Shift geo weight to text and category
            active_w["text"] += active_w["geo"] * 0.7
            active_w["category"] += active_w["geo"] * 0.3
            active_w["geo"] = 0.0

        # Normalize weights
        total_w = sum(active_w.values())
        norm_w = {k: v / total_w for k, v in active_w.items()}

        composite_score = (
            norm_w["text"] * s_text +
            norm_w["geo"] * s_geo +
            norm_w["category"] * s_cat +
            norm_w["time"] * s_time +
            norm_w["vision"] * s_vision
        )

        return {
            "case_id": case["case_id"],
            "case_type": case["case_type"],
            "ground_truth": case["ground_truth_relationship"],
            "binary_ground_truth": case["binary_duplicate_label"],
            "s_text": round(s_text, 4),
            "s_geo": round(s_geo, 4),
            "dist_meters": round(dist_meters, 1) if dist_meters is not None else None,
            "s_time": round(s_time, 4),
            "delta_days": round(delta_days, 2),
            "s_cat": round(s_cat, 4),
            "s_vision": round(s_vision, 4),
            "composite_score": round(composite_score, 4)
        }
