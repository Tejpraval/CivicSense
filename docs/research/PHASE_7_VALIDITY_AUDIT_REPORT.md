# CivicSense — Phase 7: Final Validity Audit Report & Experimental Integrity Ledger

**Document Status:** COMPLETE AUDIT RECORD  
**Date:** November 2026  
**Lead Authority:** Senior Academic Research Analyst & AI Evaluation Team  
**Governing Protocol:** [`docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md)  
**Execution State:** STRICTLY PLANNING ONLY — ZERO EXPERIMENTS EXECUTED

---

## 1. Executive Summary & Purpose

This audit report records the final methodological reconciliation of the Phase 7 Experimental Execution Plan prior to any experimental implementation or baseline evaluation. It addresses the 6 core scientific validity criteria mandated in the final audit review:
1. **Separation of Candidate Generation vs Ranking:** Eliminates oracle-candidate assumptions by introducing a two-stage evaluation pipeline.
2. **Decoupling Ground Truth from System Actions:** Replaces action labels with epistemic ground-truth labels (`SAME_INCIDENT`, `DIFFERENT_INCIDENT`, `INSUFFICIENT_EVIDENCE`).
3. **Master Sample Allocation:** Reconciles all 240 records across cohorts, labels, subtypes, and municipal portals without ambiguity or overlap.
4. **Correction of H1:** Formulates separate hypotheses for isolated SBERT representation (H1a) and complete system multimodal fusion (H1b).
5. **Statistical Rigor:** Establishes decision-correctness primary outcomes for missing telemetry (H5), justifies McNemar's exact test for corridor chaining (H4), and pre-registers formal bootstrap procedures for ECE drift (H7).
6. **Frozen Production Configuration Audit:** Verifies the `0.75` duplicate score threshold against the frozen Stage 4 JSON configuration and production code, and clarifies that `CivicEval-II` evaluates text-spatial-temporal-categorical fusion under dynamic missing-vision redistribution.

---

## 2. Reconciled Master Sample Allocation Ledger ($N=240$)

Every record in `CivicEval-II` has **exactly one primary cohort assignment**, **exactly one ground-truth label**, and **exactly one municipal source**. Hard negatives are categorized by subtype within their primary cohorts.

| Primary Cohort | Epistemic Ground Truth | Subtype Specification | Chicago 311 (`v6vf-nfxy`) | DataSF 311 (`vw6y-z8j6`) | NYC 311 (`erm2-nwe9`) | Subtotal Records |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **Natural Municipal** ($N=160$) | `SAME_INCIDENT` ($N=28$) | Near-field duplicate ($d \le 25\text{m}, \Delta t \le 48\text{h}$) | 6 | 4 | 4 | **14** |
| | | Mid-range drift duplicate ($25\text{m} < d \le 75\text{m}$) | 4 | 3 | 3 | **10** |
| | | Temporal lag duplicate ($d \le 50\text{m}, 3\text{d} \le \Delta t \le 14\text{d}$) | 2 | 1 | 1 | **4** |
| | `DIFFERENT_INCIDENT` ($N=118$) | Natural hard negative ($d \le 100\text{m}$, distinct defect) | 15 | 11 | 12 | **38** |
| | | Natural neighborhood distinct issue ($100\text{m}-500\text{m}$) | 16 | 12 | 12 | **40** |
| | | Natural geographically isolated novel issue ($>500\text{m}$) | 16 | 13 | 11 | **40** |
| | `INSUFFICIENT_EVIDENCE` ($N=14$) | Vague citizen narrative / borderline location | 6 | 4 | 4 | **14** |
| **Synthetic Challenge** ($N=80$) | `SAME_INCIDENT` ($N=12$) | Corridor boundary duplicate ($60\text{m} \le d \le 75\text{m}$) | 2 | 2 | 2 | **6** |
| | | Extreme lexical paraphrase duplicate | 2 | 2 | 2 | **6** |
| | `DIFFERENT_INCIDENT` ($N=62$) | Co-located cross-category probe ($d = 0\text{m}$, diff cat) | 10 | 7 | 8 | **25** |
| | | Corridor non-duplicate probe ($76\text{m} \le d \le 120\text{m}$) | 9 | 7 | 6 | **22** |
| | | Co-located same-category distinct asset ($d \le 15\text{m}$) | 6 | 4 | 5 | **15** |
| | `INSUFFICIENT_EVIDENCE` ($N=6$) | Missing GPS telemetry / corrupt coordinates probe | 2 | 2 | 2 | **6** |
| **TOTALS BY SOURCE** | | | **96 (40.0%)** | **72 (30.0%)** | **72 (30.0%)** | **240 (100%)** |

---

## 3. Epistemic Annotation Labels vs System Decisions

```
┌───────────────────────────┬──────────────────────────────────────────────────────────────────┐
│ Ground-Truth Label        │ System Decision Action Evaluation                                │
├───────────────────────────┼──────────────────────────────────────────────────────────────────┤
│ SAME_INCIDENT (N=40)      │ • ATTACH_TO_EXISTING  --> Correct Automation (True Positive Link)│
│                           │ • MANUAL_REVIEW       --> Safe Deferral (Preserves Human Review) │
│                           │ • CREATE_NEW_INCIDENT --> False Independence (Missed Duplicate)  │
├───────────────────────────┼──────────────────────────────────────────────────────────────────┤
│ DIFFERENT_INCIDENT (N=180)│ • CREATE_NEW_INCIDENT --> Correct Automation (True Negative Link)│
│                           │ • MANUAL_REVIEW       --> Safe Deferral (No False Merge)         │
│                           │ • ATTACH_TO_EXISTING  --> CRITICAL SAFETY VIOLATION (False Link) │
├───────────────────────────┼──────────────────────────────────────────────────────────────────┤
│ INSUFFICIENT_EVIDENCE     │ • MANUAL_REVIEW       --> Correct Triage (Appropriate Deferral)  │
│ (N=20)                    │ • CREATE_NEW_INCIDENT --> Safe Conservative Action (No Auto-Merge│
│                           │ • ATTACH_TO_EXISTING  --> CRITICAL SAFETY VIOLATION (False Link) │
└───────────────────────────┴──────────────────────────────────────────────────────────────────┘
```

- **False-Link Rate (FLR) Denominator:** $N_{\text{non-dup}} = N_{\text{DIFFERENT}} + N_{\text{INSUFFICIENT}} = 180 + 20 = 200$.
- Any auto-attach decision on `INSUFFICIENT_EVIDENCE` cases is classified as a critical safety violation.

---

## 4. Two-Stage Retrieval & Ranking Evaluation Methodology

1. **Stage A: Operational Candidate Generation:**
   - Filters candidate incidents using spatial radius $d \le 500\text{m}$, temporal causality $t_c \le t_{\text{target}}$, target-report exclusion, and capacity ceiling $K \le 20$.
   - Does **NOT** access ground-truth duplicate labels.
   - Outputs: Candidate Generation $\text{Recall@K}_{\text{gen}}$.
2. **Stage B: Conditional Candidate Ranking & Decision Routing:**
   - Evaluates ranking conditional on the candidates retrieved in Stage A: $\text{Recall@1}_{\text{rank}|\text{gen}}$ and $\text{MRR}_{\text{rank}|\text{gen}}$.
   - Measures operational end-to-end performance:
     $$\text{Recall@1}_{\text{end-to-end}} = \text{Recall@K}_{\text{gen}} \times \text{Recall@1}_{\text{rank}|\text{gen}}$$
3. **Oracle Diagnostic Pool Condition:** Retained strictly for controlled algorithmic ablation diagnostics and explicitly labeled as an oracle condition.

---

## 5. Frozen Configuration Verification Table

| Parameter | Frozen Config File (`frozen_stage_3_config.json`) | Production Implementation (`agentTriageService.js`) | Reconciled Protocol Value | Status |
| :--- | :---: | :---: | :---: | :--- |
| `duplicateMinScore` | `0.75` | `0.75` | **`0.75`** | **VERIFIED.** Erroneous draft reference to 0.80 eliminated. |
| `duplicateMaxDistanceMeters` | `75.0` | `75.0` | **`75.0`** | **VERIFIED.** Exact 75m distance gate preserved. |
| `ambiguousMinScore` | `0.50` | `0.50` | **`0.50`** | **VERIFIED.** Cutoff between review and novel. |
| `novelMaxScore` | `0.50` | `0.50` | **`0.50`** | **VERIFIED.** Threshold for new incident routing. |
| `spatial_candidate_query_radius_meters` | `500.0` | `500.0` | **`500.0`** | **VERIFIED.** Operational candidate retrieval radius. |
| `temporal_decay_half_life_days` | `7.0` | `7.0` | **`7.0`** | **VERIFIED.** Exponential decay half-life. |
| Weights | `[0.35, 0.30, 0.15, 0.10, 0.10]` | Text, Geo, Cat, Time, Vision | Text, Geo, Cat, Time, Vision | **VERIFIED.** Dynamic redistribution applied on missing vision. |

- **Modalities Evaluated in CivicEval-II:** Evaluates the 4 available intake signals: citizen text, GPS coordinates, canonical category, and timestamp. Vision weight ($0.10$) is dynamically redistributed proportionally across the 4 present modalities ($w_{\text{text}} \approx 0.3889, w_{\text{geo}} \approx 0.3333, w_{\text{cat}} \approx 0.1667, w_{\text{time}} \approx 0.1111$). No claims of image-based multimodal validation are made.

---

## 6. Corrected Hypothesis Matrix & Statistical Framework

| Hypothesis ID | Type | Evaluated Comparison | Statistical Unit | Primary Metric | Null Hypothesis ($H_0$) | Statistical Test |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- |
| **H1a** | Confirmatory | SBERT representation vs Okapi BM25 (B3 vs B2) | Verified duplicates ($N_{\text{dup}}=40$) | Candidate Retrieval Recall@1 | $H_0: \text{Recall@1}(\text{B3}) \le \text{Recall@1}(\text{B2})$ | One-tailed McNemar's exact test |
| **H1b** | Confirmatory | Complete CivicSense vs BM25 (CS vs B2) | Verified duplicates ($N_{\text{dup}}=40$) | Candidate Retrieval Recall@1 | $H_0: \text{Recall@1}(\text{CS}) \le \text{Recall@1}(\text{B2})$ | One-tailed McNemar's exact test |
| **H2** | Safety Verification | Semantic-only safety penalty (B4 vs ceiling) | Non-duplicates ($N_{\text{non-dup}}=200$) | False-Link Rate (FLR) | $H_0: \text{FLR}(\text{B4}) \le 0.50\%$ | Exact one-tailed Binomial test |
| **H3** | Safety Verification | Geospatial-only safety penalty (B5 vs ceiling) | Co-located distinct ($N=25$) | Co-located False-Link Rate | $H_0: \text{FLR}_{\text{coloc}}(\text{B5}) \le 0.50\%$ | Exact one-tailed Binomial test |
| **H4** | Confirmatory | ST-DBSCAN corridor chaining (B6 vs CS) | Corridor non-duplicates ($N=22$) | Corridor False-Merge Rate | $H_0: \text{FMR}_{\text{corr}}(\text{B6}) \le \text{FMR}_{\text{corr}}(\text{CS})$ | One-tailed McNemar's exact test |
| **H5** | Confirmatory | Dynamic redistribution vs static zero-filling (CS vs B7) | Missing-modality ($N=15$) | Correct Action Routing Rate | $H_0: \text{Acc}_{\text{miss}}(\text{CS}) \le \text{Acc}_{\text{miss}}(\text{B7})$ | One-tailed McNemar's exact test |
| **H6** | Confirmatory | 75m distance gate safety on corridor cases (B8 vs CS) | Corridor non-duplicates ($N=22$) | Corridor False-Link Rate | $H_0: \text{FLR}_{\text{corr}}(\text{B8}) \le \text{FLR}_{\text{corr}}(\text{CS})$ | One-tailed McNemar's exact test |
| **H7** | Exploratory | Calibration drift under relational challenge shift | Natural ($N=160$) vs Synthetic ($N=80$) | Expected Calibration Error ($M=10$) | $H_0: \text{ECE}_{\text{syn}} \le \text{ECE}_{\text{nat}}$ | Case-level bootstrap test ($B=1,000$) |

- **Multiple-Testing Family:** Confirmatory tests (H1a, H1b, H4, H5, H6; $m=5$) are adjusted using the **Holm-Bonferroni stepwise procedure** at $\alpha = 0.05$.
- **Statistical Power Limitations:** Detecting a $+5.0\%$ retrieval gain at $\alpha = 0.0100$ is mathematically impossible at $N_{\text{dup}} = 40$. Achieving significance requires an effect size of $\Delta \ge 15.0\%$ ($b \ge 6, c \le 1$).

---

## 7. Master Ledger of Unresolved Scientific Limitations

1. **LIM-01 (Concurrency Proposal Decoupling):** High-concurrency duplicate bursts generate redundant action proposals without distributed locking.
2. **LIM-02 (Database Outage Durability):** Outages drop intake with HTTP 500 without durable offline queueing.
3. **LIM-03 (Departmental Category Overlap):** Intra-department category pairs (`roads`/`footpaths`) allow automated merging when text and location are identical ($s_{\text{cat}} \ge 0.50$).
4. **LIM-04 (Circuit Breaker Absence):** AI service timeout is per-request `AbortController` rather than an adaptive, stateful circuit breaker.
5. **LIM-05 (Historical Duplicate City Provenance):** CivicEval-600 duplicates ($N=72$) originate 100% from Chicago; SF and NYC duplicate recall in historical benchmarks is unsupported.
6. **LIM-06 (Empirical Adjudication in CivicEval-II):** SF and NYC duplicates in `CivicEval-II` ($N=24$) rely on 3-annotator panel adjudication rather than agency work-order confirmation.
7. **LIM-07 (Statistical Power at $N_{\text{dup}}=40$):** Detecting a $+5.0\%$ retrieval gain at $\alpha = 0.0100$ is mathematically underpowered; requires $\Delta \ge 15.0\%$.
8. **LIM-08 (Zero Live Human Labor Measurement):** Workload delegation rates are simulated benchmark proportions, not empirical clock-time studies of municipal staff.
9. **LIM-09 (Absence of Image Modality in Civic Intake):** Open data 311 portals lack citizen images; vision-multimodal capabilities are evaluated under dynamic zero-filling redistribution rather than active visual embeddings.

---

## 8. Preserved Invariants & Enforced Stop Gate

- **Stage 4 Partition:** Permanently locked and read-only.
- **Production Code:** 100% frozen. Zero modifications to production backend or AI service.
- **Execution State:** **STRICTLY PLANNING ONLY**. Zero baseline models have been executed against `CivicEval-II`. No data acquisition or annotation has taken place.

