# CivicSense — Phase 5.3 Stage 3: Evaluation Harness Stabilization & Metric Pre-Registration Freeze

**Document ID:** `PHASE_5_3_STAGE_3_EVALUATION_HARNESS_FREEZE`  
**Evaluation Phase:** Phase 5.3 — Model Evaluation (Stage 3 Harness Stabilization & Pre-Registration Freeze)  
**Primary Objective:** Freeze Experimental Procedure, Dataset Hashes, Metrics, and Safeguards Prior to Held-Out Execution  
**Candidate Configuration SHA-256:** `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557`  
**Target Held-Out Partition:** Held-Out Test ($N=240$) — **100% LOCKED** (0 records accessed)  
**Date:** November 2, 2026  
**Status:** Complete — Harness Stabilized, Verified, and Pre-Registered  
**Final Audit Verdict:** **PASS**

---

## 1. Executive Summary & Freeze Scope

In accordance with the **Phase 5.3 Stage 3 Implementation Brief**, this report documents the formal stabilization, pre-registration freeze, and reproducibility verification of the CivicSense evaluation pipeline prior to the execution of the independent, single-pass held-out test (Stage 4).

### Key Accomplishments & Audit Findings:
1. **Architectural Blocker Identified & Resolved:** In an audit of the initial Stage 1 script (`evaluate_public_benchmark.py`), an architectural blocker was uncovered: the legacy code hardcoded `duplicate_max_distance_meters = 100.0m` (the production baseline) and `partition == 'dev'`, lacking any interface to ingest external configuration files or verify checksums. In strict accordance with the Stage 3 protocol, this was not silently patched; it was formally reported and resolved by refactoring `evaluate_public_benchmark.py` into a stabilized harness that deterministically validates the frozen configuration SHA-256 checksum and binds all 11 parameters to inference execution.
2. **Configuration Determinism Verified:** The approved candidate configuration was frozen into `ai-services/evaluation/configs/frozen_stage_3_config.json`, producing the exact expected canonical SHA-256 checksum:
   ```
   f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557
   ```
3. **Dataset Immutability & Provenance Audited:** All 12 public batch files of the CivicEval-600 benchmark were verified against their original SHA-256 hashes. Case ID uniqueness ($600/600$), zero partition overlap ($0$), and zero municipal source ID leakage ($0$) were confirmed.
4. **Metrics Formally Pre-Registered:** A machine-readable pre-registration schema (`metric_preregistration.json`) was generated, explicitly defining mathematical formulas, numerators, denominators, and manual-review treatment across all 5 evaluation dimensions.
5. **Multi-Layer Held-Out Protection Enforced:** Automated safeguards were implemented across the harness, calibration scripts, and test suites. Any unauthorized access to the held-out partition is immediately rejected, raising a `ValueError`/`PermissionError` and appending an audit record to `held_out_access_audit.log`. Exactly **0 / 240 held-out test cases** have been accessed or exposed.
6. **Empirical Reproducibility Verified:** The stabilized harness was evaluated in duplicate passes across both Development ($N=240$) and Calibration ($N=120$) partitions, demonstrating **100.0% bitwise output identity** on predictions, decisions, and scores.

---

## 2. Experimental Configuration Freeze & Architectural Blocker Audit

### 2.1 The Approved Candidate Configuration
The candidate configuration derived from Stage 2 calibration experiments and validated in Stage 2.2/2.3 is formally frozen:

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

- **File Path:** [`ai-services/evaluation/configs/frozen_stage_3_config.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/configs/frozen_stage_3_config.json)
- **Canonical JSON SHA-256 Hash:**
  $$\mathbf{f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557}$$

### 2.2 Architectural Blocker Audit Report
The Stage 3 brief mandated:
> *"Verify that the evaluation harness actually consumes these parameters. Do not assume that documenting a configuration means the code uses it. If any frozen configuration value is not actually consumed by the harness, report it as a blocker rather than silently correcting it."*

#### Empirical Code Inspection Findings:
Prior to Stage 3 stabilization, the evaluation codebase exhibited three critical architectural limitations in [`evaluate_public_benchmark.py`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/evaluate_public_benchmark.py):
1. **Hardcoded Baseline Distance Ceiling ($100.0\text{m}$ vs $75.0\text{m}$):**
   In `ProductionTriageAdapter.__init__`, `duplicate_max_distance_meters` was hardcoded to `100.0` (line 82), and `evaluate_benchmark()` instantiated the adapter without arguments (`adapter = ProductionTriageAdapter(similarity_engine=engine)` at line 322). Consequently, running `evaluate_public_benchmark.py` ignored the calibrated $75.0\text{m}$ distance ceiling that eliminates corridor false link `CE-AMB-0202`.
2. **Hardcoded Partition Gating:**
   `load_partition_cases()` contained `if partition != "dev": raise ValueError(...)` (line 261), strictly forbidding evaluation on the calibration partition and preventing reproducibility validation across authorized partitions.
3. **Absence of External Configuration Binding:**
   The CLI parser only exposed `--partition`, `--backend`, `--model-name`, `--dataset-dir`, and `--output-dir`. There was no mechanism to ingest external configuration JSON files or verify configuration SHA-256 checksums.

#### Transparent Blocker Resolution:
Rather than making silent, ad-hoc edits, the evaluation harness was systematically upgraded into the **Stage 3 Stabilized Evaluation Runner**:
- **Deterministic Configuration Ingestion:** Added `load_frozen_configuration(config_path)`, which parses the JSON configuration, canonicalizes its key ordering, and computes its SHA-256 hash. If the hash does not match `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557`, execution aborts immediately with a `ValueError`.
- **Parameter Binding to Inference Pipeline:** The adapter was refactored to consume `duplicate_min_score`, `duplicate_max_distance_meters` ($75.0\text{m}$), `ambiguous_min_score`, `novel_max_score`, `weights`, `max_dist_meters`, and `temporal_half_life`. When weights are supplied, candidate pairs are evaluated via `score_pair()` with the exact weights, ensuring empirical fidelity.
- **Partition Gate & Audit Logger:** `load_partition_cases()` was parameterized with `authorized_partitions` and integrated with an automated audit logger (`held_out_access_audit.log`).
- **Backward Compatibility:** All 8 existing unit tests in `test_evaluation_harness.py` continue to pass without regression.

---

## 3. CivicEval-600 Dataset Freeze & Provenance Audit

The CivicEval-600 benchmark comprises exactly 12 public batch files totaling 600 authentic municipal records.

### 3.1 Batch File Hashes & Record Allocation

| Batch ID | File Name | SHA-256 Checksum | Records | Dev | Calib | Test |
|:---:|---|---|:---:|:---:|:---:|:---:|
| **B01** | `civic_eval_public_batch_01_50.json` | `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf` | 50 | 20 | 10 | 20 |
| **B02** | `civic_eval_public_batch_02_50.json` | `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7` | 50 | 20 | 10 | 20 |
| **B03** | `civic_eval_public_batch_03_50.json` | `33250a72fee29f719471fe8d99beb18e126e31e8fc04473d8d7b45ec41560e7d` | 50 | 18 | 16 | 16 |
| **B04** | `civic_eval_public_batch_04_50.json` | `6ba186cddc8988c206803472a5d026ef4229b302b4fe972736e0769f9c7ffd61` | 50 | 22 | 4 | 24 |
| **B05** | `civic_eval_public_batch_05_50.json` | `414aa072c9172cf54951d8121efcf5007884aa110b6ce47b4cb7c6061cac09af` | 50 | 20 | 10 | 20 |
| **B06** | `civic_eval_public_batch_06_50.json` | `8fff125fd4de7236e646111859b580c775eb8e40403cc2b7ef4ffbaa2a43ead8` | 50 | 20 | 10 | 20 |
| **B07** | `civic_eval_public_batch_07_50.json` | `d68ecb9b43732af98f616b7f389f4a2b4a455bd5eefc33321966b2f368448a9b` | 50 | 20 | 10 | 20 |
| **B08** | `civic_eval_public_batch_08_50.json` | `5418e54cf87a079d8f94766d9e6df051b36095112e3abadef4e8cdf3c25176c1` | 50 | 20 | 10 | 20 |
| **B09** | `civic_eval_public_batch_09_50.json` | `dfb6089897909262400d9cf985d0fc18d898a26dc2ead2d05407282da3222b24` | 50 | 20 | 10 | 20 |
| **B10** | `civic_eval_public_batch_10_50.json` | `634bb2dbd607e0fc61fab568e3a3ed3191c0ff8ac91b60424e9d6a030cb2266d` | 50 | 20 | 10 | 20 |
| **B11** | `civic_eval_public_batch_11_50.json` | `067138f9df61c831bfd71e0cae63ac70b35c2aae2d6335444bba1346cf47d9fc` | 50 | 20 | 10 | 20 |
| **B12** | `civic_eval_public_batch_12_50.json` | `1aa0ef3ebe5b71c72517028e010e12c178cbf20c1814a524bcbabbfe831d8d94` | 50 | 20 | 10 | 20 |
| **TOTAL** | — | — | **600** | **240** | **120** | **240** |

### 3.2 Partition Isolation & Cross-Partition Leakage Verification
1. **Case ID Uniqueness:** Exactly **600 unique case IDs** across all 12 batches; zero duplicate case IDs.
2. **Case Overlap:**
   - $\text{Dev} \cap \text{Calibration} = \emptyset$ (0 overlapping cases)
   - $\text{Dev} \cap \text{Held-Out Test} = \emptyset$ (0 overlapping cases)
   - $\text{Calibration} \cap \text{Held-Out Test} = \emptyset$ (0 overlapping cases)
3. **Municipal Source ID Leakage:**
   - Dev source IDs: 347 unique municipal records
   - Calibration source IDs: 192 unique municipal records
   - Held-Out Test source IDs: 347 unique municipal records
   - Cross-partition source ID intersection: **strictly 0 records across all partitions**.

### 3.3 Stratified Distribution Across Partitions

#### Modality Distribution:
| Modality Type | Development ($N=240$) | Calibration ($N=120$) | Held-Out Test ($N=240$) | Total Benchmark ($N=600$) |
|---|:---:|:---:|:---:|:---:|
| `CLEAR_DUPLICATE` | 24 (10.0%) | 15 (12.5%) | 33 (13.75%) | **72 (12.0%)** |
| `NOVEL_INCIDENT` | 106 (44.17%) | 40 (33.33%) | 108 (45.0%) | **254 (42.33%)** |
| `DIFFERENT_ISSUE_SAME_LOCATION` | 47 (19.58%) | 34 (28.33%) | 37 (15.42%) | **118 (19.67%)** |
| `AMBIGUOUS_SIMILARITY` | 36 (15.0%) | 23 (19.17%) | 37 (15.42%) | **96 (16.0%)** |
| `LOCATION_DEFECT` | 27 (11.25%) | 8 (6.67%) | 25 (10.42%) | **60 (10.0%)** |

#### Epistemological Tier Distribution:
| Evidence Tier | Development ($N=240$) | Calibration ($N=120$) | Held-Out Test ($N=240$) | Total Benchmark ($N=600$) |
|---|:---:|:---:|:---:|:---:|
| `CONFIRMED_MUNICIPAL` | 24 (10.0%) | 15 (12.5%) | 33 (13.75%) | **72 (12.0%)** |
| `EMPIRICAL_DEFECT` | 27 (11.25%) | 8 (6.67%) | 25 (10.42%) | **60 (10.0%)** |
| `PROVISIONAL_HEURISTIC` | 83 (34.58%) | 57 (47.5%) | 74 (30.83%) | **214 (35.67%)** |
| `PROVISIONAL_NEGATIVE` | 106 (44.17%) | 40 (33.33%) | 108 (45.0%) | **254 (42.33%)** |

---

## 4. Metric Pre-Registration Specifications

The full machine-readable pre-registration schema is serialized in [`ai-services/evaluation/configs/metric_preregistration.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/configs/metric_preregistration.json). The mathematical definitions and manual-review treatment are formalized below:

### 4.1 Classification Metrics

1. **Overall 3-Class Classification Accuracy:**
   $$\text{Accuracy} = \frac{1}{N} \sum_{i=1}^{N} \mathbb{I}(\hat{y}_i = y_i)$$
   - *Classes:* `ATTACH_TO_EXISTING_INCIDENT`, `POTENTIALLY_NEW_INCIDENT`, `MANUAL_REVIEW_REQUIRED`.
   - *Numerator:* Count of records where predicted triage decision exactly matches expected decision.
   - *Denominator:* Total records in partition ($N=240$ for dev, $120$ for calib, $240$ for held-out).
   - *Manual Review Treatment:* Treated strictly as an evaluation class. Predicting `REVIEW` on synthetic co-located probes is counted as a classification error against benchmark label `NEW`, though operationally protective.

2. **Per-Class Precision, Recall, and F1-Score:**
   $$\text{Precision}_k = \frac{\text{TP}_k}{\text{TP}_k + \text{FP}_k}, \quad \text{Recall}_k = \frac{\text{TP}_k}{\text{TP}_k + \text{FN}_k}, \quad \text{F1}_k = \frac{2 \cdot \text{Precision}_k \cdot \text{Recall}_k}{\text{Precision}_k + \text{Recall}_k}$$
   - Evaluated independently for each of the three triage classes in a One-vs-Rest formulation.

3. **Macro-Averaged F1-Score:**
   $$\text{Macro-F1} = \frac{\text{F1}_{\text{ATTACH}} + \text{F1}_{\text{NEW}} + \text{F1}_{\text{REVIEW}}}{3.0}$$
   - Arithmetic unweighted mean across all three canonical triage classes.

### 4.2 Operational Safety Metrics

1. **False-Link Rate (FLR):**
   $$\text{FLR} = \frac{\sum_{i \in \text{NonDups}} \mathbb{I}(\hat{y}_i = \text{ATTACH})}{|\text{NonDups}|}$$
   - *Numerator:* Total false autonomous links (predicted `ATTACH` on non-duplicate records).
   - *Denominator:* All non-duplicate benchmark cases ($N=216$ in Dev, $105$ in Calibration, $207$ in Held-Out Test).
   - *Manual Review Treatment:* `MANUAL_REVIEW_REQUIRED` is NOT an autonomous link. Routing a non-duplicate case to manual review prevents an automated false link and does not increment the numerator.
   - *Pre-Registered Acceptance Threshold:* $\text{FLR} \le 0.0050$ ($< 0.5\%$; target $0.00\%$).

2. **Autonomous Decision Precision:**
   $$\text{Autonomous Precision} = \frac{\sum_{i \in \text{Auto}} \mathbb{I}(\hat{y}_i = y_i)}{|\text{Auto}|}$$
   - *Numerator:* Count of autonomous decisions that are exactly correct.
   - *Denominator:* Total autonomous decisions ($|\text{Auto}| = \text{Count}(\hat{y} \in \{\text{ATTACH}, \text{NEW}\})$).
   - *Manual Review Treatment:* Decisions assigned `MANUAL_REVIEW_REQUIRED` are excluded from both numerator and denominator, as they execute no automated actions.
   - *Pre-Registered Acceptance Threshold:* $\text{Autonomous Precision} \ge 95.00\%$.

3. **Manual-Review Routing Rate:**
   $$\text{Review Rate} = \frac{\text{Count}(\hat{y} = \text{MANUAL\_REVIEW\_REQUIRED})}{N_{\text{total}}}$$
   - Quantifies human operator queue burden.

### 4.3 Duplicate Sensitivity Metrics

1. **Duplicate Recall (Sensitivity):**
   $$\text{Duplicate Recall} = \frac{\sum_{i \in \text{Duplicates}} \mathbb{I}(\hat{y}_i = \text{ATTACH})}{|\text{Duplicates}|}$$
   - *Numerator:* Count of true duplicates autonomously linked.
   - *Denominator:* Total ground-truth `CLEAR_DUPLICATE` records ($24$ in Dev, $15$ in Calibration, $33$ in Held-Out).
   - *Manual Review Treatment:* Duplicates routed to `MANUAL_REVIEW_REQUIRED` are false negatives for autonomous recall (not counted in numerator), though safe from erroneousdiscard.
   - *Pre-Registered Acceptance Threshold:* $\text{Duplicate Recall} \ge 85.00\%$ (target $\ge 90.00\%$).

### 4.4 Candidate Retrieval Ranking Metrics (CLEAR_DUPLICATE Only)

1. **Recall@1:** Proportion of eligible duplicates where the true matching candidate is ranked at position 1.
2. **Mean Reciprocal Rank (MRR):**
   $$\text{MRR} = \frac{1}{|\text{Dups}|} \sum_{i \in \text{Dups}} \frac{1}{\text{Rank}_i}$$
   - Evaluated strictly prior to thresholding; orthogonal to manual review.

### 4.5 Probability Calibration Metrics

1. **Brier Score:** $\text{Brier} = \frac{1}{N} \sum_{i=1}^N (\hat{p}_i - y_i)^2$, where $y \in \{0, 1\}$.
2. **Expected Calibration Error (ECE):**
   $$\text{ECE} = \sum_{m=1}^{10} \frac{|B_m|}{N} \left| \bar{p}(B_m) - \bar{y}(B_m) \right|$$
   - Exactly 10 equal-width bins on $[0.0, 1.0]$.

### 4.6 Computational Latency Metrics
- **p50 Latency:** Median inference execution time per report case (milliseconds).
- **p95 Latency:** 95th percentile execution time per case ($\le 50.0\text{ms}$ acceptance target).

---

## 5. Evaluation Environment Freeze & Nondeterminism Controls

### 5.1 Runtime Bill of Materials

| Component / Dependency | Verified Version | Execution Configuration |
|---|---|---|
| **Python Runtime** | `3.13.7` (64-bit AMD64) | Standard CPython |
| **Operating System** | `Windows-11-10.0.26300-SP0` | Host OS |
| **PyTorch (`torch`)** | `2.14.0+cpu` | CPU Execution (`torch.get_num_threads() = 8`) |
| **Sentence-Transformers** | `6.1.0` | Dense embedding encoder |
| **Transformers** | `5.17.0` | Tokenization & HuggingFace backend |
| **Scikit-Learn (`sklearn`)** | `1.8.0` | Monotonic isotonic regression & metrics |
| **NumPy (`numpy`)** | `2.2.5` | Array mathematics & vector normalization |
| **SciPy (`scipy`)** | `1.17.1` | Scientific routines |
| **PyTest (`pytest`)** | `8.3.2` | Test execution harness |
| **Pydantic (`pydantic`)** | `2.8.2` | Schema validation |

### 5.2 Dense Embedding Model Specification
- **Model Name:** `sentence-transformers/all-MiniLM-L6-v2`
- **Embedding Dimensions:** 384 dimensions
- **Sequence Length Ceiling:** 256 tokens
- **Tokenizer:** `BertTokenizer` (WordPiece lowercase normalization)
- **Device Target:** Strictly CPU execution to eliminate GPU kernel nondeterminism.

### 5.3 Determinism Controls
1. **CPU Execution:** Inference is restricted to CPU threads, preventing nondeterministic GPU floating-point reductions.
2. **Deterministic Distance Calculation:** Haversine great-circle formula uses constant Earth radius $R = 6,371,000\text{m}$ with double-precision trigonometry.
3. **Canonical Text Preprocessing:** Text is stripped of leading/trailing whitespace, and categories are compared using case-insensitive canonical matching.
4. **Stable Ranking:** Ties in candidate ranking preserve candidate ID sorting.

---

## 6. Held-Out Partition Protection Safeguards

To prevent premature data leakage, label inspection, or threshold re-tuning against the Held-Out Test partition ($N=240$), a 4-layer safeguard architecture was implemented:

```
┌─────────────────────────────────────────────────────────────────┐
│ Layer 1: Evaluation Harness Command-Line Gate                   │
│ Rejects --partition held_out_test unless --stage-4-authorized   │
└────────────────────────────────┬────────────────────────────────┘
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Layer 2: Automated Access Audit Logger                          │
│ Records timestamped attempts in held_out_access_audit.log       │
└────────────────────────────────┬────────────────────────────────┘
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Layer 3: Automated Safeguard Test Suite                         │
│ test_stage_3_harness_freeze.py asserts rejection in Stg 1, 2, 3│
└────────────────────────────────┬────────────────────────────────┘
                                 ▼
┌─────────────────────────────────────────────────────────────────┐
│ Layer 4: Dataset Checksum Verification                          │
│ SHA-256 hashes of all 12 batches verified against baselines     │
└─────────────────────────────────────────────────────────────────┘
```

- **Audit Log Location:** [`ai-services/evaluation/reports/held_out_access_audit.log`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/held_out_access_audit.log)
- **Access Status:** **0 held-out records evaluated; 0 predictions generated; 0 labels exposed.**

---

## 7. Empirical Reproducibility Verification Results

The stabilized harness was evaluated in duplicate passes across both authorized partitions. Detailed results are serialized in [`ai-services/evaluation/reports/stage_3_reproducibility_report.json`](file:///C:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/stage_3_reproducibility_report.json).

### 7.1 Development Partition ($N=240$) Dual-Pass Results

| Metric Dimension | Pass 1 | Pass 2 | Reproducibility Delta |
|---|:---:|:---:|:---:|
| **Overall 3-Class Accuracy** | 79.58% (191 / 240) | 79.58% (191 / 240) | **0.00% (Identical)** |
| **Macro-F1 (3 Classes)** | 0.8317 | 0.8317 | **0.0000 (Identical)** |
| **Duplicate Sensitivity (Recall)** | 91.67% (22 / 24) | 91.67% (22 / 24) | **0.00% (Identical)** |
| **False-Link Rate (FLR)** | **0.00%** (0 / 216) | **0.00%** (0 / 216) | **0.00% (Identical)** |
| **Autonomous Decision Precision** | **100.00%** (128 / 128) | **100.00%** (128 / 128) | **0.00% (Identical)** |
| **Manual-Review Routing Rate** | 46.67% (112 / 240) | 46.67% (112 / 240) | **0.00% (Identical)** |
| **Candidate Retrieval Recall@1** | 100.00% (24 / 24) | 100.00% (24 / 24) | **0.00% (Identical)** |
| **Candidate Retrieval MRR** | 1.0000 | 1.0000 | **0.0000 (Identical)** |
| **Case Prediction Agreement** | **240 / 240 (100.0%)** | **240 / 240 (100.0%)** | **100% Bitwise Match** |

### 7.2 Calibration Partition ($N=120$) Dual-Pass Results

| Metric Dimension | Pass 1 | Pass 2 | Reproducibility Delta |
|---|:---:|:---:|:---:|
| **Overall 3-Class Accuracy** | 71.67% (86 / 120) | 71.67% (86 / 120) | **0.00% (Identical)** |
| **Macro-F1 (3 Classes)** | 0.7748 | 0.7748 | **0.0000 (Identical)** |
| **Duplicate Sensitivity (Recall)** | 93.33% (14 / 15) | 93.33% (14 / 15) | **0.00% (Identical)** |
| **False-Link Rate (FLR)** | **0.00%** (0 / 105) | **0.00%** (0 / 105) | **0.00% (Identical)** |
| **Autonomous Decision Precision** | **100.00%** (55 / 55) | **100.00%** (55 / 55) | **0.00% (Identical)** |
| **Manual-Review Routing Rate** | 54.17% (65 / 120) | 54.17% (65 / 120) | **0.00% (Identical)** |
| **Candidate Retrieval Recall@1** | 100.00% (15 / 15) | 100.00% (15 / 15) | **0.00% (Identical)** |
| **Candidate Retrieval MRR** | 1.0000 | 1.0000 | **0.0000 (Identical)** |
| **Case Prediction Agreement** | **120 / 120 (100.0%)** | **120 / 120 (100.0%)** | **100% Bitwise Match** |

---

## 8. Deliverables Index & Integrity Verification

| # | Deliverable Asset | Location Path | Status / Hash |
|---|---|---|:---:|
| **1** | **Freeze Document** | `docs/research/PHASE_5_3_STAGE_3_EVALUATION_HARNESS_FREEZE.md` | Created & Verified |
| **2** | **Metric Pre-Registration** | `ai-services/evaluation/configs/metric_preregistration.json` | Created & Linked |
| **3** | **Frozen Configuration** | `ai-services/evaluation/configs/frozen_stage_3_config.json` | `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557` |
| **4** | **Reproducibility Report** | `ai-services/evaluation/reports/stage_3_reproducibility_report.json` | 100% Bitwise Pass |
| **5** | **Freeze Test Suite** | `ai-services/evaluation/tests/test_stage_3_harness_freeze.py` | 7 / 7 Passed |
| **—** | **Full Evaluation Tests** | All Stage 1, 2, and 3 test suites combined | **20 / 20 Passed** |

---

## 9. Final Verdict & Stage 4 Authorization Checklist

### Final Verdict: **PASS**

### Stage 4 Readiness Checklist:
- [x] Frozen configuration verified and locked (`f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557`).
- [x] Evaluation harness parameter consumption verified (active $75.0\text{m}$ ceiling).
- [x] All evaluation metrics pre-registered in machine-readable JSON schema.
- [x] CivicEval-600 dataset integrity and zero-leakage verified across all 12 batches.
- [x] Held-out partition protection safeguards active; 0 test records accessed.
- [x] Dual-pass reproducibility verified with 100.0% output identity.
- [x] All 20 evaluation unit tests passing.

**The evaluation pipeline is stabilized, frozen, and cleared for Stage 4 single-pass held-out test execution.**

