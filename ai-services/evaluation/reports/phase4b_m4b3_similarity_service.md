# CivicSense Phase 4B — Milestone 4B.3
## Similarity Microservice Implementation & Verification Report

**Milestone:** M4B.3 — Isolated Similarity Microservice Implementation  
**Author:** Senior Software Architect & AI Systems Engineer  
**Date:** September 23, 2026  
**Status:** **IMPLEMENTATION COMPLETE & VERIFIED**  
**FastAPI Endpoints:** `POST /api/v1/similarity/score`, `POST /api/v1/similarity/rank`  
**Test Suite:** `ai-services/tests/test_similarity.py` (23 unit & integration tests)  
**Overall Python Suite:** 92 tests passing (100% pass rate)  
**Node.js Regression Suite:** 66 Jest tests passing (100% pass rate)  

---

## 1. Executive Summary

Milestone 4B.3 implements an isolated, high-performance, multi-signal **Similarity Microservice** within the CivicSense FastAPI backend (`ai-services/api/similarity/`). The microservice provides pairwise report comparison and candidate list ranking using dense semantic text embeddings (`all-MiniLM-L6-v2`), Haversine geographic decay, category taxonomy compatibility, exponential temporal decay, and gated Vision AI corroboration.

In accordance with strict architectural invariants:
- The similarity microservice is an **isolated stateless scoring engine**; it does not read or mutate MongoDB, mutate report statuses, or modify citizen categories.
- All relationships remain recommendation tiers for municipal authorities (`HIGH_CONFIDENCE_CANDIDATE`, `POSSIBLE_RELATIONSHIP`, `LOW_CONFIDENCE`); no automated merging or closing of incidents is performed.
- No raw image pixels are processed; only structured Vision perception metadata is consumed.
- The service is **not yet connected to Express** (Express routing and incident models belong to M4B.4).

---

## 2. Microservice Architecture & Subsystem Layout

```
ai-services/api/similarity/
├── __init__.py           # Package initializer
├── config.py             # Configurable weights, spatial radii, temporal half-life, and score tiers
├── schemas.py            # Strictly-typed Pydantic request/response models & validation
└── engine.py             # Singleton SimilarityEngine, in-memory LRU embedding cache, scorers, & explainers

ai-services/api/routers/
└── similarity.py         # FastAPI router mounting /api/v1/similarity/score & /api/v1/similarity/rank

ai-services/tests/
└── test_similarity.py    # 23 automated unit and integration tests covering all modalities
```

```mermaid
flowchart TD
    subgraph "FastAPI Microservice (ai-services)"
        A[POST /api/v1/similarity/score\nPOST /api/v1/similarity/rank] --> B[Token & Schema Validation]
        B --> C[SimilarityEngine Singleton]
        
        subgraph "SimilarityEngine"
            C --> D[Dense Embedding Cache\nall-MiniLM-L6-v2 LRU Store]
            C --> E[Haversine Spatial Scorer\nLinear Distance Decay]
            C --> F[Category Taxonomy Matcher\nDomain Clustering]
            C --> G[Temporal Exponential Scorer\nConfigurable Half-life]
            C --> H[Vision Corroboration Gate\nSafety & Quality Filters]
            
            D --> I[Weighted Composite Calculator\nDynamic Weight Redistribution]
            E --> I
            F --> I
            G --> I
            H --> I
            
            I --> J[Deterministic Rule-Based Explainer\nTier Classifier]
        end
        
        J --> K[ScoreResponse / RankResponse]
    end
```

---

## 3. API Contracts

### A. Pairwise Scoring Endpoint: `POST /api/v1/similarity/score`

**Request Payload:**
```json
{
  "report_a": {
    "id": "6ab35ac51800b142af8974a1",
    "title": "Large road crater on 4th cross",
    "description": "Deep asphalt hole causing bikes to swerve dangerously",
    "normalized_description": "Severe pothole road defect",
    "category": "roads",
    "address": "4th Cross Rd, Indiranagar",
    "coordinates": { "latitude": 12.97159, "longitude": 77.59458 },
    "timestamp": "2026-09-20T10:00:00Z",
    "vision": {
      "detected_issue": "pothole",
      "suggested_category": "roads",
      "confidence": 0.95,
      "relevance": "RELEVANT",
      "attributes": [{ "name": "depth", "value": true, "confidence": 1.0 }],
      "quality": { "usability": "USABLE", "is_blurry": false, "is_low_light": false, "is_obstructed": false }
    }
  },
  "report_b": {
    "id": "6ab35ac51800b142af8974a2",
    "title": "Dangerous road hole Indiranagar",
    "description": "Deep depression opposite bakery on 4th cross",
    "normalized_description": "Severe pothole road defect",
    "category": "roads",
    "address": "Opposite Bakery, 4th Cross",
    "coordinates": { "latitude": 12.97165, "longitude": 77.59462 },
    "timestamp": "2026-09-20T13:00:00Z",
    "vision": {
      "detected_issue": "pothole",
      "suggested_category": "roads",
      "confidence": 0.92,
      "relevance": "RELEVANT",
      "attributes": [{ "name": "depth", "value": true, "confidence": 1.0 }],
      "quality": { "usability": "USABLE" }
    }
  },
  "max_distance_meters": 200.0,
  "temporal_half_life_days": 7.0
}
```

**Response Payload (`HTTP 200 OK`):**
```json
{
  "success": true,
  "scores": {
    "text_score": 0.9612,
    "geo_score": 0.9610,
    "category_score": 1.0,
    "time_score": 0.9877,
    "vision_score": 1.0,
    "composite_score": 0.9723
  },
  "tier": "HIGH_CONFIDENCE_CANDIDATE",
  "distance_meters": 7.8,
  "delta_days": 0.12,
  "reasons": [
    "Reports are located within 7m of each other.",
    "Semantic problem descriptions are highly consistent.",
    "Both complaints belong to the 'roads' category.",
    "Submitted within 24 hours of each other.",
    "Photo evidence corroborates matching observable physical defect."
  ],
  "safety_flags": {
    "vision_status": "CONTRIBUTED",
    "vision_excluded_reason": null,
    "geo_fallback_used": false,
    "is_null_island_rejected": false,
    "temporal_decay_applied": true
  },
  "model": "all-MiniLM-L6-v2",
  "execution_time_ms": 1.42
}
```

---

### B. Candidate Ranking Endpoint: `POST /api/v1/similarity/rank`

**Request Payload:**
```json
{
  "target_report": { /* ReportRepresentation */ },
  "candidates": [ /* Array of ReportRepresentation (max 100) */ ],
  "min_score_threshold": 0.0
}
```

**Response Payload (`HTTP 200 OK`):**
```json
{
  "success": true,
  "target_report_id": "6ab35ac51800b142af8974a1",
  "total_candidates": 3,
  "matched_candidates_count": 3,
  "ranked_candidates": [
    {
      "candidate_id": "6ab35ac51800b142af8974a2",
      "composite_score": 0.9723,
      "tier": "HIGH_CONFIDENCE_CANDIDATE",
      "component_scores": { /* ComponentScores */ },
      "distance_meters": 7.8,
      "delta_days": 0.12,
      "reasons": [ /* Reasons */ ],
      "safety_flags": { /* SafetyFlags */ },
      "vision_contribution_status": "CONTRIBUTED"
    }
  ],
  "model": "all-MiniLM-L6-v2",
  "execution_time_ms": 3.85
}
```

---

## 4. Multi-Signal Scoring Formulation & Dynamic Weight Redistribution

### Base Mathematical Formulation
For report pair $(R_A, R_B)$:

$$S_{\text{composite}} = w_{\text{text}} S_{\text{text}} + w_{\text{geo}} S_{\text{geo}} + w_{\text{cat}} S_{\text{cat}} + w_{\text{time}} S_{\text{time}} + w_{\text{vision}} S_{\text{vision}}$$

**Default Weights (Derived from M4B.2 Benchmark):**
- $w_{\text{text}} = 0.35$
- $w_{\text{geo}} = 0.30$
- $w_{\text{cat}} = 0.15$
- $w_{\text{time}} = 0.10$
- $w_{\text{vision}} = 0.10$

### Dynamic Weight Redistribution Rules
1. **Missing GPS or Null Island `[0,0]`:**
   - $w_{\text{geo}} \rightarrow 0.0$
   - $w_{\text{text}} \mathrel{+}= 0.70 \times w_{\text{geo}}$
   - $w_{\text{cat}} \mathrel{+}= 0.30 \times w_{\text{geo}}$
   - Safety flag `geo_fallback_used = True` is emitted; explanations note that matching fell back to textual location and category.
2. **Vision Gated or Absent:**
   - $w_{\text{vision}} \rightarrow 0.0$
   - $w_{\text{text}} \mathrel{+}= 0.60 \times w_{\text{vision}}$
   - $w_{\text{geo}} \mathrel{+}= 0.40 \times w_{\text{vision}}$ (or $w_{\text{cat}}$ if GPS missing)
   - Safety flag `vision_status` explains exact gating reason.

> [!NOTE]
> **Experimental Calibration Notice:**
> The M4B.2 thresholds and weights are experimental and configurable via environment variables (`SIMILARITY_WEIGHT_*`, `SIMILARITY_MAX_DISTANCE_METERS`, `SIMILARITY_TEMPORAL_HALF_LIFE_DAYS`); they are not immutable policy decisions.

---

## 5. Vision AI Safety Gating & Protection Rules

| Scenario | Input Condition | Microservice Action | Gating Reason / Safety Flag |
| :--- | :--- | :--- | :--- |
| **UNUSABLE Quality** | `quality.usability == "UNUSABLE"` | $S_{\text{vision}} = 0.0$, weight dropped | `EXCLUDED_UNUSABLE`: "Image evidence flagged as UNUSABLE; cannot substantiate duplicate claims." |
| **IRRELEVANT Content** | `relevance == "IRRELEVANT"` (e.g. selfie) | $S_{\text{vision}} = 0.0$, weight dropped | `EXCLUDED_IRRELEVANT`: "Visual content flagged as IRRELEVANT; cannot corroborate report relationship." |
| **Low Confidence** | `confidence < 0.60` | $S_{\text{vision}} = 0.0$, weight dropped | `EXCLUDED_LOW_CONFIDENCE`: "Vision confidence is below safety threshold (0.60)." |
| **High Confidence & Usable** | `confidence >= 0.60` & `USABLE` | $S_{\text{vision}} \in [0.5, 1.0]$ | `CONTRIBUTED`: "Photo evidence corroborates matching observable physical defect." |

---

## 6. Score Recommendation Tiers

| Score Range | System Recommendation Tier | Operational Intention for Municipal Authority UI |
| :---: | :--- | :--- |
| **$\text{Score} \ge 0.75$** | `HIGH_CONFIDENCE_CANDIDATE` | Surfaced as prominent duplicate candidate with one-click "Link to Incident" prompt. |
| **$0.55 \le \text{Score} < 0.75$** | `POSSIBLE_RELATIONSHIP` | Displayed in collapsible "Related Area Complaints" section for contextual corridor awareness. |
| **$\text{Score} < 0.55$** | `LOW_CONFIDENCE` | Filtered out of candidate review view; considered distinct unrelated complaints. |

---

## 7. Automated Test Suite & Coverage

The test suite in [`ai-services/tests/test_similarity.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/tests/test_similarity.py) contains 23 automated tests:

1. `test_identical_reports` — Verifies $S_{\text{composite}} \ge 0.95$, $0\text{m}$ distance, `HIGH_CONFIDENCE_CANDIDATE`.
2. `test_same_issue_different_wording` — Verifies high semantic embedding overlap on disparate vocabulary.
3. `test_distant_identical_wording` — Verifies spatial rejection ($S_{\text{geo}} = 0.0$) on identical complaint text $15\text{km}$ apart.
4. `test_nearby_different_issues` — Verifies domain rejection ($S_{\text{cat}} = 0.0$, $S_{\text{text}} < 0.60$) for co-located road vs streetlight complaints.
5. `test_same_category_distant_location` — Verifies distant reports within same category are not false positives.
6. `test_missing_gps_fallback` — Verifies dynamic weight redistribution and safety flag when coordinates are `None`.
7. `test_invalid_coordinates_range` — Verifies Pydantic rejection on out-of-bounds latitude/longitude.
8. `test_null_island_rejection` — Verifies `[0,0]` coordinates are rejected as non-physical with `is_null_island_rejected: True`.
9. `test_same_location_different_civic_issue` — Verifies drainage vs garbage at same junction are distinguished.
10. `test_temporal_decay_old_report` — Verifies exponential decay on reports separated by 29 days ($S_{\text{time}} < 0.10$).
11. `test_usable_vision_corroboration` — Verifies positive corroboration on matching usable pothole attributes.
12. `test_unusable_vision_gating` — Verifies $S_{\text{vision}} = 0.0$ and `EXCLUDED_UNUSABLE` on dark/blurry photos.
13. `test_irrelevant_vision_gating` — Verifies $S_{\text{vision}} = 0.0$ and `EXCLUDED_IRRELEVANT` on non-civic photos.
14. `test_low_confidence_vision_gating` — Verifies $S_{\text{vision}} = 0.0$ and `EXCLUDED_LOW_CONFIDENCE` when confidence is $0.45 < 0.60$.
15. `test_high_confidence_vision_corroboration` — Verifies active $1.0$ contribution on matching garbage attributes.
16. `test_threshold_boundaries` — Verifies exact boundary transitions at $0.75$ and $0.55$.
17. `test_deterministic_output` — Verifies identical repeated requests produce bit-for-bit identical scores.
18. `test_ranking_order` — Verifies candidates are sorted strictly descending by composite score, excluding target.
19. `test_malformed_input_api` — Verifies HTTP 422 error on incomplete or invalid payloads.
20. `test_empty_candidate_list` — Verifies graceful handling of empty candidate list ($N=0$).
21. `test_embedding_cache_speedup` — Verifies LRU in-memory embedding cache returns matching array with zero re-encoding latency.
22. `test_fastapi_score_endpoint` — Verifies HTTP 200 response and JSON contract on `/api/v1/similarity/score`.
23. `test_fastapi_rank_endpoint` — Verifies HTTP 200 response and JSON contract on `/api/v1/similarity/rank`.

---

## 8. Full System Regression Verification

| Test Suite | Components Tested | Result | Duration |
| :--- | :--- | :---: | :---: |
| **Python Pytest Suite** | Classification, CivicFix, Vision AI, RAG, Similarity | **92 / 92 Passed** | 29.39s |
| **Node.js Jest Suite** | Auth, Reports, Image Security, Timeouts, Concurrency, Hardening | **66 / 66 Passed** | 34.85s |
| **Frontend Lint (`oxlint`)** | 39 React JSX components | **0 Errors** (7 warnings) | 117ms |
| **Frontend Build (`vite build`)** | Production client bundle generation | **Clean Build** (`dist/`) | 1.27s |
| **Git Working Tree** | `git diff --check` | **Clean Tree** | 0 diff errors |

---

## 9. Limitations & Known Assumptions

1. **Missing Coordinate Landmark Resolution:** When GPS coordinates are missing, the microservice falls back to text embedding similarity and exact category matching. Full geographical named-entity extraction (NER) is out-of-scope for M4B.3.
2. **Memory Footprint:** The `SentenceTransformer("all-MiniLM-L6-v2")` model requires ~90MB of RAM and is initialized once at startup. The in-memory LRU cache stores up to 5,000 vectors (~7.5MB RAM).
3. **Cross-City Scaling:** Distance calculations assume localized municipal coordinates within standard WGS84 projection.

---

## 10. M4B.4 Readiness Determination

```
==================================================================================
           CIVICSENSE PHASE 4B — M4B.3 IMPLEMENTATION VERDICT
==================================================================================
  FASTAPI ENDPOINTS MOUNTED:        POST /api/v1/similarity/score
                                    POST /api/v1/similarity/rank
  EMBEDDING MODEL:                  all-MiniLM-L6-v2 (Cached Singleton)
  VISION SAFETY GATING:             ENFORCED (UNUSABLE, IRRELEVANT, Conf < 0.60)
  NEW SIMILARITY TESTS:             23 / 23 Passed
  FULL PYTHON SUITE:                92 / 92 Passed
  NODE.JS REGRESSION SUITE:         66 / 66 Passed
  FRONTEND COMPATIBILITY:           VERIFIED (Clean lint & build)
  EXPRESS ISOLATION:                PRESERVED (Zero unapproved Express routes)
----------------------------------------------------------------------------------
  FINAL STATUS:                     READY FOR M4B.4
==================================================================================
```
