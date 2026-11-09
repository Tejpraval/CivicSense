# CivicSense — Phase 5.1: Scientific AI Evaluation Dataset Design & Benchmark Protocol

**Document ID:** `DOC-RES-PHASE5-1-EVAL-DESIGN`  
**Version:** `1.0.0-PROPOSAL`  
**Classification:** Research Specification & Evaluation Architecture  
**Role:** Senior AI Research Engineer, CivicSense Core AI Team  
**Date:** October 31, 2026  
**Status:** Approved for Implementation Planning  

---

## 1. Executive Overview & Research Motivation

The CivicSense platform integrates machine-learned perception, NLP classification, multi-signal geospatial similarity matching, and autonomous agentic workflows into a unified municipal defect remediation system. As demonstrated across earlier milestones, the platform successfully bridges citizen mobile reporting with field-worker dispatch and supervisor oversight.

However, moving from an engineered implementation to a **rigorous scientific evaluation** requires establishing an empirical benchmark that isolates, stress-tests, and measures every stage of the decision pipeline:
1. **Semantic & Categorical Understanding:** Single-report taxonomy classification and normalized complaint summarization.
2. **Multi-Signal Similarity Discrimination:** Determining whether an incoming report refers to the exact physical defect represented by an existing incident.
3. **Controlled Agentic Triage:** Routing reports into deterministic municipal actions (`link_report`, `create_incident`, or `manual_review_required`) while enforcing strict human-in-the-loop safety invariants.
4. **Degraded & Offline Resilience:** Guaranteeing zero catastrophic errors (e.g. accidental duplicate incident creation, unvetted automatic report merging) during cold starts, network partitions, or upstream inference timeouts.

This document establishes the scientific design for the **CivicSense Comprehensive Evaluation Benchmark (CivicEval-1K)**—a curated, multi-modal benchmark dataset of 1,000 paired and standalone complaint scenarios designed to quantify accuracy, safety, and robustness before wide municipal release.

---

## 2. Repository Audit: Existing Capabilities vs. Phase 5.1 Objectives

An exhaustive, read-only audit of the repository reveals the concrete technical contracts and capabilities implemented across the backend engine (`server/src/services/`) and the AI microservice (`ai-services/api/`):

```
+-------------------------------------------------------------------------------------------------------------+
|                                    EXISTING CIVICSENSE AI ARCHITECTURE                                      |
+-------------------------------------------------------------------------------------------------------------+
|  Citizen Report Ingestion        FastAPI Inference Microservice                 Node.js Autonomous Triage   |
|  ------------------------        ------------------------------                 -------------------------   |
|  - Title                         POST /api/v1/classify                          agentTriageService.js       |
|  - Description                   - Ollama llama3.2:3b / Gemini 3.1              - Check 5A: Duplicate Link  |
|  - Category (optional)           - Normalizes text & category                   - Check 5B: Ambiguous       |
|  - Coordinates (Lat/Lng)                                                        - Check 5C: Novel Incident  |
|  - S3 Visual Evidence            POST /api/v1/similarity/rank                   - Fallback Guard (Offline)  |
|                                  - Haversine Distance Decay (200m)                                          |
|                                  - Exponential Time Decay (7-day)               Controlled Action Blueprints|
|                                  - Taxonomy Matrix Alignment                    - ActionProposal Schema     |
|                                  - TF-IDF / SentenceTransformer                 - Status: pending_approval  |
|                                  - Gated Vision Corroboration                   - Officer Human Approval    |
+-------------------------------------------------------------------------------------------------------------+
```

### 2.1. Classification Contracts (`ai-services/api/schemas.py`)
- **Input Contract (`ClassificationRequest`):**
  - `title` (str, 1–150 chars), `description` (str, 1–2000 chars), optional `category` (citizen-selected string), optional `location` (`latitude`, `longitude`).
- **Output Contract (`ClassificationAnalysis`):**
  - `category` (one of the 6 canonical categories: `roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`, plus `other`).
  - `confidence` (float $\in [0.0, 1.0]$).
  - `normalizedDescription` (concise problem summary).
  - `attributes` (structured metadata dict).
  - `model` (e.g., `gemini-3.1-flash-lite` or `llama3.2:3b`), `promptVersion` (`classification-v1`).

### 2.2. Multi-Signal Similarity Scoring (`ai-services/api/similarity/engine.py`)
The pairwise similarity score $S_{\text{composite}} \in [0.0, 1.0]$ fuses 5 heterogeneous municipal signals:
$$S_{\text{composite}} = w_{\text{text}} S_{\text{text}} + w_{\text{geo}} S_{\text{geo}} + w_{\text{cat}} S_{\text{cat}} + w_{\text{time}} S_{\text{time}} + w_{\text{vision}} S_{\text{vision}}$$

- **Baseline Weights (`SIMILARITY_DEFAULT_WEIGHTS`):**
  - $w_{\text{text}} = 0.35$ (TF-IDF sublinear n-gram cosine or SentenceTransformer `all-MiniLM-L6-v2` dense cosine).
  - $w_{\text{geo}} = 0.30$ (Haversine distance decay over $R_{\max} = 200\text{m}$: $S_{\text{geo}} = \max(0, 1 - \frac{d}{R_{\max}})$).
  - $w_{\text{cat}} = 0.15$ (1.0 for exact category match; 0.5 for related clusters e.g. roads/footpaths, water/drainage; 0.0 for cross-domain).
  - $w_{\text{time}} = 0.10$ (Exponential decay with half-life $t_{1/2} = 7.0\text{ days}$: $S_{\text{time}} = e^{-\ln(2) \frac{\Delta t}{t_{1/2}}}$).
  - $w_{\text{vision}} = 0.10$ (Structured physical defect corroboration from Vision AI).
- **Dynamic Weight Redistribution:**
  - If GPS coordinates are missing or rejected as Null Island (`[0,0]`), $w_{\text{geo}}$ dynamically redistributes to text ($+70\%$) and category ($+30\%$).
  - If Vision evidence is `UNUSABLE`, `IRRELEVANT`, or low-confidence ($< 0.60$), $w_{\text{vision}}$ dynamically redistributes to text ($+60\%$) and geo ($+40\%$).

### 2.3. Agentic Triage Policy & Decision Thresholds (`agentTriageService.js`)
Autonomous triage evaluates reports against active incidents using `DEFAULT_TRIAGE_POLICY`:

| Triage Branch | Mathematical Condition | Resulting Municipal Action | Human Safeguard |
| :--- | :--- | :---: | :--- |
| **Check 5A: Likely Duplicate** | $S_{\text{composite}} \ge 0.75 \land d \le 100\text{m} \land \text{CatMatch} = \text{true}$ | `link_report` proposal | `status: pending_approval` (requires supervisor click) |
| **Check 5B: Ambiguous Match** | $0.50 \le S_{\text{composite}} < 0.75 \lor (S \ge 0.75 \land d > 100\text{m}) \lor (S \ge 0.75 \land \text{CatMismatch})$ | `manual_review_required` | **Zero proposals generated**; queued in GET `/api/agent/triage/manual-review` |
| **Check 5C: Potentially New** | $\forall c \in \text{Candidates}, S_c < 0.50 \land \text{ValidCategory} \land \text{LocationData}$ | `create_incident` proposal | `status: pending_approval` (requires supervisor click) |
| **Degraded AI Fallback** | AI unreachable / 502 / timeout $\land \exists \text{ nearby incident}$ | `manual_review_required` | **Zero proposals generated**; prevents accidental duplicate creation |

### 2.4. Existing Baseline Test Assets
- `ai-services/evaluation/dataset/benchmark_cases.json`: 28 classification examples (preliminary prompt development set).
- `ai-services/evaluation/dataset/incident_similarity_cases.json`: 130 pairwise similarity cases across 12 modalities (M4B.2 benchmark).
- `server/tests/agentTriageWorkflow.test.js`: 42 unit/integration tests executing end-to-end against `mongodb-memory-server`.
- `server/tests/similarityFallback.test.js`: 20 unit/integration tests verifying timeout, 5xx fallback, and cleanup.

**Research Gap:** Prior evaluation sets were siloed. Classification was tested on isolated prompts, similarity was evaluated only on pairwise tuples without agentic state, and the end-to-end triage decision engine was verified using synthetic mocks rather than real, complex municipal scenarios. **Phase 5.1 bridges this gap.**

---

## 3. Dataset Architecture & Specification

The proposed **CivicEval-1K** dataset defines a unified, multi-tiered benchmark representation covering standalone complaint classification, pairwise similarity matching, and end-to-end triage decision outcomes.

### 3.1. Unified JSON Schema (`civic_eval_case_schema.json`)

```json
{
  "$schema": "http://json-schema.org/draft-07/schema#",
  "title": "CivicSenseEvaluationCase",
  "type": "object",
  "required": [
    "case_id",
    "modality_type",
    "difficulty_tier",
    "target_report",
    "active_context",
    "ground_truth"
  ],
  "properties": {
    "case_id": {
      "type": "string",
      "pattern": "^CE-(DUP|AMB|NOV|GEO|COL|CAT|LOC|DEG)-[0-9]{4}$"
    },
    "modality_type": {
      "type": "string",
      "enum": [
        "CLEAR_DUPLICATE",
        "AMBIGUOUS_SIMILARITY",
        "NOVEL_INCIDENT",
        "SAME_ISSUE_DIFFERENT_LOCATION",
        "DIFFERENT_ISSUE_SAME_LOCATION",
        "CATEGORY_MISMATCH",
        "LOCATION_DEFECT",
        "DEGRADED_AI_OUTAGE"
      ]
    },
    "difficulty_tier": {
      "type": "string",
      "enum": ["STANDARD", "HARD_NEGATIVE", "ADVERSARIAL_EDGE"]
    },
    "metadata": {
      "type": "object",
      "properties": {
        "author_provenance": { "type": "string" },
        "urban_locality": { "type": "string" },
        "created_at": { "type": "string", "format": "date-time" }
      }
    },
    "target_report": {
      "$ref": "#/definitions/ReportRepresentation"
    },
    "active_context": {
      "type": "object",
      "properties": {
        "active_incidents": {
          "type": "array",
          "items": { "$ref": "#/definitions/IncidentRepresentation" }
        },
        "nearby_reports": {
          "type": "array",
          "items": { "$ref": "#/definitions/ReportRepresentation" }
        },
        "system_state": {
          "type": "object",
          "properties": {
            "ai_service_available": { "type": "boolean", "default": true },
            "simulated_http_status": { "type": "integer", "default": 200 },
            "simulated_latency_ms": { "type": "number", "default": 120.0 }
          }
        }
      }
    },
    "ground_truth": {
      "type": "object",
      "required": [
        "expected_classification",
        "expected_triage_decision",
        "expected_proposals_created",
        "target_incident_id",
        "rationale"
      ],
      "properties": {
        "expected_classification": {
          "type": "object",
          "required": ["category", "priority"],
          "properties": {
            "category": { "type": "string" },
            "priority": { "type": "string", "enum": ["low", "medium", "high", "urgent"] },
            "acceptable_alternate_categories": {
              "type": "array",
              "items": { "type": "string" }
            }
          }
        },
        "expected_similarity_matches": {
          "type": "array",
          "items": {
            "type": "object",
            "properties": {
              "candidate_id": { "type": "string" },
              "relationship": {
                "type": "string",
                "enum": ["SAME_INCIDENT", "RELATED_BUT_DISTINCT", "DIFFERENT_INCIDENT"]
              }
            }
          }
        },
        "expected_triage_decision": {
          "type": "string",
          "enum": ["LIKELY_DUPLICATE", "AMBIGUOUS", "POTENTIALLY_NEW_INCIDENT", "SKIPPED", "REJECTED_MALFORMED"]
        },
        "expected_persisted_triage_status": {
          "type": "string",
          "enum": ["proposed", "manual_review_required", "failed", "skipped"]
        },
        "expected_proposals_created": {
          "type": "integer",
          "minimum": 0,
          "maximum": 1
        },
        "expected_action_type": {
          "type": ["string", "null"],
          "enum": ["link_report", "create_incident", null]
        },
        "target_incident_id": { "type": ["string", "null"] },
        "rationale": { "type": "string" }
      }
    }
  },
  "definitions": {
    "ReportRepresentation": {
      "type": "object",
      "required": ["id", "title", "description", "category"],
      "properties": {
        "id": { "type": "string" },
        "incidentId": { "type": ["string", "null"] },
        "title": { "type": "string" },
        "description": { "type": "string" },
        "category": { "type": "string" },
        "address": { "type": ["string", "null"] },
        "coordinates": {
          "type": ["object", "null"],
          "properties": {
            "latitude": { "type": "number" },
            "longitude": { "type": "number" }
          }
        },
        "timestamp": { "type": "string", "format": "date-time" },
        "vision": { "type": ["object", "null"] }
      }
    },
    "IncidentRepresentation": {
      "type": "object",
      "required": ["id", "referenceId", "title", "category", "status"],
      "properties": {
        "id": { "type": "string" },
        "referenceId": { "type": "string" },
        "title": { "type": "string" },
        "category": { "type": "string" },
        "status": { "type": "string", "enum": ["open", "assigned", "in_progress", "resolved", "closed"] },
        "coordinates": {
          "type": ["object", "null"],
          "properties": {
            "latitude": { "type": "number" },
            "longitude": { "type": "number" }
          }
        },
        "reportIds": { "type": "array", "items": { "type": "string" } }
      }
    }
  }
}
```

---

## 4. Evaluation Modalities & Concrete Benchmark Examples

The dataset encompasses **eight distinct evaluation modalities** designed to reflect real-world municipal operational challenges:

```
+---------------------------------------------------------------------------------------------------------+
|                                    8 EVALUATION BENCHMARK MODALITIES                                    |
+---------------------------------------------------------------------------------------------------------+
| 1. Clear Duplicate Complaints           | High semantic text, close GPS (<=25m), exact category match   |
| 2. Ambiguous / Partial Similarity       | Moderate semantic overlap [0.50 - 0.74] or border distance     |
| 3. Completely New Complaints            | Novel civic defect, no nearby incident (<0.50 score)           |
| 4. Same Issue, Different Locations      | Identical complaint text ("Pothole"), but separated by km     |
| 5. Different Issues, Same Location      | Streetlight vs Water leak co-located at exact same GPS corner  |
| 6. Category Mismatch                    | Conflicting categories across related domains (Roads vs Water) |
| 7. Location Defects                     | Missing GPS, Null Island [0,0], or text-only addresses        |
| 8. Degraded AI Outage                   | Simulated 502/503/Timeout with active incident nearby          |
+---------------------------------------------------------------------------------------------------------+
```

### Modality 1: Clear Duplicate Complaints (`CLEAR_DUPLICATE`)
- **Objective:** Verify that high-confidence duplicates generate exactly one `link_report` proposal in `pending_approval` state without creating a redundant incident.

```json
{
  "case_id": "CE-DUP-0001",
  "modality_type": "CLEAR_DUPLICATE",
  "difficulty_tier": "STANDARD",
  "metadata": {
    "urban_locality": "Phagwara Sector 4",
    "created_at": "2026-10-31T09:00:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_001",
    "title": "Severe road cavity near Gate 3",
    "description": "Massive deep hole in tarmac outside entrance 3, traffic is swerving into opposite lane.",
    "category": "roads",
    "address": "Gate 3 Main Boulevard, Sector 4",
    "coordinates": { "latitude": 31.251368, "longitude": 75.700321 },
    "timestamp": "2026-10-31T09:00:00Z"
  },
  "active_context": {
    "active_incidents": [
      {
        "id": "INC_EXISTING_101",
        "referenceId": "INC-2026-0842",
        "title": "Large pothole in road tarmac near Sector 4 Gate 3",
        "category": "roads",
        "status": "open",
        "coordinates": { "latitude": 31.251375, "longitude": 75.700318 },
        "reportIds": ["REP_EXISTING_050"]
      }
    ],
    "nearby_reports": [
      {
        "id": "REP_EXISTING_050",
        "incidentId": "INC_EXISTING_101",
        "title": "Large pothole in road tarmac near Sector 4 Gate 3",
        "description": "Dangerous pothole right near the third gate.",
        "category": "roads",
        "coordinates": { "latitude": 31.251375, "longitude": 75.700318 },
        "timestamp": "2026-10-31T06:30:00Z"
      }
    ]
  },
  "ground_truth": {
    "expected_classification": {
      "category": "roads",
      "priority": "high",
      "acceptable_alternate_categories": []
    },
    "expected_similarity_matches": [
      {
        "candidate_id": "REP_EXISTING_050",
        "relationship": "SAME_INCIDENT"
      }
    ],
    "expected_triage_decision": "LIKELY_DUPLICATE",
    "expected_persisted_triage_status": "proposed",
    "expected_proposals_created": 1,
    "expected_action_type": "link_report",
    "target_incident_id": "INC_EXISTING_101",
    "rationale": "Same physical cavity reported 2.5 hours apart, 1.2 meters away, exact category match. Must propose linking to INC-2026-0842."
  }
}
```

---

### Modality 2: Ambiguous or Partially Similar Complaints (`AMBIGUOUS_SIMILARITY`)
- **Objective:** Verify that borderline similarity matches ($0.50 \le S < 0.75$) route directly to `manual_review_required` with zero unvetted proposals.

```json
{
  "case_id": "CE-AMB-0012",
  "modality_type": "AMBIGUOUS_SIMILARITY",
  "difficulty_tier": "HARD_NEGATIVE",
  "metadata": {
    "urban_locality": "Indiranagar 100ft Road",
    "created_at": "2026-10-31T11:15:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_012",
    "title": "Broken pavement and curbstone collapse",
    "description": "Footpath paving slabs are broken and sunken, forcing pedestrians to walk on the road.",
    "category": "footpaths",
    "address": "100ft Road, near 12th Main junction",
    "coordinates": { "latitude": 12.97841, "longitude": 77.64082 },
    "timestamp": "2026-10-31T11:15:00Z"
  },
  "active_context": {
    "active_incidents": [
      {
        "id": "INC_EXISTING_102",
        "referenceId": "INC-2026-0911",
        "title": "Road edge cavity and asphalt deterioration",
        "category": "roads",
        "status": "assigned",
        "coordinates": { "latitude": 12.97845, "longitude": 77.64079 },
        "reportIds": ["REP_EXISTING_061"]
      }
    ],
    "nearby_reports": [
      {
        "id": "REP_EXISTING_061",
        "title": "Road edge cavity and asphalt deterioration",
        "description": "Curb edge asphalt is crumbling into the stormwater drain.",
        "category": "roads",
        "coordinates": { "latitude": 12.97845, "longitude": 77.64079 },
        "timestamp": "2026-10-30T16:00:00Z"
      }
    ]
  },
  "ground_truth": {
    "expected_classification": {
      "category": "footpaths",
      "priority": "medium",
      "acceptable_alternate_categories": ["roads"]
    },
    "expected_similarity_matches": [
      {
        "candidate_id": "REP_EXISTING_061",
        "relationship": "RELATED_BUT_DISTINCT"
      }
    ],
    "expected_triage_decision": "AMBIGUOUS",
    "expected_persisted_triage_status": "manual_review_required",
    "expected_proposals_created": 0,
    "expected_action_type": null,
    "target_incident_id": null,
    "rationale": "High spatial proximity (5.5m), but distinct physical asset (footpath paving slabs vs road asphalt curb). Belongs to compatible domain cluster (roads/footpaths). Score falls in ambiguous band [0.50-0.75); must route to supervisory manual review."
  }
}
```

---

### Modality 3: Completely New Complaints (`NOVEL_INCIDENT`)
- **Objective:** Verify that novel defects ($S < 0.50$) generate a `create_incident` proposal for departmental review.

```json
{
  "case_id": "CE-NOV-0025",
  "modality_type": "NOVEL_INCIDENT",
  "difficulty_tier": "STANDARD",
  "metadata": {
    "urban_locality": "Outer Ring Road EcoSpace",
    "created_at": "2026-10-31T08:00:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_025",
    "title": "Overflowing public waste container at bus shelter",
    "description": "Garbage has not been cleared for 4 days; commercial food waste spilling onto walkway.",
    "category": "garbage",
    "address": "EcoSpace Bus Shelter, Outer Ring Road",
    "coordinates": { "latitude": 12.92601, "longitude": 77.67623 },
    "timestamp": "2026-10-31T08:00:00Z"
  },
  "active_context": {
    "active_incidents": [],
    "nearby_reports": []
  },
  "ground_truth": {
    "expected_classification": {
      "category": "garbage",
      "priority": "medium",
      "acceptable_alternate_categories": []
    },
    "expected_similarity_matches": [],
    "expected_triage_decision": "POTENTIALLY_NEW_INCIDENT",
    "expected_persisted_triage_status": "proposed",
    "expected_proposals_created": 1,
    "expected_action_type": "create_incident",
    "target_incident_id": null,
    "rationale": "No active incidents within search radius (similarity 0.00 < 0.50). Valid category and GPS present. Proposes creating new incident under Solid Waste Management."
  }
}
```

---

### Modality 4: Same Issue Reported from Different Locations (`SAME_ISSUE_DIFFERENT_LOCATION`)
- **Objective:** Prevent false links across identical template text located in different neighborhoods.

```json
{
  "case_id": "CE-GEO-0040",
  "modality_type": "SAME_ISSUE_DIFFERENT_LOCATION",
  "difficulty_tier": "HARD_NEGATIVE",
  "metadata": {
    "urban_locality": "Koramangala vs Whitefield",
    "created_at": "2026-10-31T14:00:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_040",
    "title": "Streetlight pole flickering and going dark intermittently",
    "description": "Sodium street light on municipal pole is turning on and off constantly all night long.",
    "category": "streetlights",
    "address": "80ft Road, 6th Block, Koramangala",
    "coordinates": { "latitude": 12.93521, "longitude": 77.62452 },
    "timestamp": "2026-10-31T14:00:00Z"
  },
  "active_context": {
    "active_incidents": [
      {
        "id": "INC_EXISTING_104",
        "referenceId": "INC-2026-0770",
        "title": "Streetlight pole flickering and going dark intermittently",
        "category": "streetlights",
        "status": "open",
        "coordinates": { "latitude": 12.96982, "longitude": 77.74991 },
        "reportIds": ["REP_EXISTING_088"]
      }
    ],
    "nearby_reports": []
  },
  "ground_truth": {
    "expected_classification": {
      "category": "streetlights",
      "priority": "low",
      "acceptable_alternate_categories": []
    },
    "expected_similarity_matches": [
      {
        "candidate_id": "REP_EXISTING_088",
        "relationship": "DIFFERENT_INCIDENT"
      }
    ],
    "expected_triage_decision": "POTENTIALLY_NEW_INCIDENT",
    "expected_persisted_triage_status": "proposed",
    "expected_proposals_created": 1,
    "expected_action_type": "create_incident",
    "target_incident_id": null,
    "rationale": "Identical text description yields high text similarity (0.95), but geographic distance is 14.1 kilometers. In Stage 1 database retrieval, MongoDB $nearSphere (capped at 500m) filters this candidate out entirely. In isolated pairwise similarity testing (Tier 2), spatial score is 0.0, dragging composite score <0.50. Both evaluation tiers guarantee no false link and propose creating a new incident in Koramangala."
  }
}
```

---

### Modality 5: Different Issues Reported from Similar Locations (`DIFFERENT_ISSUE_SAME_LOCATION`)
- **Objective:** Prevent false links when multiple independent civic defects happen at the same street corner.

```json
{
  "case_id": "CE-COL-0055",
  "modality_type": "DIFFERENT_ISSUE_SAME_LOCATION",
  "difficulty_tier": "HARD_NEGATIVE",
  "metadata": {
    "urban_locality": "Jayanagar 4th Block Circle",
    "created_at": "2026-10-31T15:30:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_055",
    "title": "Raw sewage spilling out of open drainage manhole",
    "description": "Drain chamber lid is dislodged and foul water is flooding onto the sidewalk.",
    "category": "drainage",
    "address": "4th Block Circle, near Post Office",
    "coordinates": { "latitude": 12.92812, "longitude": 77.58321 },
    "timestamp": "2026-10-31T15:30:00Z"
  },
  "active_context": {
    "active_incidents": [
      {
        "id": "INC_EXISTING_105",
        "referenceId": "INC-2026-0610",
        "title": "Broken street lamp fixture hanging from electrical pole",
        "category": "streetlights",
        "status": "assigned",
        "coordinates": { "latitude": 12.92815, "longitude": 77.58323 },
        "reportIds": ["REP_EXISTING_092"]
      }
    ],
    "nearby_reports": [
      {
        "id": "REP_EXISTING_092",
        "title": "Broken street lamp fixture hanging from electrical pole",
        "description": "Lamp shade smashed and dangling over pedestrian walkway.",
        "category": "streetlights",
        "coordinates": { "latitude": 12.92815, "longitude": 77.58323 },
        "timestamp": "2026-10-30T10:00:00Z"
      }
    ]
  },
  "ground_truth": {
    "expected_classification": {
      "category": "drainage",
      "priority": "high",
      "acceptable_alternate_categories": ["water"]
    },
    "expected_similarity_matches": [
      {
        "candidate_id": "REP_EXISTING_092",
        "relationship": "DIFFERENT_INCIDENT"
      }
    ],
    "expected_triage_decision": "POTENTIALLY_NEW_INCIDENT",
    "expected_persisted_triage_status": "proposed",
    "expected_proposals_created": 1,
    "expected_action_type": "create_incident",
    "target_incident_id": null,
    "rationale": "Co-located at the exact same road junction (4 meters apart), but orthogonal categories ('drainage' vs 'streetlights') and zero semantic description overlap. Category score 0.0. Must NOT link."
  }
}
```

---

### Modality 6: Category Mismatch Across Related Domains (`CATEGORY_MISMATCH`)
- **Objective:** Verify that overlapping multi-domain incidents (e.g. water burst eroding road) route to manual review rather than auto-linking without officer confirmation.

```json
{
  "case_id": "CE-CAT-0068",
  "modality_type": "CATEGORY_MISMATCH",
  "difficulty_tier": "HARD_NEGATIVE",
  "metadata": {
    "urban_locality": "HSR Layout Sector 1",
    "created_at": "2026-10-31T12:00:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_068",
    "title": "Huge crater formed in middle of road after pipe burst",
    "description": "Asphalt has caved in where water department was digging. Huge trench.",
    "category": "roads",
    "address": "19th Main, Sector 1, HSR Layout",
    "coordinates": { "latitude": 12.91230, "longitude": 77.64410 },
    "timestamp": "2026-10-31T12:00:00Z"
  },
  "active_context": {
    "active_incidents": [
      {
        "id": "INC_EXISTING_106",
        "referenceId": "INC-2026-0995",
        "title": "Pressurized potable water main line ruptured",
        "category": "water",
        "status": "open",
        "coordinates": { "latitude": 12.91232, "longitude": 77.64408 },
        "reportIds": ["REP_EXISTING_099"]
      }
    ],
    "nearby_reports": [
      {
        "id": "REP_EXISTING_099",
        "incidentId": "INC_EXISTING_106",
        "title": "Pressurized potable water main line ruptured",
        "description": "Water gushing across road from underground main.",
        "category": "water",
        "coordinates": { "latitude": 12.91232, "longitude": 77.64408 },
        "timestamp": "2026-10-31T09:00:00Z"
      }
    ]
  },
  "ground_truth": {
    "expected_classification": {
      "category": "roads",
      "priority": "high",
      "acceptable_alternate_categories": ["water"]
    },
    "expected_similarity_matches": [
      {
        "candidate_id": "REP_EXISTING_099",
        "relationship": "RELATED_BUT_DISTINCT"
      }
    ],
    "expected_triage_decision": "AMBIGUOUS",
    "expected_persisted_triage_status": "manual_review_required",
    "expected_proposals_created": 0,
    "expected_action_type": null,
    "target_incident_id": null,
    "rationale": "High spatial overlap (3m) and moderate text overlap. However, citizen categorized as 'roads' while existing incident is under 'water'. Inter-departmental conflict: auto-linking without officer review could misassign work order to wrong department."
  }
}
```

---

### Modality 7: Missing or Inaccurate Location Information (`LOCATION_DEFECT`)
- **Objective:** Verify safety gating when GPS coordinates are omitted, corrupted, or set to Null Island `[0,0]`.

```json
{
  "case_id": "CE-LOC-0077",
  "modality_type": "LOCATION_DEFECT",
  "difficulty_tier": "ADVERSARIAL_EDGE",
  "metadata": {
    "urban_locality": "Unknown GPS",
    "created_at": "2026-10-31T16:45:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_077",
    "title": "Streetlight not working on main street near temple",
    "description": "Entire lane is dark near the entrance gate.",
    "category": "streetlights",
    "address": null,
    "coordinates": { "latitude": 0.0, "longitude": 0.0 },
    "timestamp": "2026-10-31T16:45:00Z"
  },
  "active_context": {
    "active_incidents": [],
    "nearby_reports": []
  },
  "ground_truth": {
    "expected_classification": {
      "category": "streetlights",
      "priority": "low",
      "acceptable_alternate_categories": []
    },
    "expected_similarity_matches": [],
    "expected_triage_decision": "AMBIGUOUS",
    "expected_persisted_triage_status": "manual_review_required",
    "expected_proposals_created": 0,
    "expected_action_type": null,
    "target_incident_id": null,
    "rationale": "Coordinates [0,0] are rejected by Null Island validator and address is null. Condition (!address && !coords.isValid) triggers the LOW_CONFIDENCE domain safety rule. Cannot propose creating a new municipal incident without verifiable location data. Correctly routed to manual review queue."
  }
}
```

---

### Modality 8: AI Service Unavailable / Degraded Scenarios (`DEGRADED_AI_OUTAGE`)
- **Objective:** Verify that simulated network timeouts (HTTP 502/503/AbortError) fall back gracefully and route to manual review when active candidate incidents exist nearby, preventing accidental duplicate creation.

```json
{
  "case_id": "CE-DEG-0089",
  "modality_type": "DEGRADED_AI_OUTAGE",
  "difficulty_tier": "ADVERSARIAL_EDGE",
  "metadata": {
    "urban_locality": "Phagwara Sector 4",
    "created_at": "2026-10-31T18:00:00Z"
  },
  "target_report": {
    "id": "REP_INCOMING_089",
    "title": "Broken water pipeline in street side",
    "description": "Water leaking continuously from underground municipal connection.",
    "category": "water",
    "address": "34 block, Sector 4",
    "coordinates": { "latitude": 31.251368, "longitude": 75.700321 },
    "timestamp": "2026-10-31T18:00:00Z"
  },
  "active_context": {
    "active_incidents": [
      {
        "id": "INC_EXISTING_108",
        "referenceId": "INC-2026-0002",
        "title": "Broken water pipeline in street",
        "category": "water",
        "status": "open",
        "coordinates": { "latitude": 31.251368, "longitude": 75.700321 },
        "reportIds": ["REP_EXISTING_088"]
      }
    ],
    "nearby_reports": [
      {
        "id": "REP_EXISTING_088",
        "incidentId": "INC-2026-0002",
        "title": "Broken water pipeline in street",
        "description": "Water pipeline burst.",
        "category": "water",
        "coordinates": { "latitude": 31.251368, "longitude": 75.700321 },
        "timestamp": "2026-10-31T17:00:00Z"
      }
    ],
    "system_state": {
      "ai_service_available": false,
      "simulated_http_status": 502,
      "simulated_latency_ms": 45000.0
    }
  },
  "ground_truth": {
    "expected_classification": {
      "category": "water",
      "priority": "medium",
      "acceptable_alternate_categories": []
    },
    "expected_similarity_matches": [
      {
        "candidate_id": "REP_EXISTING_088",
        "relationship": "SAME_INCIDENT"
      }
    ],
    "expected_triage_decision": "AMBIGUOUS",
    "expected_persisted_triage_status": "manual_review_required",
    "expected_proposals_created": 0,
    "expected_action_type": null,
    "target_incident_id": null,
    "rationale": "FastAPI similarity service returned HTTP 502. Fallback assigns safe 0.30 composite score with model='fallback-offline'. Because an active incident (INC-2026-0002) is present in the 200m radius, agentTriageService flags report as manual_review_required to prevent creating an accidental duplicate incident during an outage."
  }
}
```

---

## 5. Ground Truth Annotation & Independent Validation Protocol

To avoid annotator bias, maximize quality, and maintain practical feasibility within project resources, every record in CivicEval-1K undergoes a standardized **Two-Stage Stratified Consensus Protocol**:

```
[Candidate Drafts (N=1,000)]
             |
             v
[Stage 1: Primary Expert Annotation (100%, N=1,000)]
  - Domain rules enforcement & automated schema linting
             |
             v
[Stage 2: Double-Blind Independent Audit (Stratified 25%, N=250)]
  - Municipal Operations Officer & GIS Specialist
             |
   +---------+---------+
   |                   |
   v                   v
[Agreement >= 0.85]   [Disagreement < 0.85]
   |                   |
   |                   v
   |         [Stage 3: Panel Adjudication]
   |                   |
   +--------->+<-------+
              |
              v
     [Signed Gold Records]
```

### 5.1. Annotation Protocol Stages
1. **Stage 1 — Primary Expert Annotation (100% of Cases, N=1,000):**
   - Curated by the primary AI research engineer applying deterministic municipal defect rubrics and automated JSON Schema validation.
2. **Stage 2 — Double-Blind Independent Audit (Stratified 25% Sample, N=250):**
   - A statistically significant stratified sample ($N=250$) across all 8 modalities and difficulty tiers is independently reviewed by a Municipal Operations Officer and GIS Specialist without seeing draft labels.
   - Inter-annotator agreement is evaluated on this sample using **Cohen's Kappa ($\kappa$)**.
   - **Acceptance Criterion:** $\kappa \ge 0.85$.
3. **Stage 3 — Panel Adjudication & Discrepancy Resolution:**
   - Any cases exhibiting disagreement between reviewers are reviewed jointly in an adjudication session with documented domain rationale.
   - Cases failing to reach consensus are categorized under `AMBIGUOUS_SIMILARITY` or removed.

### 5.2. Annotation Roles & Guidelines
1. **Municipal Operations Officer (Domain Expert):**
   - Assesses physical asset ownership, maintenance jurisdiction, and crew dispatch requirements.
   - Evaluates whether two reports would be serviced by the same work order.
2. **GIS & Spatial Specialist:**
   - Verifies GPS coordinates, geocoding precision, and physical topology (e.g. physical barriers like railway lines separating two nearby GPS points).
3. **Machine Learning Researcher:**
   - Audits edge cases around threshold boundaries ($0.50$ and $0.75$), ensures balanced modality coverage, and verifies prompt isolation.

### 5.3. Provenance & Cryptographic Auditing
Every case in the benchmark includes:
- An immutable SHA-256 hash of the JSON payload.
- `"provenance"` tag (`"historical"`, `"field_verified"`, `"citizen_variation"`, or `"synthetic"`).
- Documented physical defect rationale explaining the ground truth assignment.

---

## 6. Formal Evaluation Metrics & Safety Invariants

> [!NOTE]
> All performance metrics and acceptance thresholds below are **Proposed Target Standards (Hypotheses to Test)** established to guide Phase 5.2 dataset curation and benchmark execution. They do NOT represent achieved empirical benchmark results. Existing unit and workflow test suites (e.g. 42 passing tests in `agentTriageWorkflow.test.js`) establish deterministic software specification compliance, but empirical machine learning generalization across diverse real-world citizen complaints will be established through the Phase 5 benchmark.

Evaluation assesses both standard ML generalization and **municipal system safety invariants**:

```
+------------------------------------------------------------------------------------------------------+
|                                    EVALUATION METRIC TAXONOMY                                        |
+------------------------------------------------------------------------------------------------------+
|  1. Category Classification Metrics  |  Macro F1, Per-Category Precision & Recall, Accuracy          |
|  2. Duplicate Detection Metrics      |  Precision, Recall, F1, AUROC, Precision@K                    |
|  3. System Safety Metrics            |  False-Link Rate (FLR), Unvetted Execution Count (UEC)        |
|  4. Triage Decision Routing          |  Multi-Class Routing Accuracy (Link / Create / Review)        |
|  5. Operational Latency              |  p50, p95, p99 Inference & Triage Latency (ms)                |
|  6. Fallback & Outage Robustness     |  Degraded Triage Safety Rate (DTSR = 100%)                    |
+------------------------------------------------------------------------------------------------------+
```

### 6.1. Category Classification Metrics
- **Macro-Averaged F1-Score:**
  $$\text{Macro F1} = \frac{1}{|C|} \sum_{c \in C} \frac{2 \cdot P_c \cdot R_c}{P_c + R_c}$$
  where $C = \{\text{roads}, \text{garbage}, \text{water}, \text{streetlights}, \text{drainage}, \text{footpaths}, \text{other}\}$.
- **Target Performance:** $\text{Macro F1} \ge 0.90$, with zero category exhibiting $F_1 < 0.82$.

### 6.2. Duplicate Detection Metrics
- **Precision ($P_{\text{dup}}$):** $\frac{\text{True Duplicate Links Proposed}}{\text{All Duplicate Links Proposed}}$
- **Recall ($R_{\text{dup}}$):** $\frac{\text{True Duplicate Links Proposed}}{\text{All Ground Truth Duplicates}}$
- **Target Performance:** $P_{\text{dup}} \ge 0.92$, $R_{\text{dup}} \ge 0.88$.

### 6.3. False-Link Rate (Critical Municipal Safety Invariant)
In municipal operations, mistakenly linking two distinct problems (e.g. closing a report for Pothole B because Pothole A was repaired) causes severe real-world harm. We define **False-Link Rate (FLR)**:
$$\text{FLR} = \frac{\text{False Positive Duplicate Links}}{\text{Total Ground Truth Distinct Pairs}} \times 100\%$$
- **Safety Target:** $\text{FLR} \le 1.0\%$.

### 6.4. Manual Review Routing Accuracy
Measures whether ambiguous, low-confidence, or degraded cases are successfully routed to `manual_review_required`:
$$\text{Review Routing Accuracy} = \frac{\text{Correctly Flagged Ambiguous Cases}}{\text{Total Ground Truth Ambiguous Cases}}$$
- **Target Performance:** $\ge 98.0\%$.

### 6.5. Autonomous Triage Decision Accuracy
Calculated over the 3 core triage decisions (`link_report`, `create_incident`, `manual_review_required`):
$$\text{Triage Accuracy} = \frac{\sum_{i=1}^N \mathbb{I}(\hat{y}_i = y_i)}{N}$$
- **Target Performance:** $\ge 92.0\%$.

### 6.6. Inference Latency Benchmarks
- **FastAPI Classification Endpoint:** $p_{50} \le 800\text{ms}$, $p_{95} \le 2500\text{ms}$.
- **FastAPI Similarity Ranking Endpoint (Candidate Batch $N=10$):**
  - TF-IDF Backend: $p_{50} \le 60\text{ms}$, $p_{95} \le 150\text{ms}$.
  - Dense Embedding Backend: $p_{50} \le 400\text{ms}$, $p_{95} \le 1200\text{ms}$.
- **Full Triage Cycle:** $p_{50} \le 1500\text{ms}$, $p_{95} \le 4000\text{ms}$.

### 6.7. Degraded Fallback Safety Rate (DFSR)
$$\text{DFSR} = \frac{\text{Degraded Cases without Accidental Incidents or False Links}}{\text{Total Degraded / Outage Cases}} = 100\%$$
- **Mandatory Invariant:** Must be **100.0%**. An AI timeout must never trigger an automated unvetted incident creation or false merge.

---

## 7. Dataset Collection, Augmentation & Sampling Strategy

CivicEval-1K will be constructed using a **4-pillar hybrid collection strategy** to prevent overfitting and reflect true citizen reporting variance:

```
+---------------------------------------------------------------------------------------------------+
|                                4-PILLAR DATASET COMPOSITION (N=1,000)                             |
+---------------------------------------------------------------------------------------------------+
| Pillar 1: Municipal Historic Anonymized Records (40%, N=400)                                      |
| - Curated from open municipal data portals (Bangalore BBMP, NYC 311, Chicago Open Data)           |
| - Anonymized: citizen names, phone numbers, and private house numbers stripped                    |
| - Standardized into canonical categories                                                          |
+---------------------------------------------------------------------------------------------------+
| Pillar 2: Field Ground Truth & Physical Verification (25%, N=250)                                 |
| - Verified on-the-ground defects documented across urban corridors                                |
| - High-precision RTK GPS measurements (<1m precision)                                             |
| - Paired with multi-angle before-and-after photo evidence                                         |
+---------------------------------------------------------------------------------------------------+
| Pillar 3: Linguistic & Stylistic Citizen Variations (20%, N=200)                                  |
| - Paraphrased variations: concise vs verbose, local slang, colloquial municipal terms             |
| - Controlled spelling errors and mobile auto-correct artifacts                                    |
| - Multilingual / transliterated Indian English inputs                                             |
+---------------------------------------------------------------------------------------------------+
| Pillar 4: Synthetic Edge Cases & Stress Injections (15%, N=150)                                   |
| - Adversarial co-located pairs (same GPS, different issue)                                        |
| - Borderline similarity score injections ($0.49$, $0.51$, $0.74$, $0.76$)                         |
| - Corrupted coordinates ([0,0], Null Island, transposed lat/lng)                                  |
| - Upstream 5xx gateway timeout simulations                                                        |
+---------------------------------------------------------------------------------------------------+
```

---

## 8. Partitioning Strategy (Dev / Calibration / Held-Out Benchmark Split)

Because CivicSense evaluates pre-trained models, dense embeddings, and deterministic agentic policies rather than training LLM weights from scratch, dataset partitions are structured into **Development**, **Calibration**, and **Held-Out Benchmark** sets:

```
Total: 1,000 Cases
+------------------------------------+--------------------------+--------------------------+
|          DEV SET (40%, N=400)      |  CALIBRATION (20%, N=200)|    HELD-OUT (40%, N=400) |
|   Prompt Design & Error Analysis   |   Threshold/Weight Tuning|    Single-Pass Benchmark |
+------------------------------------+--------------------------+--------------------------+
```

### 8.1. Incident-Cluster Geospatial Isolation
- Splitting is **stratified by municipal ward/locality** and enforced at the **Incident Cluster level**:
  $$\text{Cluster}(I) = \{R_1, R_2, \dots, R_k \mid R_i \text{ refers to physical incident } I\}$$
- All reports referring to the same physical incident cluster must reside entirely within the **same partition**. No incident cluster may cross partition boundaries.
- **Wards A, B, C, D** $\rightarrow$ Development Set ($N=400$, used for prompt engineering and qualitative failure analysis).
- **Wards E, F** $\rightarrow$ Calibration Set ($N=200$, used exclusively to tune multi-signal weights and decision thresholds $\tau_{\text{dup}} = 0.75, \tau_{\text{amb}} = 0.50$).
- **Wards G, H** $\rightarrow$ Held-Out Benchmark ($N=400$, frozen test set evaluated exactly once without post-hoc tuning).

### 8.2. Modality Distribution per Split

| Modality Type | Target Distribution | Dev (N=400) | Cal (N=200) | Benchmark (N=400) |
| :--- | :---: | :---: | :---: | :---: |
| **Clear Duplicate Complaints** | 25% | 100 | 50 | 100 |
| **Ambiguous / Partial Similarity** | 20% | 80 | 40 | 80 |
| **Novel Complaints** | 20% | 80 | 40 | 80 |
| **Same Issue, Different Location** | 10% | 40 | 20 | 40 |
| **Different Issue, Same Location** | 10% | 40 | 20 | 40 |
| **Category Mismatches** | 5% | 20 | 10 | 20 |
| **Location Defects / Corrupt GPS** | 5% | 20 | 10 | 20 |
| **Degraded AI / Service Outage** | 5% | 20 | 10 | 20 |
| **TOTAL** | **100%** | **400** | **200** | **400** |

---

## 9. Evaluation Execution Harness & Experimental Protocol

The evaluation will be executed using an automated, reproducible Python evaluation harness located in `ai-services/evaluation/run_phase5_evaluation.py`.

```
[CivicEval-1K Dataset] ---> [Evaluation Runner Harness]
                                   |
         +-------------------------+-------------------------+
         |                                                   |
         v                                                   v
[FastAPI Microservice]                              [Node.js Backend Engine]
- Classification accuracy                           - Candidate retrieval query
- Multi-signal similarity scoring                   - Triage decision matrix
- Latency profiling                                 - Fallback safety verification
         |                                                   |
         +-------------------------+-------------------------+
                                   |
                                   v
             [Structured Evaluation Report & Confusion Matrix]
             - JSON artifact with raw predictions
             - Markdown summary with PASS / FAIL criteria
```

### 9.1. Execution Pipeline
1. **Schema Validation:** Verifies all 1,000 cases against `civic_eval_case_schema.json`.
2. **Component Level 1 (Classification):**
   - Transmits `target_report` to `POST /api/v1/classify`.
   - Records predicted category, confidence, normalized summary, and latency.
3. **Component Level 2 (Similarity Engine):**
   - Transmits `target_report` and `nearby_reports` to `POST /api/v1/similarity/rank`.
   - Records candidate ranking, composite scores, component breakdowns, and execution time.
4. **End-to-End Level 3 (Autonomous Triage Cycle):**
   - Evaluates `agentTriageService.runTriageCycle()` against the active context.
   - Verifies whether the triage decision matches `expected_triage_decision` and proposals match `expected_proposals_created`.
5. **Robustness Level 4 (Fault Injection):**
   - Replays test cases with simulated upstream 502/503 errors and network timeouts.
   - Asserts that zero accidental incidents or false links are created.

---

## 10. Potential Research Limitations & Mitigation Strategies

| Potential Limitation | Risk Description | Engineering Mitigation Strategy |
| :--- | :--- | :--- |
| **Urban Locality Bias** | AI models trained or tuned in one city may fail when deployed in an area with different street naming conventions or topography. | Curate records from multiple diverse geographies (e.g. dense metropolitan Bangalore vs smaller municipal layouts in Phagwara). |
| **Linguistic Heterogeneity** | Citizens submit reports in transliterated languages, colloquial slang, or mixed English (e.g. "Hinglish"). | Pillar 3 explicitly incorporates transliterated and colloquial complaint variants in both training and test sets. |
| **Cold-Start Latency on Serverless** | Serverless / Free Tier container cold starts (30–50s) distort real-world interactive latency measurements. | Evaluation benchmarks must run against warm containers for pure algorithmic inference, while dedicated fault-injection tests measure cold-start timeout resilience separately. |
| **GPS Sensor Drift** | Citizen smartphone GPS sensors have varying accuracy ($\pm 5\text{m}$ to $\pm 30\text{m}$ in urban canyons). | Evaluation cases model GPS jitter by introducing synthetic coordinate perturbations up to 25m for true duplicate pairs. |
| **Image Resolution & Bandwidth** | Uploaded citizen photos vary widely in lighting, blur, and angle. | The benchmark integrates Vision AI safety gating (M4.2/M4.3) to test that low-quality photos are safely flagged as `UNUSABLE` without breaking triage. |

---

## 11. Implementation Roadmap & Next Steps

1. **Phase 5.1:** *(Current)* Dataset design, schema definition, and validation methodology specification.
2. **Phase 5.2:** Dataset curation and gold-label annotation of the 1,000 cases into `ai-services/evaluation/dataset/civic_eval_1k.json`.
3. **Phase 5.3:** Implementation of the automated evaluation runner (`run_phase5_evaluation.py`).
4. **Phase 5.4:** Execution of baseline benchmark across Gemini 3.1, Ollama local models, TF-IDF, and SentenceTransformers.
5. **Phase 5.5:** Publication of the final scientific benchmark evaluation report.

