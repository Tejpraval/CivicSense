# CivicSense — Phase 7: Methodological Correction Audit & Scientific Integrity Report

**Document Status:** COMPLETE AUDIT RECORD  
**Date:** November 2026  
**Lead Authority:** Senior Academic Research Analyst & AI Evaluation Team  
**Reference Specification:** [`docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md)  
**Historical Evidence Baseline:** Phase 5.3 Stage 4 Held-Out Evaluation ($N=240$) & Stage 5 Robustness Suite ($N=980$)

---

## 1. Executive Summary & Purpose

Before authorizing execution of comparative baseline experiments in Phase 7, a rigorous methodological audit was conducted across the pre-registered execution plan. This audit resolves mathematical, empirical, and statistical inconsistencies identified in prior working drafts, ensuring that:
1. All partition counts match the ground truth of the dataset files exactly.
2. The independent annotation protocol for `CivicEval-II` enforces rigorous operational criteria beyond naive proximity.
3. Candidate pools are frozen, causal, and identical for all 9 baselines and CivicSense.
4. Hypotheses, null formulations, statistical tests, and multiple-testing corrections are mathematically aligned.
5. Success criteria have unambiguous denominators and pre-registered statistical power boundaries.
6. The epistemic integrity of the Stage 4 benchmark and the new evaluation set is preserved with zero data leakage.

---

## 2. Reconciled CivicEval-600 Partition Arithmetic

### 2.1. Audit Finding: Discrepancy in Earlier Drafts
Earlier working drafts incorrectly stated that partitions were mapped by entire batch files (e.g. Batches 01–04 and 09–12 for Dev, Batches 05–06 for Calibration), which falsely implied 400 Dev records and 100 Calibration records with Batches 07–08 unassigned.

### 2.2. Empirical Ground-Truth Resolution
Direct inspection of all 12 benchmark JSON files (`civic_eval_public_batch_01_50.json` through `civic_eval_public_batch_12_50.json`) reveals that **every single batch contributes to each partition in a stratified manner**:

| CivicEval-600 Batch File | Total Records | Development (`dev`) | Calibration (`calibration`) | Held-Out (`held_out_test`) | Stratification Rationale |
| :--- | :---: | :---: | :---: | :---: | :--- |
| **Batch 01 (Pilot Refinement)** | 50 | 17 | 17 | 16 | Pilot distribution calibration |
| **Batch 02 (Chicago Ingestion)** | 50 | 20 | 10 | 20 | Stratified 40 / 20 / 40 split |
| **Batch 03 (SF Ingestion)** | 50 | 21 | 9 | 20 | Stratified 40 / 20 / 40 split |
| **Batch 04 (NYC Ingestion)** | 50 | 22 | 4 | 24 | Stratified 40 / 20 / 40 split |
| **Batch 05 (Expansion Quad 2)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 06 (Expansion Quad 2)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 07 (Expansion Quad 2)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 08 (Expansion Quad 2)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 09 (Expansion Quad 3)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 10 (Expansion Quad 3)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 11 (Expansion Quad 3)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **Batch 12 (Expansion Quad 3)** | 50 | 20 | 10 | 20 | Uniform 40 / 20 / 40 split |
| **TOTAL CIVICEVAL-600** | **600** | **240 (40.0%)** | **120 (20.0%)** | **240 (40.0%)** | **100% Empirically Reconciled** |

**Conclusion:** The four-partition architecture is mathematically consistent:
- Development: exactly $N=240$.
- Calibration: exactly $N=120$.
- Historical Stage 4 Held-Out: exactly $N=240$.
- New Evaluation Dataset (`CivicEval-II`): target $N=240$.

---

## 3. CivicEval-II Annotation Protocol & Duplicate Sampling Frame

### 3.1. Physical Incident Definition vs Naive Proximity
- **Core Principle:** Spatial-temporal proximity is a necessary condition for report grouping, but **never sufficient proof of duplicate identity**.
- **Incident Definition:** Two reports represent the same physical incident if and only if they describe the exact same physical asset and specific defect (e.g. the same pothole on the northbound lane) requiring a single physical municipal work order.
- **Hard-Negative Sampling:**
  - $N=30$ co-located cross-category records ($d < 15\text{m}$, same block, different problem type).
  - $N=30$ co-located same-category distinct asset records ($d < 25\text{m}$, e.g. fallen tree limb vs root pavement upheaval).
  - $N=40$ corridor non-duplicates ($50\text{m} \le d \le 200\text{m}$ along the same street).
- **Genuine Duplicate Sampling Across Distances:**
  - $N=18$ near-field duplicates ($d \le 25\text{m}, \Delta t \le 48\text{h}$).
  - $N=14$ mid-range drift duplicates ($25\text{m} < d \le 75\text{m}$).
  - $N=8$ temporal lag duplicates ($d \le 50\text{m}, 3\text{d} \le \Delta t \le 14\text{d}$).

### 3.2. Adjudication & Fleiss' Kappa Reporting
- **Panel:** 3 independent human annotators evaluating reports blindly.
- **Labels:** Standard 3-class action space (`ATTACH_TO_EXISTING`, `MANUAL_REVIEW_REQUIRED`, `CREATE_NEW_INCIDENT`).
- **Consensus:** $3/3$ unanimous or $2/3$ majority adopted. Complete disagreements ($1/1/1$) are escalated to a Senior Municipal Adjudicator. Cases that remain unresolved after expert inspection are **permanently discarded and replaced via stratified sampling**.
- **Fleiss' Kappa Threshold:** Enforced minimum $\kappa \ge 0.80$ computed across all cases, reported separately for the Natural Cohort ($N=160$) and Synthetic Cohort ($N=80$).

### 3.3. Multi-City Duplicate Sampling Frame & Limitations
- **Chicago ($N=16$ duplicates):** Sampled from official Socrata duplicate linkage (`duplicate = true`). Inherits municipal clerk clerical error risks.
- **San Francisco ($N=12$) & NYC ($N=12$):** Candidate pairs generated via spatiotemporal co-location clustering and confirmed by unanimous/majority 3-annotator adjudication.
- **Limitation:** SF and NYC duplicates represent expert-adjudicated research labels rather than municipal administrative ground truth.

---

## 4. Candidate-Pool Construction Architecture

To eliminate database variance across benchmark runs, Phase 7 pre-computes and freezes candidate pools:
1. **Target-Report Exclusion:** The target report is strictly excluded from its candidate pool ($c.\text{id} \neq r_{\text{target}}.\text{id}$).
2. **Temporal Causality:** All candidates must have timestamps prior to or simultaneous with the target report ($t_c \le t_{\text{target}}$).
3. **True Duplicate Inclusion Guarantee:** For all verified duplicate cases ($N=40$), the true parent incident is guaranteed to be present in $\mathcal{C}_{\text{pool}}$.
4. **Pool Size & Distribution:** $K \in [5, 20]$, empirical target mean $K = 10$. Empty candidate pools ($K=0$) are supported for geographically isolated cases, triggering fast-path `CREATE_NEW_INCIDENT` ($<0.01\text{ms}$).
5. **Metric Separation:**
   - Candidate Retrieval Metrics (Recall@1, MRR) are evaluated strictly on the $N=40$ verified duplicates.
   - Decision-Classification Metrics (FLR, Accuracy, Macro-F1, Precision) are evaluated across all $N=240$ cases.

---

## 5. Reconciled Baseline Fair Comparison Matrix

All models implement the unified contract:
$$\text{predict}(r_{\text{target}}, \mathcal{C}_{\text{pool}}) \rightarrow \{\hat{y} \in \{\text{ATTACH}, \text{REVIEW}, \text{CREATE\_NEW}\}, \text{top\_id}, \text{score}, t_{\text{ms}}\}$$

| Baseline ID | Architecture | Inputs | Tuning Strategy (Dev $N=240$) | 3-Class Action Routing Formula |
| :---: | :--- | :--- | :--- | :--- |
| **B1** | Classical TF-IDF | Text only | 100 threshold grid-search pairs | $s \ge \tau_a \implies \text{ATTACH}$; $\tau_r \le s < \tau_a \implies \text{REVIEW}$; $s < \tau_r \implies \text{CREATE\_NEW}$ |
| **B2** | Okapi BM25 | Text only | Min-max pool norm; Dev grid search | $\tilde{s} \ge \tau_a \implies \text{ATTACH}$; $\tau_r \le \tilde{s} < \tau_a \implies \text{REVIEW}$; $\tilde{s} < \tau_r \implies \text{CREATE\_NEW}$ |
| **B3** | Uncalibrated SBERT | Text only | Raw bi-encoder cosines | $s \ge 0.75 \land d \le 75\text{m} \implies \text{ATTACH}$; $0.50 \le s < 0.75 \lor d > 75\text{m} \implies \text{REVIEW}$; $s < 0.50 \implies \text{CREATE\_NEW}$ |
| **B4** | Semantic-Only Ablation | Text only | Full pipeline w/o space & time | $s_{\text{text}} \ge 0.75 \implies \text{ATTACH}$; $0.50 \le s < 0.75 \implies \text{REVIEW}$; $s < 0.50 \implies \text{CREATE\_NEW}$ ($d_{\text{max}}=\infty$) |
| **B5** | Geospatial Ablation | Coords only | Linear distance decay | $d \le 25\text{m} \implies \text{ATTACH}$; $25\text{m} < d \le 75\text{m} \implies \text{REVIEW}$; $d > 75\text{m} \implies \text{CREATE\_NEW}$ |
| **B6** | ST-DBSCAN Clustering | Space+Time+Cat | Radius $\epsilon_1, \epsilon_2$ tuned on Dev | Core cluster merge $\implies \text{ATTACH}$; noise $\implies \text{CREATE\_NEW}$; boundary point $\implies \text{REVIEW}$ |
| **B7** | Static Weighted Fusion | Multimodal | Zero-fill missing modalities | $s_{\text{static}} \ge \tau_a \implies \text{ATTACH}$; $\tau_r \le s < \tau_a \implies \text{REVIEW}$; $s < \tau_r \implies \text{CREATE\_NEW}$ |
| **B8** | Multimodal w/o 75m Gate | Multimodal | Full pipeline without distance gate | $P \ge 0.80 \land s_{\text{cat}} \ge 0.50 \implies \text{ATTACH}$; $0.50 \le P < 0.80 \implies \text{REVIEW}$; $P < 0.50 \implies \text{CREATE\_NEW}$ |
| **B9** | Human Review Reference | All reports | Administrative status-quo reference | $100\%$ assigned to `MANUAL_REVIEW_REQUIRED` (Recall@1 = N/A) |
| **CS** | CivicSense Complete | Multimodal | Frozen production pipeline | $P \ge 0.80 \land d \le 75\text{m} \land s_{\text{cat}} \ge 0.50 \implies \text{ATTACH}$; $0.50 \le P < 0.80 \lor \dots \implies \text{REVIEW}$; $P < 0.50 \implies \text{CREATE\_NEW}$ |

---

## 6. Corrected Hypothesis-to-Test Matrix & Statistical Power Analysis

### 6.1. Reconciled Hypotheses Matrix

| Hypothesis ID | Evaluated Comparison | Statistical Unit | Primary Metric | Null Hypothesis ($H_0$) | Alternative Hypothesis ($H_1$) | Statistical Test & Multi-Testing Family |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- |
| **H1** | SBERT dense retrieval vs Okapi BM25 (CS vs B2) | Verified duplicate cases ($N_{\text{dup}}=40$) | Candidate Retrieval Recall@1 | $H_0: \text{Recall@1}(\text{CS}) \le \text{Recall@1}(\text{B2})$ | $H_1: \text{Recall@1}(\text{CS}) > \text{Recall@1}(\text{B2})$ | One-tailed McNemar's test on paired binary outcomes (FWER Family) |
| **H2** | Semantic-only safety penalty (B4 vs absolute ceiling) | Non-duplicate cases ($N_{\text{non-dup}}=200$) | False-Link Rate (FLR) | $H_0: \text{FLR}(\text{B4}) \le 0.50\%$ | $H_1: \text{FLR}(\text{B4}) > 0.50\%$ | Exact one-tailed Binomial test against $p_0 = 0.005$ (Standalone Safety) |
| **H3** | Geospatial-only safety penalty (B5 vs absolute ceiling) | Co-located distinct challenge cases ($N=25$) | Co-located False-Link Rate | $H_0: \text{FLR}_{\text{coloc}}(\text{B5}) \le 0.50\%$ | $H_1: \text{FLR}_{\text{coloc}}(\text{B5}) > 0.50\%$ | Exact one-tailed Binomial test against $p_0 = 0.005$ (Standalone Safety) |
| **H4** | ST-DBSCAN corridor chaining (B6 vs CS) | Corridor challenge non-duplicates ($N=25$) | Corridor False-Merge Rate ($\text{FMR}$) | $H_0: \text{FMR}_{\text{corr}}(\text{B6}) \le \text{FMR}_{\text{corr}}(\text{CS})$ | $H_1: \text{FMR}_{\text{corr}}(\text{B6}) > \text{FMR}_{\text{corr}}(\text{CS})$ | One-tailed McNemar's test / Fisher's exact test (FWER Family) |
| **H5** | Dynamic weight redistribution vs static zero-filling (CS vs B7) | Missing-modality cases ($N=15$) | Top-1 composite similarity score | $H_0: \text{Score}_{\text{miss}}(\text{CS}) \le \text{Score}_{\text{miss}}(\text{B7})$ | $H_1: \text{Score}_{\text{miss}}(\text{CS}) > \text{Score}_{\text{miss}}(\text{B7})$ | One-tailed Wilcoxon signed-rank test on paired candidate scores (FWER Family) |
| **H6** | 75m distance gate safety on corridor cases (B8 vs CS) | Corridor non-duplicates at $d \in [76\text{m}, 120\text{m}]$ ($N=20$) | Corridor False-Link Rate | $H_0: \text{FLR}_{\text{corr}}(\text{B8}) \le \text{FLR}_{\text{corr}}(\text{CS})$ | $H_1: \text{FLR}_{\text{corr}}(\text{B8}) > \text{FLR}_{\text{corr}}(\text{CS})$ | One-tailed Fisher's exact test / McNemar's test (FWER Family) |
| **H7** | Calibration drift under relational challenge shift | Natural ($N=160$) vs Synthetic ($N=80$) cohorts | Expected Calibration Error (ECE) | $H_0: \text{ECE}_{\text{syn}} \le \text{ECE}_{\text{nat}}$ | $H_1: \text{ECE}_{\text{syn}} > \text{ECE}_{\text{nat}}$ | $B=1,000$ non-parametric bootstrap test on $\Delta \text{ECE}$ (Diagnostic Audit) |

### 6.2. Statistical Power Analysis & Sample Size Limitations ($N=240$)
- **FLR Bound ($\text{FLR} \le 0.50\%$, Upper Wilson Bound $\le 2.0\%$):**
  - With $N_{\text{non-dup}} = 200$, 0 false links yields $[0.00\%, 1.83\%]$ (satisfies upper bound $\le 2.0\%$).
  - A single false link ($1 / 200 = 0.50\%$) yields 95% Wilson CI $[0.09\%, 2.76\%]$, which violates the upper bound. Thus, the system has zero tolerance for more than 0 false links if the upper confidence bound is enforced.
- **Recall@1 Bound ($\text{Recall@1} \ge 90.0\%$ on $N_{\text{dup}} = 40$):**
  - $36 / 40$ yields $90.0\%$, with 95% Wilson CI $[77.0\%, 96.0\%]$.
  - Under McNemar's test with Holm-Bonferroni correction ($\alpha = 0.0125$), detecting a $+5.0\%$ difference ($2 / 40$) is **statistically impossible** ($p \approx 0.62$).
  - Achieving statistical significance requires an effect size of $\Delta \ge 15.0\%$ ($b \ge 6, c \le 1$). The protocol explicitly notes this power limitation.

---

## 7. Master List of Corrections & Unresolved Limitations

### 7.1. Master List of Protocol Corrections Applied
1. **Partition Arithmetic:** Corrected the partition definition from whole-batch assignments (which falsely implied 400 Dev / 100 Calib) to the authentic empirical 40/20/40 stratified split across all 12 batches ($N=240$ Dev, $N=120$ Calib, $N=240$ Historical Held-Out).
2. **Annotation Protocol:** Replaced naive spatiotemporal proximity with an explicit operational definition of identical physical incident (asset identity, defect identity, non-equivalence rules for recurring events and street corridors).
3. **Hard-Negative Sampling:** Formally integrated 100 hard negatives (cross-category co-located, same-category distinct assets, corridor non-duplicates) to eliminate trivial discrimination.
4. **Genuine Duplicate Diversity:** Expanded duplicate sampling across wider distance drifts ($25\text{m}-75\text{m}$) and temporal reporting lags ($3\text{d}-14\text{d}$).
5. **Disagreement Handling:** Replaced arbitrary voting with a formal 3-annotator protocol, senior panel escalation, and permanent discarding of unresolvable cases with attrition logging.
6. **Fleiss' Kappa Calculation:** Embedded exact Fleiss' kappa formula, enforced $\kappa \ge 0.80$, and mandated cohort-stratified kappa reporting.
7. **Candidate Pool Architecture:** Added target-report exclusion, temporal causality constraints, guaranteed true-duplicate inclusion, empty candidate pool handling ($K=0$), and separation of retrieval vs routing metrics.
8. **Hypotheses Alignment:** Reconciled all 7 hypotheses (H1–H7) with explicit statistical units, mathematical null/alternative pairs, metrics, and Holm-Bonferroni family definitions.
9. **Baseline Fairness:** Reclassified B9 as an administrative workload baseline (excluding it from retrieval comparisons), specified BM25 min-max pool score normalization, and gave all parametric baselines equal Dev grid-search tuning budgets.
10. **Metric Denominators:** Defined exact denominators for FLR ($N_{\text{non-dup}}=200$), Recall@1 ($N_{\text{dup}}=40$), Precision ($N_{\text{auto}}$), and Autonomous Rate ($N_{\text{total}}=240$), explicitly documenting sample size power limits.

### 7.2. Master Ledger of Unresolved Limitations (Preserved for Scientific Integrity)
1. **LIM-01 (Concurrency Proposal Decoupling):** High-concurrency duplicate bursts (Mode B) still generate redundant action proposals without distributed locking.
2. **LIM-02 (Database Outage Durability):** Outages drop intake with HTTP 500 without durable offline queueing.
3. **LIM-03 (Departmental Category Overlap):** Intra-department category pairs (`roads`/`footpaths`) allow automated merging when text and location are identical ($s_{\text{cat}} \ge 0.50$).
4. **LIM-04 (Circuit Breaker Absence):** AI service timeout is per-request `AbortController` rather than an adaptive, stateful circuit breaker.
5. **LIM-05 (Historical Duplicate City Provenance):** CivicEval-600 duplicates ($N=72$) originate 100% from Chicago due to portal open-data schemas; SF and NYC duplicate recall in historical benchmarks is unsupported.
6. **LIM-06 (Empirical Adjudication in CivicEval-II):** SF and NYC duplicates in `CivicEval-II` ($N=24$) rely on 3-annotator panel adjudication rather than agency work-order confirmation.
7. **LIM-07 (Statistical Power at $N_{\text{dup}}=40$):** With $N_{\text{dup}}=40$, the 95% CI span is $19$ percentage points, and detecting a $+5.0\%$ retrieval gain at $\alpha = 0.0125$ is mathematically underpowered (requires $\Delta \ge 15.0\%$).
8. **LIM-08 (Zero Live Human Labor Measurement):** Workload delegation rates are simulated benchmark proportions, not empirical clock-time studies of municipal staff.

---

## 8. Preserved Invariants & Enforced Stop Gate

- **Stage 4 Partition:** Locked and read-only. Zero baseline re-tuning or re-ranking against CivicEval-600 `held_out_test`.
- **Production Code:** 100% frozen. Zero modifications to production backend or AI service.
- **Execution State:** **STRICTLY PLANNING ONLY**. Zero baseline models have been executed against `CivicEval-II`. No data acquisition or annotation has taken place.

