"""
CivicSense Production Similarity Engine

Implements multi-signal scoring, dense semantic embedding caching, Haversine spatial
decay, exponential temporal decay, category taxonomy compatibility, Vision safety gating,
and deterministic rule-based explanation generation.
"""

import math
import time
import threading
from datetime import datetime, timezone
from typing import List, Dict, Any, Tuple, Optional
from collections import OrderedDict
import numpy as np

from api.similarity.config import (
    SIMILARITY_TEXT_BACKEND,
    SIMILARITY_TFIDF_MODEL_NAME,
    SIMILARITY_EMBEDDING_MODEL,
    SIMILARITY_EMBEDDING_CACHE_SIZE,
    SIMILARITY_MAX_DISTANCE_METERS,
    SIMILARITY_TEMPORAL_HALF_LIFE_DAYS,
    SIMILARITY_DEFAULT_WEIGHTS,
    SIMILARITY_HIGH_CONFIDENCE_THRESHOLD,
    SIMILARITY_POSSIBLE_RELATIONSHIP_THRESHOLD,
    SIMILARITY_VISION_MIN_CONFIDENCE,
)
from api.similarity.schemas import (
    ReportRepresentation,
    ReportCoordinate,
    VisionRepresentation,
    ComponentScores,
    SafetyFlags,
    SimilarityTier,
    VisionContributionStatus,
    ScoreResponse,
    RankedCandidate,
    RankResponse,
)


def haversine_distance(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Calculates great-circle distance between two GPS coordinates in meters."""
    R = 6371000.0  # Earth radius in meters
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    delta_phi = math.radians(lat2 - lat1)
    delta_lambda = math.radians(lon2 - lon1)

    a = (math.sin(delta_phi / 2.0) ** 2 +
         math.cos(phi1) * math.cos(phi2) * math.sin(delta_lambda / 2.0) ** 2)
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))
    return R * c


class SimilarityEngine:
    """Production similarity engine with configurable lightweight TF-IDF or dense SentenceTransformer backend."""

    _instance = None
    _lock = threading.Lock()

    def __init__(
        self,
        backend: str = SIMILARITY_TEXT_BACKEND,
        model_name: Optional[str] = None
    ):
        self.backend = (backend or "tfidf").lower().strip()
        if model_name:
            self.model_name = model_name
        else:
            self.model_name = (
                SIMILARITY_TFIDF_MODEL_NAME
                if self.backend == "tfidf"
                else SIMILARITY_EMBEDDING_MODEL
            )
        self._model = None
        self._cache: OrderedDict[str, np.ndarray] = OrderedDict()
        self._cache_lock = threading.Lock()

    @classmethod
    def get_instance(
        cls,
        backend: Optional[str] = None,
        model_name: Optional[str] = None
    ) -> "SimilarityEngine":
        """Thread-safe singleton accessor with optional backend specification."""
        target_backend = (backend or SIMILARITY_TEXT_BACKEND).lower().strip()
        if cls._instance is None or (backend is not None and cls._instance.backend != target_backend):
            with cls._lock:
                if cls._instance is None or (backend is not None and cls._instance.backend != target_backend):
                    cls._instance = cls(backend=target_backend, model_name=model_name)
        return cls._instance

    def _get_model(self) -> Any:
        """Lazy loads SentenceTransformer once per process (only used for dense embeddings)."""
        if self._model is None:
            with self._lock:
                if self._model is None:
                    from sentence_transformers import SentenceTransformer
                    dense_model = (
                        self.model_name
                        if self.backend == "sentence_transformers"
                        else SIMILARITY_EMBEDDING_MODEL
                    )
                    self._model = SentenceTransformer(dense_model)
        return self._model

    def encode_text(self, text: str) -> np.ndarray:
        """Encodes text to a 384-dimensional normalized dense embedding with LRU caching."""
        clean_text = (text or "").strip()
        if not clean_text:
            return np.zeros((384,), dtype=np.float32)

        with self._cache_lock:
            if clean_text in self._cache:
                self._cache.move_to_end(clean_text)
                return self._cache[clean_text]

        model = self._get_model()
        emb = model.encode([clean_text], normalize_embeddings=True)[0]

        with self._cache_lock:
            self._cache[clean_text] = emb
            if len(self._cache) > SIMILARITY_EMBEDDING_CACHE_SIZE:
                self._cache.popitem(last=False)

        return emb

    def _compute_tfidf_similarity(self, text_a: str, text_b: str) -> float:
        """
        Computes pairwise TF-IDF cosine similarity using sublinear TF and (1, 2) n-grams.
        Returns 1.0 for identical text, 0.0 for completely disjoint or empty text.
        """
        clean_a = (text_a or "").strip()
        clean_b = (text_b or "").strip()

        if not clean_a or not clean_b:
            return 0.0

        if clean_a.lower() == clean_b.lower():
            return 1.0

        from sklearn.feature_extraction.text import TfidfVectorizer
        from sklearn.metrics.pairwise import cosine_similarity

        try:
            vectorizer = TfidfVectorizer(
                ngram_range=(1, 2),
                sublinear_tf=True,
                stop_words="english",
                token_pattern=r"(?u)\b\w+\b"
            )
            tfidf_matrix = vectorizer.fit_transform([clean_a, clean_b])
            if tfidf_matrix.shape[1] == 0:
                return 1.0 if clean_a.lower() == clean_b.lower() else 0.0

            sim = float(cosine_similarity(tfidf_matrix[0:1], tfidf_matrix[1:2])[0][0])
            return max(0.0, min(1.0, round(sim, 4)))
        except Exception:
            # Fallback to Jaccard word token similarity if vectorizer encounters unexpected parsing issue
            words_a = set(clean_a.lower().split())
            words_b = set(clean_b.lower().split())
            if not words_a or not words_b:
                return 0.0
            intersection = words_a.intersection(words_b)
            union = words_a.union(words_b)
            return round(len(intersection) / len(union), 4) if union else 0.0

    def compute_text_similarity(self, r_a: ReportRepresentation, r_b: ReportRepresentation) -> float:
        """
        Computes text similarity over normalized description (or fallback description).
        Format: "title. normalized_description"
        Uses lightweight TF-IDF n-gram vectorization when backend == 'tfidf',
        or dense SentenceTransformer embeddings when backend == 'sentence_transformers'.
        Produces a safe 0.0 score if text is empty/missing.
        """
        desc_a = r_a.normalized_description or r_a.description or ""
        desc_b = r_b.normalized_description or r_b.description or ""
        text_a = f"{r_a.title or ''}. {desc_a}".strip().strip(".")
        text_b = f"{r_b.title or ''}. {desc_b}".strip().strip(".")

        if not text_a or not text_b:
            return 0.0

        if self.backend == "tfidf":
            return self._compute_tfidf_similarity(text_a, text_b)

        emb_a = self.encode_text(text_a)
        emb_b = self.encode_text(text_b)

        from sklearn.metrics.pairwise import cosine_similarity
        sim = float(cosine_similarity([emb_a], [emb_b])[0][0])
        return max(0.0, min(1.0, round(sim, 4)))

    def compute_geo_similarity(
        self,
        coords_a: Optional[ReportCoordinate],
        coords_b: Optional[ReportCoordinate],
        max_dist_meters: float = SIMILARITY_MAX_DISTANCE_METERS
    ) -> Tuple[float, Optional[float], bool, bool]:
        """
        Computes geographic proximity score [0, 1] using distance decay.
        Rejects Null Island [0,0] as valid coordinates.
        Returns: (geo_score, distance_meters, geo_fallback_used, is_null_island_rejected)
        """
        if coords_a is None or coords_b is None:
            return 0.5, None, True, False

        lat1, lon1 = coords_a.latitude, coords_a.longitude
        lat2, lon2 = coords_b.latitude, coords_b.longitude

        # Check for Null Island [0, 0] or non-real coordinates
        is_null_island_a = abs(lat1) < 0.0001 and abs(lon1) < 0.0001
        is_null_island_b = abs(lat2) < 0.0001 and abs(lon2) < 0.0001

        if is_null_island_a or is_null_island_b:
            return 0.5, None, True, True

        dist = haversine_distance(lat1, lon1, lat2, lon2)
        if dist > max_dist_meters:
            score = 0.0
        else:
            score = max(0.0, 1.0 - (dist / max_dist_meters))

        return round(score, 4), round(dist, 1), False, False

    def compute_category_similarity(self, cat_a: str, cat_b: str) -> float:
        """
        Category compatibility score:
        - 1.0: Exact category match
        - 0.5: Compatible civic domain cluster (roads/footpaths, drainage/water, garbage/sanitation)
        - 0.0: Unrelated cross-domain categories
        """
        ca = (cat_a or "").lower().strip()
        cb = (cat_b or "").lower().strip()

        if not ca or not cb:
            return 0.0

        if ca == cb:
            return 1.0

        compatible_clusters = [
            {"roads", "footpaths"},
            {"drainage", "water"},
            {"garbage", "sanitation"}
        ]
        for cluster in compatible_clusters:
            if ca in cluster and cb in cluster:
                return 0.5

        return 0.0

    def compute_temporal_similarity(
        self,
        ts_a: Optional[str],
        ts_b: Optional[str],
        half_life_days: float = SIMILARITY_TEMPORAL_HALF_LIFE_DAYS
    ) -> Tuple[float, Optional[float]]:
        """
        Computes exponential temporal decay score [0, 1].
        Formula: score = exp(-ln(2) * delta_days / half_life)
        Returns: (time_score, delta_days)
        """
        if not ts_a or not ts_b:
            return 0.5, None

        try:
            t1 = datetime.fromisoformat(ts_a.replace("Z", "+00:00"))
            t2 = datetime.fromisoformat(ts_b.replace("Z", "+00:00"))
            delta_days = abs((t2 - t1).total_seconds()) / 86400.0
            score = math.exp(-0.693147 * delta_days / half_life_days)
            return max(0.0, min(1.0, round(score, 4))), round(delta_days, 2)
        except Exception:
            return 0.5, None

    def compute_vision_similarity(
        self,
        vis_a: Optional[VisionRepresentation],
        vis_b: Optional[VisionRepresentation]
    ) -> Tuple[float, VisionContributionStatus, Optional[str]]:
        """
        Computes structured Vision evidence corroboration score with mandatory safety gating:
        - UNUSABLE image quality -> 0.0
        - IRRELEVANT image -> 0.0
        - confidence < 0.60 -> 0.0
        Returns: (vision_score, contribution_status, excluded_reason)
        """
        if vis_a is None or vis_b is None:
            return 0.0, "ABSENT", "Vision metadata absent in one or both reports"

        # Check Usability
        u_a = vis_a.quality.usability if vis_a.quality else "USABLE"
        u_b = vis_b.quality.usability if vis_b.quality else "USABLE"
        if u_a == "UNUSABLE" or u_b == "UNUSABLE":
            return 0.0, "EXCLUDED_UNUSABLE", "Image evidence flagged as UNUSABLE; cannot substantiate duplicate claims."

        # Check Relevance
        rel_a = (vis_a.relevance or "RELEVANT").upper()
        rel_b = (vis_b.relevance or "RELEVANT").upper()
        if rel_a == "IRRELEVANT" or rel_b == "IRRELEVANT":
            return 0.0, "EXCLUDED_IRRELEVANT", "Visual content flagged as IRRELEVANT; cannot corroborate report relationship."

        # Check Confidence Gating (threshold = 0.60)
        if vis_a.confidence < SIMILARITY_VISION_MIN_CONFIDENCE or vis_b.confidence < SIMILARITY_VISION_MIN_CONFIDENCE:
            return 0.0, "EXCLUDED_LOW_CONFIDENCE", (
                f"Vision confidence ({min(vis_a.confidence, vis_b.confidence):.2f}) is below safety threshold ({SIMILARITY_VISION_MIN_CONFIDENCE:.2f})."
            )

        issue_a = (vis_a.detected_issue or "").lower().strip()
        issue_b = (vis_b.detected_issue or "").lower().strip()

        if not issue_a or not issue_b:
            return 0.0, "ABSENT", "No specific defect detected in one or both images"

        # 1. Defect match
        if issue_a == issue_b or issue_a in issue_b or issue_b in issue_a:
            defect_match = 1.0
        else:
            defect_match = 0.5

        # 2. Attribute overlap (Jaccard comparison)
        attrs_a = {a.name: a.value for a in vis_a.attributes}
        attrs_b = {b.name: b.value for b in vis_b.attributes}

        if attrs_a and attrs_b:
            common_keys = set(attrs_a.keys()).intersection(set(attrs_b.keys()))
            if common_keys:
                matches = sum(1 for k in common_keys if attrs_a[k] == attrs_b[k])
                attr_sim = matches / len(common_keys)
            else:
                attr_sim = 0.5
        else:
            attr_sim = 0.5

        vision_score = round(0.6 * defect_match + 0.4 * attr_sim, 4)
        return vision_score, "CONTRIBUTED", None

    def determine_tier(self, composite_score: float) -> SimilarityTier:
        """Determines authority review recommendation tier."""
        if composite_score >= SIMILARITY_HIGH_CONFIDENCE_THRESHOLD:
            return "HIGH_CONFIDENCE_CANDIDATE"
        elif composite_score >= SIMILARITY_POSSIBLE_RELATIONSHIP_THRESHOLD:
            return "POSSIBLE_RELATIONSHIP"
        else:
            return "LOW_CONFIDENCE"

    def generate_reasons(
        self,
        scores: ComponentScores,
        tier: SimilarityTier,
        dist_meters: Optional[float],
        delta_days: Optional[float],
        cat_a: str,
        cat_b: str,
        vis_status: VisionContributionStatus,
        vis_reason: Optional[str]
    ) -> List[str]:
        """Generates safe, deterministic, human-readable explanations without exposing raw GPS."""
        reasons: List[str] = []

        # Geographic reasoning
        if dist_meters is not None:
            if dist_meters <= 25.0:
                reasons.append(f"Reports are located within {int(dist_meters)}m of each other.")
            elif dist_meters <= SIMILARITY_MAX_DISTANCE_METERS:
                reasons.append(f"Reports are in close geographic proximity ({int(dist_meters)}m apart).")
            else:
                reasons.append(f"Reports are geographically distant ({int(dist_meters)}m apart).")
        else:
            reasons.append("Exact GPS coordinates unavailable; evaluated using textual location and category match.")

        # Text semantic reasoning
        if scores.text_score >= 0.85:
            reasons.append("Semantic problem descriptions are highly consistent.")
        elif scores.text_score >= 0.65:
            reasons.append("Problem descriptions exhibit moderate semantic similarity.")
        else:
            reasons.append("Problem descriptions discuss distinct issues.")

        # Category reasoning
        if cat_a.lower() == cat_b.lower():
            reasons.append(f"Both complaints belong to the '{cat_a}' category.")
        elif scores.category_score == 0.5:
            reasons.append(f"Complaints belong to related infrastructure domains ('{cat_a}' and '{cat_b}').")
        else:
            reasons.append(f"Different civic categories ('{cat_a}' vs '{cat_b}').")

        # Temporal reasoning
        if delta_days is not None:
            if delta_days <= 1.0:
                reasons.append("Submitted within 24 hours of each other.")
            elif delta_days <= 7.0:
                reasons.append(f"Submitted {int(delta_days)} days apart.")
            else:
                reasons.append(f"Separated by {int(delta_days)} days (temporal decay applied).")

        # Vision reasoning
        if vis_status == "CONTRIBUTED":
            reasons.append("Photo evidence corroborates matching observable physical defect.")
        elif vis_status in {"EXCLUDED_UNUSABLE", "EXCLUDED_IRRELEVANT", "EXCLUDED_LOW_CONFIDENCE"}:
            if vis_reason:
                reasons.append(vis_reason)

        return reasons

    def score_pair(
        self,
        report_a: ReportRepresentation,
        report_b: ReportRepresentation,
        max_dist_meters: Optional[float] = None,
        temporal_half_life: Optional[float] = None,
        weights: Optional[Dict[str, float]] = None
    ) -> ScoreResponse:
        """Calculates deterministic multi-signal similarity between two reports."""
        t0 = time.time()
        max_dist = max_dist_meters or SIMILARITY_MAX_DISTANCE_METERS
        t_half = temporal_half_life or SIMILARITY_TEMPORAL_HALF_LIFE_DAYS
        w = dict(weights or SIMILARITY_DEFAULT_WEIGHTS)

        # 1. Text Similarity
        s_text = self.compute_text_similarity(report_a, report_b)

        # 2. Geo Similarity
        s_geo, dist_meters, geo_fallback, null_island_rejected = self.compute_geo_similarity(
            report_a.coordinates, report_b.coordinates, max_dist
        )

        # 3. Category Similarity
        s_cat = self.compute_category_similarity(report_a.category, report_b.category)

        # 4. Temporal Similarity
        s_time, delta_days = self.compute_temporal_similarity(
            report_a.timestamp, report_b.timestamp, t_half
        )

        # 5. Vision Corroboration
        s_vision, vis_status, vis_reason = self.compute_vision_similarity(
            report_a.vision, report_b.vision
        )

        # Dynamic weight redistribution if GPS is missing or Null Island rejected
        if geo_fallback:
            w["text"] += w["geo"] * 0.70
            w["category"] += w["geo"] * 0.30
            w["geo"] = 0.0

        # Dynamic weight redistribution if Vision is excluded or absent
        if vis_status != "CONTRIBUTED":
            w["text"] += w["vision"] * 0.60
            w["geo"] += w["vision"] * 0.40 if not geo_fallback else 0.0
            if geo_fallback:
                w["category"] += w["vision"] * 0.40
            w["vision"] = 0.0

        total_w = sum(w.values())
        norm_w = {k: v / total_w for k, v in w.items()}

        composite_score = (
            norm_w["text"] * s_text +
            norm_w["geo"] * s_geo +
            norm_w["category"] * s_cat +
            norm_w["time"] * s_time +
            norm_w["vision"] * s_vision
        )
        composite_score = max(0.0, min(1.0, round(composite_score, 4)))

        scores = ComponentScores(
            text_score=s_text,
            geo_score=s_geo,
            category_score=s_cat,
            time_score=s_time,
            vision_score=s_vision,
            composite_score=composite_score
        )

        tier = self.determine_tier(composite_score)
        reasons = self.generate_reasons(
            scores=scores,
            tier=tier,
            dist_meters=dist_meters,
            delta_days=delta_days,
            cat_a=report_a.category,
            cat_b=report_b.category,
            vis_status=vis_status,
            vis_reason=vis_reason
        )

        safety_flags = SafetyFlags(
            vision_status=vis_status,
            vision_excluded_reason=vis_reason,
            geo_fallback_used=geo_fallback,
            is_null_island_rejected=null_island_rejected,
            temporal_decay_applied=delta_days is not None
        )

        exec_ms = round((time.time() - t0) * 1000.0, 2)

        return ScoreResponse(
            success=True,
            scores=scores,
            tier=tier,
            distance_meters=dist_meters,
            delta_days=delta_days,
            reasons=reasons,
            safety_flags=safety_flags,
            model=self.model_name,
            execution_time_ms=exec_ms
        )

    def rank_candidates(
        self,
        target_report: ReportRepresentation,
        candidates: List[ReportRepresentation],
        max_dist_meters: Optional[float] = None,
        temporal_half_life: Optional[float] = None,
        min_score_threshold: Optional[float] = 0.0
    ) -> RankResponse:
        """Scores and ranks a list of candidate reports against a target report."""
        t0 = time.time()
        ranked_list: List[RankedCandidate] = []
        min_threshold = min_score_threshold if min_score_threshold is not None else 0.0

        for cand in candidates:
            # Prevent self-matching
            if cand.id == target_report.id:
                continue

            score_res = self.score_pair(
                report_a=target_report,
                report_b=cand,
                max_dist_meters=max_dist_meters,
                temporal_half_life=temporal_half_life
            )

            if score_res.scores.composite_score >= min_threshold:
                ranked_cand = RankedCandidate(
                    candidate_id=cand.id,
                    composite_score=score_res.scores.composite_score,
                    tier=score_res.tier,
                    component_scores=score_res.scores,
                    distance_meters=score_res.distance_meters,
                    delta_days=score_res.delta_days,
                    reasons=score_res.reasons,
                    safety_flags=score_res.safety_flags,
                    vision_contribution_status=score_res.safety_flags.vision_status
                )
                ranked_list.append(ranked_cand)

        # Sort descending by composite score
        ranked_list.sort(key=lambda x: x.composite_score, reverse=True)

        exec_ms = round((time.time() - t0) * 1000.0, 2)

        return RankResponse(
            success=True,
            target_report_id=target_report.id,
            total_candidates=len(candidates),
            matched_candidates_count=len(ranked_list),
            ranked_candidates=ranked_list,
            model=self.model_name,
            execution_time_ms=exec_ms
        )
