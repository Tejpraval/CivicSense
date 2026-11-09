# CivicSense — Phase 7: Experimental Execution Plan for Comparative Evaluation & Ablation Benchmarking
## Master Pre-Registration Protocol, Independent Dataset Design, Baseline Contracts, and Statistical Testing Framework (Final Consistency-Audited Edition)

**Document Status:** FROZEN PRE-REGISTRATION PLAN — AWAITING STAKEHOLDER AUTHORIZATION  
**Execution State:** STRICTLY PLANNING ONLY — ZERO EXPERIMENTS EXECUTED  
**Date:** November 2026 (Final Consistency & Numerical Audit)  
**Lead Authority:** Senior Academic Research Analyst & AI Evaluation Team  
**Repository Working Directory:** `CivicSense/docs/research/`  
**Target Execution Harness:** `CivicSense/ai-services/evaluation/scripts/run_phase_7_baselines.py`

---

## 1. Executive Summary & Epistemic Test Set Boundary

Following the formal completion and freeze of Phase 6 (Systematic Literature Review & Claim-Validation Audit) and the methodological audits, this document establishes the **pre-registered experimental execution protocol for Phase 7**.

### 1.1. Epistemic Test Set Boundary & Historic Benchmark Preservation
In rigorous machine learning methodology (Dwork et al., 2015; Recht et al., 2019), **a test set ceases to be an untouched held-out partition once its predictions have been unsealed, analyzed, and audited.**
- The existing **CivicEval-600 held-out partition ($N=240$)** was accessed, evaluated, and scrutinized in Phase 5.3 Stage 4, Phase 5.4, and Phase 6. Its individual failure modes (e.g., corridor probe `CE-AMB-0202`, the 5 duplicates at $81\text{m}-162\text{m}$, and the Bin 10 distribution shift) are fully known to the research team.
- **Representing the Phase 5 held-out partition as a blind test set for new comparative baselines would violate scientific integrity and risk adaptive overfitting.**
- Therefore, the Phase 5.3 Stage 4 held-out results ($N=240$) are **permanently locked and preserved strictly as historical benchmark results**.
- Phase 7 comparative benchmarking evaluates all nine baselines and CivicSense against a **newly designed, independently adjudicated evaluation dataset (`CivicEval-II`, $N=240$)**.

---

## 2. Reconciled Four-Partition Architecture & Empirical Sample Counts

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 PHASE 7 FOUR-PARTITION ARCHITECTURE                              │
├──────────────────────────────┬────────────────────────┬───────────────────┬──────────────────────┤
│  Partition 1: Development    │ Partition 2: Calib     │ Partition 3: P5   │ Partition 4: New     │
│   (CivicEval-600, N=240)     │ (CivicEval-600, N=120) │ Historical (N=240)│ Eval (CivicEval-II)  │
├──────────────────────────────┼────────────────────────┼───────────────────┼──────────────────────┤
│ • Baseline algorithm coding  │ • Dedicated fitting    │ • PERMANENTLY     │ • BLIND, UNTOUCHED   │
│ • TF-IDF vectorizer fitting  │   & evaluation of post-│   LOCKED          │   EVALUATION SET     │
│ • BM25 index construction    │   hoc calibration      │ • Historical      │ • Independent multi- │
│ • Threshold grid-search      │ • Isotonic regression, │   benchmark record│   annotator labels   │
│ • Hyperparameter tuning      │   Platt scaling tests  │ • Zero re-tuning  │ • Multi-city dups    │
│ • Open exploratory analysis  │ • Isolated from Dev    │ • Read-only ref   │ • SINGLE-PASS ONLY   │
└──────────────────────────────┴────────────────────────┴───────────────────┴──────────────────────┘
```

1. **Partition 1: Development ($N=240$, CivicEval-600 `dev`):**
   - *Allowed Usage:* Open exploratory analysis, TF-IDF vocabulary fitting, BM25 index construction, hyperparameter tuning, decision threshold grid search ($\tau_{\text{attach}}, \tau_{\text{review}}$), and ST-DBSCAN radius optimization ($\epsilon_1, \epsilon_2$).
2. **Partition 2: Calibration ($N=120$, CivicEval-600 `calibration`):**
   - *Allowed Usage:* Dedicated calibration partition. Strictly reserved for fitting and assessing post-hoc calibration methods (Isotonic Regression, Temperature Scaling) in isolation from the Development tuning set, preventing optimistic calibration bias.
3. **Partition 3: Historical Stage 4 Frozen Partition ($N=240$, CivicEval-600 `held_out_test`):**
   - *Allowed Usage:* Permanent historical benchmark record. Locked with registered SHA-256 hashes (`f70e5708...` config, `e2d1e4da...` calibrator). **No baseline tuning, parameter adjustment, or comparative re-ranking may be performed against this partition.**
4. **Partition 4: New Independent Evaluation Dataset (`CivicEval-II`, $N=240$):**
   - *Allowed Usage:* Strictly blind, single-pass comparative evaluation of the final frozen baselines (B1–B9) and CivicSense. Sealed until all baseline harnesses are verified on Development.

### 2.1. Empirical Stratification Ledger across All 12 Batches
All 12 batches contribute to each partition in a stratified manner:
- Batches 01–04: Batch 01 (17 dev / 17 cal / 16 held-out), Batch 02 (20/10/20), Batch 03 (21/9/20), Batch 04 (22/4/24).
- Batches 05–12: Exactly 20 dev, 10 cal, 20 held-out per batch ($8 \times 20 = 160$ dev, $8 \times 10 = 80$ cal, $8 \times 20 = 160$ held-out).
- Sum: **Dev = 240 (40.0%), Calibration = 120 (20.0%), Held-Out = 240 (40.0%)**, Total = 600 records.

---

## 3. CivicEval-II Master Sample Allocation Table ($N=240$)

### 3.1. Reconciled Master Sample Allocation Ledger
Every record in `CivicEval-II` has **exactly one primary cohort assignment**, **exactly one ground-truth label**, and **exactly one municipal source**. Hard negatives and missing-modality cases are categorized by subtype within their primary cohorts. Every row and column sums to exact values.

| Primary Cohort | Epistemic Ground Truth | Subtype Specification | Chicago 311 (`v6vf-nfxy`) | DataSF 311 (`vw6y-z8j6`) | NYC 311 (`erm2-nwe9`) | Subtotal Records |
| :--- | :--- | :--- | :---: | :---: | :---: | :---: |
| **Natural Municipal** ($N=160$) | `SAME_INCIDENT` ($N=28$) | Near-field duplicate ($d \le 25\text{m}, \Delta t \le 48\text{h}$) | 6 | 4 | 4 | **14** |
| | | Mid-range drift duplicate ($25\text{m} < d \le 75\text{m}$) | 4 | 3 | 3 | **10** |
| | | Temporal lag duplicate ($d \le 50\text{m}, 3\text{d} \le \Delta t \le 14\text{d}$) | 2 | 1 | 1 | **4** |
| | `DIFFERENT_INCIDENT` ($N=118$) | Natural hard negative ($d \le 100\text{m}$, distinct defect) | 14 | 12 | 12 | **38** |
| | | Natural neighborhood distinct issue ($100\text{m}-500\text{m}$) | 16 | 12 | 12 | **40** |
| | | Natural geographically isolated novel issue ($>500\text{m}$) | 16 | 12 | 12 | **40** |
| | `INSUFFICIENT_EVIDENCE` ($N=14$) | Vague citizen narrative / borderline location | 6 | 4 | 4 | **14** |
| **Synthetic Challenge** ($N=80$) | `SAME_INCIDENT` ($N=12$) | Corridor boundary duplicate ($60\text{m} \le d \le 75\text{m}$) | 2 | 2 | 2 | **6** |
| | | Extreme lexical paraphrase duplicate | 2 | 2 | 2 | **6** |
| | `DIFFERENT_INCIDENT` ($N=62$) | Co-located cross-category probe ($d = 0\text{m}$, diff cat) | 11 | 7 | 7 | **25** |
| | | Corridor non-duplicate probe ($76\text{m} \le d \le 120\text{m}$) | 9 | 7 | 6 | **22** |
| | | Co-located same-category distinct asset ($d \le 15\text{m}$) | 6 | 4 | 5 | **15** |
| | `INSUFFICIENT_EVIDENCE` ($N=6$) | Missing GPS telemetry / corrupt coordinates probe | 2 | 2 | 2 | **6** |
| **TOTALS BY SOURCE** | | | **96 (40.0%)** | **72 (30.0%)** | **72 (30.0%)** | **240 (100%)** |

### 3.2. Detailed Arithmetic Verification
1. **Source Portal Column Totals:**
   - Chicago 311: $6 + 4 + 2 + 14 + 16 + 16 + 6 + 2 + 2 + 11 + 9 + 6 + 2 = \mathbf{96}$ (40.0%)
   - DataSF 311: $4 + 3 + 1 + 12 + 12 + 12 + 4 + 2 + 2 + 7 + 7 + 4 + 2 = \mathbf{72}$ (30.0%)
   - NYC 311: $4 + 3 + 1 + 12 + 12 + 12 + 4 + 2 + 2 + 7 + 6 + 5 + 2 = \mathbf{72}$ (30.0%)
   - Grand Total: $96 + 72 + 72 = \mathbf{240}$ (100.0%)
2. **Cohort Allocations:**
   - Natural Municipal Cohort: $14 + 10 + 4 + 38 + 40 + 40 + 14 = \mathbf{160}$ (66.7%)
     *(Chicago: 64, SF: 48, NYC: 48)*
   - Synthetic Challenge Cohort: $6 + 6 + 25 + 22 + 15 + 6 = \mathbf{80}$ (33.3%)
     *(Chicago: 32, SF: 24, NYC: 24)*
3. **Epistemic Ground-Truth Totals:**
   - `SAME_INCIDENT`: $14 + 10 + 4 + 6 + 6 = \mathbf{40}$ ($16.67\%$)
     *(Chicago: 16, SF: 12, NYC: 12)*
   - `DIFFERENT_INCIDENT`: $38 + 40 + 40 + 25 + 22 + 15 = \mathbf{180}$ ($75.00\%$)
     *(Chicago: 72, SF: 54, NYC: 54)*
   - `INSUFFICIENT_EVIDENCE`: $14 + 6 = \mathbf{20}$ ($8.33\%$)
     *(Chicago: 8, SF: 6, NYC: 6)*
4. **Safety Denominator Population:**
   - Non-Duplicates for False-Link Rate: $N_{\text{non-dup}} = N_{\text{DIFFERENT}} + N_{\text{INSUFFICIENT}} = 180 + 20 = \mathbf{200}$.

---

## 4. Deterministic Candidate Generation & Selection Protocol

To guarantee 100% bitwise reproducibility and eliminate candidate pool variance across models, candidate generation is pre-computed and frozen prior to evaluation.

### 4.1. Pre-Computation & Freezing Invariant
- Candidate pools are pre-computed using the operational filter and frozen into the `CivicEval-II` JSON case objects **BEFORE any baseline or system model is executed**.
- No candidate retrieval is executed dynamically during baseline inference.
- Every model receives the **exact same frozen candidate array** $\mathcal{C}_{\text{pool}}$.

### 4.2. Operational Generation Filter (Stage A)
For target report $r_{\text{target}}$, candidate selection queries the historical incident pool using:
1. **Spatial Filter:** Haversine distance $d(r_{\text{target}}, c) \le 500.0\text{m}$ (matching production `spatial_candidate_query_radius_meters`).
2. **Temporal Filter:** Timestamp causality $t_c \le t_{\text{target}}$ and time window $t_{\text{target}} - t_c \le 30.0\text{ days}$.
3. **Target Exclusion:** The target report is strictly excluded from its own pool ($c.\text{id} \neq r_{\text{target}}.\text{id}$).
4. **Label Blindness:** Ground-truth duplicate labels are **NEVER accessed** during candidate generation.

### 4.3. Deterministic Ordering and Tie-Breaking
When candidates satisfy the spatial and temporal filters, they are sorted deterministically before pool truncation:
1. **Primary Sort Key:** Spatial distance $d(r_{\text{target}}, c)$ in ascending order (closest physical distance first).
2. **Secondary Sort Key:** Absolute temporal delta $|t_{\text{target}} - t_c|$ in ascending order (most recent ticket first).
3. **Tertiary Tie-Breaker (Bitwise Invariant):** Unique string identifier `c.id` in ascending lexicographic order (UTF-8 byte comparison).

### 4.4. Pool Size Cap ($K \le 20$) & Truncation
- If more than 20 candidates satisfy the filtering rules, the pool is deterministically truncated to the top 20 candidates under the sort order: $\mathcal{C}_{\text{pool}} = \mathcal{C}_{\text{sorted}}[:20]$.
- If fewer than 20 candidates satisfy the rules, the pool contains all $K < 20$ valid candidates.
- If zero candidates satisfy the rules, $\mathcal{C}_{\text{pool}} = \emptyset$ ($K=0$).

### 4.5. Treatment of Degraded Telemetry
- **Missing Target GPS:** If target coordinates are null or invalid (`(0, 0)`), spatial distance cannot be evaluated. The operational candidate generator immediately returns an **empty pool** ($\mathcal{C}_{\text{pool}} = \emptyset, K=0$). Production triage routes the report to `MANUAL_REVIEW_REQUIRED` (Check 1: missing coordinates gate).
- **Missing Candidate GPS:** Candidate records lacking valid coordinates cannot satisfy $d \le 500\text{m}$ and are excluded during Stage A filtering.
- **Missing Target Timestamp:** Defaulted to case ingestion timestamp $t_{\text{ingest}}$.
- **Missing Candidate Timestamp:** Assumed active at $t_{\text{target}}$ with $\Delta t = 30.0\text{ days}$ (maximum allowed window).

### 4.6. Candidate-Generation Metrics Reporting
The evaluation harness must report candidate generation performance separately:
- **Uncapped Candidate-Generation Recall ($\text{Recall@}\infty_{\text{gen}}$):**
  $$\text{Recall@}\infty_{\text{gen}} = \frac{\sum_{i \in \text{Duplicates}} \mathbb{I}(\text{true\_parent} \in \mathcal{C}_{\text{filter\_500m}}^{(i)})}{N_{\text{dup}}}$$
- **Capped Candidate-Generation Recall ($\text{Recall@20}_{\text{gen}}$):**
  $$\text{Recall@20}_{\text{gen}} = \frac{\sum_{i \in \text{Duplicates}} \mathbb{I}(\text{true\_parent} \in \mathcal{C}_{\text{pool\_cap20}}^{(i)})}{N_{\text{dup}}}$$
Both metrics must be reported to isolate spatial filter coverage from the 20-candidate capacity cap.

---

## 5. Specification of Missing-Modality Cases (H5)

Hypothesis H5 evaluates system resilience under degraded intake. The $N=15$ missing-modality cases are explicitly identified and defined across 3 distinct cohorts:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                H5 MISSING-MODALITY CASE LEDGER (N=15)                            │
├─────────┬───────────────────────────┬────┬─────────────────────────────┬─────────────────────────┤
│ Cohort  │ Degraded Intake Condition │ N  │ Municipal Distribution      │ Production Handling     │
├─────────┼───────────────────────────┼────┼─────────────────────────────┼─────────────────────────┤
│ Group A │ Missing GPS Telemetry     │ 6  │ Chi: 2, SF: 2, NYC: 2       │ w_geo=0, route to REVIEW│
│ Group B │ Missing Citizen Narrative │ 6  │ Chi: 2, SF: 2, NYC: 2       │ w_text=0, rely on geo   │
│ Group C │ Missing / Other Category  │ 3  │ Chi: 1, SF: 1, NYC: 1       │ w_cat=0, rely on text   │
├─────────┴───────────────────────────┴────┴─────────────────────────────┴─────────────────────────┤
│ TOTAL MISSING-MODALITY EVALUATION COHORT: N = 15                                                 │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

1. **Group A: Missing GPS Telemetry ($N=6$):**
   - Coordinates are `null`, `(0, 0)`, or out of bounds (corrupt geocoding).
   - Ground truth: `INSUFFICIENT_EVIDENCE` (2 Chicago, 2 SF, 2 NYC).
   - Production behavior: Trigger Check 1 missing-coordinates gate, dynamic redistribution sets $w_{\text{geo}}=0$, routes to `MANUAL_REVIEW_REQUIRED`.
2. **Group B: Missing Citizen Narrative / Free Text ($N=6$):**
   - Free-form citizen remarks are blank or whitespace-only (`text = ""`), reflecting web-portal submissions where users select categories without comments.
   - Ground truth: 2 `SAME_INCIDENT`, 4 `DIFFERENT_INCIDENT` (2 Chicago, 2 SF, 2 NYC).
   - Production behavior: Dynamic redistribution sets $w_{\text{text}}=0$ and redistributes weight across coordinates, category, and timestamp.
3. **Group C: Missing / Unmapped Canonical Category ($N=3$):**
   - Category is missing, generic "Other", or unmapped (`category = "other"`), where category similarity $s_{\text{cat}}$ cannot be computed.
   - Ground truth: 1 `SAME_INCIDENT`, 2 `DIFFERENT_INCIDENT` (1 Chicago, 1 SF, 1 NYC).
   - Production behavior: Dynamic redistribution sets $w_{\text{category}}=0$ and redistributes weight across text, coordinates, and timestamp.

### 5.1. Distinguishing Citizen Narratives from Standardized Municipal Fields
- **Chicago 311 & DataSF:** Provide authentic, unstructured citizen-written narratives (e.g., "Huge pothole blowing out tires near alley entrance").
- **NYC 311:** Publishes standardized administrative descriptor pick-lists (e.g. `descriptor: "Pothole"`) rather than raw citizen-authored prose.
- **Reporting Rule:** The research synthesis must **NOT represent standardized administrative descriptors as citizen-written text**. In Group B, citizen remarks are explicitly unpopulated to test ranking based purely on spatial, categorical, and temporal signals.

---

## 6. Disaggregated H1 Retrieval Metrics Specification

Candidate retrieval evaluation must strictly separate Stage A candidate generation from Stage B ranking:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 TWO-STAGE RETRIEVAL METRIC EQUATIONS                             │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Stage A Candidate Generation (Common to all models):                                             │
│   Recall@20_gen = |{i in Dups : true_parent in C_pool}| / N_dup                                  │
│                                                                                                  │
│ Stage B Conditional Candidate Ranking:                                                           │
│   H1a (SBERT vs BM25):                                                                           │
│     Recall@1_cond(B3) = |{i : top_cand(B3) == true_parent and true_parent in C_pool}| / N_gen    │
│     Recall@1_cond(B2) = |{i : top_cand(B2) == true_parent and true_parent in C_pool}| / N_gen    │
│                                                                                                  │
│   H1b (Complete CivicSense vs BM25):                                                             │
│     Recall@1_cond(CS) = |{i : top_cand(CS) == true_parent and true_parent in C_pool}| / N_gen    │
│     Recall@1_cond(B2) = |{i : top_cand(B2) == true_parent and true_parent in C_pool}| / N_gen    │
│                                                                                                  │
│ Stage A+B End-to-End Operational Recall:                                                         │
│   Recall@1_end-to-end = Recall@20_gen * Recall@1_cond                                            │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

1. **H1a (SBERT Dense Text Representation vs Okapi BM25 Keyword Search):**
   - Evaluates whether dense bi-encoder text embeddings (`all-MiniLM-L6-v2`) outperform classical Okapi BM25 keyword matching on citizen text alone, conditional on candidate retrieval.
   - Primary Metric: **Conditional Recall@1** ($\text{Recall@1}_{\text{rank}|\text{gen}}$) on the subset of verified duplicates where the true parent was retrieved in Stage A ($N_{\text{dup}|\text{gen}}$).
   - $H_0: \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B3}) \le \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B2})$
   - $H_1: \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B3}) > \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B2})$
   - Statistical Test: One-tailed McNemar's exact test on paired binary top-1 ranking success.
2. **H1b (CivicSense Multimodal System vs Okapi BM25 Lexical Baseline):**
   - Evaluates whether complete multimodal fusion (text, space, category, time with dynamic redistribution and 75m gate) outperforms the classical lexical search baseline.
   - Primary Metric: **Conditional Recall@1** ($\text{Recall@1}_{\text{rank}|\text{gen}}$) on the generated duplicate subset.
   - $H_0: \text{Recall@1}_{\text{rank}|\text{gen}}(\text{CS}) \le \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B2})$
   - $H_1: \text{Recall@1}_{\text{rank}|\text{gen}}(\text{CS}) > \text{Recall@1}_{\text{rank}|\text{gen}}(\text{B2})$
   - Statistical Test: One-tailed McNemar's exact test on paired binary top-1 ranking success.
3. **Mandatory Reporting Boundary:**
   - Candidate-generation recall ($\text{Recall@20}_{\text{gen}}$) is a shared property of the Stage A spatial-temporal filter, **never attributed to SBERT or BM25 ranking capability**.
   - End-to-end recall ($\text{Recall@1}_{\text{end-to-end}}$) must be reported alongside conditional recall to document operational pipeline attrition.

---

## 7. Statistical Methodology & Safety Inference Principles

### 7.1. Epistemic Limits of Safety Inference (H2 & H3)
- In standard hypothesis testing, failing to reject a null hypothesis does **NOT prove that the null hypothesis is true**.
- For H2 and H3, the null hypothesis states that a system respects the safety ceiling: $H_0: \text{FLR} \le 0.005$ ($0.50\%$).
- If an unsafe baseline (e.g. B4 Semantic-Only) produces 20 false links out of 200 ($10.0\%$), the exact binomial test rejects $H_0$ ($p < 0.001$), proving that semantic-only matching violates municipal safety.
- **Critical Safety Caveat for CivicSense:**
  - If CivicSense produces 0 false links out of 200 ($0 / 200$, $\text{FLR} = 0.00\%$), this confirms empirical compliance with the threshold, but **DOES NOT statistically prove that the latent FLR is $\le 0.50\%$**.
  - **Exact Confidence Interval:**
    - With $N_{\text{non-dup}} = 200$ and 0 observed false links, the 95% Clopper-Pearson exact confidence interval is $[0.00\%, 1.83\%]$.
    - The upper confidence bound ($1.83\%$) exceeds $0.50\%$.
    - Statistically proving with 95% confidence that the upper bound is below $0.50\%$ with zero observed errors would require a sample size of at least:
      $$N \ge \frac{\ln(0.05)}{\ln(1 - 0.005)} \approx 598\text{ non-duplicate cases!}$$
  - **Reporting Protocol:** The final report must distinguish:
    1. *Empirical Observation:* Zero observed false links ($0 / 200 = 0.00\%$).
    2. *Safety Rejection of Baselines:* Statistical proof that unconstrained baselines (B4, B5) violate the $0.50\%$ ceiling.
    3. *Epistemic Classification for CivicSense:* CivicSense is **empirically compliant with an upper 95% confidence bound of $1.83\%$**, not statistically proven to operate strictly below $0.50\%$.

### 7.2. Master Hypothesis Testing Ledger

| Hypothesis ID | Type | Evaluated Comparison | Statistical Unit | Primary Metric | Statistical Test | FWER Correction Family |
| :---: | :---: | :--- | :--- | :--- | :--- | :--- |
| **H1a** | Confirmatory | SBERT representation vs BM25 (B3 vs B2) | Generated duplicates ($N_{\text{dup}\|\text{gen}}$) | Conditional Recall@1 | One-tailed McNemar's exact test | Holm-Bonferroni ($m=5$) |
| **H1b** | Confirmatory | Complete CivicSense vs BM25 (CS vs B2) | Generated duplicates ($N_{\text{dup}\|\text{gen}}$) | Conditional Recall@1 | One-tailed McNemar's exact test | Holm-Bonferroni ($m=5$) |
| **H2** | Safety Verification | Semantic-only safety penalty (B4 vs ceiling) | Non-duplicates ($N_{\text{non-dup}}=200$) | False-Link Rate (FLR) | Exact one-tailed Binomial test | Standalone Safety ($p_0=0.005$) |
| **H3** | Safety Verification | Geospatial-only safety penalty (B5 vs ceiling) | Co-located distinct ($N=25$) | Co-located False-Link Rate | Exact one-tailed Binomial test | Standalone Safety ($p_0=0.005$) |
| **H4** | Confirmatory | ST-DBSCAN corridor chaining (B6 vs CS) | Corridor non-duplicates ($N=22$) | Corridor False-Merge Rate | One-tailed McNemar's exact test | Holm-Bonferroni ($m=5$) |
| **H5** | Confirmatory | Dynamic redistribution vs static (CS vs B7) | Missing-modality cases ($N=15$) | Correct Action Routing Rate | One-tailed McNemar's exact test | Holm-Bonferroni ($m=5$) |
| **H6** | Confirmatory | 75m distance gate safety (B8 vs CS) | Corridor non-duplicates $76\text{m}-120\text{m}$ ($N=22$) | Corridor False-Link Rate | One-tailed McNemar's exact test | Holm-Bonferroni ($m=5$) |
| **H7** | Exploratory | Calibration drift under challenge shift | Natural ($N=160$) vs Synthetic ($N=80$) | Expected Calibration Error ($M=10$) | Case-level bootstrap test ($B=1,000$) | Diagnostic (Not in FWER) |

- **Holm-Bonferroni Adjustment:** Across the $m=5$ confirmatory tests (H1a, H1b, H4, H5, H6), tests are ranked in ascending order of $p$-values and evaluated against $\alpha_{(k)} = 0.05 / (5 - k + 1)$ (Step 1 threshold: $\alpha_{(1)} = 0.0100$).
- **Statistical Power Limits:**
  - With $N_{\text{dup}} = 40$, detecting a $+5.0\%$ retrieval gain at $\alpha = 0.0100$ is mathematically impossible ($p \approx 0.62$).
  - Achieving statistical significance under McNemar's test requires an effect size of $\Delta \ge 15.0\%$ ($b \ge 6, c \le 1$). This power limit is explicitly pre-registered.

---

## 8. Master Ledger of Unresolved Limitations (Preserved for Scientific Integrity)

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

## 9. Execution Prerequisites & Enforced Stop Gate

The following sequential milestones must be verified before Phase 7 evaluation may begin:
- [x] Phase 6 Systematic Literature Review and Claim Validation Audit complete and frozen.
- [x] SHA-256 hashes of all Phase 6 deliverables recorded.
- [x] Historical Stage 4 held-out partition permanently locked (zero re-tuning).
- [x] Final consistency audit complete: source allocations reconciled ($96/72/72$), deterministic candidate selection defined, H5 missing modalities specified ($N=15$), H1 disaggregated, safety inference clarified, and frozen config verified (`0.75`).
- [ ] **Prerequisite 1: Acquisition & Annotation of `CivicEval-II` ($N=240$):**
  - Download authentic public records from Chicago, SF, and NYC open data portals.
  - Execute 3-annotator panel adjudication protocol, verifying Fleiss' $\kappa \ge 0.80$.
  - Assemble frozen JSON dataset with pre-computed candidate pools.
- [ ] **Prerequisite 2: Baseline Implementation in Dedicated Harness:**
  - Build `ai-services/evaluation/scripts/run_phase_7_baselines.py` implementing models B1 through B9.
  - Verify all 9 models on the Development partition ($N=240$).
- [ ] **Prerequisite 3: Pre-Execution Environment Verification:**
  - Verify seed locks, library dependencies (`rank_bm25`, `scikit-learn`, `torch`).
  - Verify access logging in `held_out_access_audit.log`.
- [ ] **Prerequisite 4: Stakeholder Authorization:**
  - Formal user authorization to execute comparative evaluation harness.

> [!IMPORTANT]
> **ENFORCED STOP GATE:** Phase 7 remains in **PLANNING AND PRE-REGISTRATION STATUS ONLY**. No baseline models have been executed against `CivicEval-II`. No data acquisition or annotation has taken place. Production code, calibrator, and historical benchmark artifacts remain 100% frozen. Execution awaits completion of prerequisites and explicit stakeholder authorization.
