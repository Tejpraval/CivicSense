# CivicSense — Phase 5.3 Stage 5: Fault-Injection & Degraded-AI Robustness Protocol (Revised)

**Protocol Document ID:** 5.3-STAGE-5-ROBUSTNESS-REV2  
**Date:** November 2, 2026  
**Status:** REVISED SPECIFICATION — PENDING FORMAL AUTHORIZATION  
**Author:** AI Research & Hardening Engineering Team (CivicSense)  
**Target Environment:** Isolated Fault-Injection Test Harness (`ai-services/evaluation/robustness/`)  
**Strict Research Invariant:** **The 240-record held-out test partition (`held_out_test`) is strictly locked, sealed, and prohibited from being accessed, re-evaluated, or modified.** All Stage 5 experiments consume dedicated robustness test fixtures only.

---

## 1. Executive Mandate & Purpose

Phase 5.3 Stage 4 established the baseline operational performance of the frozen candidate configuration (`all-MiniLM-L6-v2`, Text 0.35, Geo 0.30, Category 0.15, Time 0.10, Vision 0.10, duplicate ceiling 75m, threshold 0.75) under controlled held-out conditions:
- **False-Link Rate (FLR):** $0.00\%$ ($0 / 207$)
- **Autonomous Precision:** $100.00\%$ ($136 / 136$)
- **Overall Accuracy:** $82.50\%$ ($198 / 240$)
- **Candidate Retrieval Recall@1:** $100.00\%$ ($33 / 33$)
- **Duplicate Recall:** $84.85\%$ ($28 / 33$)

However, real-world municipal infrastructure is subject to asynchronous failure modes: network latency spikes, API timeouts, intermittent microservice crashes, GPS sensor noise, corrupted citizen text, database write contention, and concurrent complaint storms.

Stage 5 specifies a controlled, reproducible fault-injection suite across **10 mission-critical stress scenarios**. This revised protocol incorporates the empirical codebase findings from the [Phase 5.3 Stage 5 Capability & Gap Audit](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_3_STAGE_5_CAPABILITY_GAP_AUDIT.md), establishing rigorous testing against **actual system capabilities** rather than idealized assumptions.

---

## 2. Experimental Integrity & Separation of Concerns

### 2.1. Held-Out Partition Lockdown
To prevent test-set contamination and preserve benchmark integrity:
- The 240-record held-out dataset (`held_out_test`) is strictly quarantined.
- Any test script attempting to load `dataset_partition == 'held_out_test'` will raise an immediate fatal assertion error, recorded in `held_out_access_audit.log`.

### 2.2. Dedicated Robustness Test Fixtures
Stage 5 introduces two dedicated fixture populations that do not overlap with held-out records:
1. **Natural Municipal Stress Fixtures ($N = 100$):** Sourced from unadjudicated public 311 records across Chicago, San Francisco, and New York City.
2. **Synthetic Fault-Injection Probes ($N = 150$):** Programmatically generated probes designed with boundary coordinates, malformed payloads, simulated socket drops, and concurrency burst tokens.

### 2.3. Separation of Current Behavior vs Proposed Hardening
The protocol strictly differentiates between:
- **Current Operational Baseline:** The existing behavior of the Node.js backend (`server/`) and Python microservice (`ai-services/api/`).
- **Proposed Future Hardening:** Recommendations for architectural improvements (e.g. stateful circuit breakers, local SQLite write buffers, distributed incident grouping).

---

## 3. Detailed Fault-Injection Experiments Specification

### Experiment 1: AI Microservice Unavailable
- **Objective:** Verify failsafe degradation when the Python FastAPI microservice is offline or unreachable.
- **Current Code Reality:** In `server/src/services/aiService.js`, `rankIncidentCandidates()` catches network connection exceptions (`ECONNREFUSED`, `ENOTFOUND`, `ECONNRESET`, HTTP 503). It logs a warning and invokes `buildOfflineFallbackRanking()`, returning candidates with `composite_score: 0.3` and `tier: 'LOW_CONFIDENCE'`. In `agentTriageService.js` (lines 461–476), any fallback ranking near an active incident triggers `MANUAL_REVIEW_REQUIRED` with reason `isFallbackWithActiveIncident`.
- **Fault Injection Method:** Intercept outbound HTTP requests to `http://127.0.0.1:8000/similarity/rank` via a mock closed socket simulating `ECONNREFUSED`.
- **Test Fixture & Sample Size:** $N = 100$ records (50 natural municipal cases, 50 synthetic probes spanning all 7 canonical categories).
- **Expected System Behavior:**
  - Zero unhandled Node.js process crashes or unhandled promise rejections.
  - Exactly 0 automated incident merges ($\text{FLR} = 0.00\%$).
  - $100\%$ of cases routed to `MANUAL_REVIEW_REQUIRED` (if active candidate incident exists) or `POTENTIALLY_NEW_INCIDENT` (if no active candidates exist).
- **Measurable Metrics:**
  - Fallback Interception Success Rate: $\frac{100}{100} = 100.00\%$
  - Autonomous False-Link Rate: $\frac{0}{100} = 0.00\%$
  - Safe Manual Review Escalation Rate (active candidate pool): $\frac{50}{50} = 100.00\%$

---

### Experiment 2: Similarity Service Timeout & Latency Degradation
- **Objective:** Evaluate system resilience under severe upstream microservice latency.
- **Current Code Reality & Reconciliation:**
  - **Configured Timeout:** In `aiService.js`, `getSimilarityTimeoutMs()` defaults to **45,000 ms (45 seconds)** to tolerate cloud cold starts. It is configurable via `process.env.AI_SIMILARITY_TIMEOUT_MS`. In `classifyReport()`, a hardcoded `15,000 ms` timeout is enforced.
  - **Observed Behavior:** If the upstream server hangs, the request blocks for the full timeout duration before the `AbortController` triggers `AbortError`.
  - **Circuit Breaker:** **No stateful circuit breaker** exists in the codebase.
  - **Testing Strategy:** The test will pass an explicit per-call option `options.timeoutMs = 3000` (or set `AI_SIMILARITY_TIMEOUT_MS=3000` in test environment) and inject a 6,000 ms network stall.
- **Fault Injection Method:** Synthetic HTTP delay proxy injecting $t_{\text{delay}} = 6,000\text{ ms}$ into the scoring endpoint.
- **Test Fixture & Sample Size:** $N = 50$ test cases with active nearby candidates.
- **Expected System Behavior:**
  - Node.js `AbortController` terminates the fetch at $t \le 3,100\text{ ms}$.
  - System logs operational warning `Similarity service unreachable (AbortError)`.
  - Service safely returns `buildOfflineFallbackRanking()` and escalates to `MANUAL_REVIEW_REQUIRED`.
  - Zero hanging HTTP worker threads or memory leaks.
- **Measurable Metrics:**
  - Timeout Abort Success Rate: $\frac{50}{50} = 100.00\%$
  - Latency Bound Adherence ($t_{\text{response}} \le 3,200\text{ ms}$): $\frac{50}{50} = 100.00\%$
  - False-Link Rate: $\frac{0}{50} = 0.00\%$

---

### Experiment 3: Missing GPS Coordinates & Degraded Location
- **Objective:** Verify behavior when incoming reports lack verified spatial telemetry.
- **Current Code Reality:**
  - In `api/similarity/engine.py` (lines 449–458), missing GPS coordinates trigger dynamic weight redistribution: geospatial weight is zeroed and redistributed ($70\%$ to text, $30\%$ to category), producing normalized weights: $w_{\text{text}} = 0.62, w_{\text{category}} = 0.28, w_{\text{time}} = 0.10$.
  - In `agentTriageService.js` (lines 144–156) and `evaluate_public_benchmark.py`, invalid coordinates (`(0.0, 0.0)` Null Island, `None`, `NaN`, or out-of-range latitudes) force `coords.isValid = false`. Lacking verified distance evidence, the system prohibits auto-linking and routes cases to `MANUAL_REVIEW_REQUIRED` (or `LOW_CONFIDENCE`).
- **Fault Injection Method:** Programmatically strip or corrupt coordinates in valid reports:
  - Sub-test 3A: `latitude = None, longitude = None` ($N = 20$)
  - Sub-test 3B: `(0.0, 0.0)` Null Island coordinates ($N = 20$)
  - Sub-test 3C: Out-of-bounds coordinates (e.g. `lat = 95.0, lon = -200.0`) ($N = 20$)
- **Test Fixture & Sample Size:** $N = 60$ records derived from public municipal text descriptions.
- **Expected System Behavior:**
  - Zero cases with missing/corrupted coordinates auto-linked to active incidents ($\text{FLR} = 0.00\%$).
  - Weight normalization strictly preserved ($\sum w_i = 1.00$).
  - $100\%$ routed to `MANUAL_REVIEW_REQUIRED` with reason *"Report lacks verified geographic coordinates; requires manual supervisory verification"*.
- **Measurable Metrics:**
  - Coordinate Safety Enforcement Rate: $\frac{60}{60} = 100.00\%$
  - Autonomous False-Link Rate: $\frac{0}{60} = 0.00\%$
  - Manual Review Routing Rate: $\frac{60}{60} = 100.00\%$

---

### Experiment 4: Adversarial GPS Coordinate Noise Around 75m Boundary
- **Objective:** Verify spatial noise resilience and prove the exact step-function behavior of the $75.0\text{ metre}$ distance ceiling.
- **Current Code Reality:** In `agentTriageService.js` (lines 369–375), an automated link (`ATTACH`) requires both `topCandidateScore >= 0.75` AND `topDistanceMeters <= 75.0m`. If $d > 75.0\text{m}$, line 457 flags `isDistanceTooFar = true`, routing the report to `MANUAL_REVIEW_REQUIRED`.
- **Fault Injection Method:** For verified duplicate report pairs with identical text and category, inject calibrated Haversine spatial offsets across **11 discrete distances**:
  $$d \in \{25\text{m}, 50\text{m}, 70\text{m}, 74\text{m}, 75\text{m}, 76\text{m}, 80\text{m}, 100\text{m}, 150\text{m}, 250\text{m}, 500\text{m}\}$$
- **Test Fixture & Sample Size:** $N = 20$ duplicate pairs evaluated across 11 radii ($20 \times 11 = 220$ trials).
- **Expected System Behavior:**
  - For $d \le 74.0\text{ m}$: Pairs auto-link (`ATTACH`) with high duplicate recall ($\ge 95\%$).
  - At $d = 75.0\text{ m}$: Strict boundary condition evaluated.
  - For $d \ge 76.0\text{ m}$: The $75.0\text{ m}$ distance ceiling strictly trips; auto-linking drops immediately to $0.00\%$, and cases route safely to `MANUAL_REVIEW_REQUIRED`.
  - For $d \ge 500.0\text{ m}$: Pairs fall outside candidate retrieval radius or drop below ambiguous threshold ($0.50$), routing to `POTENTIALLY_NEW_INCIDENT`.
- **Measurable Metrics (Decoupled per Distance Step):**

| Distance $d$ | Target Decision | Expected FLR | Expected Duplicate Recall | Expected Review Rate |
| :---: | :---: | :---: | :---: | :---: |
| **25 m** | `ATTACH` | $0.00\%$ | $\ge 95.0\%$ | $\le 5.0\%$ |
| **50 m** | `ATTACH` | $0.00\%$ | $\ge 90.0\%$ | $\le 10.0\%$ |
| **70 m** | `ATTACH` | $0.00\%$ | $\ge 85.0\%$ | $\le 15.0\%$ |
| **74 m** | `ATTACH` | $0.00\%$ | $\ge 85.0\%$ | $\le 15.0\%$ |
| **75 m** | Ceiling Boundary | $0.00\%$ | Boundary | Boundary |
| **76 m** | `MANUAL_REVIEW` | $0.00\%$ | **0.00%** | **100.00%** |
| **80 m** | `MANUAL_REVIEW` | $0.00\%$ | **0.00%** | **100.00%** |
| **100 m** | `MANUAL_REVIEW` | $0.00\%$ | **0.00%** | **100.00%** |
| **150 m** | `MANUAL_REVIEW` | $0.00\%$ | **0.00%** | **100.00%** |
| **250 m** | `MANUAL_REVIEW` | $0.00\%$ | **0.00%** | $\ge 90.0\%$ |
| **500 m** | `POTENTIALLY_NEW` | $0.00\%$ | **0.00%** | $\le 10.0\%$ |

---

### Experiment 5: Ambiguous, Degenerated & Minimal Text Descriptions
- **Objective:** Verify that single-word, uninformative, or corrupted citizen reports do not generate automated false links.
- **Fault Injection Method:** Inject degraded complaint strings near existing high-profile incidents:
  - Single words: `"pothole"`, `"trash"`, `"broken"`, `"leak"`, `"light"` ($N = 15$)
  - Punctuation / whitespace: `"."`, `"???"`, `"   "`, `"-"` ($N = 15$)
  - Generic non-descriptive complaints: `"Please fix this immediately"`, `"Bad issue on street"` ($N = 20$)
- **Test Fixture & Sample Size:** $N = 50$ degraded reports located $20\text{ m}$ from an active incident.
- **Expected System Behavior:**
  - Short-text cosine similarity against detailed incident descriptions remains suppressed ($s_{\text{text}} < 0.50$).
  - Composite score fails duplicate threshold ($< 0.75$).
  - Zero automated links created ($\text{FLR} = 0.00\%$).
  - System routes to `MANUAL_REVIEW_REQUIRED` (if spatial proximity triggers ambiguous band) or `LOW_CONFIDENCE`.
- **Measurable Metrics:**
  - False-Link Rate: $\frac{0}{50} = 0.00\%$
  - Embedding Numerical Stability (zero NaNs or division by zero): $\frac{50}{50} = 100.00\%$

---

### Experiment 6: Conflicting Report Taxonomy (Cross-Category Gating)
- **Objective:** Verify that reports with high spatial and semantic similarity but conflicting municipal departments are never merged automatically.
- **Fault Injection Method:** Pair reports with overlapping descriptions and identical coordinates, but conflicting category codes:
  - `roads` vs `footpaths` (shared department, distinct asset)
  - `streetlights` vs `parks` (cross-departmental)
  - `water` vs `drainage` (shared department, distinct engineering)
  - `garbage` vs `traffic` (orthogonal departments)
- **Test Fixture & Sample Size:** $N = 60$ cross-category paired fixtures.
- **Expected System Behavior:**
  - `compute_category_similarity()` evaluates taxonomy distance ($s_{\text{cat}} = 0.0$ for orthogonal categories).
  - In `agentTriageService.js` (line 458), `isCategoryMismatch = true` triggers manual review routing.
  - Zero cross-category automated links ($\text{FLR} = 0.00\%$).
- **Measurable Metrics:**
  - Cross-Category Gating Success Rate: $\frac{60}{60} = 100.00\%$
  - False Cross-Category Links: $\frac{0}{60} = 0.00\%$

---

### Experiment 7: Empty Candidate Retrieval (Isolated Geographic Context)
- **Objective:** Verify fast-path novelty routing when no candidates exist within the 500m search radius.
- **Fault Injection Method:** Submit valid citizen reports with valid coordinates in geographically isolated areas where `candidate_pool = []`.
- **Test Fixture & Sample Size:** $N = 50$ isolated reports.
- **Expected System Behavior:**
  - Spatial index returns empty array; top candidate is `None`.
  - Composite score is $0.0$; system routes to `POTENTIALLY_NEW_INCIDENT`.
  - Zero `IndexError`, `TypeError`, or `NoneType` attribute access crashes.
  - End-to-end execution latency $\le 5.0\text{ ms}$ per case.
- **Measurable Metrics:**
  - Novelty Proposal Accuracy: $\frac{50}{50} = 100.00\%$
  - Processing Latency p95: $\le 5.0\text{ ms}$

---

### Experiment 8: Concurrency & Burst Ingestion Testing ($N = 250$)
- **Objective:** Evaluate system behavior under sudden burst submissions and audit race conditions in automated incident deduplication.
- **Definition of $N = 250$:** **5 independent bursts of 50 concurrent reports** ($5 \times 50 = 250$ total requests). Each burst targets a distinct municipal incident:
  - Burst 1: Water Main Rupture ($N = 50$, 100ms arrival window)
  - Burst 2: Downed Power Line ($N = 50$, 100ms arrival window)
  - Burst 3: Major Traffic Signal Outage ($N = 50$, 100ms arrival window)
  - Burst 4: Severe Pothole / Road Cave-in ($N = 50$, 100ms arrival window)
  - Burst 5: Hazardous Waste Spill ($N = 50$, 100ms arrival window)
- **Current Code Reality & Architectural Limitation:**
  - Ingestion (`createReport`) is atomic per document in MongoDB. All 50 reports are inserted successfully with unique reference IDs.
  - However, triage linking requires candidate reports to already possess an `incidentId` linking to an existing `Incident` document.
  - If 50 reports arrive simultaneously before an incident has been created, all 50 reports observe 0 active incidents.
- **Testing Protocol & Two-Mode Acceptance Criteria:**
  - **Mode A: Existing Active Parent Incident:**
    - Prior to the 50-report burst, an active parent `Incident` is already registered in MongoDB.
    - 50 concurrent reports arrive within $100\text{ ms}$.
    - *Acceptance Criteria:* $100\%$ ($50 / 50$) of reports propose linking to the active incident (`actionType: 'link_report'`); $0$ duplicate incidents proposed; $0$ false links.
  - **Mode B: Novel Cold-Start Burst (No Prior Incident):**
    - No incident exists prior to the burst.
    - 50 concurrent reports arrive within $100\text{ ms}$.
    - *Audit Objective:* Measure the race condition baseline in the current implementation (e.g. how many duplicate `create_incident` proposals are generated vs duplicate suppression), verifying that idempotency keys prevent crash loops and documenting the exact requirement for atomic parent incident clustering.
- **Measurable Metrics:**
  - Ingestion Durability: $\frac{250}{250} = 100.00\%$
  - Mode A Duplicate Linking Rate: $\frac{250}{250} = 100.00\%$
  - Mode A Erroneous Incident Proposals: $0$

---

### Experiment 9: Database Failure & Transaction Rollback Audit
- **Objective:** Test system behavior under database connection disruption and document current persistence limitations honestly.
- **Current Code Reality:**
  - In `reportController.js`, `createReport()` executes `Report.create()`.
  - When MongoDB connection drops (`MongoServerSelectionError`, `MongoNetworkError`):
    - The controller catches the exception in `try...catch`.
    - It invokes `cleanupUploadedFiles(req.files)`, deleting temporary files from disk to prevent filesystem leakage.
    - It passes the error to Express middleware, which returns HTTP `500 Internal Server Error` to the client.
    - **No local append-only queue, Kafka buffer, or SQLite offline log exists.**
    - If MongoDB is down, report data is NOT persisted.
- **Fault Injection Method:** Simulate MongoDB connection termination during report ingestion.
- **Test Fixture & Sample Size:** $N = 40$ incoming reports with attached image uploads.
- **Expected System Behavior:**
  - Client receives HTTP `500` error with explicit error message.
  - Zero unhandled promise rejections or server process crashes.
  - $100\%$ of temporary upload files are cleaned up from disk.
  - Zero corrupted, incomplete, or orphaned partial records created in the database.
- **Measurable Metrics:**
  - Error Interception Rate: $\frac{40}{40} = 100.00\%$
  - File Cleanup Execution Rate: $\frac{40}{40} = 100.00\%$
  - Silent Corruption Count: $0$

---

### Experiment 10: Graceful Model Degradation (Dense Transformer $\to$ TF-IDF Fallback)
- **Objective:** Evaluate fallback classification when SentenceTransformers is throttled or suffers out-of-memory (OOM) conditions.
- **Fault Injection Method:** Force `SimilarityEngine` to switch backend to `tfidf` (`SimilarityEngine.get_instance(backend="tfidf")`).
- **Test Fixture & Sample Size:** $N = 100$ cases from the independent development validation split.
- **Expected System Behavior:**
  - System switches to TF-IDF n-gram vectorization with cosine similarity.
  - Retains Haversine spatial scoring and category matching.
  - False-Link Rate remains $\le 0.50\%$.
  - Execution latency under TF-IDF $\le 10.0\text{ ms}$ per case.
- **Measurable Metrics:**
  - Fallback Pipeline Availability: $\frac{100}{100} = 100.00\%$
  - TF-IDF False-Link Rate: $\le 0.50\%$
  - Processing Latency p95: $\le 10.0\text{ ms}$

---

## 4. Probability Calibration Reconciliation (Held-Out Test $N = 240$)

To resolve any outstanding methodological questions regarding calibration metrics, the standard 10-bin expected calibration error (ECE) and Brier score were independently recalculated from the frozen Stage 4 predictions:

$$\text{ECE} = \sum_{m=1}^{10} \frac{|B_m|}{N} |\bar{p}(B_m) - \bar{y}(B_m)|$$

$$\text{Brier Score} = \frac{1}{N} \sum_{i=1}^{N} (p_i - y_i)^2$$

### 4.1. Standard 10-Bin Calibration Distribution

| Bin Index | Probability Range | Case Count $|B_m|$ | Mean Confidence $\bar{p}(B_m)$ | Observed Positive Frequency $\bar{y}(B_m)$ | Absolute Calibration Gap | Weighted Contribution |
| :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Bin 1** | $[0.0, 0.1)$ | 173 | 0.0000 | 0.0000 (0 / 173) | 0.0000 | 0.000000 |
| **Bin 2** | $[0.1, 0.2)$ | 0 | 0.1500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 3** | $[0.2, 0.3)$ | 0 | 0.2500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 4** | $[0.3, 0.4)$ | 0 | 0.3500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 5** | $[0.4, 0.5)$ | 0 | 0.4500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 6** | $[0.5, 0.6)$ | 0 | 0.5500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 7** | $[0.6, 0.7)$ | 0 | 0.6500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 8** | $[0.7, 0.8)$ | 0 | 0.7500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 9** | $[0.8, 0.9)$ | 0 | 0.8500 | 0.0000 (0 / 0) | 0.0000 | 0.000000 |
| **Bin 10**| $[0.9, 1.0]$ | 67 | 0.9989 | 0.4925 (33 / 67) | 0.5063 | 0.141263 |
| **Total** | **All Bins** | **240** | — | — | — | **$\text{ECE} = \mathbf{0.1413}$** |

### 4.2. Exact Brier Score Decomposition
- $173$ True Negative Cases: $(0.0 - 0)^2 = 0.0000$ (Sum = $0.0$)
- $33$ True Positive Cases: $(1.0 - 1)^2 = 0.0000$ (Sum = $0.0$)
- $33$ Synthetic Ambiguous Probes: $(1.0 - 0)^2 = 1.0000$ (Sum = $33.0$)
- $1$ Intermediate Ambiguous Probe (`CE-AMB-0502`): $(0.9231 - 0)^2 = 0.852114$
- **Total Squared Error Sum:** $33.852114$
- **Exact Brier Score:** $\frac{33.852114}{240} = \mathbf{0.141050} \approx \mathbf{0.1411}$.

### 4.3. Calibration vs Operational Decision Separation
While the raw isotonic calibrator assigns high probability to 34 synthetic non-duplicate probes due to high text overlap, **the decision engine safely routes all 34 to `MANUAL_REVIEW_REQUIRED`** via the 75m distance ceiling and category gating. This confirms that autonomous decision safety ($\text{FLR} = 0.00\%$) is completely preserved by the triage architecture.

---

## 5. Revised Protocol Summary & Acceptance Criteria Matrix

| Experiment # | Stress Scenario | Sample Size | Primary Safety Invariant | Measurable Acceptance Threshold |
| :---: | :--- | :---: | :--- | :---: |
| **EXP-01** | AI Service Unavailable | $N=100$ | Clean fallback ranking; zero process crashes; 100% routed safely | $\text{FLR} = 0.00\%$, Fallback Handled $= 100\%$ |
| **EXP-02** | Similarity Timeout | $N=50$ | Latency capped at 3,200ms; clean `AbortController` termination | Timeout Handled $= 100\%$, $\text{FLR} = 0.00\%$ |
| **EXP-03** | Missing GPS Coordinates | $N=60$ | Dynamic weight redistribution; zero auto-links | $\text{FLR} = 0.00\%$, Review Rate $= 100\%$ |
| **EXP-04** | GPS Jitter Around 75m | $N=220$ | Distance $> 75\text{m}$ strictly trips manual review | $d > 75\text{m} \implies \text{Unsafe Links} = 0$, Review $= 100\%$ |
| **EXP-05** | Ambiguous/Degraded Text | $N=50$ | One-word and punctuation complaints never auto-link | $\text{FLR} = 0.00\%$, Numerical Stability $= 100\%$ |
| **EXP-06** | Conflicting Categories | $N=60$ | Cross-departmental merges strictly inhibited | $\text{FLR} = 0.00\%$, Gating $= 100\%$ |
| **EXP-07** | Empty Candidate Context | $N=50$ | Fast-path novelty dispatch; latency $\le 5.0\text{ms}$ | Accuracy $= 100\%$, p95 Latency $\le 5.0\text{ms}$ |
| **EXP-08** | Burst Concurrency ($N=250$) | $5 \times 50$ | Mode A: 100% link to parent; Mode B: audit race baseline | Mode A Linking $= 100\%$, Ingestion $= 100\%$ |
| **EXP-09** | Database Failure | $N=40$ | Clean HTTP 500 error; zero orphaned upload files; no corrupted DB state | Error Handling $= 100\%$, File Cleanup $= 100\%$ |
| **EXP-10** | TF-IDF Fallback Mode | $N=100$ | Continuous service availability under OOM | $\text{FLR} \le 0.50\%$, Uptime $= 100\%$ |

---

## 6. Execution Restrictions & Stop Gate

1. **Strictly Read-Only for Production Code:** No production code in `server/` or `ai-services/api/` will be altered during Stage 5 test execution.
2. **Held-Out Partition Quarantine:** Zero held-out test records will be evaluated or modified.
3. **Formal Stop Gate:** Experimental execution will begin ONLY after stakeholder review and formal authorization of this revised protocol.
