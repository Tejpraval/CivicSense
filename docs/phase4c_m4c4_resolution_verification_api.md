# Phase 4C — M4C.4: Supervisor / Authority Resolution Verification REST API Architecture & Implementation Report

**Milestone:** Phase 4C — M4C.4 Resolution Verification & Supervisor Oversight REST API  
**Status:** Completed & Validated (100% Tests Passing)  
**Date:** September 2026  
**Author:** Senior Software Architect & Technical Lead (Tej)  
**Branch:** `feature/phase4c-m4c4-verification-api`  

---

## 1. Overview & Primary Objective

Milestone **M4C.4** implements the backend REST API layer for municipal supervisor and authority resolution verification in CivicSense.

Following field worker task execution and resolution evidence submission in M4C.3 (where resolutions enter `verificationStatus: 'pending_supervisor'`), M4C.4 provides the authoritative governance endpoints enabling municipal supervisors and department authorities to:
1. Review pending resolution queues with operational data minimization.
2. Inspect resolution details, Before/After image references, worker notes, and advisory AI change detection assessments.
3. Verify completed work orders, atomically transitioning `Incident.status` to `resolved`.
4. Reject inadequate work orders with mandatory corrective instructions, dispatching assignments back to field workers for rework (`rework_required`).

### Core Architectural Invariants
$$\text{Report} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution} \neq \text{Verification} \neq \text{Closure}$$

> [!IMPORTANT]
> **Resolution verification is a human decision. AI assistance is advisory only.**  
> Automated models and AI scoring engines do **not** approve resolutions, reject assignments, or modify incident lifecycles. All verification decisions require an authenticated human supervisor.

> [!NOTE]
> **Verified Resolution does not close the Resolution; citizen verification/closure remains a later milestone.**  
> Upon supervisor verification, `Resolution.closureStatus` remains `'open'` and `Resolution.citizenFeedback.status` remains `'pending'` awaiting citizen review in Milestone M4C.6.

---

## 2. API Endpoints & Request/Response Contracts

### 2.1 List Pending Verifications (`GET /api/resolutions/pending`)
- **Authorized Roles:** `supervisor`, `authority`, `admin`
- **Purpose:** Retrieves a paginated queue of resolutions awaiting supervisor verification.
- **Query Filters:** `department`, `priority`, `page`, `limit`.
- **Data Minimization (Zero Citizen PII):**
  - Populates operational incident context (`referenceId`, `title`, `category`, `priority`, `location.address`, `location.coordinates`, `assignedDepartment`, `confirmedAt`, `createdAt`).
  - Populates assignment details (`assignmentReferenceId`, `department`, `instructions`, `priority`, `scheduledDate`, `dueDate`, `acceptedAt`, `startedAt`, `completedAt`).
  - Strictly **no** citizen personal info (names, emails, phone numbers, account passwords, AI prompts, or similarity internals).
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "data": [
      {
        "_id": "66f4b2c1d5e6f7a8b9c0d101",
        "verificationStatus": "pending_supervisor",
        "summary": "Excavated 2x2m section, replaced damaged PVC valve with schedule 80 connector, pressurized at 60 PSI with zero leaks, and compacted cold patch.",
        "beforeImages": [
          {
            "url": "/api/resolutions/res_101/evidence/before-1.webp",
            "originalName": "leak_before.jpg",
            "mimeType": "image/webp",
            "size": 142000,
            "uploadedAt": "2026-09-28T09:30:00.000Z"
          }
        ],
        "afterImages": [
          {
            "url": "/api/resolutions/res_101/evidence/after-1.webp",
            "originalName": "leak_after.jpg",
            "mimeType": "image/webp",
            "size": 158000,
            "uploadedAt": "2026-09-28T14:15:00.000Z"
          }
        ],
        "incidentId": {
          "_id": "66f4a0b1c2d3e4f5a6b7c890",
          "referenceId": "INC-2026-0042",
          "title": "Water pipe rupture at Sector 3",
          "category": "water",
          "priority": "high",
          "status": "in_progress",
          "location": {
            "address": "14th Cross, 5th Main, Sector 3, HSR Layout",
            "coordinates": { "latitude": 12.9116, "longitude": 77.6389 }
          }
        },
        "assignmentId": {
          "_id": "66f4a5b6c7d8e9f0a1b2c345",
          "assignmentReferenceId": "ASN-2026-0042",
          "department": "Water Supply Board",
          "priority": "high"
        },
        "submittedBy": {
          "_id": "66f4a1b2c4d5e6f7a8b9c099",
          "name": "Bob Worker 1",
          "email": "worker1@cityworks.gov",
          "role": "field_worker"
        },
        "createdAt": "2026-09-28T14:20:00.000Z"
      }
    ],
    "pagination": { "total": 1, "page": 1, "pages": 1 }
  }
  ```

### 2.2 Get Resolution Detail (`GET /api/resolutions/:id`)
- **Authorized Roles:** `supervisor`, `authority`, `admin`, `field_worker` (submitter only).
- **Purpose:** Retrieves single resolution specifications, Before/After image references, worker submission details, assignment instructions, advisory AI change detection scores, and full audit history.
- **Authorization Check:** Field workers attempting to access resolutions authored by another worker receive `403 Forbidden`. Citizens receive `403 Forbidden`.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "data": {
      "resolution": { /* Complete Resolution Document */ },
      "incident": { /* Incident Reference */ },
      "assignment": { /* Assignment Reference */ },
      "auditTrail": [ /* Chronological Incident Audit Events */ ]
    }
  }
  ```

### 2.3 Verify Resolution (`POST /api/resolutions/:id/verify`)
- **Authorized Roles:** `supervisor`, `authority`, `admin`
- **Purpose:** Approves completed field work, transitions resolution to `verified`, and atomically resolves the incident.
- **Request Body:**
  ```json
  {
    "verificationNotes": "On-site inspection completed. Water valve replacement conforms to municipal engineering code."
  }
  ```
- **State Transitions:**
  - `Resolution.verificationStatus`: `pending_supervisor` $\rightarrow$ `verified` (`verifiedBy = req.user._id`, `verifiedAt = Date.now()`).
  - `Incident.status`: `in_progress` $\rightarrow$ `resolved` (`resolvedAt = Date.now()`).
  - `Assignment.status`: remains `work_completed`.
  - `Resolution.closureStatus`: remains `open`.
  - `Report.status` & `Report.category`: strictly **unmodified**.
- **Audit Logging:** Emits `resolution_verified` and `incident_resolved` in `IncidentAudit`.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Resolution verified successfully and incident marked as resolved",
    "data": {
      "resolution": { /* Updated Resolution */ },
      "incident": { /* Updated Incident */ }
    }
  }
  ```

### 2.4 Reject Resolution / Request Rework (`POST /api/resolutions/:id/reject`)
- **Authorized Roles:** `supervisor`, `authority`, `admin`
- **Purpose:** Rejects submitted work and returns assignment to the assigned field worker for corrective rework.
- **Request Body:**
  ```json
  {
    "reason": "Cold-mix asphalt patch was not compacted level with curb line. Re-excavate edges and compact with vibratory roller."
  }
  ```
- **Validation:** `reason` is required (string, min 10 characters, max 2000 characters).
- **State Transitions:**
  - `Resolution.verificationStatus`: `pending_supervisor` $\rightarrow$ `rejected_by_supervisor` (`verifiedBy = req.user._id`, `verifiedAt = Date.now()`, `verificationNotes = reason`).
  - `Assignment.status`: `work_completed` $\rightarrow$ `rework_required`.
  - `Incident.status`: remains `in_progress` (never resolves or rejects the Incident).
  - `Report.status`: remains `in_progress`.
- **Audit Logging:** Emits `resolution_rejected` in `IncidentAudit`.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Resolution rejected and assignment dispatched for rework",
    "data": {
      "resolution": { /* Updated Resolution */ },
      "assignment": { /* Updated Assignment */ }
    }
  }
  ```

---

## 3. RBAC Authorization Matrix

| Route | Method | Citizen | Field Worker | Supervisor | Authority | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `/api/resolutions/pending` | GET | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| `/api/resolutions/:id` | GET | ❌ (403) | ✅ (Submitter Only) | ✅ | ✅ | ✅ |
| `/api/resolutions/:id/verify` | POST | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| `/api/resolutions/:id/reject` | POST | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |

---

## 4. Operational Lifecycles & State Transitions

```mermaid
stateDiagram-v2
    [*] --> pending_supervisor: Worker Submits Resolution (M4C.3)
    pending_supervisor --> verified: Supervisor Verifies (POST /verify)
    pending_supervisor --> rejected_by_supervisor: Supervisor Rejects (POST /reject)
    rejected_by_supervisor --> in_progress: Worker Starts Rework (POST /start)
    in_progress --> pending_supervisor: Worker Re-submits Work (POST /resolution)
    verified --> [*]: Awaiting Citizen Feedback (M4C.6)
```

---

## 5. Concurrency & Atomicity Architecture

### 5.1 Concurrency & Race-Condition Safeguards
To guarantee consistency when multiple supervisors or municipal officers review tasks simultaneously:
- **Conditional Atomic State Transitions:** Verification and rejection use MongoDB atomic conditional updates:
  ```javascript
  Resolution.findOneAndUpdate(
    { _id: resolutionId, verificationStatus: 'pending_supervisor' },
    { $set: { ... } },
    { returnDocument: 'after' }
  );
  ```
- If a resolution has already been verified, rejected, or modified by a concurrent request, the conditional query matches 0 documents and immediately returns **`409 Conflict`**.
- Duplicate verify requests, duplicate reject requests, verify-then-reject races, and reject-then-verify races all reliably yield `409 Conflict`.

### 5.2 Transaction & Standalone Rollback Compensation Strategy
- **MongoDB Replica Sets:** `executeWithTransactionOrFallback` executes all mutations (`Resolution`, `Incident`, `Assignment`, `IncidentAudit`) within an ACID transaction session (`session.withTransaction`).
- **Standalone MongoDB Environments:** If an error occurs (e.g. database disconnect during incident update or audit writing), compensating rollbacks are triggered:
  - **On Verification Failure:** `Resolution` reverts to `pending_supervisor` and `Incident` reverts to `in_progress`.
  - **On Rejection Failure:** `Resolution` reverts to `pending_supervisor` and `Assignment` reverts to `work_completed`.

---

## 6. Audit Trail & Governance Logging

M4C.4 operations append immutable records to `IncidentAudit`:
- **`resolution_verified`:** Records resolution ID, supervisor ID, supervisor role, verification notes, and timestamp.
- **`incident_resolved`:** Records transition of `Incident.status` $\rightarrow$ `resolved` with `resolvedAt`.
- **`resolution_rejected`:** Records resolution ID, supervisor ID, transition of `Assignment.status` $\rightarrow$ `rework_required`, and supervisor rejection instructions.

---

## 7. Boundaries & Deferred Work

1. **AI / Vision Boundary:** AI change detection and plausibility scores in `Resolution.aiVerificationAssistance` are strictly informative. AI never approves, rejects, or resolves incidents.
2. **Evidence Pipeline Boundary:** M4C.4 operates in read-only mode over evidence metadata and URLs created in M4C.3. Binary multipart image upload (`POST /api/assignments/:id/evidence`), WebP conversion, EXIF stripping, and magic-byte validation are owned by **M4C.5**.
3. **Citizen Verification Boundary:** `Resolution.closureStatus` remains `'open'` and `Resolution.citizenFeedback.status` remains `'pending'`. Citizen confirmation, rating, dispute routing, and final closure belong to **M4C.6**.

---

## 8. Validation Results

- **Targeted M4C.4 Tests (`server/tests/resolutionVerificationApi.test.js`):** **20 / 20 PASS (100%)**
  - Authentication enforcement (401).
  - Citizen & Field worker 403 access control.
  - Supervisor / Authority / Admin pending queue access and data minimization.
  - Resolution detail inspection with submitter ownership enforcement.
  - Complete verification workflow (Resolution verified, Incident resolved, Assignment work_completed, Report untouched).
  - Complete rejection workflow (Resolution rejected_by_supervisor, Assignment rework_required, Incident in_progress).
  - Rejection reason validation ($\ge 10$ chars).
  - Worker rework loop validation (`rework_required` $\rightarrow$ `in_progress`).
  - Concurrency conflict handling (409 Conflict on conflicting/duplicate decisions).
  - Standalone failure compensation & rollback verification.
- **Full Backend Jest Test Suite:** 13 Test Suites, **157 / 157 Tests PASS (100%)**
- **AI Services Pytest Suite:** **92 / 92 Tests PASS (100%)**
- **Frontend Production Build:** `npm run build` $\rightarrow$ **PASS (0 errors)**
