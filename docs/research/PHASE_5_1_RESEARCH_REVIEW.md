# CivicSense Phase 5.1 — Independent Research Design Review & Technical Audit

**Document ID:** `DOC-RES-PHASE5-1-REVIEW`  
**Reviewer:** Independent AI Research Reviewer (External Audit Persona)  
**Target Document:** [`docs/research/PHASE_5_1_EVALUATION_DATASET_DESIGN.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_1_EVALUATION_DATASET_DESIGN.md)  
**Date:** October 31, 2026  
**Status:** Audit Completed — Conditional Go with Revisions  

---

## 1. Executive Summary & Review Scope

This audit evaluates the scientific validity, methodological soundness, and technical consistency of the proposed **CivicSense Phase 5.1 AI Evaluation Dataset Design (CivicEval-1K)**.

The objective of Phase 5.1 is to establish a rigorous evaluation protocol to benchmark:
1. Municipal complaint classification and priority assignment.
2. Multi-signal incident similarity matching.
3. Autonomous agentic triage decisions (`link_report`, `create_incident`, `manual_review_required`).
4. Degraded/offline AI resilience.

### High-Level Verdict: **CONDITIONAL GO FOR PHASE 5.2**
The proposed design is architecturally comprehensive and accurately captures the multi-signal nature of CivicSense. However, the audit identified **four critical technical inconsistencies with the actual backend codebase** and **three methodological flaws regarding ground-truth definitions and dataset partitioning**. 

This document details these findings, specifies exact corrections, and provides an authoritative revised evaluation methodology before dataset generation in Phase 5.2 begins.

---

## 2. Critical Findings & Technical Inconsistencies

A line-by-line audit of the proposed evaluation examples against the actual backend implementation ([`server/src/services/agentTriageService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/agentTriageService.js), [`server/src/services/incidentService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/incidentService.js), and [`ai-services/api/similarity/engine.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/api/similarity/engine.py)) revealed four direct contradictions:

```
+---------------------------------------------------------------------------------------------------------+
|                                    TECHNICAL INCONSISTENCY SUMMARY                                      |
+---------------------------------------------------------------------------------------------------------+
| Issue 1: Missing Candidate incidentId Breaks Triage Candidate Filtering                                 |
|          In CE-DUP-0001, nearby candidate report omitted incidentId; agentTriageService ignores it.     |
| Issue 2: Two-Stage Spatial Pre-filter Contradiction in CE-GEO-0040                                      |
|          14.1 km pair is pre-filtered by MongoDB $nearSphere (500m); never scored by similarity engine. |
| Issue 3: Location Defect Decision Inconsistency in CE-LOC-0077                                          |
|          When address is truthy, code creates an incident with coords: null, NOT manual_review.         |
| Issue 4: Conflation of Model Similarity Scores with Ground Truth                                        |
|          expected_score_range in ground_truth violates machine learning evaluation epistemology.        |
+---------------------------------------------------------------------------------------------------------+
```

---

### Inconsistency 1: Missing Candidate `incidentId` Breaks Triage Candidate Filtering
- **Design Document Error:** In `CE-DUP-0001`, the active incident was specified as `INC_EXISTING_101`, and the candidate report in `nearby_reports` was specified as `REP_EXISTING_050`. However, the candidate report schema did not require or include an `incidentId` attribute.
- **Code Reality:** In [`server/src/services/agentTriageService.js` (lines 324–346)](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/agentTriageService.js#L324-L346):
  ```javascript
  // Filter candidates that are already linked to an existing active incident
  const candidatesWithIncidents = [];
  for (const rc of rankedCandidates) {
    let candidateReport = rc.report;
    ...
    if (candidateReport && candidateReport.incidentId) {
      const incident = await Incident.findById(candidateReport.incidentId).lean();
      if (incident && !['resolved', 'rejected'].includes(incident.status)) {
        candidatesWithIncidents.push({ ...rc, report: candidateReport, incident });
      }
    }
  }
  ```
  If `candidateReport.incidentId` is missing or null, `candidatesWithIncidents` evaluates to empty (`[]`). `topCandidate` becomes `null`, Check 5A (`LIKELY_DUPLICATE`) is bypassed entirely, and the system fails to propose a link!
- **Required Correction:** The candidate report schema in `nearby_reports` MUST explicitly mandate `incidentId: string` for candidates representing active municipal incidents.

---

### Inconsistency 2: Spatial Index Pre-filtering Contradiction in `CE-GEO-0040`
- **Design Document Error:** Example `CE-GEO-0040` (`SAME_ISSUE_DIFFERENT_LOCATION`) placed two reports 14.1 kilometers apart and claimed that the similarity engine evaluates them to a composite score of $0.35–0.45$, leading to a `POTENTIALLY_NEW_INCIDENT` decision.
- **Code Reality:** In [`server/src/services/incidentService.js` (lines 115–123)](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/incidentService.js#L115-L123), candidate discovery is governed by a MongoDB geospatial index query:
  ```javascript
  query['location.geo'] = {
    $nearSphere: {
      $geometry: { type: 'Point', coordinates: [lng, lat] },
      $maxDistance: maxDistanceMeters // policy.candidateMaxDistanceMeters = 500
    }
  };
  const candidates = await Report.find(query).limit(limit).lean();
  ```
  Because the spatial search radius is capped at **500 meters**, a report 14.1 km away is **never returned by MongoDB**! `candidates` is empty (`[]`), and `aiService.rankIncidentCandidates()` is never called.
- **Methodological Fix:** The benchmark must clearly separate:
  1. **Component-Level Pairwise Similarity:** Evaluates the mathematical scoring formula directly on pairs separated by $>200\text{m}$.
  2. **End-to-End Autonomous Triage:** Evaluates the complete multi-stage pipeline, recognizing that distant reports are filtered out at Stage 1 (spatial index) rather than Stage 2 (neural similarity).

---

### Inconsistency 3: Location Defect Decision Inconsistency in `CE-LOC-0077`
- **Design Document Error:** Example `CE-LOC-0077` specified `coordinates: [0, 0]` and `address: "Near Ganesha Temple"`. The example asserted that the system routes this report to `manual_review_required` because coordinates `[0, 0]` are rejected as Null Island.
- **Code Reality:** In [`server/src/services/agentTriageService.js` (lines 515–526)](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/agentTriageService.js#L515-L526):
  ```javascript
  if (maxAnyCandidateScore < policy.novelMaxScore) {
    if (!report.title || !category || (!address && !coords.isValid)) {
      const decisionResult = {
        decision: 'LOW_CONFIDENCE',
        status: 'ambiguous',
        reason: 'Report lacks sufficient location or title data to safely propose a new municipal incident.'
      };
      ...
    }
    // Otherwise, proceeds to propose create_incident with coordinates: null
  ```
  Notice the boolean condition: `(!address && !coords.isValid)`.
  If `address` is non-empty (`"Near Ganesha Temple"`), `!address` is `false`, so `(!address && !coords.isValid)` evaluates to **`false`**!
  As proven by automated Test 7 in [`server/tests/agentTriageWorkflow.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/agentTriageWorkflow.test.js#L345-L368), the backend **creates a `create_incident` proposal with `coordinates: null`**, rather than routing to manual review!
- **Required Correction:** To test the `manual_review_required` branch for location defects, the test case must specify `address: null` (or whitespace) AND `coordinates: null` (or `[0,0]`).

---

### Inconsistency 4: Conflation of Model Similarity Scores with Ground Truth
- **Design Document Error:** In Section 3.1, `ground_truth` included `expected_score_range: [0.82, 0.96]`.
- **Scientific Flaw:** A continuous similarity score is a **model-generated prediction**, not an empirical ground truth!
  - If a team switches from TF-IDF n-grams to SentenceTransformers `all-MiniLM-L6-v2`, or recalibrates temporal decay, the score for a true duplicate might change from $0.84$ to $0.91$.
  - The physical fact that two complaints represent the *same physical pothole* does NOT change.
  - Storing expected score ranges inside `ground_truth` biases evaluation toward a specific model weight configuration and creates circular logic.
- **Required Correction:** `ground_truth` must contain ONLY human physical facts:
  1. `category` (canonical string)
  2. `priority` (`low`, `medium`, `high`, `urgent`)
  3. `physical_relationship` (`SAME_INCIDENT`, `RELATED_BUT_DISTINCT`, `DIFFERENT_INCIDENT`)
  4. `triage_action` (`LINK_REPORT`, `CREATE_INCIDENT`, `MANUAL_REVIEW_REQUIRED`)
  Model similarity scores are predictions ($\hat{s}$) evaluated against classification thresholds, not ground-truth labels.

---

## 3. Revised Evaluation Methodology & Partitioning Strategy

### 3.1. Re-framing the Splits: "Dev / Calibration / Held-Out Test"
The original design proposed a conventional ML "Train (60%) / Val (20%) / Test (20%)" split. This is methodologically inaccurate for CivicSense:
- CivicSense does not train foundational LLM weights from scratch during evaluation.
- The platform uses pre-trained inference engines (Gemini 3.1 Flash-Lite, Ollama Llama 3.2), off-the-shelf sentence embeddings (`all-MiniLM-L6-v2`), scikit-learn TF-IDF, and deterministic policy rules.

The revised partitioning strategy defines **Development, Calibration, and Benchmark** partitions:

```
+------------------------------------------------------------------------------------------------------+
|                                   REVISED PARTITIONING TAXONOMY (N=1,000)                            |
+------------------------------------------------------------------------------------------------------+
| 1. Development & Prompt-Engineering Set (40%, N=400):                                                |
|    Used for prompt iteration, error pattern analysis, and few-shot exemplar curation.                |
| 2. Threshold & Weight Calibration Set (20%, N=200):                                                  |
|    Used strictly for hyperparameter tuning: multi-signal weights (w_text, w_geo, ...) and decision   |
|    thresholds (tau_dup = 0.75, tau_amb = 0.50).                                                     |
| 3. Held-Out Evaluation Benchmark (40%, N=400):                                                       |
|    Frozen test set evaluated exactly ONCE. Zero prompt changes or weight recalibration permitted     |
|    after observing held-out results.                                                                 |
+------------------------------------------------------------------------------------------------------+
```

### 3.2. Incident-Cluster Geospatial Isolation
Splitting merely by geographic coordinates is insufficient if multiple citizen complaints refer to the same physical incident. If Report A of Pothole #42 is in Dev, and Report B of Pothole #42 is in Test:
- The model could achieve artificially inflated performance by memorizing the location or complaint phrasing.
- **Mandatory Isolation Rule:** Splitting must be enforced at the **Physical Incident Cluster level**:
  $$\text{Cluster}(I) = \{R_1, R_2, \dots, R_k \mid R_i \text{ refers to Incident } I\}$$
  All reports belonging to $\text{Cluster}(I)$ must reside entirely within the **same partition**. No incident cluster may cross partition boundaries.

---

### 3.3. Three-Tiered Decoupled Evaluation Architecture

Evaluation must execute across three distinct, decoupled harnesses to prevent confounding errors:

```
                                  [CivicEval-1K Dataset]
                                             |
             +-------------------------------+-------------------------------+
             |                               |                               |
             v                               v                               v
    [Tier 1: Perception]            [Tier 2: Similarity]             [Tier 3: Triage]
    Single-Report Classification    Pairwise Multi-Signal Scoring    End-to-End Agentic Cycle
    - Precision, Recall, Macro F1   - AUROC, Precision@K             - Decision Accuracy (92%)
    - Prompt adherence              - False-Link Rate (<=1.0%)       - Starvation Protection
    - Latency (p95 <= 2500ms)       - Dynamic weight fallback        - Degraded Fallback Safety (100%)
```

1. **Tier 1 — Single-Report Classification & Normalization:**
   - Isolated from geospatial candidates and incidents.
   - Evaluates: Canonical category assignment, confidence calibration, and summary generation.
2. **Tier 2 — Multi-Signal Similarity Engine:**
   - Evaluates candidate pairs directly via `POST /api/v1/similarity/rank` without database spatial filtering.
   - Evaluates: Cosine embedding separation, Haversine linear decay, category cluster weighting, and Vision safety gating.
3. **Tier 3 — Autonomous Agentic Triage & Safety Invariants:**
   - Evaluates `agentTriageService.runTriageCycle()` against simulated MongoDB state.
   - Evaluates: Check 5A duplicate linking, Check 5B manual review routing, Check 5C novel incident creation, and zero-defect degraded mode fallback.

---

## 4. Feasibility & Practicality Audit of the Annotation Protocol

The original Phase 5.1 design proposed triple-blind independent annotation across 1,000 cases (3,000 expert evaluations). 

### Practical Feasibility Assessment: **HIGH RISK / UNREALISTIC**
- Securing 3,000 independent reviews from practicing municipal officers and GIS specialists exceeds realistic time and budget allocations for a capstone or prototype research phase.
- Without a phased annotation strategy, annotation fatigue will degrade label quality.

### Revised Two-Stage Stratified Annotation Protocol
We replace the naive triple-blind protocol with an industry-standard **Stratified Consensus Protocol**:

1. **Stage 1 (Primary Annotation — 100% of Cases, N=1,000):**
   - Curated by primary AI research engineer using deterministic municipal defect rules and automated schema linter validation.
2. **Stage 2 (Double-Blind Expert Verification — Stratified 25% Sample, N=250):**
   - A statistically significant stratified sample ($N=250$) covering all 8 modalities and difficulty tiers is independently reviewed by a municipal operations supervisor and GIS specialist.
   - Inter-annotator agreement is measured on this sample using **Cohen's Kappa ($\kappa$)**.
   - **Acceptance Criterion:** $\kappa \ge 0.85$.
3. **Stage 3 (Discrepancy Adjudication):**
   - Any cases with reviewer disagreement ($\kappa < 0.85$) are resolved via a joint adjudication session with documented rationale.
   - If consensus cannot be reached, the ambiguous case is categorized as `AMBIGUOUS_SIMILARITY` or discarded.

---

## 5. Research Integrity & Target Standard Re-classification

In accordance with strict research integrity guidelines:
- **No Achieved Metrics Claimed:** All performance thresholds ($\text{Macro F1} \ge 0.90$, $\text{FLR} \le 1.0\%$, $\text{Triage Accuracy} \ge 92\%$) are formally designated as **Proposed Benchmark Hypotheses (Target Standards)**.
- **Existing Test vs. Benchmark Clarification:** The existing 42 tests in `server/tests/agentTriageWorkflow.test.js` prove **software logic correctness under deterministic mock conditions**. They do NOT prove real-world machine learning generalization on citizen complaint distributions.
- **Synthetic Data Limitations:** Synthetic examples must be explicitly tagged with `"provenance": "synthetic"` to distinguish them from field-gathered physical defect cases.

---

## 6. Audit Summary & Verdict

### Compliance Audit Matrix

| Evaluation Dimension | Original Phase 5.1 Status | Review Finding | Required Action |
| :--- | :---: | :--- | :--- |
| **Ground-Truth Purity** | Deficient | Conflated model scores with ground truth | Remove `expected_score_range` from ground truth; keep physical relationship only. |
| **Code Consistency (CE-DUP)** | Inconsistent | Omitted `incidentId` on candidate | Mandate `incidentId` on candidates linked to active incidents. |
| **Code Consistency (CE-GEO)** | Inconsistent | Ignored 500m MongoDB spatial pre-filter | Clarify 2-stage retrieval vs pairwise scoring. |
| **Code Consistency (CE-LOC)** | Inconsistent | Expected review when address was present | Set `address: null` to test location defect review. |
| **Splitting Methodology** | Misnamed | Used "Train/Val/Test" ML terminology | Rename to "Dev (40%) / Calibration (20%) / Benchmark (40%)" with incident-cluster isolation. |
| **Annotation Protocol** | Unrealistic | Demanded 3,000 human reviews | Adopt 25% stratified double-blind verification ($N=250$). |

---

### Formal Verdict: **APPROVED FOR REVISED IMPLEMENTATION (GO FOR PHASE 5.2)**

The technical inconsistencies identified above do not invalidate the Phase 5.1 architecture. They represent calibration alignments between the conceptual evaluation design and the concrete codebase.

**Authorization:**
1. Update [`docs/research/PHASE_5_1_EVALUATION_DATASET_DESIGN.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_1_EVALUATION_DATASET_DESIGN.md) to integrate the corrections detailed in Section 2, 3, and 4.
2. Proceed to **Phase 5.2 (Evaluation Dataset Curation)** upon document update.

