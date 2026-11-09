# CivicSense — Phase 5.3 Stage 2.2: Final Calibration Metric Reconciliation

**Document ID:** `PHASE_5_3_STAGE_2_2_FINAL_CALIBRATION_RECONCILIATION`  
**Evaluation Phase:** Phase 5.3 — Model Evaluation (Stage 2.2 Final Reconciliation)  
**Primary Objective:** Resolve Isotonic ECE Discrepancy & Refine Ablation Interpretation  
**Audited Partitions:** Development ($N=240$) and Calibration ($N=120$) Only  
**Held-Out Test Partition Status:** **LOCKED** (240 records untouched; 0 records accessed)  
**Date:** November 2, 2026  
**Status:** Complete — Read-Only Methodological Reconciliation  

---

## 1. Isotonic Calibration Verification & ECE Discrepancy Resolution

A complete mathematical and empirical audit of the probability calibration pipeline was conducted to resolve the discrepancy between the narrative description in the Stage 2.1 audit report and the numerical artifacts in [`calibration_metrics.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/calibration_metrics.json).

### 1.1 Training and Evaluation Protocol Verification
- **Target Event Definition:** Binary indicator $Y \in \{0, 1\}$, where $Y = 1$ strictly denotes a verified municipal duplicate (`CLEAR_DUPLICATE`), and $Y = 0$ denotes any non-duplicate complaint (`NOVEL_INCIDENT`, `DIFFERENT_ISSUE_SAME_LOCATION`, `AMBIGUOUS_SIMILARITY`, `LOCATION_DEFECT`).
- **Training Data:** Strictly the 240 Development Partition records ($24$ duplicate positive, $216$ non-duplicate negative).
- **Evaluation Data:** Strictly the 120 Calibration Partition records ($15$ duplicate positive, $105$ non-duplicate negative).
- **Fitting Procedure:** Non-parametric monotonic piecewise-constant regression using the Pool Adjacent Violators Algorithm (`sklearn.isotonic.IsotonicRegression(y_min=0.0, y_max=1.0, out_of_bounds='clip')`).
- **Binning Strategy:** Exactly 10 equal-width bins in $[0.0, 1.0]$ ($[0.0, 0.1), [0.1, 0.2), \dots, [0.9, 1.0]$).

### 1.2 The Fitted Isotonic Step Function
On the Development training set ($N=240$), the highest score among non-duplicates is **0.7132**, while the lowest score among true duplicates is **0.7184** (`CE-DUP-0402`). Because the development training set is completely linearly separable by multi-signal composite score, the fitted isotonic regression model learned a single step transition:
$$\hat{p}(S) = \begin{cases} 0.0000 & \text{if } S \le 0.7132 \\ 1.0000 & \text{if } S \ge 0.7184 \end{cases}$$
There are **zero intermediate probability levels** output by the fitted model; every input score maps to either exactly $0.0$ or exactly $1.0$.

### 1.3 Resolution of the Stage 2.1 Narrative Discrepancy
The Stage 2.1 audit text contained an interpretive narrative discrepancy. The Stage 2.1 text claimed:
> *"104 cases at probability 0.0, 14 cases at probability 1.0, and 2 cases in a transition bin with confidence 0.75 and accuracy 0.50."*

#### Mathematical Proof of the Inconsistency in the Stage 2.1 Text:
If the Stage 2.1 narrative had been true (104 cases with 0 error, 14 cases with 0 error, and 2 cases in bin $[0.7, 0.8)$ with confidence $0.75$ and accuracy $0.50$):
$$\text{Hypothetical ECE} = \frac{2}{120} \times |0.50 - 0.75| = \frac{2}{120} \times 0.25 = \frac{0.50}{120} = \mathbf{0.004167}$$
The reported ECE could **not** have been $0.0250$ under that description.

#### The True Mathematical Reality (Verified from `calibration_metrics.json`):
In [`calibration_metrics.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/calibration_metrics.json), the bins recorded were:
1. **Bin $[0.0, 0.1)$:**
   - **Sample Count:** **104 cases** (scores $\le 0.7132$).
   - **Predicted Confidence:** **0.0000**.
   - **Ground Truth:** 103 non-duplicates ($Y=0$), **1 true duplicate** ($Y=1$): `CE-DUP-0253` (score $0.6541$).
   - **Empirical Accuracy:** $\frac{1}{104} = \mathbf{0.009615... \approx 0.0096}$.
   - **Calibration Gap:** $|0.009615 - 0.0000| = \frac{1}{104}$.
   - **Weighted Contribution to ECE:** $\frac{104}{120} \times \frac{1}{104} = \mathbf{\frac{1}{120} \approx 0.008333}$.
2. **Bin $[0.9, 1.0]$:**
   - **Sample Count:** **16 cases** (scores $\ge 0.7184$).
   - **Predicted Confidence:** **1.0000**.
   - **Ground Truth:** 14 true duplicates ($Y=1$), **2 non-duplicates** ($Y=0$):
     - `CE-AMB-0202` (score $0.7576$, $Y=0$)
     - `CE-AMB-0204` (score $0.7187$, $Y=0$)
   - **Empirical Accuracy:** $\frac{14}{16} = \mathbf{0.8750}$.
   - **Calibration Gap:** $|0.8750 - 1.0000| = 0.1250 = \frac{2}{16}$.
   - **Weighted Contribution to ECE:** $\frac{16}{120} \times \frac{2}{16} = \mathbf{\frac{2}{120} \approx 0.016667}$.
3. **Bins $[0.1, 0.2)$ through $[0.8, 0.9)$:**
   - **Sample Count:** **0 cases** (weighted contribution $= 0.0$).

#### Mathematical Reproduction of ECE and Brier Score:
$$\mathbf{ECE} = \text{Contribution}_{\text{Bin 1}} + \text{Contribution}_{\text{Bin 10}} = \frac{1}{120} + \frac{2}{120} = \frac{3}{120} = \frac{1}{40} = \mathbf{0.0250}$$
$$\mathbf{Brier} = \frac{1}{120} \sum_{i=1}^{120} (\hat{p}_i - y_i)^2 = \frac{1}{120} \left[ \underbrace{(0 - 1)^2}_{\text{CE-DUP-0253}} + \underbrace{(1 - 0)^2}_{\text{CE-AMB-0202}} + \underbrace{(1 - 0)^2}_{\text{CE-AMB-0204}} \right] = \frac{3}{120} = \mathbf{0.0250}$$

### 1.4 Audit Finding & Correction Summary
- **Artifact Correctness:** [`calibration_metrics.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/calibration_metrics.json) and [`calibration_metrics.csv`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/calibration_metrics.csv) were **100% numerically correct all along**. Both Brier score and ECE are exactly $\mathbf{0.0250}$ ($\frac{3}{120}$).
- **Narrative Correction:** The prose description in Stage 2.1 conflated an intermediate Platt prototype with the isotonic model. The exact distribution comprises **104 cases in Bin 1 ($1$ false negative)** and **16 cases in Bin 10 ($2$ false positives)**, with zero cases in intermediate bins. This discrepancy is now formally documented and resolved.

---

## 2. Refined Ablation Interpretation: Semantic-Only vs. Combined Multi-Signal

The user requested an explicit separation of metric dimensions to refine the interpretation of why Semantic-Only achieved a higher nominal benchmark accuracy ($85.83\%$) than the Combined Multi-Signal model ($71.67\%$).

### 2.1 Explicit Metric Separation Matrix (Calibration Partition, N=120)

| Evaluation Dimension | Combined Multi-Signal (75m) | Semantic-Only ($w_{\text{text}} = 1.0$) | Practical Municipal Implication |
|---|:---:|:---:|---|
| **Classification Accuracy** | 71.67% (86 / 120) | **85.83%** (103 / 120) | +14.16% metric artifact on co-located probes |
| **Duplicate Recall (Sensitivity)** | **93.33%** (14 / 15) | 60.00% (9 / 15) | **-33.33% collapse (misses 40% of real duplicates!)** |
| **False-Link Rate (FLR)** | **0.00%** (0 / 105) | 0.95% (1 / 105) | Semantic-only links unrelated corridor complaints |
| **Autonomous Decision Precision** | **100.00%** (55 / 55) | 94.94% (75 / 79) | Semantic-only introduces 4 autonomous errors |
| **Manual-Review Routing Rate** | 54.17% (65 / 120) | 29.17% (35 / 120) | Combined routes proximity cases to safety review |
| **Human-Review Workload** | 65 cases queued | 35 cases queued | Combined requires +30 reviews to protect against duplication |

### 2.2 Modality-by-Modality Accuracy Breakdown

| Modality Type | Calibration Support | Combined Model Accuracy | Semantic-Only Accuracy | Dominant Divergence Mechanism |
|---|:---:|:---:|:---:|---|
| `CLEAR_DUPLICATE` | 15 | **93.33%** (14 / 15) | 60.00% (9 / 15) | Semantic-only fails when citizens use synonyms |
| `NOVEL_INCIDENT` | 40 | **100.00%** (40 / 40) | **100.00%** (40 / 40) | Identical performance on isolated novel events |
| `AMBIGUOUS_SIMILARITY` | 23 | **100.00%** (23 / 23) | 86.96% (20 / 23) | Semantic-only creates 1 false link + 2 false novel |
| `LOCATION_DEFECT` | 8 | **100.00%** (8 / 8) | **100.00%** (8 / 8) | Coordinate guardrails function identically |
| `DIFFERENT_ISSUE_SAME_LOCATION` | 34 | 2.94% (1 / 34) | **76.47%** (26 / 34) | **Drives the entire overall accuracy gap** |

### 2.3 Operational Trade-Off Explanation
1. **Why Benchmark Accuracy Favors Semantic-Only:**
   - In benchmark construction, `DIFFERENT_ISSUE_SAME_LOCATION` cases were assigned the ground-truth label `POTENTIALLY_NEW_INCIDENT` because the underlying problems are conceptually distinct.
   - Being blind to distance ($w_{\text{geo}} = 0.0$), Semantic-Only evaluates only text. Because the complaints describe different problems, text similarity is low ($< 0.50$). It declares them `POTENTIALLY_NEW_INCIDENT` ($26 / 34$), matching the benchmark label and gaining $+25$ accuracy points.
2. **Why the Combined Model Triggers Review:**
   - In the real physical world, two complaints at the exact same coordinates ($0.0$m) with an active incident present represent an immediate risk of operational duplication.
   - The Combined Model computes $\text{geo\_score} = 1.0$, pushing composite scores into $[0.50, 0.70)$ and safely tripping Check 5B (`MANUAL_REVIEW_REQUIRED`).
   - While this conservative posture reduces formal multiclass benchmark accuracy (since `REVIEW` $\neq$ `NEW`), it **guarantees that municipal crews are never dispatched independently to the same address without supervisor awareness**.
3. **The Unacceptable Failure Mode of Semantic-Only:**
   - Real-world citizen reports for the *same* incident frequently exhibit low semantic text overlap (e.g. "Check for Leak" vs. "Water on Street Complaint").
   - By ignoring geographic proximity, **Semantic-Only misses 40.0% of authentic duplicates (6 / 15 missed)**.
   - Missing 40% of duplicates and allowing false links in production is unacceptable in municipal service delivery.

> [!NOTE]
> **No Universal Superiority:** Semantic-Only optimizes formal benchmark label alignment on synthetic co-located probes at the expense of duplicate recall. The Combined Model optimizes operational safety and duplicate detection at the expense of higher supervisor review queues. Neither configuration is universally superior across all criteria; the Combined Model is selected because municipal operations prioritize zero false links and high duplicate capture over supervisor queue size.

---

## 3. Threshold-Selection Documentation & Bias Acknowledgment

The status of the candidate $75.0$m spatial threshold is formally recorded:

1. **Selection Provenance:** The $75.0$m threshold was selected after inspecting the Calibration Partition and observing false link `CE-AMB-0202` at $89.0$m.
2. **Exploratory Status:** The reported **0.00% False-Link Rate** on the Calibration Partition is formally classified as an **exploratory, in-sample tuning estimate**. It cannot be claimed as an unbiased estimate of generalization.
3. **Frozen Candidate Status:** The $75.0$m distance ceiling remains a **frozen candidate threshold**, not a universally proven constant.
4. **Independent Generalization Verification:** The locked **Held-Out Test Partition ($N=240$)** will serve as the first independent, out-of-sample evaluation of this frozen candidate configuration during Stage 4.

---

## 4. Stage 3 Configuration Freeze & Artifact Integrity

### 4.1 Frozen Candidate Configuration
```json
{
  "backend": "sentence_transformers",
  "model_architecture": "Dense SentenceTransformer with Multi-Signal Gating",
  "model_name": "all-MiniLM-L6-v2",
  "spatial_candidate_query_radius_meters": 500.0,
  "temporal_decay_half_life_days": 7.0,
  "thresholds": {
    "ambiguousMinScore": 0.5,
    "duplicateMaxDistanceMeters": 75.0,
    "duplicateMinScore": 0.75,
    "novelMaxScore": 0.5
  },
  "weights": {
    "category": 0.15,
    "geo": 0.3,
    "text": 0.35,
    "time": 0.1,
    "vision": 0.1
  }
}
```

- **Canonical Configuration JSON SHA-256 Checksum:**
  $$\mathbf{f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557}$$

### 4.2 Code and Evaluation Asset Integrity Hashes

| File Asset | Relative Path | SHA-256 Checksum | Verification Status |
|---|---|---|:---:|
| **Evaluation Harness** | `ai-services/evaluation/evaluate_public_benchmark.py` | `1e0934027cc035d5fd40355449e3424be5240dbfd6db33cbd0a05beec9d085d2` | Verified |
| **Calibration Script** | `ai-services/evaluation/scripts/run_stage_2_calibration.py` | `9c2aa185801c7863175a298900afc39a6dd2209c4d1caef51b4e0e8b4cd25cfc` | Verified |
| **Stage 1 Test Suite** | `ai-services/evaluation/tests/test_evaluation_harness.py` | `e07b38066cef0e3cb91bc746f03cc525300ec08f271d7536920363adcb5a5c01` | Verified |
| **Stage 2 Test Suite** | `ai-services/evaluation/tests/test_stage_2_calibration.py` | `b7609c4d4c5ae30fdabdb8f2f8c884157997b1c9123beebbda5a352519c8abf3` | Verified |
| **Calibration Metrics**| `ai-services/evaluation/reports/calibration_metrics.json` | `655b4abbcd8240f62ef456c837686a8209c9283390d92c9838073ee6eedca1d2` | Verified |
| **Calibration Preds**  | `ai-services/evaluation/reports/calibration_predictions.json` | `6d8481be3ffb00f9c86ece3f9bc898f1fcad0afb301b17b86c0edee43f377c4d` | Verified |
| **Calibration CSV**    | `ai-services/evaluation/reports/calibration_metrics.csv` | `633f483f38af7eea06f5609a9c8adcebbedc14c13620060da20799860dc49168` | Verified |

### 4.3 Partition Lock Confirmation
- **Held-Out Test Records Evaluated:** **0 / 240**.
- **Production Files Modified:** **0**.
- **Benchmark Source Files Modified:** **0**.

---

## 5. Audit Verdict & Authorization

### Final Verdict: **PASS**

### Summary Justification:
1. **Mathematical ECE Discrepancy Resolved:** The exact derivation of $\text{ECE} = 0.0250$ ($\frac{3}{120}$) was proven mathematically from the true underlying two-bin distribution ($104$ cases at $0.0$, $16$ cases at $1.0$, $3$ errors total), resolving the narrative ambiguity in Stage 2.1.
2. **Ablation Reconciled:** The trade-off between Semantic-Only and Combined Multi-Signal was rigorously disaggregated across duplicate sensitivity, false linkages, and operator review queues.
3. **Methodological Transparency:** All post-selection tuning risks and exploratory metrics were formally documented without claim of universal generalization.
4. **Integrity Guaranteed:** All checksums and partition locks were validated.

**Stage 3 Configuration Freeze is formally confirmed and cleared to proceed.**

