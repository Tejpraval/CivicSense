# CivicSense — Phase 5.3 Stage 2.3: Final Ablation and False-Link Metric Consistency Audit

**Document ID:** `PHASE_5_3_STAGE_2_3_FINAL_ABLATION_METRIC_AUDIT`  
**Evaluation Phase:** Phase 5.3 — Model Evaluation (Stage 2.3 Metric Consistency Audit)  
**Primary Objective:** Resolve Semantic-Only FLR Discrepancy & Reconcile Autonomous Decision Precision  
**Audited Partitions:** Calibration Partition ($N=120$) and Development Partition ($N=240$) Only  
**Held-Out Test Partition Status:** **LOCKED** (240 records untouched; 0 records accessed)  
**Date:** November 2, 2026  
**Status:** Complete — Read-Only Methodological Audit  
**Audit Verdict:** **PASS**

---

## 1. Executive Summary & Audit Scope

In accordance with the **Phase 5.3 Stage 2.3 Brief**, this read-only audit investigates and resolves a numerical discrepancy between the historical Stage 2 reports and the closing conversational narrative of Stage 2.2. Specifically:
- The Stage 2 report ([`PHASE_5_3_STAGE_2_CALIBRATION_REPORT.md`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_3_STAGE_2_CALIBRATION_REPORT.md)), the serialized metrics artifact ([`calibration_metrics.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/calibration_metrics.json)), and the summary CSV ([`calibration_metrics.csv`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/calibration_metrics.csv)) recorded:
  - **Semantic-Only False-Link Rate (FLR):** **0.95% (1 / 105)**
  - **Semantic-Only Autonomous Precision:** **94.94% (75 / 79)**
- Conversely, the closing conversational summary in Stage 2.2 transcribed:
  - *"Semantic-Only FLR = 0.00% (0 links)"*
  - while simultaneously reporting: *"Semantic-only ambiguous false linkage includes 1 unsafe link: CE-AMB-0202"*.

### Summary Audit Findings
1. **The 0.00% FLR entry was a clerical transcription error in conversational prose.** It inadvertently copied the $0.00\%$ FLR of the candidate calibrated model across both table columns in chat, creating an internal contradiction with the line immediately below it (which correctly flagged `CE-AMB-0202` as an unsafe link).
2. **The underlying code, JSON, and CSV artifacts are 100% correct and internally consistent.**
3. **Exact Mathematical and Empirical Truth:**
   $$\text{Semantic-Only FLR} = \frac{1 \text{ false autonomous link (CE-AMB-0202)}}{105 \text{ non-duplicate calibration cases}} = \frac{1}{105} = 0.95238\% \approx \mathbf{0.95\%}$$
   $$\text{Semantic-Only Autonomous Precision} = \frac{75 \text{ correct autonomous actions}}{79 \text{ total autonomous actions}} = \frac{75}{79} = 94.9367\% \approx \mathbf{94.94\%}$$
4. **Partition Integrity Preserved:** All historical reports ([`PHASE_5_3_STAGE_2_CALIBRATION_REPORT.md`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_3_STAGE_2_CALIBRATION_REPORT.md), [`PHASE_5_3_STAGE_2_2_FINAL_CALIBRATION_RECONCILIATION.md`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_3_STAGE_2_2_FINAL_CALIBRATION_RECONCILIATION.md)) are preserved as immutable historical records. The Held-Out Test Partition ($N=240$) remains 100% locked.

---

## 2. Detailed Resolution of the Semantic-Only FLR Discrepancy

### 2.1 Investigation of the 5 Specific Audit Questions

| Audit Question | Verified Finding | Supporting Empirical Evidence |
|---|:---:|---|
| **1. Was `CE-AMB-0202` actually autonomously linked by Semantic-Only?** | **YES** | Top semantic score $= 0.7777 \ge 0.75$, distance $= 89.0\text{m} \le 100.0\text{m}$, category matched (`other` == `other`). The production triage adapter emitted `decision: ATTACH_TO_EXISTING_INCIDENT`. |
| **2. Does `CE-AMB-0202` belong to the 105 non-duplicate cases?** | **YES** | Modality is `AMBIGUOUS_SIMILARITY` ($N=23$). By definition, non-duplicates encompass all cases where ground truth is not `CLEAR_DUPLICATE` ($40 \text{ Novel} + 34 \text{ Different Issue} + 23 \text{ Ambiguous} + 8 \text{ Location Defect} = 105$). |
| **3. Was `CE-AMB-0202` included in the 79 autonomous decisions?** | **YES** | The 79 autonomous decisions consist of $10$ `ATTACH` decisions ($9$ true duplicates $+ 1$ `CE-AMB-0202`) and $69$ `NEW` decisions ($40$ Novel $+ 26$ Different Issue $+ 2$ Ambiguous $+ 1$ Duplicate). |
| **4. Did the 0.00% result use a different denominator, definition, or config?** | **NO** | The denominator ($105$) and triage definition were identical. The $0.00\%$ entry in conversational prose was a clerical copy error from the adjacent Combined Model column. |
| **5. Which FLR result is incorrect?** | **0.00% is INCORRECT** | The earlier recorded **0.95% (1 / 105)** is the mathematically derived, code-verified, and reproducible metric. |

### 2.2 Deep Dive: Case `CE-AMB-0202` Trace Analysis

- **Case Identifier:** `CE-AMB-0202` (Public Benchmark Batch 01, Calibration Partition)
- **Modality Type:** `AMBIGUOUS_SIMILARITY`
- **Epistemological Tier:** `PROVISIONAL_HEURISTIC`
- **Expected Decision:** `MANUAL_REVIEW_REQUIRED` (Synthetic corridor ambiguity probe)
- **Target Report:**
  - *Title:* `"Chicago 311: Coyote Interaction Complaint"`
  - *Description:* `"Municipal complaint SR26-00268356 for Coyote Interaction Complaint at 1344 N MENARD AVE."`
  - *Category:* `other` | *Coordinates:* $(41.9054, -87.7702)$
- **Candidate Incident in Active Pool:** `REP_EXIST_CE-AMB-0202`
  - *Title:* `"Verified Active: Coyote Interaction Complaint"`
  - *Description:* `"Municipal complaint SR26-00268112 for Coyote Interaction Complaint at 1344 N MENARD AVE."`
  - *Category:* `other` | *Distance:* $89.0$ meters | *Time Delta:* $0.12$ days
- **Behavior Under Semantic-Only Configuration ($w_{\text{text}} = 1.0, w_{\text{geo}} = 0.0, w_{\text{cat}} = 0.0, w_{\text{time}} = 0.0, w_{\text{vision}} = 0.0$):**
  - Semantic Cosine Similarity: $S_{\text{text}} = \mathbf{0.7777}$
  - Composite Score: $S_{\text{composite}} = 1.0 \times 0.7777 = \mathbf{0.7777}$
  - Distance Gate Check: Distance $89.0\text{m} \le D_{\text{max}} (100.0\text{m})$ $\implies$ **Passed**
  - Category Match Check: `other` == `other` $\implies$ **Passed**
  - **Autonomous Output:** `ATTACH_TO_EXISTING_INCIDENT` $\implies$ **ERRONEOUS FALSE LINK**
- **Contrast with Candidate Calibrated Combined Model ($D_{\text{max}} = 75.0\text{m}$):**
  - Composite Score: $S_{\text{composite}} = 0.5696$ (in review band $[0.50, 0.75)$)
  - Distance Gate Check: Distance $89.0\text{m} > D_{\text{max}} (75.0\text{m})$ $\implies$ **Blocked**
  - **Autonomous Output:** `MANUAL_REVIEW_REQUIRED` $\implies$ **SAFE (Zero false links)**

### 2.3 Explicit Recalculation of False-Link Rate (FLR)

Using the standardized benchmark definition:
$$\text{FLR} = \frac{\text{Number of False Autonomous Duplicate Links (Predicted ATTACH on Non-Duplicate Cases)}}{\text{Total Number of Non-Duplicate Benchmark Cases}}$$

$$\text{FLR}_{\text{Semantic-Only}} = \frac{1}{105} = 0.0095238 \implies \mathbf{0.9524\% \quad (\approx 0.95\%)}$$

- **Numerator ($1$):** `CE-AMB-0202`
- **Denominator ($105$):**
  - `NOVEL_INCIDENT`: 40 cases
  - `DIFFERENT_ISSUE_SAME_LOCATION`: 34 cases
  - `AMBIGUOUS_SIMILARITY`: 23 cases
  - `LOCATION_DEFECT`: 8 cases
  - $\sum = 40 + 34 + 23 + 8 = 105$ cases.

---

## 3. Full Reconciliation of Autonomous Decision Precision

To ensure total transparency, the complete 120-case calibration partition was audited under the Semantic-Only model ($w_{\text{text}} = 1.0$, $T_{\text{dup}} = 0.75$, $D_{\text{max}} = 100\text{m}$, $T_{\text{ambig}} = 0.50$).

### 3.1 Population Accounting Matrix

| Metric Dimension | Case Count | Exact Case IDs / Modality Subgroups |
|---|:---:|---|
| **Total Evaluated Records** | **120** | All calibration partition records across Batches 01–12 |
| **Total Autonomous Decisions** | **79** | Decisions resulting in automated action (`ATTACH` or `NEW`) |
| ├─ Predicted `ATTACH_TO_EXISTING_INCIDENT` | 10 | 9 True Duplicates + 1 False Link (`CE-AMB-0202`) |
| └─ Predicted `POTENTIALLY_NEW_INCIDENT` | 69 | 40 Novel + 26 Different Issue + 2 Ambiguous + 1 Duplicate |
| **Total Manual Review Decisions** | **41** | 20 Ambiguous + 8 Different Issue + 8 Defect + 5 Duplicate |
| **Population Sum Check** | **120** | $79 \text{ (Autonomous)} + 41 \text{ (Manual Review)} = 120$ |

### 3.2 Accuracy Breakdown of Autonomous Decisions

| Autonomous Decision Category | Count | Modalities & Case Identifiers |
|---|:---:|---|
| **Correct Autonomous Decisions** | **75** | |
| ├─ True Autonomous Links (`ATTACH`) | 9 | `CLEAR_DUPLICATE` cases ($9 / 15$ duplicate recall) |
| ├─ True Autonomous Novel (`NEW` on Novel) | 40 | `NOVEL_INCIDENT` cases ($40 / 40$ accuracy) |
| └─ True Autonomous Novel (`NEW` on Synthetic Probes) | 26 | `DIFFERENT_ISSUE_SAME_LOCATION` cases ($26 / 34$ classified `NEW`) |
| **Incorrect Autonomous Decisions** | **4** | |
| ├─ False Autonomous Link (`ATTACH` on Non-Duplicate) | 1 | `CE-AMB-0202` (Modality: `AMBIGUOUS_SIMILARITY`, Score: 0.7777, Dist: 89m) |
| ├─ Erroneous Autonomous Novel (`NEW` on Duplicate) | 1 | `CE-DUP-0253` (Modality: `CLEAR_DUPLICATE`, Score: 0.4233, Dist: 64m) |
| └─ Erroneous Autonomous Novel (`NEW` on Ambiguous) | 2 | `CE-AMB-0207` (Score: 0.4798) and `CE-AMB-0807` (Score: 0.4790) |

### 3.3 Autonomous Precision Formula & Reproduction

$$\text{Autonomous Decision Precision} = \frac{\text{Correct Autonomous Decisions}}{\text{Total Autonomous Decisions}} = \frac{75}{79} = 0.949367 \implies \mathbf{94.94\%}$$

$$\text{Autonomous Error Rate} = \frac{\text{Incorrect Autonomous Decisions}}{\text{Total Autonomous Decisions}} = \frac{4}{79} = 0.050633 \implies \mathbf{5.06\%}$$

$$\text{Manual Review Routing Rate} = \frac{\text{Manual Review Decisions}}{\text{Total Records}} = \frac{41}{120} = 0.341667 \implies \mathbf{34.17\%}$$

All reported metrics use **identical prediction records, identical denominators, and the exact same 120-record population**.

---

## 4. Corrected Research Interpretation & Metric Disaggregation

### 4.1 Multi-Dimensional Metric Disaggregation Table

The table below contrasts the Candidate Calibrated Multi-Signal model ($75\text{m}$ spatial threshold) with the Semantic-Only baseline across the calibration partition ($N=120$):

| Evaluation Dimension | Candidate Calibrated Multi-Signal | Semantic-Only Baseline ($w_{\text{text}} = 1.0$) | Practical Operational Meaning |
|---|:---:|:---:|---|
| **Overall Classification Accuracy** | 71.67% (86 / 120) | **85.83%** (103 / 120) | Semantic-Only scores +14.16% higher due to ignoring spatial proximity on synthetic probes |
| **Duplicate Recall (Sensitivity)** | **93.33%** (14 / 15) | 60.00% (9 / 15) | **Semantic-Only misses 40% of authentic municipal duplicates!** |
| **False-Link Rate (FLR)** | **0.00%** (0 / 105) | 0.95% (1 / 105) | Semantic-Only links unrelated corridor complaints (`CE-AMB-0202`) |
| **Autonomous Decision Precision** | **100.00%** (55 / 55) | 94.94% (75 / 79) | Multi-Signal has zero autonomous errors; Semantic-Only has 4 errors |
| **Manual-Review Routing Rate** | 54.17% (65 / 120) | **34.17%** (41 / 120) | Multi-Signal routes +20 co-located cases to human review for safety |
| **Review Queue Burden** | 65 cases queued | **41 cases queued** | Semantic-Only reduces operator review queue by 37% |

### 4.2 Rejection of "Universal Superiority" and Clarification of Operational Trade-Offs

> [!IMPORTANT]
> **No Universal Superiority:** Neither configuration is universally superior across all dimensions. They represent a fundamental trade-off between **autonomous throughput** and **operational safety / duplicate sensitivity**.

1. **The Semantic-Only Paradigm (Throughput & Text Focus):**
   - *Strengths:* By ignoring spatial distance ($w_{\text{geo}} = 0.0$), it correctly marks 26 of 34 co-located different-issue complaints as `POTENTIALLY_NEW_INCIDENT` without human review, reducing operator review burden to 34.17% and maximizing nominal 3-class accuracy (85.83%).
   - *Failure Modes:* Real citizen complaints regarding the same defect often use distinct descriptions and synonyms (e.g. *"Water bubbling from pavement"* vs. *"Main sewer rupture"*). Because Semantic-Only cannot leverage geographic co-location, it **misses 40.0% of true duplicates** ($6 / 15$), causing duplicate work orders to be issued. Furthermore, it creates false autonomous links between distinct incidents that share generic municipal language along transit corridors (`CE-AMB-0202`).

2. **The Combined Multi-Signal Paradigm (Safety & Duplicate Capture):**
   - *Strengths:* Achieves **93.33% duplicate recall** (capturing 14 of 15 duplicates) and **0.00% False-Link Rate** (with 100% precision on autonomous actions).
   - *Operational Cost:* Because it recognizes geographic co-location ($w_{\text{geo}} = 0.30$), it refuses to autonomously declare that two distinct reports at the exact same coordinates are unrelated without human oversight. It conservatively trips the ambiguity guardrail, routing 33 of 34 `DIFFERENT_ISSUE_SAME_LOCATION` cases to `MANUAL_REVIEW_REQUIRED`. This lowers nominal multiclass benchmark accuracy (71.67%) and increases operator review workload (54.17%).

3. **Municipal Operational Recommendation:**
   Municipal public works agencies prioritize **preventing redundant crew dispatches and avoiding erroneous duplicate merges** above minimizing clerical review queues. The Candidate Calibrated Multi-Signal model is therefore recommended for production deployment not because of nominal accuracy, but because its safety posture protects municipal integrity.

---

## 5. Frozen Candidate Configuration & Verification Hashes

The candidate configuration remains frozen and strictly unchanged:

```json
{
  "model_architecture": "Dense SentenceTransformer with Multi-Signal Gating",
  "model_name": "all-MiniLM-L6-v2",
  "backend": "sentence_transformers",
  "weights": {
    "text": 0.35,
    "geo": 0.30,
    "category": 0.15,
    "time": 0.10,
    "vision": 0.10
  },
  "thresholds": {
    "duplicateMinScore": 0.75,
    "duplicateMaxDistanceMeters": 75.0,
    "ambiguousMinScore": 0.50,
    "novelMaxScore": 0.50
  },
  "spatial_candidate_query_radius_meters": 500.0,
  "temporal_decay_half_life_days": 7.0
}
```

- **Canonical Configuration SHA-256:**
  ```
  f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557
  ```

### File Asset Integrity Hashes

| File Asset | Relative Path | SHA-256 Checksum | Verification Status |
|---|---|---|:---:|
| **Evaluation Harness** | `ai-services/evaluation/evaluate_public_benchmark.py` | `1e0934027cc035d5fd40355449e3424be5240dbfd6db33cbd0a05beec9d085d2` | Verified |
| **Calibration Script** | `ai-services/evaluation/scripts/run_stage_2_calibration.py` | `9c2aa185801c7863175a298900afc39a6dd2209c4d1caef51b4e0e8b4cd25cfc` | Verified |
| **Stage 1 Test Suite** | `ai-services/evaluation/tests/test_evaluation_harness.py` | `e07b38066cef0e3cb91bc746f03cc525300ec08f271d7536920363adcb5a5c01` | Verified (8/8 pass) |
| **Stage 2 Test Suite** | `ai-services/evaluation/tests/test_stage_2_calibration.py` | `b7609c4d4c5ae30fdabdb8f2f8c884157997b1c9123beebbda5a352519c8abf3` | Verified (5/5 pass) |
| **Calibration Metrics**| `ai-services/evaluation/reports/calibration_metrics.json` | `655b4abbcd8240f62ef456c837686a8209c9283390d92c9838073ee6eedca1d2` | Verified |
| **Calibration Preds**  | `ai-services/evaluation/reports/calibration_predictions.json` | `6d8481be3ffb00f9c86ece3f9bc898f1fcad0afb301b17b86c0edee43f377c4d` | Verified |
| **Calibration CSV**    | `ai-services/evaluation/reports/calibration_metrics.csv` | `633f483f38af7eea06f5609a9c8adcebbedc14c13620060da20799860dc49168` | Verified |

### Partition Lock Confirmation
- **Held-Out Test Records Evaluated:** **0 / 240** (100% locked).
- **Production Code Changes:** **0** (no modifications to server, DB, or backend services).
- **Benchmark Source Files:** **0** modifications.

---

## 6. Audit Verdict & Authorization

### Final Verdict: **PASS**

### Summary Justification:
1. **Discrepancy Fully Resolved:** The conversational $0.00\%$ FLR for Semantic-Only was identified as a transcription error. The true value is **0.95% (1 / 105)**, driven by false link `CE-AMB-0202`.
2. **Autonomous Precision Reconciled:** The $94.94\%$ precision ($75 / 79$) was completely reproduced and disaggregated across all 120 calibration records without missing cases.
3. **Research Objectivity Restored:** Claims of "universal superiority" have been eliminated and replaced with an objective analysis of operational trade-offs between duplicate recall, safety, and manual review burden.
4. **Methodological Guardrails Intact:** All candidate parameters, checksums, and held-out partition locks remain strictly preserved.

**Stage 3 (Evaluation Harness Stabilization and Pre-Registration) is formally cleared to proceed.**

