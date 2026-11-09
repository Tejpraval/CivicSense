# CivicSense Phase 7.3 — Operational Human Annotation Interface Architecture & Runbook

**Document Version:** 1.0.0  
**Status:** Approved & Frozen  
**Dataset Reference:** CivicEval-III ($N=240$) Authentic Multi-City Benchmark  
**Cryptographic Integrity:** SHA-256 Manifest Verified (94 Artifacts)  

---

## 1. System Overview & Engineering Objectives

The **CivicSense Operational Human Annotation Subsystem** provides a web-based, double-blind, two-stage evaluation environment designed for three independent human domain experts (`rater_1`, `rater_2`, `rater_3`) and one lead adjudicator (`adjudicator`). 

The interface operationalizes the **Phase 7.3 Human Annotation Protocol** for the frozen $N=240$ multi-city benchmark (`CivicEval-III`), comprising authentic municipal records from Chicago 311, San Francisco 311, and NYC 311.

```
       ========================================================================
                      CIVICEVAL-III TWO-STAGE ACCESS GATING
       ========================================================================

        [ Stage A: Blind Independent Review ]
        -------------------------------------------------------------
        * Rater 1 (Seed 101)  ---> Blinded View (No ground truth) ---> Locked
        * Rater 2 (Seed 102)  ---> Blinded View (No ground truth) ---> Locked
        * Rater 3 (Seed 103)  ---> Blinded View (No ground truth) ---> Locked
        -------------------------------------------------------------
                                      |
                     [ HARD CRYPTOGRAPHIC ACCESS GATE ]
                     Is Case Fully Locked Across All 3 Raters?
                             /               \
                           NO                 YES
                          /                     \
            [ HTTP 422: GATED ]           [ STAGE B UNLOCKED ]
            Access Strictly Denied        Adjudicator Panel View
            Audit Warning Logged          * Side-by-side Rater Submissions
                                          * Revealed Administrative Evidence
                                          * Lead Consensus Resolution Form
```

### Core Methodological Invariants Enforced

1. **Strict Double-Blinding in Stage A:** Raters are presented only with the target municipal complaint and algorithmically retrieved candidate pool ($K \le 20, d \le 500\text{m}, \Delta t \le 30\text{d}$). They are strictly barred from viewing verified administrative parent relationships, municipal closure codes, ground-truth duplicate status, baseline model predictions, or peer rater submissions.
2. **Deterministic Sequence Permutations:** Each annotator evaluates cases in a distinct randomized sequence generated via deterministic PRNG permutations (Seed 101 for Rater 1, Seed 102 for Rater 2, Seed 103 for Rater 3).
3. **Permanent Immutability:** Once an annotator submits a rating for a case, the submission is permanently locked. Subsequent POST attempts are rejected with HTTP 409 (`SubmissionLockedError`).
4. **Hard Cryptographic Gate for Stage B:** Official administrative reference evidence (including verified Chicago parent SR numbers, physical distances, reporting lags, and agency resolution notes) cannot be accessed by any user—including the lead adjudicator—until all three independent human raters have locked their Stage A ratings for that specific case. Unauthorized requests are rejected with HTTP 422 (`StageBNotPermittedError`).
5. **Pristine Dataset Preservation:** Active live annotation state is written exclusively to an active session overlay store (`active_session_submissions.json`) and an append-only audit trail (`annotation_audit.log`). The frozen dataset templates and their registered SHA-256 integrity hashes in `civic_eval_iii_integrity_manifest.json` remain bit-for-bit pristine.
6. **Zero Impact on Grievance Reporting:** The entire annotation subsystem is namespaced under `/api/annotation` and `/annotation/*`, completely isolated from core municipal complaint intake, dispatch, and field worker workflows.

---

## 2. Multi-Tier System Architecture

```mermaid
flowchart TD
    subgraph Frontend ["Frontend (React 19 + Vite)"]
        A1[AnnotationLogin.jsx] --> A2{Role Route Guard}
        A2 -->|rater_1, rater_2, rater_3| B1[AnnotationDashboard.jsx]
        B1 --> B2[AnnotationCaseReview.jsx]
        A2 -->|adjudicator| C1[AnnotationAdjudicationDashboard.jsx]
        C1 --> C2[AnnotationAdjudicationReview.jsx]
        B1 & C1 --> D1[AnnotationAuditLog.jsx]
        AC[annotationClient.js] -->|Bearer JWT| API
    end

    subgraph Backend ["Backend API (Node.js + Express)"]
        API[server/src/routes/annotationRoutes.js]
        MW[annotationAuth.js JWT Middleware]
        CTRL[annotationController.js]
        SVC[annotationService.js]
        API --> MW --> CTRL --> SVC
    end

    subgraph Bridge ["Python Execution Bridge (IPC)"]
        SVC -->|JSON stdin/stdout| PB[annotation_bridge.py]
    end

    subgraph Engine ["Python Access Controller & Storage"]
        PB --> OAC[OperationalAnnotationController]
        OAC -->|Inherits Invariants| AAC[AnnotationAccessController (Frozen)]
        OAC -->|Overlays Live State| ACT[active_session_submissions.json]
        OAC -->|Append-Only Trail| AUD[annotation_audit.log]
        AAC -->|Read-Only Blinded View| MAN_A[civic_eval_iii_stage_a_manifest.json]
        AAC -->|Read-Only Reference View| MAN_B[civic_eval_iii_stage_b_reference_manifest.json]
        AAC -->|Verified Bit-for-Bit| MAN_INT[civic_eval_iii_integrity_manifest.json]
    end
```

### Component Breakdown

| Layer | File / Module | Responsibility |
|---|---|---|
| **Frontend UI** | [`AnnotationLogin.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/pages/annotation/AnnotationLogin.jsx) | Evaluator role selector, credential authentication, session bootstrap |
| **Frontend UI** | [`AnnotationDashboard.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/pages/annotation/AnnotationDashboard.jsx) | Rater personal sequence queue, progress tracker, case search |
| **Frontend UI** | [`AnnotationCaseReview.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/pages/annotation/AnnotationCaseReview.jsx) | Blinded Stage A review, candidate inspection, uncertainty logging, permanent locking |
| **Frontend UI** | [`AnnotationAdjudicationDashboard.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/pages/annotation/AnnotationAdjudicationDashboard.jsx) | Panel oversight of all 240 cases, Stage A lock status, Gate badges |
| **Frontend UI** | [`AnnotationAdjudicationReview.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/pages/annotation/AnnotationAdjudicationReview.jsx) | Stage B hard gate alert, 3-rater side-by-side comparison, revealed ground truth, panel consensus |
| **Frontend UI** | [`AnnotationAuditLog.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/pages/annotation/AnnotationAuditLog.jsx) | Append-only event stream, gate violation monitor, JSON audit export |
| **Frontend Client**| [`annotationClient.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/services/annotationClient.js) | Fetch client with token persistence and structured error propagation |
| **Frontend Guard** | [`AnnotationProtectedRoute.jsx`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/components/routes/AnnotationProtectedRoute.jsx) | Client-side RBAC guard separating rater and adjudicator routes |
| **Backend Route** | [`annotationRoutes.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/routes/annotationRoutes.js) | Express router mounted at `/api/annotation` |
| **Backend Auth** | [`annotationAuth.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/middleware/annotationAuth.js) | JWT verification, rater/adjudicator RBAC middleware |
| **Backend Ctrl** | [`annotationController.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/controllers/annotationController.js) | Endpoint logic, status code mapping (401, 403, 409, 422) |
| **Backend Svc** | [`annotationService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/annotationService.js) | Spawn bridge child process, account registry, token issuance |
| **Python Bridge** | [`annotation_bridge.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/annotation_bridge.py) | High-performance JSON stdin/stdout CLI bridging Node and Python |
| **Python Engine** | [`operational_annotation_controller.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/operational_annotation_controller.py) | Live session overlay manager, sequence generator, audit logger |
| **Python Core** | [`annotation_access_control.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/annotation_access_control.py) | Frozen cryptographic access controller verified by SHA-256 manifest |

---

## 3. Account Registry & Role Permissions

| Username | Role | Full Name | Sequence Seed | Permissions |
|---|---|---|---|---|
| `rater_1` | `annotator` | Human Specialist 1 (Rater 1) | PRNG Seed 101 | Stage A Review, Lock Submissions, Sequence Dashboard, Audit Log |
| `rater_2` | `annotator` | Human Specialist 2 (Rater 2) | PRNG Seed 102 | Stage A Review, Lock Submissions, Sequence Dashboard, Audit Log |
| `rater_3` | `annotator` | Human Specialist 3 (Rater 3) | PRNG Seed 103 | Stage A Review, Lock Submissions, Sequence Dashboard, Audit Log |
| `adjudicator` | `adjudicator` | Senior Lead Adjudicator | Natural order | Stage B Review (Gated), Panel Consensus Resolution, Oversight Dashboard, Audit Log |

---

## 4. REST API Endpoint Specifications

All endpoints are mounted under `/api/annotation`:

### 4.1 Authentication & Profile
- `POST /api/annotation/auth/login`
  - **Body:** `{ "username": "rater_1", "password": "..." }`
  - **Returns:** `{ "success": true, "token": "jwt...", "annotator": { ... } }`
- `GET /api/annotation/auth/me`
  - **Headers:** `Authorization: Bearer <token>`
  - **Returns:** Current session profile and assigned role.

### 4.2 Stage A Blind Independent Annotation
- `GET /api/annotation/summary`
  - **Returns:** Overall corpus progress, per-rater lock counts, agreement patterns.
- `GET /api/annotation/sequence` *(Requires `annotator` role)*
  - **Returns:** Assigned randomized 240-case presentation order for the authenticated rater.
- `GET /api/annotation/cases/:caseId` *(Requires `annotator` role)*
  - **Returns:** Blinded target complaint, algorithmic candidate pool, rater's locked status. Zero ground truth.
- `POST /api/annotation/cases/:caseId/submit` *(Requires `annotator` role)*
  - **Body:**
    ```json
    {
      "decision": "SAME_INCIDENT",
      "matched_candidate_id": "cand_01",
      "confidence": "HIGH",
      "uncertainty_or_disagreement_reason": "NONE",
      "supporting_evidence": "Exact match in pothole location and description."
    }
    ```
  - **Returns:** `{ "status": "LOCKED", "case_id": "CE3-0001", "submitted_at": "..." }`
  - **Errors:** HTTP 409 if already locked; HTTP 400 if validation fails.

### 4.3 Stage B Evidence-Assisted Adjudication
- `GET /api/annotation/adjudication/cases` *(Requires `adjudicator` role)*
  - **Returns:** All 240 cases with Stage A rater lock status (`raters_locked`), gate readiness (`stage_a_ready`), agreement pattern, and consensus status.
- `GET /api/annotation/adjudication/cases/:caseId` *(Requires `adjudicator` role)*
  - **Returns (If Unlocked):** Side-by-side 3 human rater submissions, revealed administrative parent evidence, agreement pattern, panel guidance.
  - **Returns (If Gated):** HTTP 422 `{ "errorType": "StageBNotPermittedError", "error": "Pending raters: [rater_2, rater_3]..." }`
- `POST /api/annotation/adjudication/cases/:caseId/consensus` *(Requires `adjudicator` role)*
  - **Body:**
    ```json
    {
      "consensus_decision": "SAME_INCIDENT",
      "matched_candidate_id": "cand_01",
      "agreement_type": "MAJORITY_2_1",
      "disagreement_reason_logged": "NONE",
      "panel_notes": "Administrative parent verified; aligns with Rater 1 and Rater 3."
    }
    ```
  - **Returns:** `{ "status": "ADJUDICATED", "consensus": { ... } }`

### 4.4 Tamper-Evident Audit Logging
- `GET /api/annotation/audit-logs?limit=100`
  - **Returns:** Array of recent audit records containing timestamp, event, actor, case ID, status, and payload.

---

## 5. Verification Test Matrix

The operational interface is covered by automated unit and integration tests across three frameworks:

| Test Suite | File | Count | Execution Time | Coverage |
|---|---|---|---|---|
| **Python Evaluation Tests** | [`test_annotation_blinding_and_separation.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/tests/test_annotation_blinding_and_separation.py) | 7 / 7 | 0.29s | Manifest integrity, candidate separation, blinding invariants |
| **Python Evaluation Tests** | `ai-services/evaluation/tests/` (Full Suite) | 288 / 288 | 32s | Calibrators, provenance, pipelines, harness integrity |
| **Backend Express API** | [`annotationApi.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/annotationApi.test.js) | 11 / 11 | 5.8s | Auth RBAC, randomized sequences, blinding, locking, Stage B gate, audit trail |
| **Frontend React Tests** | [`annotationInterface.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/tests/annotationInterface.test.js) | 10 / 10 | 0.2s | Route guards, schema validation, PRNG permutations, gate evaluation |
| **Frontend Test Suite** | `frontend/tests/` (Full Suite) | 123 / 123 | 7.3s | Onboarding, field tasks, evidence, analytics, annotation |
| **Vite Production Build** | `frontend/dist/` | 1971 modules | 1.57s | Zero JSX / Vite compilation warnings or bundle errors |

---

## 6. Operator Demonstration Runbook

### Step 1: Start Backend Express Server
```powershell
cd c:\downloads\Capstone_civic_sense_coding_folder\CivicSense\server
npm start
```
*Server launches on `http://localhost:5000` with `/api/annotation` routes mounted.*

### Step 2: Start Frontend Development Server
```powershell
cd c:\downloads\Capstone_civic_sense_coding_folder\CivicSense\frontend
npm run dev
```
*Frontend launches on `http://localhost:5173`.*

### Step 3: Access Human Annotation Study Portal
1. Navigate to: `http://localhost:5173/annotation/login` (or click **Annotation Study** in the top navigation bar).
2. Select **Rater 1 (Human Specialist 1)**. Credentials auto-fill. Click **Sign In to Annotation Session**.
3. The **Stage A Annotation Dashboard** displays:
   - Evaluator identity: `rater_1`
   - Progress bar: 0 / 240 completed
   - Personalized randomized case queue (Order determined by Seed 101).
4. Click **Start Next Pending Case** (or inspect any case).
5. The **Blinded Case Review Interface** displays:
   - Target municipal complaint (Category, Reported Time, Citizen Description, Lat/Long).
   - Algorithmic candidate pool ($K \le 20, d \le 500\text{m}, \Delta t \le 30\text{d}$).
   - Decision controls: `SAME_INCIDENT`, `DIFFERENT_INCIDENT`, `INSUFFICIENT_EVIDENCE`.
   - Confidence levels (`HIGH`, `MEDIUM`, `LOW`) and uncertainty reasons.
6. Submit a rating and confirm permanent locking.
7. Attempting to edit or resubmit demonstrates immutable lock rejection.

### Step 4: Demonstrate Stage B Hard Access Gate
1. Log out and sign in as **Lead Adjudicator** (`adjudicator`).
2. The **Stage B Adjudication Oversight Panel** opens.
3. Cases where any rater is still pending display an amber badge: **Gated (1/3 raters locked)**.
4. Clicking a gated case triggers the **Access Restricted Gate Alert**:
   - Explicit alert explaining that Stage B reference evidence and ground-truth administrative records are permanently locked until all 3 raters finalize Stage A.
   - An access denial event (`ACCESS_STAGE_B_GATE_DENIED`) is recorded in the audit log.
5. In cases where all 3 raters have locked their ratings, the gate unlocks to reveal:
   - Side-by-side comparison of all 3 blinded rater submissions.
   - Calculated agreement pattern (`UNANIMOUS_3_0`, `MAJORITY_2_1`, `SPLIT_1_1_1`).
   - Verified administrative parent record (Official Chicago SR ID, distance, reporting lag).
   - Lead Adjudicator consensus decision form.

### Step 5: Verify Tamper-Evident Audit Trail
1. Click **Audit Trail** in the top bar (navigates to `/annotation/audit`).
2. Real-time append-only event stream displays logins, submissions, gate checks, and consensus decisions.
3. Export log as JSON for cryptographic verification.
