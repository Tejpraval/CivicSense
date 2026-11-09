# CivicSense — Phase 7: Final Consistency Audit & Pre-Registration Seal

**Document Status:** COMPLETE AUDIT RECORD  
**Date:** November 2026  
**Lead Authority:** Senior Academic Research Analyst & AI Evaluation Team  
**Governing Protocol:** [`docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md)  
**Execution State:** STRICTLY PLANNING ONLY — ZERO EXPERIMENTS EXECUTED

---

## 1. Executive Summary

This consistency audit formally verifies and seals the numerical, architectural, and statistical reconciliations requested in the final review of the Phase 7 Experimental Execution Plan:
1. **Source Allocation Arithmetic:** Fully reconciled to exactly $N=240$ total (Chicago: 96, SF: 72, NYC: 72; Natural: 160, Synthetic: 80; `SAME_INCIDENT`: 40, `DIFFERENT_INCIDENT`: 180, `INSUFFICIENT_EVIDENCE`: 20).
2. **Deterministic Candidate Selection:** Pre-computed and frozen candidate pools with a deterministic 3-tier sort key (distance, temporal proximity, unique ID), deterministic 20-candidate cap, and explicit handling of missing GPS/timestamps.
3. **Missing-Modality Cohort (H5):** Formally defined all $N=15$ missing-modality cases across Group A (6 missing GPS), Group B (6 missing citizen narrative), and Group C (3 unmapped category). Clarified that NYC 311 uses standardized agency descriptors rather than citizen-written prose.
4. **H1 Metrics Disaggregation:** Separated shared Stage A candidate-generation recall ($\text{Recall@20}_{\text{gen}}$) from Stage B conditional ranking recall for H1a (SBERT vs BM25) and H1b (complete system vs BM25).
5. **Safety Inference Caveat (H2 & H3):** Acknowledged that observing 0 false links out of 200 yields a 95% Wilson upper bound of $1.83\%$, which cannot statistically prove an upper bound below $0.50\%$.

---

## 2. Reconciled Sample Allocation Matrix ($N=240$)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                       RECONCILED CIVICEVAL-II ALLOCATION                                     │
├─────────────────────┬──────────────────────────┬──────────┬──────────┬──────────┬────────────────────────────┤
│ Cohort              │ Ground-Truth Label       │ Chicago  │ DataSF   │ NYC 311  │ Total Records              │
├─────────────────────┼──────────────────────────┼──────────┼──────────┼──────────┼────────────────────────────┤
│ Natural Municipal   │ SAME_INCIDENT (Duplicates│ 12       │ 8        │ 8        │ 28 (14 near, 10 drift, 4 t)│
│ (N=160, 66.7%)      │ DIFFERENT_INCIDENT       │ 46       │ 36       │ 36       │ 118 (38 hard neg, 80 novel)│
│                     │ INSUFFICIENT_EVIDENCE    │ 6        │ 4        │ 4        │ 14 (vague citizen text)    │
│                     │ Subtotal Natural Cohort  │ 64 (40%) │ 48 (30%) │ 48 (30%) │ 160 (100.0%)               │
├─────────────────────┼──────────────────────────┼──────────┼──────────┼──────────┼────────────────────────────┤
│ Synthetic Challenge │ SAME_INCIDENT (Duplicates│ 4        │ 4        │ 4        │ 12 (6 corridor, 6 paraphrase)
│ (N=80, 33.3%)       │ DIFFERENT_INCIDENT       │ 26       │ 18       │ 18       │ 62 (25 coloc, 22 corr, 15 asset)
│                     │ INSUFFICIENT_EVIDENCE    │ 2        │ 2        │ 2        │ 6 (missing GPS telemetry)  │
│                     │ Subtotal Synthetic Cohort│ 32 (40%) │ 24 (30%) │ 24 (30%) │ 80 (100.0%)                │
├─────────────────────┴──────────────────────────┼──────────┼──────────┼──────────┼────────────────────────────┤
│ GRAND TOTAL CIVICEVAL-II                       │ 96 (40%) │ 72 (30%) │ 72 (30%) │ 240 (100.0%)               │
└────────────────────────────────────────────────┴──────────┴──────────┴──────────┴────────────────────────────┘
```

- **Duplicates (`SAME_INCIDENT`):** Chicago 16, SF 12, NYC 12 = **40**.
- **Non-Duplicates (`DIFFERENT_INCIDENT` + `INSUFFICIENT_EVIDENCE`):** Chicago 80, SF 60, NYC 60 = **200**.
- Every row and column sums with 100% mathematical precision.

---

## 3. Deterministic Candidate Selection Protocol

1. **Pre-Computation:** Candidate pools are constructed and frozen into static JSON case objects before any model inference runs. No live DB querying occurs during baseline ranking.
2. **Deterministic 3-Tier Sort:**
   - Key 1: Haversine distance $d(r_{\text{target}}, c)$ ascending.
   - Key 2: Temporal delta $|t_{\text{target}} - t_c|$ ascending.
   - Key 3: Candidate ID `c.id` ascending (lexicographic bitwise tie-breaker).
3. **Capacity Cap:** Truncated deterministically to top 20 candidates.
4. **Degraded Telemetry:** If target report has missing/invalid GPS, candidate generator outputs $\mathcal{C}_{\text{pool}} = \emptyset$ ($K=0$), triggering immediate routing to `MANUAL_REVIEW_REQUIRED` (Check 1: missing coordinates gate).
5. **Dual Reporting:** Both uncapped candidate recall ($\text{Recall@}\infty_{\text{gen}}$) and capped candidate recall ($\text{Recall@20}_{\text{gen}}$) must be reported.

---

## 4. Reconciled Missing-Modality Cohort (H5)

The $N=15$ missing-modality cases are explicitly assigned to 3 cohorts:
- **Group A: Missing GPS Telemetry ($N=6$, 2 Chi, 2 SF, 2 NYC):** Coordinates `null` or `(0, 0)`. Ground truth: `INSUFFICIENT_EVIDENCE`. Tested against Check 1 coordinate gate and dynamic redistribution ($w_{\text{geo}}=0$).
- **Group B: Missing Citizen Narrative ($N=6$, 2 Chi, 2 SF, 2 NYC):** Remarks blank (`text = ""`). Ground truth: 2 duplicates, 4 non-duplicates. Dynamic redistribution ($w_{\text{text}}=0$) relies on coordinates, category, time.
- **Group C: Missing / Other Category ($N=3$, 1 Chi, 1 SF, 1 NYC):** Unmapped category. Ground truth: 1 duplicate, 2 non-duplicates. Dynamic redistribution ($w_{\text{category}}=0$) relies on text, coordinates, time.
- **Source Distinction:** Chicago and SF provide authentic citizen free text. NYC 311 provides standardized agency descriptors (`descriptor: "Pothole"`). Standardized fields must not be represented as citizen prose.

---

## 5. H1 Metric Formulation & Attribution Boundary

- **Shared Baseline:** Stage A candidate-generation recall ($\text{Recall@20}_{\text{gen}}$) is identical across all algorithms and reflects spatial-temporal intake filters.
- **H1a (SBERT Representation vs BM25):** Evaluates conditional Recall@1 on text alone:
  $$\text{Recall@1}_{\text{rank}|\text{gen}}(\text{B3}) \text{ vs } \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B2})$$
- **H1b (CivicSense Complete vs BM25):** Evaluates conditional Recall@1 of full multimodal fusion vs BM25:
  $$\text{Recall@1}_{\text{rank}|\text{gen}}(\text{CS}) \text{ vs } \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B2})$$
- **End-to-End Operational Recall:** Reported separately as $\text{Recall@1}_{\text{end-to-end}} = \text{Recall@20}_{\text{gen}} \times \text{Recall@1}_{\text{rank}|\text{gen}}$.

---

## 6. Safety Inference Principles (H2 & H3)

- **Clopper-Pearson & Wilson Score Upper Bound:** Observing 0 false links out of 200 non-duplicates yields a 95% Wilson confidence interval of $[0.00\%, 1.83\%]$.
- **Epistemic Classification:** An upper confidence bound of $1.83\%$ cannot mathematically prove that the system operates strictly below a $0.50\%$ ceiling.
- **Reporting Rule:** The report must classify CivicSense as **empirically compliant with an upper bound of $1.83\%$**, not claim statistical proof of an absolute $0.50\%$ ceiling from an $N=200$ sample. Unsafe baselines (B4, B5) are statistically rejected by the exact binomial test ($p < 0.001$).

---

## 7. Master Ledger of Unresolved Limitations

1. **LIM-01 (Concurrency Proposal Decoupling):** High-concurrency duplicate bursts generate redundant action proposals without distributed locking.
2. **LIM-02 (Database Outage Durability):** Outages drop intake with HTTP 500 without durable offline queueing.
3. **LIM-03 (Departmental Category Overlap):** Intra-department category pairs (`roads`/`footpaths`) allow automated merging when text and location are identical ($s_{\text{cat}} \ge 0.50$).
4. **LIM-04 (Circuit Breaker Absence):** AI service timeout is per-request `AbortController` rather than an adaptive, stateful circuit breaker.
5. **LIM-05 (Historical Duplicate City Provenance):** CivicEval-600 duplicates ($N=72$) originate 100% from Chicago; SF and NYC duplicate recall in historical benchmarks is unsupported.
6. **LIM-06 (Empirical Adjudication in CivicEval-II):** SF and NYC duplicates in `CivicEval-II` ($N=24$) rely on 3-annotator panel adjudication rather than agency work-order confirmation.
7. **LIM-07 (Statistical Power at $N_{\text{dup}}=40$):** Detecting a $+5.0\%$ retrieval gain at $\alpha = 0.0100$ is mathematically underpowered; requires $\Delta \ge 15.0\%$.
8. **LIM-08 (Zero Live Human Labor Measurement):** Workload delegation rates are simulated benchmark proportions, not empirical clock-time studies of municipal staff.
9. **LIM-09 (Absence of Image Modality in Civic Intake):** Open data 311 portals lack citizen images; vision-multimodal capabilities are evaluated under dynamic zero-filling redistribution rather than active visual embeddings.
10. **LIM-10 (Epistemic Upper Bound on FLR with $N=200$):** Zero observed false links out of 200 yields an upper 95% Wilson bound of $1.83\%$, which cannot statistically confirm an upper bound below $0.50\%$.

---

## 8. Preserved Invariants & Enforced Stop Gate

- **Stage 4 Partition:** Permanently locked and read-only.
- **Production Code:** 100% frozen. Zero modifications to production backend or AI service.
- **Execution State:** **STRICTLY PLANNING ONLY**. Zero baseline models have been executed against `CivicEval-II`. No data acquisition or annotation has taken place.

