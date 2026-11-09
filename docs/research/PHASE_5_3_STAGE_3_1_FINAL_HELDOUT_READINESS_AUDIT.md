# CivicSense — Phase 5.3 Stage 3.1: Final Held-Out Readiness Audit

**Audit Date:** November 2, 2026  
**Auditor:** Independent Research & Verification Agent (AI Evaluation Hardening)  
**Target Gate:** Stage 4 Independent Held-Out Test Authorization  
**Current Gate Status:** LOCKED / INACTIVE (`CIVICSENSE_STAGE_4_AUTHORIZED=None`)  
**Overall Verdict:** **PASS**

---

## Executive Summary

This audit constitutes the mandatory read-only verification of experimental freeze and readiness prior to authorizing Phase 5.3 Stage 4: the single-pass, held-out evaluation on the locked 240-record partition of the immutable CivicEval-600 benchmark.

Every facet of the evaluation protocol, configuration freeze, metric pre-registration, missing-data handling, operational safety thresholding, and held-out data isolation was systematically audited against the underlying codebase, test fixtures, and runtime environment.

### Summary of Audit Findings

1. **Metric Pre-Registration Completeness:** All 11 evaluation metrics (per-class P/R/F1, Macro-F1, Overall Accuracy, Duplicate Recall, False-Link Rate, Autonomous Decision Accuracy, Manual-Review Routing Rate, Retrieval Recall@1, Retrieval MRR, Brier Score, ECE, and p50/p95 latency) have been fully and unambiguously pre-registered in `metric_preregistration.json` with closed-form mathematical equations, exact numerators, denominators, treatment of manual review, and edge-case boundary conditions.
2. **Vision Evidence and Missing-Data Handling:** Verified that zero records across the complete 600-record benchmark contain visual evidence due to standard municipal 311 tabular API schemas. Inspected `api/similarity/engine.py` (lines 449–458) and verified that missing vision triggers deterministic dynamic redistribution ($60\%$ to text, $40\%$ to geo), resulting in normalized operational weights of text $0.41$, geo $0.34$, category $0.15$, time $0.10$, and vision $0.00$. This mechanism operates identically and deterministically across development, calibration, and held-out partitions, avoiding score deflation or artifactual bias.
3. **Reproducibility Metadata:** The complete software, hardware, model snapshot, and script configuration bills of materials have been documented with bitwise SHA-256 checksums, confirming that the experimental execution is 100% reproducible.
4. **False-Link Acceptance Policy:** Formally disclosed that on the held-out non-duplicate test partition ($N=207$), a single false link corresponds to $\frac{1}{207} \approx 0.4831\%$. Therefore, the pre-registered acceptance threshold ($\text{FLR} \le 0.50\%$) structurally permits **at most one** false link, while the engineering target remains strictly $0.00\%$ (zero false links).
5. **Held-Out Partition Protection:** Confirmed that zero held-out records, labels, or embeddings have been accessed or scored. Exactly 10 unauthorized access attempts were blocked and logged in `held_out_access_audit.log` as part of harness integrity testing. The Stage 4 authorization gate remains completely inactive.

---

## 1. Metric Pre-Registration Completeness Audit

The metric pre-registration artifact (`CivicSense/ai-services/evaluation/configs/metric_preregistration.json`, SHA-256: `4060a83dbdcfa2d4ff16c4340c3ba025ba8eb1a260ad1ce4ff987b895d070c88`) was audited for completeness, mathematical closure, and absence of ambiguity.

The canonical triage classes are defined as:
- $C_1 = \text{ATTACH\_TO\_EXISTING\_INCIDENT}$ (autonomous link)
- $C_2 = \text{POTENTIALLY\_NEW\_INCIDENT}$ (autonomous new)
- $C_3 = \text{MANUAL\_REVIEW\_REQUIRED}$ (human supervisor triage)

The table below details the formal specification for each pre-registered metric:

| Metric Name | Mathematical Formulation | Numerator | Denominator | Treatment of Manual Review | Edge Cases & Boundary Handling |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Overall 3-Class Accuracy** | $\frac{1}{N} \sum_{i=1}^N \mathbb{I}(y_{\text{pred}, i} = y_{\text{true}, i})$ | Total count of cases where $y_{\text{pred}, i} == y_{\text{true}, i}$ across all 3 triage classes. | Total records in target partition ($N=240$ for Dev, $N=120$ for Calib, $N=240$ for Held-Out). | Treated strictly as a distinct 3rd class. Predicting REVIEW when ground truth is REVIEW is correct; predicting REVIEW when ground truth is ATTACH or NEW is penalized as misclassification. | $N > 0$ enforced by partition loader assertion. |
| **Per-Class Precision ($P_k$)** | $P_k = \frac{\text{TP}_k}{\text{TP}_k + \text{FP}_k}$ | $\text{TP}_k = \sum_{i=1}^N \mathbb{I}(y_{\text{pred}, i} = C_k \land y_{\text{true}, i} = C_k)$ | Total predictions of class $C_k$: $\sum_{i=1}^N \mathbb{I}(y_{\text{pred}, i} = C_k)$ | For $k=\text{REVIEW}$, measures purity of routed cases. For $k \in \{\text{ATTACH}, \text{NEW}\}$, false reviews do not enter class numerator. | If $(\text{TP}_k + \text{FP}_k) = 0$, defined as $0.0$. |
| **Per-Class Recall ($R_k$)** | $R_k = \frac{\text{TP}_k}{\text{TP}_k + \text{FN}_k}$ | $\text{TP}_k = \sum_{i=1}^N \mathbb{I}(y_{\text{pred}, i} = C_k \land y_{\text{true}, i} = C_k)$ | Total ground truth cases of class $C_k$: $\sum_{i=1}^N \mathbb{I}(y_{\text{true}, i} = C_k)$ | For $k=\text{REVIEW}$, measures capture rate of ambiguous/defect cases. For autonomous classes, routing to REVIEW is an unlinked FN. | If $(\text{TP}_k + \text{FN}_k) = 0$, defined as $0.0$. |
| **Per-Class F1-Score ($F1_k$)** | $\frac{2 \cdot P_k \cdot R_k}{P_k + R_k}$ | Harmonic product $2 \cdot P_k \cdot R_k$ | Arithmetic sum $P_k + R_k$ | Fully reflects precision-recall tradeoff of human-in-the-loop routing. | If $(P_k + R_k) = 0$, defined as $0.0$. |
| **Macro-Averaged F1** | $\frac{1}{3} \sum_{k=1}^3 F1_k$ | $F1_{\text{ATTACH}} + F1_{\text{NEW}} + F1_{\text{REVIEW}}$ | $3.0$ (number of canonical triage classes) | Assigns equal ($33.33\%$) weight to manual review handling alongside autonomous deduplication and novel dispatch. | Unweighted arithmetic mean; impervious to class support imbalance. |
| **Duplicate Recall (Sensitivity)** | $\frac{\sum_{i \in \text{Dups}} \mathbb{I}(y_{\text{pred}, i} = \text{ATTACH})}{N_{\text{dup}}}$ | Count of ground-truth `CLEAR_DUPLICATE` records predicted as `ATTACH_TO_EXISTING_INCIDENT`. | Total ground-truth `CLEAR_DUPLICATE` cases ($N=24$ Dev, $N=15$ Calib, $N=33$ Held-Out). | If duplicate is routed to `MANUAL_REVIEW_REQUIRED`, it is excluded from numerator (penalized as missed autonomous link). | If $N_{\text{dup}} = 0$, defined as $0.0$. |
| **False-Link Rate (FLR)** | $\frac{\sum_{i \notin \text{Dups}} \mathbb{I}(y_{\text{pred}, i} = \text{ATTACH})}{N_{\text{non-dup}}}$ | Count of non-duplicate records (`NOVEL`, `DIFF_ISSUE`, `AMBIG`, `DEFECT`) erroneously auto-linked to an existing incident. | Total non-duplicate records in partition ($N=216$ Dev, $N=105$ Calib, $N=207$ Held-Out). | Routing a non-duplicate to `MANUAL_REVIEW_REQUIRED` prevents an unsafe automated merge and does NOT increment false links. | Primary safety guardrail. Structural quantum step on held-out test is $\frac{1}{207} \approx 0.4831\%$. |
| **Autonomous Decision Precision** | $\frac{\sum_{i: y_{\text{pred}} \in \{\text{ATTACH}, \text{NEW}\}} \mathbb{I}(y_{\text{pred}} = y_{\text{true}})}{\sum_{i=1}^N \mathbb{I}(y_{\text{pred}} \in \{\text{ATTACH}, \text{NEW}\})}$ | Count of autonomous decisions that exactly match ground truth. | Total decisions executed autonomously without human intervention ($N_{\text{auto}} = N_{\text{pred\_attach}} + N_{\text{pred\_new}}$). | Cases routed to `MANUAL_REVIEW_REQUIRED` are excluded from both numerator and denominator; evaluates autonomous stream purity. | If $N_{\text{auto}} = 0$, defined as $0.0$. |
| **Manual-Review Routing Rate** | $\frac{\sum_{i=1}^N \mathbb{I}(y_{\text{pred}, i} = \text{REVIEW})}{N}$ | Total records where predicted decision is `MANUAL_REVIEW_REQUIRED`. | Total partition records $N$. | Direct measure of human workload demand and operational escalation overhead. | Range $[0.0, 1.0]$. Expected benchmark range: $35.0\% - 60.0\%$. |
| **Candidate Retrieval Recall@1** | $\frac{\sum_{i \in \text{Eligible}} \mathbb{I}(\text{Rank}(m_i^*) = 1)}{N_{\text{eligible\_dup}}}$ | Eligible duplicates where ground-truth parent match is ranked at position 1 by multi-signal score. | Total eligible `CLEAR_DUPLICATE` cases possessing active context candidates. | Evaluated purely on ranking order prior to decision policy; orthogonal to manual review. | Non-duplicates are marked ineligible and excluded from denominator. |
| **Candidate Retrieval MRR** | $\frac{1}{N_{\text{eligible\_dup}}} \sum_{i \in \text{Eligible}} \frac{1}{\text{Rank}(m_i^*)}$ | Sum of reciprocal ranks of true candidate matches ($\frac{1}{r_i}$). | Total eligible `CLEAR_DUPLICATE` cases. | Evaluated on similarity ranking order prior to decision policy. | If true candidate is unretrieved or missing from pool, reciprocal rank is $0.0$. |
| **Brier Score** | $\frac{1}{N} \sum_{i=1}^N (\hat{p}_i - y_i)^2$ | Sum of squared differences between calibrated duplicate probability $\hat{p}_i \in [0, 1]$ and binary duplicate indicator $y_i \in \{0, 1\}$. | Total partition records $N$. | Evaluates probabilistic confidence of duplicate affinity upstream of triage decision logic. | Range $[0.0, 1.0]$; lower is better. |
| **Expected Calibration Error (ECE)** | $\sum_{m=1}^{10} \frac{\|B_m\|}{N} \|\bar{p}(B_m) - \bar{y}(B_m)\|$ | Sum of weighted absolute calibration gaps across 10 equal-width bins on $[0, 1]$. | Total partition records $N$. | Operates on continuous predicted probabilities. | Empty bins ($\|B_m\| = 0$) contribute $0.0$ to the sum. Upper bound $[0.9, 1.0]$ includes $1.0$. |
| **p50 Latency (Median)** | $L[\lfloor 0.50 \cdot N \rfloor]$ of sorted latencies | 50th percentile inference duration in milliseconds. | Single case inference step. | Measures all pipeline steps including gating and fallback logic regardless of decision outcome. | Timer initialized using high-resolution `time.perf_counter()`. |
| **p95 Latency (Tail)** | $L[\lfloor 0.95 \cdot N \rfloor]$ of sorted latencies | 95th percentile inference duration in milliseconds. | Single case inference step. | Captures tail latency introduced by candidate pool ranking and coordinate math. | Acceptance threshold: $\le 50.0$ ms per record. |

---

## 2. Vision Evidence and Missing-Data Handling Audit

### 2.1 Absence of Visual Evidence in CivicEval-600
A full automated scan across all 12 dataset batch files (`civic_eval_public_batch_01_50.json` through `civic_eval_public_batch_12_50.json`) was executed.
- Total records evaluated: 600
- Records with attached visual metadata (`target_report.vision` or `candidate_pool[*].vision`): **0 records (0.00%)**

**Root Cause:**
CivicEval-600 is constructed using authentic municipal 311 incident records sourced from public open data portals (Chicago Socrata API, San Francisco OpenData Socrata API, and NYC OpenData Socrata API). Standard municipal open data feeds provide tabular records containing textual issue descriptions, categorization codes, timestamps, and geospatial coordinates, but do not provide raw photograph attachments or image embeddings.

### 2.2 Dynamic Weight Redistribution Mechanism
In `CivicSense/ai-services/api/similarity/engine.py` (lines 449–458), the multi-signal score aggregation explicitly handles missing vision evidence:

```python
# 5. Vision Corroboration
s_vision, vis_status, vis_reason = self.compute_vision_similarity(
    report_a.vision, report_b.vision
)

# Dynamic weight redistribution if GPS is missing or Null Island rejected
if geo_fallback:
    w["text"] += w["geo"] * 0.70
    w["category"] += w["geo"] * 0.30
    w["geo"] = 0.0

# Dynamic weight redistribution if Vision is excluded or absent
if vis_status != "CONTRIBUTED":
    w["text"] += w["vision"] * 0.60
    w["geo"] += w["vision"] * 0.40 if not geo_fallback else 0.0
    if geo_fallback:
        w["category"] += w["vision"] * 0.40
    w["vision"] = 0.0

total_w = sum(w.values())
norm_w = {k: v / total_w for k, v in w.items()}
```

When visual evidence is absent (`vis_status == "ABSENT"`):
1. Visual similarity score $s_{\text{vision}} = 0.0$.
2. The pre-registered vision weight $w_{\text{vision}} = 0.10$ is dynamically redistributed:
   - $60\%$ of $w_{\text{vision}}$ is transferred to text: $0.10 \times 0.60 = +0.06$.
   - $40\%$ of $w_{\text{vision}}$ is transferred to geospatial: $0.10 \times 0.40 = +0.04$ (when GPS is valid).
   - $w_{\text{vision}}$ is set to $0.00$.
3. When GPS is present and valid, the resulting effective weights are:
   - $w_{\text{text}} = 0.35 + 0.06 = \mathbf{0.41}$
   - $w_{\text{geo}} = 0.30 + 0.04 = \mathbf{0.34}$
   - $w_{\text{category}} = \mathbf{0.15}$
   - $w_{\text{time}} = \mathbf{0.10}$
   - $w_{\text{vision}} = \mathbf{0.00}$
   - **Sum of Weights:** $0.41 + 0.34 + 0.15 + 0.10 = \mathbf{1.00}$

4. When GPS is missing or coordinates trigger Null Island rejection (`geo_fallback == True`):
   - $w_{\text{geo}} = 0.30$ is redistributed: $70\%$ to text ($+0.21$), $30\%$ to category ($+0.09$).
   - $w_{\text{vision}} = 0.10$ is redistributed: $60\%$ to text ($+0.06$), $40\%$ to category ($+0.04$).
   - Resulting effective weights: $w_{\text{text}} = 0.35 + 0.21 + 0.06 = \mathbf{0.62}$, $w_{\text{category}} = 0.15 + 0.09 + 0.04 = \mathbf{0.28}$, $w_{\text{time}} = \mathbf{0.10}$, $w_{\text{geo}} = 0.00$, $w_{\text{vision}} = 0.00$.
   - **Sum of Weights:** $0.62 + 0.28 + 0.10 = \mathbf{1.00}$.

### 2.3 Mathematical Implications for Benchmark Integrity
- **No Score Deflation:** Missing vision is **excluded and redistributed**, NOT multiplied by a zero score. If missing vision were evaluated as $0.10 \times 0.0$, all composite similarity scores would suffer an artificial $10\%$ penalty, dragging valid duplicates below the $0.75$ linking threshold.
- **Cross-Partition Equivalence:** Because all 600 records lack visual embeddings, this exact redistribution occurs uniformly across every single case in the Development ($N=240$), Calibration ($N=120$), and Held-Out Test ($N=240$) partitions. No partition discrepancy or distribution shift exists.

---

## 3. Reproducibility Metadata and Hash Ledger

To guarantee bitwise reproducibility, every component of the software environment, pre-trained weights, configuration schemas, and evaluation scripts was cataloged and hashed.

### 3.1 Software Runtime Environment
- **Operating System:** Microsoft Windows 11 Enterprise (x64-based PC, AMD64 architecture)
- **Python Runtime:** Python `3.13.7` (`tags/v3.13.7:bcee1c3`, Aug 14 2025, 14:15:11)
- **PyTorch:** `2.14.0+cpu`
- **Sentence-Transformers:** `6.1.0`
- **NumPy:** `2.2.5`
- **Scikit-Learn:** `1.8.0`

### 3.2 Pre-Trained Embedding Model Specification
- **Model Name:** `sentence-transformers/all-MiniLM-L6-v2`
- **Architecture:** 6-layer, 384-dimensional dense transformer (BERT-based mini LM)
- **Weight Tensor Count:** 103 tensors (`100%|##########| 103/103`)
- **Embedding Dimension:** 384 float32 values
- **Device Placement:** CPU (`device='cpu'`)
- **Normalization:** L2 unit sphere projection ($\|e\|_2 = 1.0$)
- **Similarity Metric:** Dot product / Cosine similarity $\langle e_A, e_B \rangle$

### 3.3 Cryptographic Hash Ledger
All critical files, configurations, and scripts possess verified SHA-256 digests:

| File / Component Description | Relative Path | Canonical / File SHA-256 Digest |
| :--- | :--- | :--- |
| **Frozen Experiment Configuration (Canonical JSON)** | `ai-services/evaluation/configs/frozen_stage_3_config.json` | `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557` |
| **Frozen Experiment Configuration (Raw File)** | `ai-services/evaluation/configs/frozen_stage_3_config.json` | `037e65fdb677b0b1798ba6507df0ce34d143f3f13720d7d6faa93e0673e3f816` |
| **Metric Pre-Registration Specification** | `ai-services/evaluation/configs/metric_preregistration.json` | `4060a83dbdcfa2d4ff16c4340c3ba025ba8eb1a260ad1ce4ff987b895d070c88` |
| **Stabilized Evaluation Runner** | `ai-services/evaluation/evaluate_public_benchmark.py` | `f7654eb5b41696640b98a173c7acf55ceca99d8006fa9a243cc159bce850c770` |
| **Stage 3 Harness Freeze Test Suite** | `ai-services/evaluation/tests/test_stage_3_harness_freeze.py` | `55d0ea02c733a714a4eeb3d0cf579fe5af3f8028ef9c1cb076037c38b6ff5285` |
| **Stage 3 Reproducibility Dual-Pass Report** | `ai-services/evaluation/reports/stage_3_reproducibility_report.json` | `e25c7d65e9c1d3c07189a37dbe27f38ba0e234ae857f284668ac08d0ab73daf2` |
| **Production Similarity Engine** | `ai-services/api/similarity/engine.py` | `b53a9977036914b2216a55b208dec7bfbd2fc4765e56f5c2c66121326f0d148d` |

### 3.4 Immutable Dataset Batch Checksums (CivicEval-600)
All 12 batches match their pre-registered cryptographic hashes identically:
- Batch 01 (50 cases): `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf`
- Batch 02 (50 cases): `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7`
- Batch 03 (50 cases): `33250a72fee29f719471fe8d99beb18e126e31e8fc04473d8d7b45ec41560e7d`
- Batch 04 (50 cases): `6ba186cddc8988c206803472a5d026ef4229b302b4fe972736e0769f9c7ffd61`
- Batch 05 (50 cases): `414aa072c9172cf54951d8121efcf5007884aa110b6ce47b4cb7c6061cac09af`
- Batch 06 (50 cases): `8fff125fd4de7236e646111859b580c775eb8e40403cc2b7ef4ffbaa2a43ead8`
- Batch 07 (50 cases): `d68ecb9b43732af98f616b7f389f4a2b4a455bd5eefc33321966b2f368448a9b`
- Batch 08 (50 cases): `5418e54cf87a079d8f94766d9e6df051b36095112e3abadef4e8cdf3c25176c1`
- Batch 09 (50 cases): `dfb6089897909262400d9cf985d0fc18d898a26dc2ead2d05407282da3222b24`
- Batch 10 (50 cases): `634bb2dbd607e0fc61fab568e3a3ed3191c0ff8ac91b60424e9d6a030cb2266d`
- Batch 11 (50 cases): `067138f9df61c831bfd71e0cae63ac70b35c2aae2d6335444bba1346cf47d9fc`
- Batch 12 (50 cases): `1aa0ef3ebe5b71c72517028e010e12c178cbf20c1814a524bcbabbfe831d8d94`

---

## 4. False-Link Rate Acceptance Policy and Denominator Sensitivity

### 4.1 Aspirational Target vs. Formal Acceptance Threshold
In production civic intelligence systems, erroneous automated merging of distinct service requests causes municipal dispatch errors, loss of civic accountability, and premature closure of unresolved citizen complaints.
Consequently:
- **Aspirational Operational Target:** $\mathbf{0.00\%}$ False-Link Rate (zero non-duplicate complaints auto-linked).
- **Pre-Registered Acceptance Threshold:** $\mathbf{\text{FLR}} \le \mathbf{0.50\%}$ ($\le 0.0050$).

### 4.2 Discrete Sensitivity on the Held-Out Test Partition
In the locked held-out test partition ($N=240$), the modality distribution is:
- `CLEAR_DUPLICATE`: 33 records
- Non-duplicate population: $240 - 33 = \mathbf{207 \text{ records}}$
  - `NOVEL_INCIDENT`: 108 records
  - `DIFFERENT_ISSUE_SAME_LOCATION`: 37 records
  - `AMBIGUOUS_SIMILARITY`: 37 records
  - `LOCATION_DEFECT`: 25 records

Because false links are discrete counts, the empirical False-Link Rate on the held-out partition can only take discrete values:

$$\text{FLR}(k) = \frac{k}{207}, \quad k \in \{0, 1, 2, \dots\}$$

The quantum steps and their evaluation against the acceptance threshold are:

| Erroneous False Links ($k$) | Empirical FLR ($\frac{k}{207}$) | Percentage | Target ($0.00\%$) | Pre-Registered Threshold ($\le 0.50\%$) | Operational Interpretation |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **0** | $\frac{0}{207} = 0.00000$ | **$0.000\%$** | **MET** | **PASS** | Perfect safety; zero false merges. |
| **1** | $\frac{1}{207} \approx 0.00483$ | **$0.483\%$** | MISSED | **PASS** | Single isolated boundary case; permitted under formal $\le 0.50\%$ threshold. |
| **2** | $\frac{2}{207} \approx 0.00966$ | **$0.966\%$** | MISSED | **FAIL** | Exceeds formal acceptance threshold; indicates systemic safety breakdown. |
| **3** | $\frac{3}{207} \approx 0.01449$ | **$1.449\%$** | MISSED | **FAIL** | Severe safety violation. |

### 4.3 Policy Interpretation Disclosure
> [!IMPORTANT]
> Because $N_{\text{non-dup}} = 207$, an empirical false link count of $k=1$ yields $\text{FLR} = 0.4831\%$, which falls just below the $0.50\%$ threshold. Therefore, the pre-registered threshold structurally permits **at most one single false link** across the entire 207 held-out non-duplicate cases. If two or more false links occur ($k \ge 2$), the test **immediately fails**.
> This disclosure clarifies the exact mathematical boundary without altering the pre-registered threshold.

---

## 5. Held-Out Partition Protection and Gate Status

### 5.1 Verification of Zero Held-Out Exposure
1. **Directory Inspection:** Inspected `CivicSense/ai-services/evaluation/reports/`.
   - Verified that no file named `held_out_metrics.json`, `held_out_predictions.json`, or `held_out_metrics.csv` exists.
   - Only Development reports (`dev_metrics.json`, `dev_predictions.json`) and Calibration reports (`calibration_metrics.json`, `calibration_predictions.json`) are present.
2. **Access Safeguard Verification:** Inspected `CivicSense/ai-services/evaluation/reports/held_out_access_audit.log`.
   - Found 10 log entries, all recording:
     `ACTION=LOAD_PARTITION PARTITION=held_out_test AUTHORIZED=False REASON=Stage 1/2/3 unauthorized load attempt`
   - These 10 logged attempts represent intentional security unit tests (`test_partition_isolation_rejection`, `test_held_out_partition_safeguard_and_logging`, `test_stage_2_script_held_out_rejection`).
   - Every unauthorized attempt was intercepted and aborted with a `PermissionError` before any held-out record could be read into memory.
3. **Environment Gate Verification:**
   - Evaluated `os.environ.get("CIVICSENSE_STAGE_4_AUTHORIZED")`.
   - Confirmed output is `None` (gate remains inactive and locked).

### 5.2 Test Suite Execution
The complete evaluation regression test suite was executed:
```bash
pytest ai-services/evaluation/tests/test_evaluation_harness.py \
       ai-services/evaluation/tests/test_stage_2_calibration.py \
       ai-services/evaluation/tests/test_stage_3_harness_freeze.py -v
```
**Results:** **20 passed in 2.94s (100% PASS rate)**
- `test_partition_isolation_rejection`: PASSED
- `test_dev_partition_loading`: PASSED
- `test_triage_adapter_likely_duplicate`: PASSED
- `test_triage_adapter_distance_exceeded`: PASSED
- `test_triage_adapter_ambiguous_range`: PASSED
- `test_triage_adapter_novel_incident`: PASSED
- `test_triage_adapter_missing_coordinates`: PASSED
- `test_report_artifacts_integrity`: PASSED
- `test_partition_isolation`: PASSED
- `test_calibration_partition_completeness`: PASSED
- `test_candidate_configuration_sha256`: PASSED
- `test_calibration_report_artifacts_integrity`: PASSED
- `test_probability_calibration_metrics_validity`: PASSED
- `test_frozen_configuration_sha256`: PASSED
- `test_frozen_configuration_tamper_rejection`: PASSED
- `test_metric_preregistration_completeness`: PASSED
- `test_dataset_batch_checksums_and_counts`: PASSED
- `test_held_out_partition_safeguard_and_logging`: PASSED
- `test_stage_2_script_held_out_rejection`: PASSED
- `test_harness_parameter_consumption`: PASSED

---

## 6. Audit Checklist & Verdict

| Verification Item | Requirement | Observed Status | Assessment |
| :--- | :--- | :--- | :---: |
| **Metric Pre-Registration** | All 11 metrics specified with exact formulas, numerators, denominators, and edge cases. | Formally codified in `metric_preregistration.json`. | **PASS** |
| **Vision Handling** | Deterministic redistribution verified; no score deflation; identical cross-partition behavior. | Verified in `engine.py` (text $+0.06$, geo $+0.04$); applied to all 600 text-only cases. | **PASS** |
| **Software Metadata** | Python, PyTorch, SentenceTransformers, model tensor dimensions, and script hashes cataloged. | Documented with SHA-256 digests. | **PASS** |
| **Model Weight State** | 103 tensors, 384 embedding dim, `all-MiniLM-L6-v2`. | Verified via runtime inspection. | **PASS** |
| **Configuration Checksum** | Canonical JSON SHA-256 matches candidate hash `f70e5708...`. | Verified: Canonical SHA-256 matches exactly. | **PASS** |
| **FLR Policy Disclosure** | Clarify $0.00\%$ target vs $\le 0.50\%$ threshold; document $\frac{1}{207} \approx 0.483\%$ quantum step. | Documented in Section 4. Max 1 false link permitted. | **PASS** |
| **Held-Out Protection** | Zero predictions/scores/labels generated; gate inactive; access audit log intact. | Zero held-out data exposed; gate inactive (`None`). | **PASS** |
| **Regression Tests** | 20/20 pytest tests passing without errors or warnings. | 20 passed in 2.94s. | **PASS** |
| **Git Integrity** | No modifications to tracked production code. | Verified clean git status. | **PASS** |

### Final Readiness Verdict: **PASS**

The evaluation harness, configuration freeze, metric definitions, and safety controls satisfy all requirements for single-pass held-out test execution. Stage 4 authorization may be granted.

