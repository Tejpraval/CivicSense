# CivicSense — Phase 5.3 Stage 5: Implementation Capability & Gap Audit

**Audit Date:** November 2, 2026  
**Auditor:** AI Research & Engineering Systems Team (CivicSense)  
**Status:** COMPLETE (PRE-EXPERIMENT IMPLEMENTATION AUDIT)  
**Audited Files:**
- `server/src/services/aiService.js` (lines 44–60, 558–649, 701–744)
- `server/src/controllers/reportController.js` (lines 23–97)
- `server/src/services/agentTriageService.js` (lines 17–27, 47–123, 202–545, 656–784)
- `server/src/models/Report.js` & `server/src/models/Incident.js`
- `ai-services/evaluation/reports/held_out_test_predictions.json` & `held_out_test_metrics.json`

---

## 1. Executive Summary

Prior to authorizing Phase 5.3 Stage 5 (Fault-Injection & Degraded-AI Robustness Testing), a rigorous, read-only audit of the production Node.js backend and Python similarity microservice was conducted to reconcile the theoretical expectations of the robustness protocol with the actual operational reality of the codebase.

This audit establishes three foundational principles for Stage 5:
1. **Honest Architectural Baseline:** We must test the system that actually exists, not an idealized architecture. Where capabilities (e.g. circuit breakers or append-only queues) are absent, we document them as known architectural limitations rather than assuming zero failure.
2. **Strict Metric Separation:** Latency, concurrency, spatial boundaries, and probability calibration must be evaluated using decoupled, measurable metrics with explicit denominators.
3. **Partition Isolation:** The 240-record held-out evaluation partition (`held_out_test`) remains strictly locked, untouched, and unpolluted.

---

## 2. Issue-by-Issue Audit Findings

### 2.1. Issue 1: Similarity Service Timeout & Circuit Breaker Verification

#### Code Inspection
In [server/src/services/aiService.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/aiService.js#L50-L59):
```javascript
const getSimilarityTimeoutMs = () => {
  const envVal = process.env.AI_SIMILARITY_TIMEOUT_MS;
  if (envVal !== undefined && envVal !== null && String(envVal).trim() !== '') {
    const parsed = parseInt(String(envVal).trim(), 10);
    if (Number.isInteger(parsed) && parsed > 0) {
      return parsed;
    }
  }
  return 45000; // 45 seconds default for Render free tier cold starts
};
```
In `rankIncidentCandidates` (lines 702–706):
```javascript
const controller = new AbortController();
const timeoutMs = typeof options.timeoutMs === 'number' && options.timeoutMs > 0
  ? options.timeoutMs
  : getSimilarityTimeoutMs();
const timeoutId = setTimeout(() => controller.abort(), timeoutMs);
```
In `isSimilarityServiceUnavailable` (lines 608–649):
```javascript
// Detects 5xx, AbortError, ECONNREFUSED, ENOTFOUND, ECONNRESET, ETIMEDOUT, EHOSTUNREACH
if (err.name === 'AbortError') return true;
```

#### Reconciled Facts:
1. **Configured Timeout:** The default similarity timeout is **45,000 ms (45 seconds)**, explicitly set to accommodate cloud host (Render Free Tier) cold starts. It is configurable via `process.env.AI_SIMILARITY_TIMEOUT_MS` or per-call `options.timeoutMs`. In `classifyReport`, a hardcoded `15,000 ms` timeout is used.
2. **Observed Timeout:** When the microservice port is closed or down, Node.js throws `ECONNREFUSED` immediately ($< 10\text{ ms}$). When the service hangs without responding, Node.js blocks for up to **45,000 ms** before the `AbortController` triggers.
3. **Circuit Breaker Existence:** **NO stateful circuit breaker** (such as Opossum, Cockatiel, or Brakes) is implemented in the server. There is no state machine tracking rolling failure rates, no trip threshold, and no half-open recovery state. Calls are made on every request; failures are caught locally in a `try...catch` block.
4. **Degraded Fallback:** When a call fails or aborts, `buildOfflineFallbackRanking` creates a degraded ranking payload with `composite_score: 0.3` and `tier: 'LOW_CONFIDENCE'`. In `agentTriageService.js` (lines 461–476), any fallback response co-located with an active incident triggers `MANUAL_REVIEW_REQUIRED`, preventing false links.
5. **Target Hardening:** A **3,000 ms (3s)** timeout and formal circuit-breaker state machine is a proposed production hardening enhancement, not current operational behavior.

---

### 2.2. Issue 2: Report Persistence & Database Failure Handling

#### Code Inspection
In [server/src/controllers/reportController.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/controllers/reportController.js#L65-L96):
```javascript
    const report = await Report.create({
      _id: reportId,
      userId: req.user._id,
      referenceId,
      title,
      description,
      category,
      location: { ... },
      images,
      aiMetadata: aiMetadata || { status: 'not_analyzed' }
    });

    res.status(201).json({
      success: true,
      message: 'Report submitted successfully',
      data: { report }
    });
  } catch (error) {
    if (req.files && req.files.length > 0) {
      await cleanupUploadedFiles(req.files);
    }
    next(error);
  }
```

#### Reconciled Facts:
1. **Absence of Append-Only Fallback:** **No local disk append-only queue, SQLite buffer, Kafka topic, or Redis buffer exists** for dropped database writes.
2. **Actual Failure Behavior:** If MongoDB is unreachable or throws a connection error (`MongoServerSelectionError`, `MongoNetworkError`):
   - `Report.create()` rejects with an unhandled database exception.
   - The controller catches the error, deletes any temporary uploaded files via `cleanupUploadedFiles()`, and delegates to Express error-handling middleware (`next(error)`).
   - The client receives an HTTP `500 Internal Server Error` (or `503` if trapped by gateway middleware).
   - No partial, corrupted, or orphaned record is stored in MongoDB.
3. **Data Loss Assessment:** Because no secondary offline queue exists, **citizen reports submitted during a complete database outage will fail to ingest and will be dropped** unless the client device or upstream gateway implements retry semantics.
4. **Honest Testing Requirement:** Stage 5 must test the actual behavior: clean HTTP 500 error response, filesystem cleanup of orphaned upload artifacts, absence of silent data corruption, and appropriate error logging. The protocol must NOT claim "zero data loss" during complete database failure.

---

### 2.3. Issue 3: Concurrency, Burst Submissions & Incident Deduping

#### Code Inspection
In [server/src/services/agentTriageService.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/agentTriageService.js#L47-L123):
- `AgentLock` manages a distributed lease lock for `runTriageCycle()` (`lockKey = 'agent_triage_cycle'`), preventing multiple worker instances from scanning the database simultaneously.
- Inside `triageUntriagedReports()`, eligible reports are scanned sequentially in batches:
  ```javascript
  const eligibleReports = await Report.find({
    status: 'submitted',
    incidentId: null,
    'aiMetadata.triage.status': { $ne: 'manual_review_required' }
  }).sort({ createdAt: 1 }).limit(batchSize).lean();
  ```
- In `triageSingleReport()` (lines 324–346):
  ```javascript
  // Filter candidates that are already linked to an existing active incident
  const candidatesWithIncidents = [];
  for (const rc of rankedCandidates) {
    let candidateReport = rc.report;
    ...
    if (candidateReport && candidateReport.incidentId) {
      const incident = await Incident.findById(candidateReport.incidentId).lean();
      if (incident && !['resolved', 'rejected'].includes(incident.status)) {
        candidatesWithIncidents.push({ ...rc, report: candidateReport, incident });
      }
    }
  }
  ```
- In lines 378 and 549, idempotency keys are scoped per report:
  - `proposal:link_report:report:${report._id}:incident:${targetIncident._id}`
  - `proposal:create_incident:report:${report._id}`

#### Reconciled Facts:
1. **Definition of $N=250$:** The concurrency test comprises **5 independent bursts of 50 concurrent reports** ($5 \times 50 = 250$ requests total). Each burst represents a distinct municipal incident cluster (e.g., Burst 1: Water Main Break at 5th/Main; Burst 2: Fallen Tree on Elm; Burst 3: Traffic Signal Blackout at Broad/Market; Burst 4: Pothole on Oak; Burst 5: Illegal Dumping in Alley). Within each burst, 50 citizen reports arrive within $\Delta t \le 100\text{ ms}$.
2. **Ingestion Atomicity vs Triage Race Condition:**
   - Ingestion (`createReport`) is atomic per report. All 50 reports are inserted into MongoDB with unique IDs and `incidentId: null`.
   - However, triage is decoupled from ingestion. When `triageSingleReport` evaluates candidate reports, **it only considers candidates that already have an `incidentId` linking them to an active `Incident` document**.
   - If 50 reports arrive concurrently and an existing incident does NOT already exist:
     - The first report evaluated sees 0 active incidents and creates an `ActionProposal` with `actionType: 'create_incident'`.
     - Because this proposal is *pending approval* and has not yet created an executed `Incident` in MongoDB, the 2nd through 50th reports will also find **0 candidates with an active `incidentId`**.
     - Consequently, under the current sequential proposal architecture without immediate parent execution, **all 50 reports in the burst will propose creating separate new incidents**, resulting in 50 duplicate proposals rather than 1 proposal and 49 links.
3. **Acceptance Criteria Definition:**
   - The test must evaluate two distinct operational modes:
     - **Mode A (Existing Incident Active):** An active parent incident already exists in MongoDB prior to the 50-report burst. Acceptance criteria: $100\%$ ($50/50$) of reports must propose linking to the existing parent incident; $0\%$ create new incident proposals; $0\%$ false links.
     - **Mode B (Novel Incident Cold Burst):** No prior incident exists. Acceptance criteria: Document current behavior (number of proposals generated, idempotency key collision behavior, race condition detection) to establish the baseline for future atomic incident group clustering.

---

### 2.4. Issue 4: GPS Robustness & Fine-Grained Boundary Sweep

#### Parameter Inspection
- Maximum duplicate-link distance ceiling: **$75.0\text{ metres}$**.
- Geospatial decay function: $s_{\text{geo}} = \exp\left(-\frac{d}{500.0\text{ m}}\right)$.
- Candidate retrieval radius: $500.0\text{ metres}$.

#### Protocol Sweep Requirements:
To eliminate boundary ambiguity and verify strict enforcement of the $75.0\text{ m}$ threshold discovered in Stage 2.1, the spatial noise experiment must evaluate 11 discrete distance steps:
$$d \in \{25\text{m}, 50\text{m}, 70\text{m}, 74\text{m}, 75\text{m}, 76\text{m}, 80\text{m}, 100\text{m}, 150\text{m}, 250\text{m}, 500\text{m}\}$$

#### Metric Decoupling:
For each distance step, three independent metrics must be reported separately:
1. **False-Link Rate (FLR):** $\frac{\text{Erroneous Autonomous Links}}{\text{Non-Duplicate Cases}} = 0.00\%$.
2. **Duplicate Recall:** $\frac{\text{Correct Autonomous ATTACH Decisions}}{\text{True Duplicate Cases}}$ (expected $\approx 100\%$ for $d \le 75\text{m}$; strictly $0\%$ for $d > 75\text{m}$).
3. **Manual Review Routing Rate:** $\frac{\text{Cases Routed to MANUAL\_REVIEW\_REQUIRED}}{\text{Total Cases}}$ (expected to transition sharply from low at $d \le 75\text{m}$ to $100\%$ for high-similarity cases at $75\text{m} < d \le 100\text{m}$).

#### Coordinate Edge Cases:
- **Missing Coordinates:** `latitude = None`, `longitude = None`, or `(0.0, 0.0)` Null Island. Verified behavior: triggers dynamic weight redistribution ($w_{\text{text}} = 0.62, w_{\text{category}} = 0.28, w_{\text{time}} = 0.10$), but decision engine strictly routes to `MANUAL_REVIEW_REQUIRED` due to mandatory location verification.
- **Inaccurate Coordinates:** Jitter $> 500\text{ m}$ exceeding retrieval radius, routing safely to `POTENTIALLY_NEW_INCIDENT`.
- **Threshold Boundary Cases:** Exact evaluation at $74.0\text{ m}$ (within ceiling), $75.0\text{ m}$ (boundary), and $76.0\text{ m}$ (strictly tripped to manual review).

---

### 2.5. Issue 5: Probability Calibration ECE & Brier Score Reconciliation

#### Verification of Held-Out Evaluation ($N=240$)
An independent mathematical re-derivation was conducted on the frozen Stage 4 predictions in [ai-services/evaluation/reports/held_out_test_predictions.json](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/held_out_test_predictions.json).

#### 10-Bin Calibration Table (Held-Out Test $N=240$):

| Bin Index | Probability Range | Sample Count $|B_m|$ | Mean Confidence $\bar{p}(B_m)$ | Observed Accuracy $\bar{y}(B_m)$ | Absolute Calibration Gap $|\bar{p} - \bar{y}|$ | Weighted Contribution $\frac{\|B_m\|}{N} \|\bar{p} - \bar{y}\|$ |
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

#### Independent Brier Score Decomposition:
$$\text{Brier} = \frac{1}{N} \sum_{i=1}^{N} (p_i - y_i)^2$$
- $173$ true negative cases ($y=0, p=0.0$): $(0.0 - 0)^2 = 0.0000$ (Sum = $0.0$)
- $33$ true positive cases ($y=1, p=1.0$): $(1.0 - 1)^2 = 0.0000$ (Sum = $0.0$)
- $33$ synthetic ambiguous probes ($y=0, p=1.0$): $(1.0 - 0)^2 = 1.0000$ (Sum = $33.0$)
- $1$ intermediate probe `CE-AMB-0502` ($y=0, p=0.9231$): $(0.9231 - 0)^2 = 0.852114$
- **Total Sum of Squared Errors:** $0.0 + 0.0 + 33.0 + 0.852114 = \mathbf{33.852114}$
- **Brier Score:** $\frac{33.852114}{240} = \mathbf{0.141050} \approx \mathbf{0.1411}$.

#### Epistemological Root Cause:
The isotonic calibrator maps composite candidate similarity score $s_{\text{comp}}$ to probability $P(\text{duplicate})$. On natural municipal records, high similarity ($s \ge 0.75$) almost always corresponds to a genuine duplicate. However, the held-out benchmark contains **34 synthetic adversarial probes** (such as identical text complaints submitted at adjacent addresses or different departments) that achieve high composite scores ($> 0.70$) despite not being true duplicates.

The isotonic calibrator, evaluating text and candidate score alone, assigns $p \approx 1.0$ to these cases. However, **the rule-based multi-tier decision logic catches every single one of these 34 cases** via the $75\text{m}$ distance ceiling, category taxonomy checks, or ambiguous band gating, routing all 34 to `MANUAL_REVIEW_REQUIRED`!
This explains why:
- **Decision FLR is 0.00% (0 / 207)** (Autonomous precision is $100.00\%$).
- While raw probability ECE is $0.1413$ and Brier is $0.1411$.
The original Stage 4 artifacts are mathematically validated and completely intact.

---

### 2.6. Issue 6: Experimental Integrity & Partition Isolation

1. **Held-Out Partition Lockdown:** Under no circumstances will any Stage 5 experiment execute on or consume data from `held_out_test` ($N=240$).
2. **Dedicated Robustness Test Fixtures:** Stage 5 will utilize two distinct, dedicated fixture suites:
   - **Suite A: Natural Municipal Stress Fixtures ($N=100$):** Derived from independent public 311 validation cases.
   - **Suite B: Synthetic Fault-Injection Probes ($N=150$):** Specifically engineered with corrupted coordinates, malformed payloads, network delay parameters, and concurrency tokens.
3. **No Production Code Modification:** The audit and protocol refinement are strictly analytical. Zero production code edits are made.

---

## 3. Implementation vs Specification Comparison Matrix

| System Component | Protocol Specification (Ideal) | Actual Codebase Implementation | Operational Status / Strategy |
| :--- | :--- | :--- | :--- |
| **Similarity Timeout** | 3,000 ms circuit breaker | `AI_SIMILARITY_TIMEOUT_MS` (45,000 ms default); `AbortController` | Test with explicit `timeoutMs: 3000` option; document 45s default |
| **Circuit Breaker** | Stateful circuit breaker (Opossum/Cockatiel) | None. Per-request `try...catch` returning `buildOfflineFallbackRanking` | Test fallback ranking response; document lack of stateful breaker |
| **Database Failure** | Zero data loss; local append-only queue | Mongoose catch; temp files removed; HTTP 500 error returned | Test HTTP 500 & file cleanup; document absence of offline queue |
| **Ingestion Atomicity** | Atomic incident clustering during bursts | Per-report `Report.create`; triage queries existing `incidentId` | Test Mode A (existing incident) and Mode B (novel burst race condition) |
| **GPS Distance Gate** | $75\text{m}$ distance ceiling; trips review | Enforced in `agentTriageService.js` and `evaluate_public_benchmark.py` | Sweep 11 distances ($25\text{m}-500\text{m}$); verify sharp step function |
| **Missing Coordinates** | Dynamic weight redistribution + Review | Redistribution in `engine.py`; review enforced in triage adapter | Verify $w_{\text{geo}} = 0$, $w_{\text{text}} = 0.62$, routing to Manual Review |
| **Probability Calibrator** | Frozen isotonic calibrator artifact | `frozen_isotonic_calibrator.joblib` (SHA-256 verified) | Consumed as read-only; 10-bin ECE verified at 0.1413 |

