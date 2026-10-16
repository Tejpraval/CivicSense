"""
Unit and Integration Tests for CivicSense Similarity Microservice (M4B.3)

Validates multi-signal scoring, spatial decay, temporal decay, category compatibility,
Vision safety gating, explanation generation, candidate ranking, caching, and FastAPI endpoints.
"""

import pytest
import time
import numpy as np
from fastapi.testclient import TestClient

from api.main import app
from api.config import AI_SERVICE_TOKEN
from api.similarity.engine import SimilarityEngine, haversine_distance
from api.similarity.schemas import (
    ReportRepresentation,
    ReportCoordinate,
    VisionRepresentation,
    VisionQualityRepresentation,
    VisionAttributeItem,
    ScoreRequest,
    RankRequest,
)

client = TestClient(app)
AUTH_HEADERS = {"Authorization": f"Bearer {AI_SERVICE_TOKEN}"} if AI_SERVICE_TOKEN else {}


@pytest.fixture(scope="module")
def engine():
    return SimilarityEngine.get_instance()


def make_report(
    report_id: str = "REP-01",
    title: str = "Pothole on Main St",
    desc: str = "Large pothole in the left lane causing traffic hazard",
    norm_desc: str = None,
    cat: str = "roads",
    lat: float = 12.9716,
    lng: float = 77.5946,
    ts: str = "2026-09-20T10:00:00Z",
    vision_dict: dict = None
) -> ReportRepresentation:
    coords = ReportCoordinate(latitude=lat, longitude=lng) if lat is not None and lng is not None else None
    vis = None
    if vision_dict:
        vis_qual = None
        if "quality" in vision_dict:
            vis_qual = VisionQualityRepresentation(**vision_dict["quality"])
        attrs = [VisionAttributeItem(**a) for a in vision_dict.get("attributes", [])]
        vis = VisionRepresentation(
            detected_issue=vision_dict.get("detected_issue"),
            suggested_category=vision_dict.get("suggested_category"),
            relevance=vision_dict.get("relevance", "RELEVANT"),
            confidence=vision_dict.get("confidence", 1.0),
            attributes=attrs,
            quality=vis_qual
        )
    return ReportRepresentation(
        id=report_id,
        title=title,
        description=desc,
        normalized_description=norm_desc,
        category=cat,
        address="100 Feet Road",
        coordinates=coords,
        timestamp=ts,
        vision=vis
    )


# ==============================================================================
# 1. Identical Reports
# ==============================================================================
def test_identical_reports(engine):
    r1 = make_report(report_id="R1", norm_desc="Pothole road defect on asphalt surface")
    r2 = make_report(report_id="R2", norm_desc="Pothole road defect on asphalt surface")
    res = engine.score_pair(r1, r2)
    assert res.scores.text_score >= 0.99
    assert res.scores.geo_score == 1.0
    assert res.scores.category_score == 1.0
    assert res.scores.composite_score >= 0.95
    assert res.tier == "HIGH_CONFIDENCE_CANDIDATE"
    assert res.distance_meters == 0.0


# ==============================================================================
# 2. Same Issue, Different Wording
# ==============================================================================
def test_same_issue_different_wording(engine):
    r1 = make_report(
        report_id="R1",
        title="Vehicle damaged by road hole",
        desc="My car suspension broke due to a severe ditch near the bakery",
        norm_desc="Deep asphalt road crater"
    )
    r2 = make_report(
        report_id="R2",
        title="Crater on asphalt lane",
        desc="Dangerous tar breakdown causing bikes to skid",
        norm_desc="Deep asphalt road crater",
        lat=12.97165,
        lng=77.59465
    )
    res = engine.score_pair(r1, r2)
    # TF-IDF n-gram lexical overlap on "deep asphalt road crater" is ~0.44
    assert res.scores.text_score >= 0.40
    assert res.scores.geo_score >= 0.90
    assert res.scores.composite_score >= 0.75
    assert res.tier == "HIGH_CONFIDENCE_CANDIDATE"


# ==============================================================================
# 3. Distant Identical Wording (Hard Negative - Spatial Rejection)
# ==============================================================================
def test_distant_identical_wording(engine):
    r1 = make_report(report_id="R1", lat=12.9716, lng=77.5946, norm_desc="Pothole road defect")
    # 15 km away in Whitefield
    r2 = make_report(report_id="R2", lat=12.9865, lng=77.7312, norm_desc="Pothole road defect")
    res = engine.score_pair(r1, r2)
    assert res.scores.text_score >= 0.99  # Identical text
    assert res.scores.geo_score == 0.0    # 15km apart exceeds 200m max distance
    assert res.scores.composite_score < 0.75
    assert res.tier != "HIGH_CONFIDENCE_CANDIDATE"


# ==============================================================================
# 4. Nearby Different Issues (Hard Negative - Domain Rejection)
# ==============================================================================
def test_nearby_different_issues(engine):
    r1 = make_report(report_id="R1", title="Pothole outside SBI", cat="roads", desc="Pothole outside SBI branch on road", lat=12.9716, lng=77.5946)
    r2 = make_report(report_id="R2", title="Dark street lamp", cat="streetlights", desc="Dead streetlight fixture luminaire broken", lat=12.97161, lng=77.59461)
    res = engine.score_pair(r1, r2)
    assert res.scores.geo_score >= 0.98
    assert res.scores.category_score == 0.0
    assert res.scores.text_score < 0.60
    assert res.scores.composite_score < 0.55
    assert res.tier == "LOW_CONFIDENCE"


# ==============================================================================
# 5. Same Category, Distant Location
# ==============================================================================
def test_same_category_distant_location(engine):
    r1 = make_report(report_id="R1", title="Garbage dump Indiranagar", cat="garbage", desc="Garbage dump on 7th main Indiranagar", lat=12.9716, lng=77.5946)
    r2 = make_report(report_id="R2", title="Debris accumulation Rajajinagar", cat="garbage", desc="Debris accumulation on 3rd cross Rajajinagar", lat=12.9912, lng=77.5543)
    res = engine.score_pair(r1, r2)
    assert res.scores.category_score == 1.0
    assert res.scores.geo_score == 0.0
    assert res.scores.composite_score < 0.65


# ==============================================================================
# 6. Missing GPS (Dynamic Fallback)
# ==============================================================================
def test_missing_gps_fallback(engine):
    r1 = make_report(report_id="R1", lat=None, lng=None)
    r2 = make_report(report_id="R2", lat=None, lng=None)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.geo_fallback_used is True
    assert res.distance_meters is None
    assert "Exact GPS coordinates unavailable" in " ".join(res.reasons)


# ==============================================================================
# 7. Invalid Coordinates Range Check
# ==============================================================================
def test_invalid_coordinates_range():
    with pytest.raises(ValueError):
        ReportCoordinate(latitude=120.0, longitude=77.0)  # Latitude > 90


# ==============================================================================
# 8. [0,0] GPS (Null Island Rejection)
# ==============================================================================
def test_null_island_rejection(engine):
    r1 = make_report(report_id="R1", lat=0.0, lng=0.0)
    r2 = make_report(report_id="R2", lat=0.0, lng=0.0)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.is_null_island_rejected is True
    assert res.safety_flags.geo_fallback_used is True
    assert res.distance_meters is None


# ==============================================================================
# 9. Same Location, Different Civic Issue
# ==============================================================================
def test_same_location_different_civic_issue(engine):
    r1 = make_report(report_id="R1", title="Sewage overflowing", cat="drainage", desc="Overflowing sewage drain with dirty black water", lat=12.935, lng=77.625)
    r2 = make_report(report_id="R2", title="Rotten waste dump", cat="garbage", desc="Rotten domestic solid food waste dump", lat=12.935, lng=77.625)
    res = engine.score_pair(r1, r2)
    assert res.scores.category_score == 0.0  # drainage vs garbage
    assert res.scores.composite_score < 0.65


# ==============================================================================
# 10. Old Report (Temporal Decay)
# ==============================================================================
def test_temporal_decay_old_report(engine):
    r1 = make_report(report_id="R1", ts="2026-09-01T00:00:00Z")
    r2 = make_report(report_id="R2", ts="2026-09-30T00:00:00Z")  # 29 days later
    res = engine.score_pair(r1, r2)
    assert res.delta_days >= 28.0
    assert res.scores.time_score < 0.10  # Exponential decay with 7-day half-life
    assert "temporal decay applied" in " ".join(res.reasons)


# ==============================================================================
# 11. Usable Vision Corroboration
# ==============================================================================
def test_usable_vision_corroboration(engine):
    vis_data = {
        "detected_issue": "pothole",
        "confidence": 0.95,
        "attributes": [{"name": "depth", "value": True, "confidence": 1.0}],
        "quality": {"usability": "USABLE"}
    }
    r1 = make_report(report_id="R1", vision_dict=vis_data)
    r2 = make_report(report_id="R2", vision_dict=vis_data)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.vision_status == "CONTRIBUTED"
    assert res.scores.vision_score >= 0.90
    assert "Photo evidence corroborates" in " ".join(res.reasons)


# ==============================================================================
# 12. UNUSABLE Vision Gating (Safety Gate: Weight = 0)
# ==============================================================================
def test_unusable_vision_gating(engine):
    vis_unusable = {
        "detected_issue": "pothole",
        "confidence": 0.95,
        "quality": {"usability": "UNUSABLE", "quality_notes": "Black blurry photo"}
    }
    r1 = make_report(report_id="R1", vision_dict=vis_unusable)
    r2 = make_report(report_id="R2", vision_dict=vis_unusable)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.vision_status == "EXCLUDED_UNUSABLE"
    assert res.scores.vision_score == 0.0
    assert "UNUSABLE" in res.safety_flags.vision_excluded_reason


# ==============================================================================
# 13. IRRELEVANT Vision Gating (Safety Gate: Weight = 0)
# ==============================================================================
def test_irrelevant_vision_gating(engine):
    vis_irrelevant = {
        "detected_issue": "selfie",
        "relevance": "IRRELEVANT",
        "confidence": 0.95,
        "quality": {"usability": "USABLE"}
    }
    r1 = make_report(report_id="R1", vision_dict=vis_irrelevant)
    r2 = make_report(report_id="R2", vision_dict=vis_irrelevant)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.vision_status == "EXCLUDED_IRRELEVANT"
    assert res.scores.vision_score == 0.0


# ==============================================================================
# 14. Low-Confidence Vision Gating (< 0.60 -> Weight = 0)
# ==============================================================================
def test_low_confidence_vision_gating(engine):
    vis_low_conf = {
        "detected_issue": "pothole",
        "confidence": 0.45,  # Below 0.60
        "quality": {"usability": "USABLE"}
    }
    r1 = make_report(report_id="R1", vision_dict=vis_low_conf)
    r2 = make_report(report_id="R2", vision_dict=vis_low_conf)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.vision_status == "EXCLUDED_LOW_CONFIDENCE"
    assert res.scores.vision_score == 0.0
    assert "below safety threshold" in res.safety_flags.vision_excluded_reason


# ==============================================================================
# 15. High-Confidence Vision Corroboration
# ==============================================================================
def test_high_confidence_vision_corroboration(engine):
    vis_high = {
        "detected_issue": "garbage accumulation",
        "confidence": 0.98,
        "attributes": [{"name": "obstruction", "value": True, "confidence": 1.0}],
        "quality": {"usability": "USABLE"}
    }
    r1 = make_report(report_id="R1", cat="garbage", vision_dict=vis_high)
    r2 = make_report(report_id="R2", cat="garbage", vision_dict=vis_high)
    res = engine.score_pair(r1, r2)
    assert res.safety_flags.vision_status == "CONTRIBUTED"
    assert res.scores.vision_score == 1.0


# ==============================================================================
# 16. Threshold Boundaries Verification
# ==============================================================================
def test_threshold_boundaries(engine):
    assert engine.determine_tier(0.75) == "HIGH_CONFIDENCE_CANDIDATE"
    assert engine.determine_tier(0.7499) == "POSSIBLE_RELATIONSHIP"
    assert engine.determine_tier(0.55) == "POSSIBLE_RELATIONSHIP"
    assert engine.determine_tier(0.5499) == "LOW_CONFIDENCE"


# ==============================================================================
# 17. Deterministic Output
# ==============================================================================
def test_deterministic_output(engine):
    r1 = make_report(report_id="R1")
    r2 = make_report(report_id="R2", lat=12.9718, lng=77.5948)
    res1 = engine.score_pair(r1, r2)
    res2 = engine.score_pair(r1, r2)
    assert res1.scores.composite_score == res2.scores.composite_score
    assert res1.tier == res2.tier
    assert res1.reasons == res2.reasons


# ==============================================================================
# 18. Ranking Order (Descending by Composite Score)
# ==============================================================================
def test_ranking_order(engine):
    target = make_report(report_id="TARG", title="Pothole on Main", desc="Pothole on Main", lat=12.9716, lng=77.5946)
    # Cand 1: Near and same text (High)
    c1 = make_report(report_id="C1", title="Pothole on Main", desc="Pothole on Main", lat=12.97165, lng=77.59465)
    # Cand 2: 180m away (Medium)
    c2 = make_report(report_id="C2", title="Pothole near corner", desc="Pothole near corner", lat=12.9730, lng=77.5946)
    # Cand 3: Distant 15km (Low)
    c3 = make_report(report_id="C3", title="Garbage in distant area", cat="garbage", desc="Garbage in distant area", lat=12.9865, lng=77.7312)

    rank_res = engine.rank_candidates(target_report=target, candidates=[c3, c1, c2])
    assert rank_res.total_candidates == 3
    assert len(rank_res.ranked_candidates) == 3
    assert rank_res.ranked_candidates[0].candidate_id == "C1"
    assert rank_res.ranked_candidates[1].candidate_id == "C2"
    assert rank_res.ranked_candidates[2].candidate_id == "C3"
    assert rank_res.ranked_candidates[0].composite_score >= rank_res.ranked_candidates[1].composite_score
    assert rank_res.ranked_candidates[1].composite_score >= rank_res.ranked_candidates[2].composite_score


# ==============================================================================
# 19. Malformed Input via API (HTTP 422)
# ==============================================================================
def test_malformed_input_api():
    payload = {"report_a": {"id": "R1"}}  # Missing title, description, category
    response = client.post("/api/v1/similarity/score", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 422


# ==============================================================================
# 20. Empty Candidate List Handling
# ==============================================================================
def test_empty_candidate_list(engine):
    target = make_report(report_id="TARG")
    res = engine.rank_candidates(target_report=target, candidates=[])
    assert res.total_candidates == 0
    assert res.matched_candidates_count == 0
    assert len(res.ranked_candidates) == 0


# ==============================================================================
# 21. Embedding Cache Verification
# ==============================================================================
def test_embedding_cache_speedup(engine):
    sample_text = "Unique civic grievance description text for LRU cache validation"
    t0 = time.time()
    emb1 = engine.encode_text(sample_text)
    t_first = time.time() - t0

    t0 = time.time()
    emb2 = engine.encode_text(sample_text)
    t_cached = time.time() - t0

    assert np.array_equal(emb1, emb2)
    assert t_cached < t_first  # Cached lookup is significantly faster


# ==============================================================================
# 22. FastAPI Endpoints Integration
# ==============================================================================
def test_fastapi_score_endpoint():
    r1 = make_report(report_id="R1").model_dump()
    r2 = make_report(report_id="R2").model_dump()
    payload = {"report_a": r1, "report_b": r2}
    response = client.post("/api/v1/similarity/score", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "scores" in data
    assert data["scores"]["composite_score"] >= 0.95
    assert data["tier"] == "HIGH_CONFIDENCE_CANDIDATE"
    assert data["model"] == "tfidf-ngram-v1"


def test_fastapi_rank_endpoint():
    target = make_report(report_id="TARG").model_dump()
    cand1 = make_report(report_id="C1").model_dump()
    cand2 = make_report(report_id="C2", lat=12.9865, lng=77.7312).model_dump()
    payload = {"target_report": target, "candidates": [cand1, cand2]}
    response = client.post("/api/v1/similarity/rank", json=payload, headers=AUTH_HEADERS)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["total_candidates"] == 2
    assert len(data["ranked_candidates"]) == 2
    assert data["ranked_candidates"][0]["candidate_id"] == "C1"
    assert data["model"] == "tfidf-ngram-v1"


# ==============================================================================
# 23. Missing or Empty Text Safety
# ==============================================================================
def test_missing_text_safe_score_zero(engine):
    r_empty1 = make_report(report_id="RE1", title="", desc="", norm_desc="")
    r_empty2 = make_report(report_id="RE2", title="", desc="", norm_desc="")
    res = engine.score_pair(r_empty1, r_empty2)
    assert res.scores.text_score == 0.0
    # Other signals must remain intact
    assert res.scores.geo_score == 1.0
    assert res.scores.category_score == 1.0
    assert res.scores.time_score == 1.0
    assert res.scores.composite_score > 0.0

    # One empty, one filled
    r_filled = make_report(report_id="RF", title="Pothole on Main", desc="Large crater in road")
    res_one_empty = engine.score_pair(r_empty1, r_filled)
    assert res_one_empty.scores.text_score == 0.0
    assert res_one_empty.scores.geo_score == 1.0


# ==============================================================================
# 24. Truthful Model Metadata
# ==============================================================================
def test_model_metadata_truthful(engine):
    assert engine.model_name == "tfidf-ngram-v1"
    r1 = make_report(report_id="R1")
    r2 = make_report(report_id="R2")
    res = engine.score_pair(r1, r2)
    assert res.model == "tfidf-ngram-v1"
    assert "MiniLM" not in res.model


# ==============================================================================
# 25. TF-IDF Monotonic Discriminative Power (Identical > Related > Unrelated)
# ==============================================================================
def test_tfidf_ngram_discriminative_power(engine):
    target = make_report(report_id="T", title="Deep road crater", desc="Pothole on 100 Feet Road damaging vehicles")
    identical = make_report(report_id="ID", title="Deep road crater", desc="Pothole on 100 Feet Road damaging vehicles")
    related = make_report(report_id="REL", title="Road crater asphalt defect", desc="Pothole on 100 Feet Road tar broken")
    unrelated = make_report(report_id="UNREL", title="Broken streetlight bulb", desc="Streetlamp dark luminaire fixture failure")

    sim_id = engine.compute_text_similarity(target, identical)
    sim_rel = engine.compute_text_similarity(target, related)
    sim_unrel = engine.compute_text_similarity(target, unrelated)

    assert sim_id == 1.0
    assert 0.30 <= sim_rel <= 0.85
    assert sim_unrel == 0.0
    assert sim_id > sim_rel > sim_unrel


# ==============================================================================
# 26. Explicit SentenceTransformer Backend Configurable Preservation
# ==============================================================================
def test_explicit_sentence_transformers_backend():
    st_engine = SimilarityEngine(backend="sentence_transformers")
    assert st_engine.backend == "sentence_transformers"
    assert st_engine.model_name == "all-MiniLM-L6-v2"
    r1 = make_report(report_id="R1")
    r2 = make_report(report_id="R2")
    res = st_engine.score_pair(r1, r2)
    assert res.model == "all-MiniLM-L6-v2"
    assert res.scores.text_score >= 0.99

