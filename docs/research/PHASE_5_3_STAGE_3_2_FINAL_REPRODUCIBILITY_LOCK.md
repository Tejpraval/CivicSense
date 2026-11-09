# CivicSense — Phase 5.3 Stage 3.2: Final Reproducibility Lock

**Audit Date:** November 2, 2026  
**Auditor:** Independent Research & Verification Agent (AI Evaluation Hardening)  
**Target Gate:** Stage 4 Independent Held-Out Test Authorization  
**Current Gate Status:** **BLOCKED / UNAUTHORIZED** (`CIVICSENSE_STAGE_4_AUTHORIZED=None`)  
**Overall Verdict:** **CONDITIONAL PASS** (Critical Blocker Identified in Section 2)

---

## Executive Summary

Phase 5.3 Stage 3.2 constitutes the final read-only reproducibility and artifact lock prior to Stage 4 held-out evaluation. This audit verifies the exact identity of embedding models, the state of probability calibration artifacts, the determinism of the evaluation pipeline, the discrete mathematical boundary of the false-link policy, and the multi-layer isolation of the locked 240-record held-out partition.

### Audit Outcome Summary

1. **Embedding Model Identity:** The exact Hugging Face snapshot for `sentence-transformers/all-MiniLM-L6-v2` was verified at commit hash `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`. The local cache contains 103 weight tensors in `model.safetensors` (SHA-256: `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db`). All configuration and tokenizer artifacts were verified with exact bitwise checksums without downloading or altering files.
2. **Calibration Artifact Freeze (CRITICAL BLOCKER):** An exhaustive search of the repository confirmed that **no persistent serialized calibration artifact (`.joblib` or `.pkl`) exists on disk**. During Stage 2, `run_stage_2_calibration.py` fitted `IsotonicRegression` dynamically in memory on the Development partition ($N=240$) and evaluated calibration metrics, but never exported or serialized the fitted calibrator. Furthermore, the Stage 4 runner (`evaluate_public_benchmark.py`) does not load or evaluate an isotonic calibrator. Per explicit evaluation protocol instructions (*"If no persistent calibration artifact exists, report this as a blocker. Do not silently fit a new calibrator."*), this absence is reported as a formal **BLOCKER**. Stage 4 authorization is therefore held.
3. **Randomness and Deterministic Execution:** The inference pipeline operates in pure PyTorch CPU evaluation mode without dropout, sampling, or stochastic operations. The pipeline does not require or invoke random seeds. Classification predictions, composite similarity scores, candidate rankings, and routing decisions are 100% mathematically deterministic (verified by Stage 3 dual-pass 100% bitwise identity). The only variation is wall-clock execution latency.
4. **Acceptance Policy Reconciliation:** The pre-registered False-Link Rate threshold ($\text{FLR} \le 0.50\%$) is strictly preserved. In the held-out non-duplicate population ($N=207$), a single false link yields $\frac{1}{207} \approx 0.4831\%$ (which technically passes the $\le 0.50\%$ threshold), whereas two or more false links yield $\ge \frac{2}{207} \approx 0.9662\%$ (which fails). The desired engineering target remains strictly $0.00\%$ (zero false links).
5. **Held-Out Partition Protection:** Confirmed that zero held-out records have been evaluated, zero predictions exist, the Stage 4 authorization environment variable remains inactive, and all 12 dataset batch hashes remain identical.

---

## 1. Embedding Model Identity & Local Artifact Verification

The exact Hugging Face model repository revision, local snapshot paths, and cryptographic SHA-256 digests for `sentence-transformers/all-MiniLM-L6-v2` were audited directly from the local model store.

### 1.1 Revision and Commit Identity
- **Model Name:** `sentence-transformers/all-MiniLM-L6-v2`
- **Hugging Face Hub Revision / Commit Hash:** `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`
- **Reference Branch:** `refs/main` $\to$ `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`
- **Local Snapshot Directory:** `C:\Users\tejpr\.cache\huggingface\hub\models--sentence-transformers--all-MiniLM-L6-v2\snapshots\1110a243fdf4706b3f48f1d95db1a4f5529b4d41`
- **Weight State:** 103 tensors loaded via `safetensors`
- **Embedding Dimension:** 384 float32 dimensions
- **Architecture:** 6-layer BERT (`BertModel`), 12 attention heads, hidden dimension 384
- **Tokenizer:** `BertTokenizer` with maximum sequence length 512

### 1.2 Model Artifact SHA-256 Ledger
All model weights, configuration files, and tokenizer definitions residing in the active snapshot directory match the following SHA-256 hashes:

| Relative File Path | File Size (Bytes) | SHA-256 Checksum | Description / Purpose |
| :--- | :---: | :--- | :--- |
| `model.safetensors` | 90,868,376 | `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db` | Core dense transformer weights (103 tensors) |
| `config.json` | 612 | `953f9c0d463486b10a6871cc2fd59f223b2c70184f49815e7efbcab5d8908b41` | Underlying BERT architecture configuration |
| `config_sentence_transformers.json` | 116 | `061ca9d39661d6c6d6de5ba27f79a1cd5770ea247f8d46412a68a498dc5ac9f3` | SentenceTransformers framework configuration |
| `modules.json` | 349 | `84e40c8e006c9b1d6c122e02cba9b02458120b5fb0c87b746c41e0207cf642cf` | Pipeline module ordering (Transformer $\to$ Pooling) |
| `1_Pooling/config.json` | 190 | `4be450dde3b0273bb9787637cfbd28fe04a7ba6ab9d36ac48e92b11e350ffc23` | Mean pooling configuration (with token attention masking) |
| `tokenizer.json` | 466,247 | `be50c3628f2bf5bb5e3a7f17b1f74611b2561a3a27eeab05e5aa30f411572037` | Complete fast tokenizer specification |
| `tokenizer_config.json` | 350 | `acb92769e8195aabd29b7b2137a9e6d6e25c476a4f15aa4355c233426c61576b` | Fast tokenizer hyperparameter settings |
| `vocab.txt` | 231,508 | `07eced375cec144d27c900241f3e339478dec958f92fddbc551f295c992038a3` | WordPiece vocabulary lookup table |
| `special_tokens_map.json` | 112 | `303df45a03609e4ead04bc3dc1536d0ab19b5358db685b6f3da123d05ec200e3` | Special token mappings (`[CLS]`, `[SEP]`, `[UNK]`, `[PAD]`, `[MASK]`) |
| `sentence_bert_config.json` | 53 | `fc1993fde0a95c24ec6c022539d41cf6e2f7c9721e5415d6fb6897472a9cd4b7` | Max sequence length definition (128 tokens) |

**Verification Status:** PASS. The local weights correspond strictly to revision `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`. No weights were downloaded, altered, or replaced.

---

## 2. Calibration Artifact Freeze Audit (CRITICAL BLOCKER)

### 2.1 Audit of Existing Calibration Implementation
In Phase 5.3 Stage 2, probability calibration was explored in `CivicSense/ai-services/evaluation/scripts/run_stage_2_calibration.py`.
Inspection of that script reveals the following operational implementation:
1. Multi-signal similarity scores were computed for the Development partition ($N=240$) and Calibration partition ($N=120$).
2. An isotonic regression model was instantiated and fitted in memory:
   ```python
   iso_model = IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0)
   iso_model.fit(dev_scores_arr, dev_labels_arr)
   iso_probs = iso_model.predict(calib_scores_arr)
   ```
3. Brier score and ECE were computed on `iso_probs` and saved into `calibration_metrics.json` and `calibration_metrics.csv`.
4. **Missing Serialization:** The fitted `iso_model` was **never serialized or saved to disk**. No file matching `*.joblib`, `*.pkl`, or serialized isotonic model exists anywhere in the repository.

### 2.2 Audit of Stage 4 Runner (`evaluate_public_benchmark.py`)
Inspection of the stabilized runner `evaluate_public_benchmark.py` reveals:
- It evaluates the production triage policy using multi-signal composite similarity scores against discrete thresholds (`duplicateMinScore = 0.75`, `duplicateMaxDistanceMeters = 75.0m`, `ambiguousMinScore = 0.50`, `novelMaxScore = 0.50`).
- It does **not** import `IsotonicRegression`, does not load a calibrator artifact, and does not compute Brier score or ECE.
- The metrics `brier_score` and `expected_calibration_error` are pre-registered in `metric_preregistration.json` under `probability_calibration_metrics`, but cannot be computed in Stage 4 without either:
  a. Loading a pre-fitted, frozen isotonic calibrator artifact, or
  b. Running a separate calibration script.

### 2.3 Protocol Enforcement and Blocker Classification
The Stage 3.2 brief states:
> *"If no persistent calibration artifact exists, report this as a blocker. Do not silently fit a new calibrator."*
> *"Authorize Stage 4 only if all critical artifacts are frozen and independently verifiable."*

In strict adherence to this mandate:
- **Blocker Status:** **ACTIVE CRITICAL BLOCKER**.
- We have **NOT** fitted or saved a new calibrator artifact, as silent generation is explicitly forbidden.
- Stage 4 cannot load a frozen calibration artifact because none exists on disk.
- Consequently, Stage 4 single-pass held-out test execution **CANNOT BE AUTHORIZED** until the user resolves this blocker.

### 2.4 Recommended Resolution Paths for the User
To resolve this blocker and authorize Stage 4, one of the two following formal actions must be approved:

- **Path A (Formal Export of Development-Fitted Isotonic Calibrator):**
  Authorize a dedicated, read-only script to fit `IsotonicRegression(out_of_bounds="clip", y_min=0.0, y_max=1.0)` strictly on the frozen Development partition ($N=240$) scores, serialize the fitted object to `ai-services/evaluation/configs/frozen_isotonic_calibrator.joblib`, compute its SHA-256 hash, and update `evaluate_public_benchmark.py` to load this frozen artifact for computing held-out Brier score and ECE without refitting.
- **Path B (Scope Separation between Production Triage and Offline Research Calibration):**
  Formally pre-register that the Stage 4 primary held-out test evaluates the autonomous triage pipeline (`ProductionTriageAdapter`) using frozen composite similarity scores and thresholds, while classifying isotonic probability calibration as an offline exploratory research metric evaluated separately via `run_stage_2_calibration.py`.

---

## 3. Randomness and Deterministic Execution Audit

### 3.1 Random Seeds and Framework State
Inspection of `evaluate_public_benchmark.py`, `ProductionTriageAdapter`, and `SimilarityEngine` confirmed:
- **Python Standard Library `random`:** Not imported or invoked in the evaluation loop. No random sampling, shuffling, or stochastic branching occurs.
- **NumPy `np.random`:** Not invoked during evaluation.
- **PyTorch `torch.manual_seed`:** Not required because all model operations run in inference mode (`model.eval()`) with no dropout or stochastic layers active.

### 3.2 Deterministic Execution Pipeline
The evaluation pipeline achieves mathematical determinism through the following design:
1. **Case Ordering:** Records are loaded in strict sequential order from Batch 01 to Batch 12, preserving the exact original index order in each JSON file.
2. **Deterministic Embeddings:** Sentence-Transformers runs dense matrix multiplications on CPU using fixed model weights (`model.safetensors`). For identical input strings, output embedding vectors are bitwise identical.
3. **Spherical Distance Arithmetic:** The Haversine distance formula uses deterministic trigonometric functions:
   $$d = 2 R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$
4. **Dynamic Weight Redistribution:** The weight shift logic (text $+0.06$, geo $+0.04$) is a deterministic affine transformation with zero branching ambiguity.
5. **Triage Decision Logic:** Crisp boundary comparisons against frozen floating-point thresholds ($\ge 0.75$, $\le 75.0\text{m}$, $< 0.50$).

### 3.3 Empirical Verification
In Stage 3, a dual-pass reproducibility test was executed on both the Development partition ($N=240$) and Calibration partition ($N=120$):
- Pass 1 vs. Pass 2 Prediction Decisions: **100.0% bitwise identity** (0 discrepancies)
- Pass 1 vs. Pass 2 Composite Scores: **100.0% bitwise identity** (0 discrepancies)
- Pass 1 vs. Pass 2 Candidate Rankings: **100.0% bitwise identity** (0 discrepancies)

### 3.4 Remaining Nondeterministic Operations
- **Execution Latency (`latency_ms`):** Measured via `time.perf_counter()`. Hardware interrupt scheduling, CPU clock frequency scaling, and memory caching cause sub-millisecond variations across runs. Latency is an operational profile metric and does not affect any classification decisions or scores.

---

## 4. Acceptance Policy Reconciliation

The pre-registered False-Link Rate acceptance policy is reaffirmed without modification:

### 4.1 Dual-Level Policy Definition
1. **Aspirational Operational Target:** $\mathbf{0.00\%}$ False-Link Rate. In municipal operations, zero distinct service requests should ever be mistakenly merged.
2. **Formal Registered Acceptance Threshold:** $\mathbf{\text{FLR}} \le \mathbf{0.50\%}$ ($\le 0.0050$).

### 4.2 Discrete Denominator Sensitivity ($N_{\text{non-dup}} = 207$)
In the held-out test partition ($N=240$), there are 33 `CLEAR_DUPLICATE` cases and 207 non-duplicate cases (`NOVEL_INCIDENT`: 108, `DIFFERENT_ISSUE_SAME_LOCATION`: 37, `AMBIGUOUS_SIMILARITY`: 37, `LOCATION_DEFECT`: 25).

Because false links are integer counts ($k \in \{0, 1, 2, \dots\}$), the empirical FLR is quantized:

$$\text{FLR}(k) = \frac{k}{207}$$

| False Links ($k$) | Empirical FLR | Percentage | Status vs. Target ($0.00\%$) | Status vs. Threshold ($\le 0.50\%$) | Outcome |
| :---: | :---: | :---: | :---: | :---: | :--- |
| **0** | $\frac{0}{207} = 0.00000$ | **$0.000\%$** | **MET** | **PASS** | Perfect deduplication safety. |
| **1** | $\frac{1}{207} \approx 0.00483$ | **$0.483\%$** | MISSED | **PASS** | Technically passes formal threshold; flag for review. |
| **2** | $\frac{2}{207} \approx 0.00966$ | **$0.966\%$** | MISSED | **FAIL** | Exceeds formal acceptance threshold. Immediate FAIL. |
| **$\ge 3$** | $\ge \frac{3}{207} \approx 0.01449$ | $\ge 1.449\%$ | MISSED | **FAIL** | Severe safety breach. Immediate FAIL. |

**Policy Conclusion:** The registered threshold ($\le 0.50\%$) strictly permits **at most one false link**. A single false link technically passes, whereas two or more false links fail the benchmark.

---

## 5. Held-Out Partition Protection and Isolation

1. **Zero Held-Out Exposure:** Verified that exactly **0 / 240 held-out cases** have been evaluated. No predictions, labels, or metrics exist in `reports/` for the held-out partition.
2. **Access Log Audit:** `held_out_access_audit.log` contains exactly 10 logged entries, all recording unauthorized load attempts rejected with `PermissionError` during security unit test validation.
3. **Authorization Gate Status:** `CIVICSENSE_STAGE_4_AUTHORIZED` was evaluated in the active Python environment and confirmed as `None` (gate remains locked).
4. **Frozen Configuration Hash:** Canonical JSON SHA-256 is `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557` (matches pre-registration).
5. **Dataset Batch Checksums:** All 12 JSON dataset batches in `ai-services/evaluation/dataset/` match their pre-registered cryptographic hashes identically.

---

## 6. Audit Verdict and Stage 4 Authorization Status

| Audit Dimension | Requirement | Observed State | Status |
| :--- | :--- | :--- | :---: |
| **1. Embedding Model** | Exact commit hash, safetensors SHA-256, tokenizer verified. | Commit `1110a243...`, Safetensors `53aa5117...`. Intact. | **PASS** |
| **2. Calibration Freeze** | Persistent serialized calibrator artifact exists on disk. | **No serialized artifact exists on disk.** Fitted only in memory. | **BLOCKER** |
| **3. Determinism** | Random seeds identified, pipeline verified 100% deterministic. | Pure CPU eval mode, 100% bitwise identical dual-pass output. | **PASS** |
| **4. Acceptance Policy** | Separate $0.00\%$ target vs $\le 0.50\%$ threshold; document $\frac{1}{207}$. | Reconciled: 0 or 1 false link passes, $\ge 2$ fails. | **PASS** |
| **5. Held-Out Protection** | 0/240 records exposed; gate inactive; hashes unchanged. | 0 records evaluated, gate inactive (`None`), hashes intact. | **PASS** |

### Final Audit Verdict: **CONDITIONAL PASS**

### Stage 4 Authorization Decision: **BLOCKED / UNAUTHORIZED**

> [!CAUTION]
> Stage 4 evaluation on the held-out test partition is **NOT authorized** at this time.
> While model weights, dataset partitions, and triage pipeline thresholds are 100% frozen and verified, the absence of a persistent, serialized calibration artifact on disk is an active blocker under protocol Section 2.
> Stage 4 authorization will be granted once the user directs whether to execute **Path A** (formal export of the Dev-fitted calibrator artifact) or **Path B** (scope separation of the primary triage runner).

