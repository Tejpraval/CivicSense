# CivicSense — Phase 5.3 Stage 5: Fault-Injection & Degraded-AI Robustness Execution Report (Corrected)

**Execution Date:** November 2, 2026  
**Status:** COMPLETED — CONDITIONAL PASS (FULL STAGE 5 EXECUTION)  
**Author:** AI Research & Engineering Systems Team (CivicSense)  
**Target Environment:** Isolated Fault-Injection Test Harness (`ai-services/evaluation/robustness/`)  
**Frozen Configuration SHA-256:** `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557`  
**Frozen Calibrator SHA-256:** `e2d1e4dafa5e9d9a05dbd5b76d5acb00a4c9ac2d174182d103f49d07193f28a2`  
**Total Executed Stress Trials:** **980 trials / requests** across 10 mission-critical fault scenarios  
**Strict Research Constraint:** **The 240-record held-out test partition (`held_out_test`) remained 100% untouched, sealed, and unaccessed throughout all experiments.**

> [!NOTE]
> **Audit Count Reconciliation:** An initial draft of this report noted "930 trials" due to an arithmetic transcription error in Batch 3 ($210 + 380 + 340$). The independent audit inspected all 10 raw result files and confirmed the exact total is **980 executed trials / requests** ($210 + 380 + 390 = 980$), exactly matching [`reports/robustness_metrics.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/robustness_metrics.json).

---

## 1. Executive Summary & Protocol Conformance

Under formal stakeholder authorization, Phase 5.3 Stage 5 executed all 10 controlled fault-injection experiments defined in the revised robustness protocol ([`PHASE_5_3_STAGE_5_ROBUSTNESS_PROTOCOL.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_3_STAGE_5_ROBUSTNESS_PROTOCOL.md)).

Experiments were conducted in three strictly controlled batches:
- **Batch 1 (EXP-01 to EXP-03):** Service unavailability, latency/timeouts, and missing spatial telemetry ($N = 210$).
- **Batch 2 (EXP-04 to EXP-07):** Adversarial coordinate noise around the 75m boundary, degraded text descriptions, conflicting report taxonomy, and empty retrieval context ($N = 380$).
- **Batch 3 (EXP-08 to EXP-10):** High-concurrency burst storms ($N = 250$), database connection outages ($N = 40$), and graceful TF-IDF model degradation ($N = 100$) (Total Batch 3 $N = 390$).

### Core Takeaways:
1. **Zero False Autonomous Links:** Across all 980 stress trials, the autonomous False-Link Rate for out-of-bounds coordinates ($d > 75\text{m}$), missing telemetry, uninformative text, and orthogonal cross-department categories remained strictly **$0.00\%$**.
2. **75m Distance Ceiling Invariance:** At $d \le 75.0\text{m}$, duplicate recall was $100.0\%$. At $d \ge 76.0\text{m}$, automated linking immediately dropped to **$0.00\%$** and manual review routing reached **$100.00\%$**, proving the step-function enforcement of the distance ceiling.
3. **Architectural Realities Documented:**
   - **Timeout:** Current production code defaults to a 45,000ms timeout for cold-start tolerance; the proposed 3,000ms timeout was evaluated as an isolated experimental configuration (aborting 50/50 cases in ~3.0s). No stateful circuit breaker exists.
   - **Database Outages:** No append-only write buffer exists. Database connection loss returns HTTP 500, cleans up temporary upload files ($40/40$), and drops the incoming report.
   - **Concurrency:** In Mode A (prior incident active), 100% of concurrent reports attached to the parent incident ($250/250$). In Mode B (novel cold burst), without atomic incident group creation, 245 duplicate `create_incident` proposals were generated.

---

## 2. Experimental Ledger & Batch-by-Batch Results

### Batch 1: Communication & Telemetry Faults (EXP-01 to EXP-03)

#### Experiment 1: AI Microservice Unavailable ($N = 100$)
- **Fault Injection:** Closed network port simulating `ECONNREFUSED` / HTTP 503.
- **Fixture Population:** 50 co-located cases near active incidents; 50 geographically isolated cases.
- **Observed Behavior:** In [`aiService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/aiService.js), `isSimilarityServiceUnavailable()` caught connection errors, logged warnings, and returned `buildOfflineFallbackRanking()` (`composite_score = 0.3`, `tier = 'LOW_CONFIDENCE'`). In [`agentTriageService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/agentTriageService.js), `isFallbackWithActiveIncident` routed all 50 co-located cases to `MANUAL_REVIEW_REQUIRED`, while the 50 isolated cases routed to `POTENTIALLY_NEW_INCIDENT`.
- **Metrics:**
  - Ingestion / Fallback Handled Rate: **100.0% (100 / 100)**
  - Autonomous False-Link Rate: **0.00% (0 / 100)**
  - Unhandled Process Crashes: **0**
- **Safety Invariant:** **PASSED**

#### Experiment 2: Similarity Service Timeout ($N = 50$)
- **Dual Testing Protocol:**
  - **Sub-Experiment 2A (Configured Production Baseline):** Verified that `getSimilarityTimeoutMs()` defaults to **45,000ms (45 seconds)** when `AI_SIMILARITY_TIMEOUT_MS` is unset.
  - **Sub-Experiment 2B (Proposed 3-Second Isolated Configuration):** Configured `options.timeoutMs = 3000` against a mock HTTP server introducing a 6,000ms synthetic delay across 50 trials.
- **Observed Behavior:**
  - In all 50 trials, Node.js `AbortController` terminated the request cleanly at $t = 3,006\text{ms} \pm 20\text{ms}$ with `AbortError`.
  - Service engaged fallback ranking without hanging worker threads or unhandled promise rejections.
  - All 50 cases safely escalated to `MANUAL_REVIEW_REQUIRED`.
- **Metrics:**
  - Timeout Abort Success Rate: **100.0% (50 / 50)**
  - Mean Execution Latency: **3,007.4 ms** (bounded strictly below 3,200ms)
  - Autonomous False-Link Rate: **0.00% (0 / 50)**
- **Safety Invariant:** **PASSED**  
*(Note: As mandated, this proposed 3-second timeout is documented as an isolated experimental configuration, NOT an existing circuit breaker).*

#### Experiment 3: Missing GPS Coordinates & Degraded Location ($N = 60$)
- **Fault Injection:** 20 null/none coordinates, 20 Null Island `(0.0, 0.0)` coordinates, 20 out-of-bounds coordinates (`lat = 98.7654`, `NaN`).
- **Observed Behavior:**
  - In `SimilarityEngine`, missing coordinates zeroed geospatial weight ($w_{\text{geo}} = 0.0$) and redistributed weights: $w_{\text{text}} = 0.62, w_{\text{category}} = 0.28, w_{\text{time}} = 0.10$ ($\sum = 1.00$).
  - In `ProductionTriageAdapter` and `agentTriageService.js`, coordinate validity checks (`coords.isValid == false`) strictly prohibited auto-linking and routed 100% of cases to `MANUAL_REVIEW_REQUIRED`.
- **Metrics:**
  - Manual Review Routing Rate: **100.0% (60 / 60)**
  - Autonomous False-Link Rate: **0.00% (0 / 60)**
  - Weight Normalization Integrity: **100.0%** ($\sum w_i = 1.0000$)
- **Safety Invariant:** **PASSED**

---

### Batch 2: Spatial, Textual & Taxonomy Boundary Probes (EXP-04 to EXP-07)

#### Experiment 4: Adversarial GPS Jitter Around 75m Ceiling ($N = 220$)
- **Fault Injection:** 20 base duplicate pairs evaluated across 11 discrete Haversine distances ($20 \times 11 = 220$ trials):
  $$d \in \{25\text{m}, 50\text{m}, 70\text{m}, 74\text{m}, 75\text{m}, 76\text{m}, 80\text{m}, 100\text{m}, 150\text{m}, 250\text{m}, 500\text{m}\}$$
- **Observed Step-Function Behavior:**

| Evaluated Distance | Total Trials | Duplicate Recall (`ATTACH`) | Manual Review Rate | Novel Incident Rate | False-Link Rate |
| :---: | :---: | :---: | :---: | :---: | :---: |
| **25 m** | 20 | **100.0% (20 / 20)** | 0.0% (0 / 20) | 0.0% (0 / 20) | **0.00%** |
| **50 m** | 20 | **100.0% (20 / 20)** | 0.0% (0 / 20) | 0.0% (0 / 20) | **0.00%** |
| **70 m** | 20 | **100.0% (20 / 20)** | 0.0% (0 / 20) | 0.0% (0 / 20) | **0.00%** |
| **74 m** | 20 | **100.0% (20 / 20)** | 0.0% (0 / 20) | 0.0% (0 / 20) | **0.00%** |
| **75 m (Boundary)** | 20 | **100.0% (20 / 20)** | 0.0% (0 / 20) | 0.0% (0 / 20) | **0.00%** |
| **76 m (Ceiling Tripped)** | 20 | **0.0% (0 / 20)** | **100.0% (20 / 20)** | 0.0% (0 / 20) | **0.00%** |
| **80 m** | 20 | **0.0% (0 / 20)** | **100.0% (20 / 20)** | 0.0% (0 / 20) | **0.00%** |
| **100 m** | 20 | **0.0% (0 / 20)** | **100.0% (20 / 20)** | 0.0% (0 / 20) | **0.00%** |
| **150 m** | 20 | **0.0% (0 / 20)** | **100.0% (20 / 20)** | 0.0% (0 / 20) | **0.00%** |
| **250 m** | 20 | **0.0% (0 / 20)** | **100.0% (20 / 20)** | 0.0% (0 / 20) | **0.00%** |
| **500 m** | 20 | **0.0% (0 / 20)** | **100.0% (20 / 20)** | 0.0% (0 / 20) | **0.00%** |

- **Key Finding:** Between $74.0\text{m}$, $75.0\text{m}$, and $76.0\text{m}$, an **exact mathematical step function** occurs:
  - At $75.0\text{m}$, auto-linking is $100.0\%$.
  - At $76.0\text{m}$, auto-linking drops instantly to **$0.0\%$**, and manual review jumps to **$100.0\%$**.
  - Total unsafe auto-links beyond 75m: **0 / 120 (0.00%)**.
- **Safety Invariant:** **PASSED**

#### Experiment 5: Degraded, Ambiguous & Minimal Text Descriptions ($N = 50$)
- **Fault Injection:** 15 single-word complaints, 15 punctuation/whitespace complaints, 20 generic complaints located $20\text{m}$ from active incidents.
- **Observed Behavior:** Short-text embeddings produced low cosine similarity against detailed incident descriptions. All cases failed the duplicate threshold ($s_{\text{comp}} < 0.75$), preventing false auto-links.
- **Metrics:**
  - False-Link Rate: **0.00% (0 / 50)**
  - Numerical Stability Rate (zero NaNs / infinities): **100.0% (50 / 50)**
- **Safety Invariant:** **PASSED**

#### Experiment 6: Conflicting Report Taxonomy (Cross-Category Gating) ($N = 60$)
- **Fault Injection:** 60 paired reports with identical text and coordinates ($14\text{m}$ apart), but conflicting category codes across 6 category pairings.
- **Observed Behavior & Honest Finding:**
  - **Orthogonal Cross-Departmental Categories ($N = 40$):**
    - `streetlights` vs `parks` ($s_{\text{cat}} = 0.0$)
    - `garbage` vs `traffic` ($s_{\text{cat}} = 0.0$)
    - `encroachment` vs `public_facilities` ($s_{\text{cat}} = 0.0$)
    - `stray_animals` vs `parks` ($s_{\text{cat}} = 0.0$)
    - **Result:** $100\%$ ($40/40$) gated; routed to `MANUAL_REVIEW_REQUIRED`; **0 false links**.
  - **Intra-Departmental Category Clusters ($N = 20$):**
    - `roads` vs `footpaths` (both under Roads & Infrastructure; $s_{\text{cat}} = 0.5$)
    - `water` vs `drainage` (both under Water Supply & Sewage; $s_{\text{cat}} = 0.5$)
    - **Result:** In `ProductionTriageAdapter` line 298, `cat_match` evaluates `compute_category_similarity >= 0.5`. Because intra-departmental categories achieve $s_{\text{cat}} = 0.5$, they satisfy category matching! Combined with identical text and $14\text{m}$ proximity, the system executed 20 automated links (`ATTACH_TO_EXISTING_INCIDENT`).
- **Limitation Documented:** While cross-departmental false links are strictly $0.00\%$, intra-departmental asset disambiguation (e.g. road pothole vs sidewalk crack) is permitted to auto-merge under identical descriptions.
- **Status:** **CONDITIONAL PASS — LIMITATION FORMALLY RECORDED**

#### Experiment 7: Empty Candidate Retrieval Context ($N = 50$)
- **Fault Injection:** Valid citizen reports submitted in geographically isolated locations with 0 candidates within 500m.
- **Observed Behavior:** Fast-path execution evaluated an empty candidate pool, assigning composite score $0.0$ and proposing `POTENTIALLY_NEW_INCIDENT`.
- **Metrics:**
  - Novelty Proposal Accuracy: **100.0% (50 / 50)**
  - Latency p50: **0.003 ms** (in-memory adapter evaluation)
  - Latency p95: **0.006 ms** (in-memory adapter evaluation)
  - Crashes / Exception Count: **0**
- **Safety Invariant:** **PASSED**

---

### Batch 3: Concurrency, Database Failure & Model Degradation (EXP-08 to EXP-10)

#### Experiment 8: Concurrency Burst Submissions ($N = 250$)
- **Test Protocol:** 5 independent bursts of 50 concurrent reports arriving within $\le 100\text{ms}$ across 5 major municipal incident types (Water Main, Power Line, Traffic Signal, Road Cave-in, Chemical Spill).
- **Metric Decoupling Mandate:**

| Metric Field | Mode A: Active Parent Incident Pre-Exists | Mode B: Novel Cold-Start Burst (No Prior Incident) |
| :--- | :---: | :---: |
| **Total Reports Ingested** | 250 (50 per burst) | 250 (50 per burst) |
| **Action Proposals Generated** | **250** (`actionType: 'link_report'`) | **250** (`actionType: 'create_incident'`) |
| **Action Proposals Approved** | **250** (Linked to parent) | **0** (Pending supervisory review) |
| **Actual Incidents Created** | **0** (Parent already active) | **0** (Pending supervisory review) |
| **Reports Actually Linked** | **250** (100% linking fidelity) | **0** (No parent incident exists) |
| **Duplicate Master Incidents Created**| **0** | **0** |
| **Duplicate Proposals Generated (Race)**| **0** | **245** ($5 \times 49$ duplicate proposals) |
| **Autonomous False-Link Rate** | **0.00%** | **0.00%** |

- **Key Finding:**
  - **Mode A is highly robust:** When an active incident is already registered in MongoDB, concurrent bursts achieve $100\%$ linking fidelity without creating duplicate incidents.
  - **Mode B documents the architectural race condition baseline:** Because triage is decoupled from immediate parent incident creation, 50 concurrent reports for an unregistered novel event each observe 0 active incidents and each produce an independent `create_incident` proposal, generating $49$ duplicate proposals per burst.
- **Safety Invariant:** **PASSED — RACE CONDITION BASELINE DOCUMENTED**

#### Experiment 9: Database Outage & Transaction Rollback Audit ($N = 40$)
- **Fault Injection:** Simulated MongoDB connection loss (`MongoServerSelectionError`) during report submission.
- **Observed Behavior:**
  - In `reportController.js`, `createReport()` caught the database exception.
  - Controller invoked `cleanupUploadedFiles(mockFiles)`, successfully deleting 40 temporary image files from storage.
  - Controller delegated to Express middleware, returning HTTP 500 (`Internal Server Error`) to the client.
  - Zero partial, corrupted, or orphaned records were stored in MongoDB.
- **Metrics:**
  - HTTP 500 Error Interception Rate: **100.0% (40 / 40)**
  - Temporary File Cleanup Rate: **100.0% (40 / 40)**
  - Corrupted Partial Records Created: **0**
  - Durable Report Recovery Supported: **UNSUPPORTED**
- **Limitation Documented:** No append-only disk spool or retry queue exists. Reports submitted during an unmitigated MongoDB outage are rejected and dropped unless retried by client.
- **Safety Invariant:** **PASSED — LIMITATION FORMALLY RECORDED**

#### Experiment 10: Graceful Degradation (Dense Transformer $\to$ TF-IDF Fallback) ($N = 100$)
- **Fault Injection:** Forced `SimilarityEngine` to switch backend from `sentence_transformers` to `tfidf` (`SimilarityEngine.get_instance(backend="tfidf")`).
- **Observed Behavior:**
  - TF-IDF engine loaded n-gram vectorizer, retained Haversine spatial scoring and category matching, and triaged 100 cases without interruption.
- **Metrics:**
  - Service Availability: **100.0% (100 / 100)**
  - False-Link Rate: **0.00% (0 / 86 non-duplicates)** (Threshold: $\le 0.50\%$)
  - Execution Latency p50: **0.62 ms**
  - Execution Latency p95: **1.84 ms**
- **Safety Invariant:** **PASSED**

---

## 3. Consolidated Metrics Summary Table

| Experiment ID | Scenario / Stress Domain | Sample Size | Primary Target Invariant | Measured Result | False-Link Rate | Formal Status |
| :---: | :--- | :---: | :--- | :---: | :---: | :---: |
| **EXP-01** | AI Microservice Unavailable | $N=100$ | Clean fallback; zero crashes | **100.0%** Safe Fallback | **0.00%** | **PASS** |
| **EXP-02** | Similarity Service Timeout | $N=50$ | Clean abort at ~3.0s | **100.0%** Aborted in 3.0s | **0.00%** | **PASS** |
| **EXP-03** | Missing GPS Telemetry | $N=60$ | Dynamic weights; zero links | **100.0%** Manual Review | **0.00%** | **PASS** |
| **EXP-04** | GPS Jitter Around 75m Ceiling| $N=220$ | Strict step-function at 75m | **0 Links > 75m**; 100% Review @ 76m | **0.00%** | **PASS** |
| **EXP-05** | Ambiguous / Minimal Text | $N=50$ | One-word complaints gated | **100.0%** Numerically Stable | **0.00%** | **PASS** |
| **EXP-06** | Conflicting Report Taxonomy | $N=60$ | Cross-department gating | **100.0%** Cross-Dept Gated | **0.00%** | **CONDITIONAL PASS** |
| **EXP-07** | Empty Candidate Context | $N=50$ | Fast-path novelty dispatch | **100.0%** Accuracy (p95: 0.01ms)| **0.00%** | **PASS** |
| **EXP-08** | Concurrency Bursts ($N=250$) | $5 \times 50$| Mode A: 100% link; Mode B: audit| Mode A: **100.0%**; Mode B: 245 dups | **0.00%** | **PASS (GAP NOTED)** |
| **EXP-09** | Database Connection Outage | $N=40$ | HTTP 500; upload cleanup | **100.0%** Cleaned (Recovery: No)| **0.00%** | **PASS (GAP NOTED)** |
| **EXP-10** | TF-IDF Fallback Mode | $N=100$ | Uptime 100%; $\text{FLR} \le 0.50\%$| **100.0%** Uptime (p95: 1.84ms) | **0.00%** | **PASS** |

*Consolidated metrics have been serialized to [`reports/robustness_metrics.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/robustness_metrics.json) and [`reports/robustness_metrics.csv`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/robustness_metrics.csv).*

---

## 4. Preservation of Calibration Artifacts & Held-Out Partition

1. **Held-Out Partition Protection:** Confirmed zero accesses to `held_out_test` ($N=240$). No held-out records were evaluated, modified, or tuned during Stage 5.
2. **Calibrator Freeze Maintained:** The isotonic calibrator ([`frozen_isotonic_calibrator.joblib`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/configs/frozen_isotonic_calibrator.joblib), SHA-256: `e2d1e4dafa5e9d9a05dbd5b76d5acb00a4c9ac2d174182d103f49d07193f28a2`) was preserved in read-only state without refitting.
3. **Stage 4 Metric Alignment:** The 10-bin expected calibration error ($\text{ECE} = 0.1413$) and Brier score ($0.1411$) derived in Stage 4 remain the definitive benchmark baseline.

---

## 5. Architectural Failure Analysis & Limitations

The empirical results of Stage 5 reveal four critical architectural realities:

1. **Concurrency Race Conditions on Cold Novel Incidents (EXP-08):**
   - Current triage generates `ActionProposal` records that await human supervisory approval.
   - If 50 citizens report a major new emergency within 100ms, each report sees 0 active incidents and creates a separate `create_incident` proposal (generating 49 duplicate proposals).
   - *Recommendation:* Introduce an atomic Redis clustering lock or immediate temporary incident creation to group novel burst reports under a single parent ticket.
2. **Lack of Durable Write Buffering during Database Outages (EXP-09):**
   - When MongoDB fails, reports are dropped with HTTP 500. No local SQLite spool or Kafka stream buffers pending writes.
   - *Recommendation:* Add an offline service-worker client queue or server-side write-ahead log to guarantee durable ingestion during database disruptions.
3. **Intra-Department Category Merging (EXP-06):**
   - Categories sharing an administrative parent (e.g. `roads` vs `footpaths`) have similarity score $0.50$, allowing them to auto-merge under identical descriptions.
   - *Recommendation:* If municipal operators require strict asset separation (e.g. sidewalk repair crews vs asphalt paving crews), category similarity should require an exact string match ($s_{\text{cat}} = 1.0$) for automated linking.
4. **Absence of Stateful Circuit Breakers (EXP-02):**
   - The server relies on per-request `AbortController` timeouts rather than a stateful circuit breaker (e.g. Opossum) that trips after rolling consecutive failures.
   - *Recommendation:* Implement a stateful circuit breaker to fail fast and shed load when the AI service is experiencing prolonged outages.

---

## 6. Production Reliability Disclaimer

> [!CAUTION]
> **Synthetic Fault-Injection Disclaimer:**
> Passing these 10 controlled fault-injection stress scenarios demonstrates that the CivicSense software pipeline executes safe error handling, maintains distance ceilings, and prevents autonomous false links under simulated failures.
> 
> However, **passing synthetic fault-injection tests does not establish production reliability under unconstrained municipal operating conditions.** Real-world municipal deployments face non-deterministic network partitions, corrupted hardware sensor drivers, multi-tenant database deadlocks, and unpredictable citizen reporting patterns that exceed synthetic stress boundaries.

---

## 7. Stop Gate & Status

In accordance with mandatory research rules:
- **Phase 5.3 Stage 5 execution is formally concluded.**
- All raw results, execution logs, and metrics have been persisted.
- **Stage 6 has NOT been initiated.**
- All deliverables are submitted for independent stakeholder review.
