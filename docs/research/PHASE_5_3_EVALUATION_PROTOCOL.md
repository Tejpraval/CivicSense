# CivicSense — Phase 5.3: Model Evaluation Protocol & Execution Plan

**Document Status:** PROPOSED EVALUATION PROTOCOL (FOR USER REVIEW & APPROVAL)  
**Date:** 2026-11-02  
**Author:** AI Research & Evaluation Team (CivicSense Research Pipeline)  
**Target Corpus:** Immutable 600-Record Public Municipal Benchmark (`civic_eval_public_batch_01_50.json` through `civic_eval_public_batch_12_50.json`)  
**Scope:** Rigorous evaluation of semantic similarity, candidate retrieval, incident linking, manual review routing, and degraded-AI fallbacks  

---

## 1. Executive Mandate & Non-Negotiable Constraints

Phase 5.3 conducts an exhaustive, scientifically rigorous evaluation of the CivicSense incident intelligence and triage pipeline. The evaluation protocol is bound by six non-negotiable research constraints:

1. **Benchmark Immutability:** The 600-record benchmark across Batches 01–12 is treated as read-only and immutable. No source JSON files, evaluation labels, partition assignments, or cryptographic checksums may be altered.
2. **Epistemological Tier Separation:** Strict separation is maintained between:
   - `CONFIRMED_MUNICIPAL` (72 cases)
   - `EMPIRICAL_DEFECT` (60 cases)
   - `PROVISIONAL_HEURISTIC` (214 cases)
   - `PROVISIONAL_NEGATIVE` (254 cases)
   Provisional labels (`PROVISIONAL_NEGATIVE`, `PROVISIONAL_HEURISTIC`) are explicitly treated as bounded heuristics, never as independently verified ground truth.
3. **Partition Isolation & Zero Contamination:** No prompts, similarity weights, decision boundaries, or score thresholds may be tuned or adjusted against the `held_out_test` partition (240 records). The held-out test partition remains strictly untouched until the evaluation configuration is formally frozen.
4. **Relational Provenance Stratification:** All performance metrics must be reported separately for:
   - *Naturally Occurring Municipal Evidence* (386 cases: confirmed duplicates, verified novel grievances, intake coordinate defects).
   - *Synthetic Relational Probes* (214 cases: co-located orthogonal pairs, ambiguous spatial corridor probes).
5. **No False Generalization Claims:** Performance conclusions must be explicitly scoped to the three evaluated metropolitan portals (Chicago, San Francisco, New York City) and municipal 311 reporting patterns. External generalizability to other jurisdictions, languages, or modalities must not be asserted without external validation.
6. **Reproducible Traceability:** All raw model predictions, component similarity scores, classification decisions, reasoning traces, execution latencies, and error logs must be preserved in machine-readable JSON and CSV formats.

---

## 2. Audit of Existing Evaluation Code & Production Architecture

### 2.1 Current Implementation State & Architectural Gaps

An exhaustive audit of the existing evaluation codebase (`ai-services/evaluation/`) and production inference services (`ai-services/api/`) identified the following state:

| Component | Existing Implementation | Production Target (`ai-services/api/`) | Evaluation Gap for Phase 5.3 |
|---|---|---|---|
| **Similarity Engine** | `MultiSignalSimilarityEvaluator` in `evaluation/evaluators/similarity_evaluator.py` (legacy Phase 4B) | `SimilarityEngine` in `api/similarity/engine.py` (Production singleton supporting TF-IDF & dense embeddings, dynamic fallback, and explanation generation) | Legacy evaluation code does not evaluate the production engine's candidate ranking, dynamic GPS-weight redistribution, or safety gating. |
| **Evaluated Dataset** | Legacy 130-pair `incident_similarity_cases.json` (Phase 4B) and 20-case `benchmark_cases.json` (Phase 4A) | Master 600-record hardened public benchmark across 12 batches | Existing evaluation runners are completely disconnected from the 600-record benchmark, its partition splits, and its multi-entity context structures. |
| **Context Structure** | Pairwise flat tuples (`report_a`, `report_b`) | Multi-entity active context: target report evaluated against candidate pools of `active_incidents` and `nearby_reports` | Existing harness cannot evaluate candidate retrieval Recall@k or multi-incident triage linking across active context pools. |
| **Triage Decision-Making** | Naive binary thresholding (`score >= t`) | Production 3-tier triage: `ATTACH_TO_EXISTING_INCIDENT` ($\ge 0.75$), `MANUAL_REVIEW_REQUIRED` ($0.55 \le s < 0.75$), `POTENTIALLY_NEW_INCIDENT` ($s < 0.55$) | Existing runner cannot evaluate manual review routing precision/recall, false-link rates, or new-incident proposal creation. |
| **Degraded-AI Handling** | Untested in evaluation harness | Dynamic weight reallocation (`geo_fallback`), null-coordinate handling, TF-IDF fallback | No automated test harness evaluates degraded-AI scenarios or fallback robustness under missing telemetry. |

---

## 3. Methodological Risks & Mitigation Strategy

The audit identified five critical methodological risks that must be actively mitigated in the Phase 5.3 protocol:

```
┌─────────────────────────────────┐      Mitigation      ┌─────────────────────────────────┐
│ Risk 1: Test Set Contamination  │ ───────────────────> │ Two-Stage Evaluation Protocol   │
│ (Threshold tuning on test data) │                      │ (Dev/Calib tuning, Frozen Test) │
└─────────────────────────────────┘                      └─────────────────────────────────┘
┌─────────────────────────────────┐      Mitigation      ┌─────────────────────────────────┐
│ Risk 2: Category Skew Bias      │ ───────────────────> │ Mandatory Macro-Averaging &     │
│ (71.5% 'other', 15.3% 'garbage')│                      │ Stratified Per-Category Metrics │
└─────────────────────────────────┘                      └─────────────────────────────────┘
┌─────────────────────────────────┐      Mitigation      ┌─────────────────────────────────┐
│ Risk 3: Provisional Conflation  │ ───────────────────> │ Epistemic Disaggregation        │
│ (Treating novel as true ground) │                      │ (Confirmed vs. Provisional)     │
└─────────────────────────────────┘                      └─────────────────────────────────┘
┌─────────────────────────────────┐      Mitigation      ┌─────────────────────────────────┐
│ Risk 4: Synthetic Conflation    │ ───────────────────> │ Relational Provenance Splits    │
│ (Conflating probes with dupes)  │                      │ (Empirical vs. Synthetic Probes)│
└─────────────────────────────────┘                      └─────────────────────────────────┘
┌─────────────────────────────────┐      Mitigation      ┌─────────────────────────────────┐
│ Risk 5: Missing Fallback Audits │ ───────────────────> │ Dedicated Degraded-AI Robustness│
│ (Assuming 100% ideal telemetry) │                      │ Test Suite (Null GPS, Fallback) │
└─────────────────────────────────┘                      └─────────────────────────────────┘
```

### Risk 1: Test Partition Contamination
- **Risk:** Optimizing similarity weights, lookback windows, or decision thresholds on the held-out test partition produces optimistic, ungeneralizable performance claims.
- **Mitigation:** Strict stage-gated evaluation. Phase 5.3 enforces that weights, distance decay parameters, and decision thresholds are explored exclusively on `dev` (240 records) and calibrated on `calibration` (120 records). The final configuration is cryptographically frozen before a single inference call is executed on `held_out_test` (240 records).

### Risk 2: Severe Category Skew Distortion
- **Risk:** Non-infrastructure quality-of-life grievances (`other` at 71.50% and `garbage` at 15.33%) account for 86.83% of the public benchmark. A model that blindly classifies all reports as `other` or `garbage` would achieve deceptively high micro-accuracy while failing completely on core civil infrastructure (`roads`, `footpaths`, `streetlights`, `water`, `drainage`).
- **Mitigation:** Mandatory reporting of **macro-averaged F1** across all 7 canonical categories, alongside category-stratified confusion matrices and per-category precision/recall tables.

### Risk 3: Epistemological Overclaiming on Provisional Negatives
- **Risk:** Representing a bounded negative SODA query ($R=500\text{ m}, T=30\text{ days}$) as verified ground-truth novelty.
- **Mitigation:** Performance on the 254 `NOVEL_INCIDENT` cases must be reported under the explicit banner of `PROVISIONAL_NEGATIVE`. The evaluation report will document that metrics on this partition reflect consistency with bounded municipal intake, not absolute physical novelty.

### Risk 4: Conflating Synthetic Probes with Naturally Occurring Duplicates
- **Risk:** Evaluating model duplicate detection on synthetic co-located orthogonal probes (where two genuine complaints at the same coordinates are paired as negative controls) as if they were naturally occurring municipal duplicates.
- **Mitigation:** Complete metric disaggregation. Duplicate detection accuracy and linking precision/recall will be reported separately for naturally occurring municipal records (72 Chicago duplicate pairs) and synthetic relational probes (118 co-located pairs, 96 ambiguous pairs).

### Risk 5: Degraded-AI & Telemetry Failure Blind Spots
- **Risk:** Evaluating the pipeline only under optimal conditions with complete GPS coordinates, clean descriptions, and fully loaded dense transformer models, hiding production failure modes.
- **Mitigation:** A dedicated Degraded-AI Robustness Suite evaluating:
  1. Complete coordinate absence (`LOCATION_DEFECT`, 60 empirical cases).
  2. Dense embedding failure with fallback to lightweight TF-IDF n-gram scoring.
  3. Noisy, truncated, or ambiguous complaint text.

---

## 4. Required Evaluation Metrics

Phase 5.3 implements the complete matrix of required evaluation metrics:

### 4.1 Incident Linking & Triage Classification Metrics
- **Overall Multi-Class Accuracy:** Fraction of triage decisions matching ground truth (`ATTACH_TO_EXISTING_INCIDENT`, `POTENTIALLY_NEW_INCIDENT`, `MANUAL_REVIEW_REQUIRED`).
- **Per-Class Precision, Recall, and F1:** Computed independently for each of the three triage decisions.
- **Macro-Averaged F1:** Unweighted mean of F1 scores across the three triage decisions.
- **False-Link Rate (FLR):** Critical safety metric measuring the proportion of non-duplicate reports incorrectly linked to existing incidents:
  $$\text{FLR} = \frac{\text{False Positive Links (Target attached to wrong incident)}}{\text{Total Non-Duplicate Cases (Novel + Co-located + Ambiguous + Defects)}} = \frac{\text{FP}_{\text{attach}}}{N_{\text{non-dup}}}$$
- **Duplicate Detection Precision & Recall:** Computed specifically on `CLEAR_DUPLICATE` cases versus all other modalities.
- **Manual-Review Routing Precision & Recall:** Measures how reliably boundary-condition cases (`AMBIGUOUS_SIMILARITY`) and telemetry defects (`LOCATION_DEFECT`) are escalated to human operators rather than erroneously auto-resolved.

### 4.2 Candidate Retrieval Metrics (Recall@K)
In each evaluation case, the target report is evaluated against a context candidate pool composed of all active incidents and nearby reports:
- **Recall@1:** Fraction of duplicate cases where the true parent incident is ranked as the #1 candidate.
- **Recall@3:** Fraction of duplicate cases where the true parent incident appears in the top 3 ranked candidates.
- **Recall@5:** Fraction of duplicate cases where the true parent incident appears in the top 5 ranked candidates.
- **Mean Reciprocal Rank (MRR):**
  $$\text{MRR} = \frac{1}{|Q|} \sum_{i=1}^{|Q|} \frac{1}{\text{rank}_i}$$

### 4.3 Category-Stratified Metrics
- **Per-Category F1:** Precision, recall, and F1 evaluated separately for each of the 7 canonical categories: `roads`, `footpaths`, `streetlights`, `garbage`, `water`, `drainage`, `other`.
- **Category-Macro F1:** Unweighted arithmetic mean across all 7 category F1 scores.

### 4.4 Operational Latency Profiling
Measured using high-resolution monotonic timers (`time.perf_counter`) per pipeline stage and end-to-end:
- **Median Latency ($p_{50}$)**
- **95th Percentile Latency ($p_{95}$)**
- **99th Percentile Latency ($p_{99}$)**
- **Throughput:** Reports scored per second.

---

## 5. Phase 5.3 Stage-Gated Execution Plan

The evaluation will be executed in five strictly sequenced, auditable stages:

```
┌────────────────────────────────────────────────────────────────────────┐
│ STAGE 1: Harness Implementation & Baseline Protocol Validation (dev)   │
│ - Build reproducible evaluation harness (ai-services/evaluation/)      │
│ - Integrate production SimilarityEngine & Candidate Ranker            │
│ - Validate metrics computation on dev partition (240 records)          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼────────────────────────────────────┐
│ STAGE 2: Threshold Calibration & Conformal Analysis (calibration)      │
│ - Evaluate calibrated score distributions on calibration (120 records) │
│ - Validate similarity thresholds (0.75 link, 0.55 review)              │
│ - Measure calibration curve, ECE (Expected Calibration Error)          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼────────────────────────────────────┐
│ STAGE 3: Formal Configuration Freeze                                   │
│ - Lock model versions, similarity weights, distance decay parameters   │
│ - Lock decision thresholds and prompt templates                        │
│ - Compute and record cryptographic hash of configuration file          │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼────────────────────────────────────┐
│ STAGE 4: Single-Pass Held-Out Benchmark Evaluation (held_out_test)     │
│ - Execute frozen evaluation pipeline ONCE on held_out_test (240 records│
│ - Capture all machine-readable predictions, scores, and latencies      │
│ - Generate disaggregated metrics tables and confusion matrices         │
└───────────────────────────────────┬────────────────────────────────────┘
                                    │
┌───────────────────────────────────▼────────────────────────────────────┐
│ STAGE 5: Degraded-AI Robustness Suite & Final Report Generation        │
│ - Execute degraded telemetry tests (null coordinates, TF-IDF fallback) │
│ - Synthesize all findings into PHASE_5_3_MODEL_EVALUATION_REPORT.md   │
│ - Final audit review and sign-off                                      │
└────────────────────────────────────────────────────────────────────────┘
```

### Detailed Stage Deliverables

#### Stage 1: Harness Implementation & Dev Validation
- Build `ai-services/evaluation/evaluate_public_benchmark.py`: A modular, robust evaluation runner interfacing directly with the production `SimilarityEngine` and `CivicFix` triage logic.
- Implement metric accumulators for Recall@k, False-Link Rate, Manual-Review Routing, Macro-F1, and Confusion Matrices.
- Run validation passes on the `dev` partition (240 records).
- Output: `dev_predictions.json`, `dev_metrics.json`.

#### Stage 2: Calibration & Conformal Analysis
- Execute evaluation on the `calibration` partition (120 records).
- Analyze score distributions across modalities:
  - Verify that `CLEAR_DUPLICATE` scores cleanly concentrate above $0.75$.
  - Verify that `AMBIGUOUS_SIMILARITY` scores concentrate in the $0.55 \le s < 0.75$ review corridor.
  - Verify that `DIFFERENT_ISSUE_SAME_LOCATION` and `NOVEL_INCIDENT` scores drop below $0.55$.
- Output: `calibration_predictions.json`, `calibration_metrics.json`.

#### Stage 3: Configuration Freeze Gate
- Record the exact frozen configuration:
  - Text Backend: `sentence_transformers` (`all-MiniLM-L6-v2`) and fallback `tfidf` (`tfidf-ngram-v1`).
  - Spatial Decay: Linear decay to zero at $R_{\max} = 200.0\text{ m}$.
  - Temporal Decay: Exponential half-life $T_{\text{half}} = 7.0\text{ days}$.
  - Multi-Signal Weights: Text ($0.35$), Geo ($0.30$), Category ($0.15$), Time ($0.10$), Vision ($0.10$).
  - Decision Thresholds: High Confidence Link $\ge 0.75$, Possible Review $\ge 0.55$, Low Confidence Novel $< 0.55$.
- Compute cryptographic SHA-256 hash of configuration file.

#### Stage 4: Single-Pass Held-Out Test Evaluation
- Execute evaluation on `held_out_test` (240 records) using the frozen configuration.
- Zero iteration or post-hoc parameter tweaking.
- Record raw predictions, scores, and latency for every single test case.
- Output: `held_out_test_predictions.json`, `held_out_test_metrics.json`, `held_out_test_metrics.csv`.

#### Stage 5: Degraded-AI Suite & Comprehensive Report
- Evaluate all 60 `LOCATION_DEFECT` cases across the benchmark to measure fallback safety under missing coordinates.
- Evaluate backend degradation: disable dense embeddings and force fallback to TF-IDF n-gram scoring.
- Synthesize all findings into the authoritative deliverable: `docs/research/PHASE_5_3_MODEL_EVALUATION_REPORT.md`.

---

## 6. Disaggregation & Reporting Schema

All metrics in the final report will be reported across four orthogonal dimensions:

1. **By Modality Type:**
   - `CLEAR_DUPLICATE` (72 records)
   - `NOVEL_INCIDENT` (254 records)
   - `DIFFERENT_ISSUE_SAME_LOCATION` (118 records)
   - `AMBIGUOUS_SIMILARITY` (96 records)
   - `LOCATION_DEFECT` (60 records)
2. **By Epistemological Evidence Tier:**
   - `CONFIRMED_MUNICIPAL` (72 records)
   - `PROVISIONAL_NEGATIVE` (254 records)
   - `PROVISIONAL_HEURISTIC` (214 records)
   - `EMPIRICAL_DEFECT` (60 records)
3. **By Metropolitan Area:**
   - Chicago 311 (`v6vf-nfxy`, 240 records)
   - San Francisco 311 (`vw6y-z8j6`, 180 records)
   - New York City 311 (`erm2-nwe9`, 180 records)
4. **By Relational Origin:**
   - Naturally Occurring Municipal Data (386 records)
   - Synthetic Relational Probes (214 records)

---

## 7. Approval & Gate Sign-Off

This protocol is submitted for review prior to running the held-out test evaluation.

Upon user confirmation of this plan:
1. The evaluation harness will be implemented and verified on the `dev` and `calibration` partitions.
2. The model configuration and thresholds will be formally frozen.
3. The held-out test evaluation will be executed in a single reproducible pass.

