# Phase 4C — M4C.4: Supervisor / Authority Resolution Verification Architecture Audit

**Milestone:** Phase 4C — M4C.4 Resolution Verification & Supervisor Oversight Architecture  
**Status:** Architecture Audit Complete & Approved  
**Date:** September 2026  
**Author:** Senior Software Architect & Technical Lead (Tej)  
**Target Feature Branch:** `feature/phase4c-m4c4-verification-audit`  

---

## 1. Executive Summary

Milestone **M4C.4** establishes the architectural foundation and API contracts for the **Municipal Supervisor & Authority Resolution Verification Pipeline** in CivicSense. 

Following field worker task execution and resolution evidence submission in M4C.3 (where resolutions enter `verificationStatus: 'pending_supervisor'`), M4C.4 defines the formal governance layer where authorized municipal supervisors and department authorities inspect submitted Before/After evidence, review worker logs, evaluate AI-assisted advisory assessments, and render binding verification decisions (**Verified** vs. **Rejected / Rework Required**).

### Core Architectural Axioms
1. **Human-in-the-Loop Governance:** AI analysis (similarity ranking, vision anomaly detection, change plausibility) is strictly advisory. An automated model **never** approves a resolution, rejects work, or modifies an incident's lifecycle status.
2. **Separation of Architectural Concerns:**
   $$\text{Report} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution} \neq \text{Verification} \neq \text{Closure}$$
3. **Immutability of Citizen Reports:** Verifying or rejecting a municipal resolution never modifies citizen `Report.status`, `Report.category`, or citizen-submitted descriptions.
4. **Resolution Verification vs. Incident Resolution vs. Final Closure:**
   - **Resolution Verification:** Supervisor confirms physical field work satisfies municipal standards (`Resolution.verificationStatus: 'verified'`).
   - **Incident Resolution:** Transition of `Incident.status` $\rightarrow$ `'resolved'`, indicating municipal work order fulfillment.
   - **Final Closure:** Citizen feedback confirmation or policy-driven administrative closure in M4C.6 (`Resolution.closureStatus: 'closed'`).

---

## 2. Current-State Repository Architecture

An audit of the active codebase on `develop` (`feature/phase4c-m4c4-verification-audit`) establishes the current state:

### 2.1 Active Data Models (`server/src/models/`)

| Model | Current Schema State & Enums | M4C.4 Relevance |
| :--- | :--- | :--- |
| [`Resolution.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Resolution.js) | • `verificationStatus`: `['pending_supervisor', 'verified', 'rejected_by_supervisor']`<br>• `citizenFeedback.status`: `['pending', 'confirmed', 'disputed', 'closed_by_policy']`<br>• `closureStatus`: `['open', 'closed']`<br>• `aiVerificationAssistance`: `{ confidenceScore, detectedChanges, isPlausibleFix, analyzedAt }` | Core verification target. Contains evidence references, verification notes, timestamps, and verifier identity. |
| [`Assignment.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Assignment.js) | • `status`: `['assigned', 'accepted', 'in_progress', 'work_completed', 'rework_required', 'cancelled']`<br>• `priority`: `['low', 'medium', 'high', 'critical']` | Transitions to `rework_required` on rejection; remains `work_completed` upon approval. |
| [`Incident.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Incident.js) | • `status`: `['open', 'investigating', 'in_progress', 'resolved', 'rejected']`<br>• `activeAssignmentId`: `ObjectId -> Assignment`<br>• `resolvedAt`, `rejectedAt`: `Date` | Status transitions from `in_progress` to `resolved` when supervisor verifies the final resolution. |
| [`IncidentAudit.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/IncidentAudit.js) | • `action`: `['incident_created', 'report_linked', 'report_unlinked', 'status_changed', 'priority_changed', 'department_assigned', 'incident_resolved', 'incident_rejected', 'assignment_created', 'assignment_accepted', 'assignment_started', 'work_submitted', 'resolution_verified', 'resolution_rejected', 'citizen_confirmed', 'citizen_disputed', 'resolution_closed']` | Append-only audit logging for `resolution_verified`, `resolution_rejected`, and `incident_resolved`. |
| [`User.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/User.js) | • `role`: `['citizen', 'field_worker', 'supervisor', 'authority', 'admin']` | RBAC gatekeeper. Only `supervisor`, `authority`, and `admin` hold verification privileges. |
| [`Report.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Report.js) | • `status`: `['submitted', 'triaged', 'verified', 'in_progress', 'resolved', 'rejected']`<br>• `category`: 10 canonical categories | Citizen source document. Unmodified by M4C.4 verification actions. |

### 2.2 Active Services & Controllers
- **`server/src/services/assignmentService.js`:** Implements assignment dispatch, worker status progression (`assigned` $\rightarrow$ `accepted` $\rightarrow$ `in_progress` $\rightarrow$ `work_completed`), and resolution creation. Supports replica set transactions and standalone compensation (`executeWithTransactionOrFallback`).
- **`server/src/services/incidentService.js`:** Implements incident creation, report linking/unlinking, candidate ranking, and incident status/priority updates (`updateIncidentStatus`).
- **`server/src/routes/assignmentRoutes.js`:** RBAC routes for worker operations and assignment inspection.
- **`server/src/routes/incidentRoutes.js`:** RBAC routes for incident management and assignment dispatch (`authorize('authority', 'supervisor', 'admin')`).

---

## 3. M4C.1 → M4C.3 Contract Verification

The M4C.4 architecture strictly satisfies and preserves all established architectural invariants:

| Invariant | Codebase Verification | Compliance |
| :--- | :--- | :---: |
| **A. Report $\neq$ Incident** | Multiple citizen reports link to one municipal incident via `Incident.reportIds`. Reports retain distinct citizen identities and timestamps. | **PASS** |
| **B. Incident $\neq$ Assignment** | Incidents represent municipal issues; Assignments represent specific operational work orders dispatched to field units. | **PASS** |
| **C. Assignment $\neq$ Resolution** | `Assignment` tracks operational execution; `Resolution` encapsulates the work completion claim, Before/After evidence, and verification state. | **PASS** |
| **D. Resolution Verification $\neq$ Incident Closure** | Supervisor verification sets `Resolution.verificationStatus = 'verified'`. Final resolution closure (`closureStatus = 'closed'`) is reserved for citizen feedback in M4C.6. | **PASS** |
| **E. Assignment Completion $\neq$ Incident Resolution** | When an assignment becomes `work_completed` in M4C.3, `Incident.status` remains `in_progress`. | **PASS** |
| **F. Resolution Submission $\neq$ Incident Resolution** | Resolution submission sets `verificationStatus = 'pending_supervisor'`. `Incident.status` remains `in_progress`. | **PASS** |
| **G. Report.status Untouched** | Verification of a resolution does not alter citizen `Report.status`. | **PASS** |
| **H. Report.category Untouched** | Citizen `Report.category` remains immutable. | **PASS** |
| **I. Incident.category Untouched** | `Incident.category` is preserved through verification. | **PASS** |
| **J. Incident.priority Preserved** | `Incident.priority` is not altered by verification. | **PASS** |
| **K. Incident Status Enum Integrity** | `Incident.status` remains strictly within `['open', 'investigating', 'in_progress', 'resolved', 'rejected']`. | **PASS** |
| **L. No "closed" in Incident.status** | Closure is tracked on `Resolution.closureStatus` (`'open'`, `'closed'`). `Incident.status` does **not** contain `'closed'`. | **PASS** |

---

## 4. Resolution State Machine

```mermaid
stateDiagram-v2
    [*] --> pending_supervisor: Worker Submits Work (M4C.3)
    pending_supervisor --> verified: Supervisor / Authority Verifies (POST /verify)
    pending_supervisor --> rejected_by_supervisor: Supervisor Requests Rework (POST /reject)
    rejected_by_supervisor --> pending_supervisor: Worker Re-executes & Re-submits (M4C.3)
    verified --> [*]: Ready for Citizen Feedback (M4C.6)
```

### 4.1 Resolution Status Definitions & Transitions

| From State | To State | Authorized Actor | Trigger / Endpoint | Preconditions & Validation | Side Effects | Audit Event |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pending_supervisor` | `verified` | `supervisor`, `authority`, `admin` | `POST /api/resolutions/:id/verify` | • Resolution exists in `pending_supervisor`<br>• Actor belongs to authorized department or has administrative scope<br>• Optional verification notes ($\le 2000$ chars) | • `verifiedBy = user._id`<br>• `verifiedAt = Date.now()`<br>• `verificationNotes = notes`<br>• `Incident.status = 'resolved'`<br>• `Incident.resolvedAt = Date.now()` | `resolution_verified`<br>`incident_resolved` |
| `pending_supervisor` | `rejected_by_supervisor` | `supervisor`, `authority`, `admin` | `POST /api/resolutions/:id/reject` | • Resolution exists in `pending_supervisor`<br>• Mandatory rejection reason / instructions ($\ge 10$, $\le 2000$ chars) | • `verifiedBy = user._id`<br>• `verifiedAt = Date.now()`<br>• `verificationNotes = reason`<br>• `Assignment.status = 'rework_required'` | `resolution_rejected` |

### 4.2 Prohibited / Invalid Transitions
- `verified` $\rightarrow$ `pending_supervisor` (Direct rollback forbidden; re-opening handled via formal dispute in M4C.6).
- `rejected_by_supervisor` $\rightarrow$ `verified` (A rejected resolution cannot be directly verified; field worker must submit a new/updated resolution).
- Citizen or Field Worker attempting `POST /verify` or `POST /reject` $\rightarrow$ `403 Forbidden`.

---

## 5. Assignment State Machine & Rework Lifecycle

```mermaid
stateDiagram-v2
    assigned --> accepted: Accept Task
    accepted --> in_progress: Start Task
    in_progress --> work_completed: Submit Resolution
    work_completed --> rework_required: Supervisor Rejects Resolution (M4C.4)
    rework_required --> in_progress: Worker Restarts Task (POST /start)
    work_completed --> work_completed: Supervisor Verifies Resolution (M4C.4)
```

### 5.1 Assignment Lifecycle Behavior on Verification Decisions
1. **On Resolution Verification (`verified`):**
   - `Assignment.status` remains `work_completed`.
   - `completedAt` remains preserved.
   - `Incident.activeAssignmentId` remains referencing this completed assignment.
2. **On Resolution Rejection (`rejected_by_supervisor`):**
   - `Assignment.status` transitions: `work_completed` $\rightarrow$ `rework_required`.
   - Field worker receives task back in `/api/assignments/my-tasks` with updated supervisory instructions.
   - Field worker resumes work via `POST /api/assignments/:id/start` (`rework_required` $\rightarrow$ `in_progress`), which is already natively supported in `assignmentService.js:404`.
   - Field worker re-submits work via `POST /api/assignments/:id/resolution` once corrective actions are completed.

---

## 6. Incident Lifecycle & Resolution Boundary

```mermaid
stateDiagram-v2
    open --> in_progress: Assignment Dispatched
    investigating --> in_progress: Assignment Dispatched
    in_progress --> in_progress: Resolution Submitted (pending_supervisor)
    in_progress --> in_progress: Resolution Rejected (rework_required)
    in_progress --> resolved: Resolution Verified by Supervisor (M4C.4)
```

### 6.1 Authoritative Decision Boundary
- **When does `Incident.status` transition to `resolved`?**
  - `Incident.status` transitions to `'resolved'` **atomically** when a Supervisor / Authority / Admin successfully verifies the resolution via `POST /api/resolutions/:id/verify`.
- **Can Field Worker resolve an Incident?**
  - **NO.** Field workers only submit completion claims (`work_completed`). They have no authority to transition `Incident.status`.
- **Can Citizen resolve an Incident?**
  - **NO.** Citizens provide confirmation/dispute feedback in M4C.6, but municipal incident resolution is an authorized administrative action.
- **Can Supervisor / Authority / Admin resolve an Incident?**
  - **YES.** Verified resolutions trigger atomic `Incident.status = 'resolved'` with `resolvedAt = Date.now()`.

---

## 7. Role-Based Access Control (RBAC) Matrix

| Action | Citizen | Field Worker | Supervisor | Authority | Admin | Middleware & Enforcement |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- |
| **List Pending Verifications** (`GET /api/resolutions/pending`) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ | `protect`, `authorize('supervisor', 'authority', 'admin')` |
| **Get Resolution Details** (`GET /api/resolutions/:id`) | ❌ (403) | ✅ (Submitter Only) | ✅ | ✅ | ✅ | `protect`, `authorize(...)` + ownership check |
| **Verify Resolution** (`POST /api/resolutions/:id/verify`) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ | `protect`, `authorize('supervisor', 'authority', 'admin')` |
| **Reject Resolution / Request Rework** (`POST /api/resolutions/:id/reject`) | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ | `protect`, `authorize('supervisor', 'authority', 'admin')` |
| **View Advisory AI Verification** | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ | Included in resolution response for supervisors |
| **View Resolution Audit History** | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ | `IncidentAudit` populated for supervisors |

---

## 8. Data Minimization & Least-Privilege Payloads

### 8.1 Supervisor / Authority Resolution Review Payload
A supervisor reviewing a resolution receives operational context required for decision-making without extraneous private citizen data:

```json
{
  "success": true,
  "data": {
    "resolution": {
      "_id": "66f4b2c1d5e6f7a8b9c0d101",
      "verificationStatus": "pending_supervisor",
      "summary": "Excavated 2x2m section, replaced damaged PVC valve with schedule 80 connector, pressurized at 60 PSI with zero leaks, and compacted cold patch.",
      "beforeImages": [
        {
          "url": "/api/resolutions/res_101/evidence/before-1.webp",
          "originalName": "pothole_leak_before.jpg",
          "mimeType": "image/webp",
          "size": 142000,
          "uploadedAt": "2026-09-28T09:30:00.000Z"
        }
      ],
      "afterImages": [
        {
          "url": "/api/resolutions/res_101/evidence/after-1.webp",
          "originalName": "pothole_leak_after.jpg",
          "mimeType": "image/webp",
          "size": 158000,
          "uploadedAt": "2026-09-28T14:15:00.000Z"
        }
      ],
      "submittedBy": {
        "_id": "66f4a1b2c4d5e6f7a8b9c099",
        "name": "Bob Worker",
        "email": "worker.bob@cityworks.gov",
        "role": "field_worker"
      },
      "createdAt": "2026-09-28T14:20:00.000Z",
      "aiVerificationAssistance": {
        "confidenceScore": 0.94,
        "detectedChanges": "Road surface patch detected; water pooling absent; asphalt compaction confirmed.",
        "isPlausibleFix": true,
        "analyzedAt": "2026-09-28T14:20:05.000Z"
      }
    },
    "incident": {
      "_id": "66f4a0b1c2d3e4f5a6b7c890",
      "referenceId": "INC-2026-0042",
      "title": "Water main valve rupture at Sector 3",
      "category": "water",
      "priority": "high",
      "status": "in_progress",
      "location": {
        "address": "14th Cross, 5th Main, Sector 3, HSR Layout",
        "coordinates": { "latitude": 12.9116, "longitude": 77.6389 }
      }
    },
    "assignment": {
      "_id": "66f4a5b6c7d8e9f0a1b2c345",
      "assignmentReferenceId": "ASN-2026-0018",
      "department": "Water Supply Board",
      "instructions": "Excavate 2x2m section, replace damaged PVC connector, backfill with sand.",
      "scheduledDate": "2026-09-28T09:00:00.000Z",
      "dueDate": "2026-09-30T18:00:00.000Z",
      "acceptedAt": "2026-09-28T09:15:00.000Z",
      "startedAt": "2026-09-28T09:30:00.000Z",
      "completedAt": "2026-09-28T14:20:00.000Z"
    }
  }
}
```

### 8.2 Prohibited Data Exposure (Strictly Redacted)
- ❌ **No Citizen PII:** Citizen phone numbers, home addresses, citizen account passwords, raw tokens, or submitter personal emails.
- ❌ **No AI Model Internals:** Model prompts, similarity execution timings, raw vector embeddings, internal microservice hostnames/ports, or raw LLM chain-of-thought tokens.

---

## 9. Resolution Evidence Architecture

### 9.1 M4C.3 Baseline & M4C.4 Role
- In **M4C.3**, `Resolution.beforeImages` and `Resolution.afterImages` store structured metadata and authenticated relative reference URLs (`url`, `originalName`, `mimeType`, `size`, `uploadedAt`).
- In **M4C.4**, the verification engine operates in **read-only consumption mode** on this evidence metadata. M4C.4 does **not** create a second binary upload pipeline.

### 9.2 Scope for M4C.5 (Dedicated Binary Evidence Pipeline)
- Dedicated binary upload endpoint (`POST /api/assignments/:id/evidence`).
- Multer memory storage with magic-byte validation (`image/jpeg`, `image/png`, `image/webp`).
- Sharp processing: EXIF GPS stripping (privacy), WebP re-encoding (max dimension 1920px, 80% quality), and secure disk/S3 storage.
- Authenticated evidence streaming endpoint (`GET /api/resolutions/:id/evidence/:filename`).

---

## 10. AI / Vision Verification Boundary

```
┌──────────────────────────────────────────────────────────┐
│                   Field Worker Evidence                  │
│               (Before Images + After Images)             │
└────────────────────────────┬─────────────────────────────┘
                             │
                             ▼
┌──────────────────────────────────────────────────────────┐
│          Phase 4A/M4C.7 Vision Assessment (Advisory)     │
│   • Visual Change Analysis (Plausibility Score)          │
│   • Anomaly / Contradiction Indicators                   │
│   • Quality & Surface Transformation Summary             │
└────────────────────────────┬─────────────────────────────┘
                             │ (Stores in Resolution.aiVerificationAssistance)
                             ▼
┌──────────────────────────────────────────────────────────┐
│           Human Supervisor Review & Governance           │
│   • Inspects physical photos and worker logs             │
│   • Reviews advisory AI confidence & indicators          │
│   • RENDERS BINDING VERIFICATION DECISION                │
└────────────────────────────┬─────────────────────────────┘
                             │
              ┌──────────────┴──────────────┐
              ▼                             ▼
       [ POST /verify ]              [ POST /reject ]
```

### Strict Architectural Guardrails
1. **Advisory Only:** AI scores and detected change strings assist the supervisor in spotting anomalies but possess **zero authority**.
2. **No Autonomous Approvals:** An AI score of 0.99 can never automatically verify a resolution or resolve an incident.
3. **No Autonomous Rejections:** An AI score of 0.10 can never automatically reject an assignment.
4. **No Category / Status Mutation:** Vision analysis can never mutate `Incident.category`, `Report.category`, or `Report.status`.

---

## 11. Concurrency, Atomicity & Conflict Resolution

### 11.1 Concurrency Scenarios & Protections

| Concurrency Scenario | Potential Hazard | Architectural Mitigation | HTTP Status |
| :--- | :--- | :--- | :---: |
| **Dual Supervisor Verification** | Two supervisors verify the same resolution simultaneously. | Atomic MongoDB conditional update: `{ _id: resolutionId, verificationStatus: 'pending_supervisor' }`. Second request matches 0 documents. | `409 Conflict` |
| **Simultaneous Verify & Reject** | Supervisor A verifies while Supervisor B rejects. | First write acquires state transition atomically. Second write fails precondition check. | `409 Conflict` |
| **Reject while Worker Submits** | Supervisor rejects just as worker attempts duplicate submission. | Worker submission already blocked if status is not `in_progress`. Rejection atomically sets `rework_required`. | `409 Conflict` |
| **Stale Resolution Verification** | Supervisor verifies an older resolution after rework has already occurred. | Query filters strictly on `verificationStatus: 'pending_supervisor'`. | `409 Conflict` |

### 11.2 Transaction & Compensation Pattern
All M4C.4 verification operations must utilize `executeWithTransactionOrFallback`:
- **Transactional Path:** 
  1. Update `Resolution.verificationStatus` (`'verified'` or `'rejected_by_supervisor'`).
  2. If verified: Update `Incident.status = 'resolved'`, `Incident.resolvedAt = Date.now()`.
  3. If rejected: Update `Assignment.status = 'rework_required'`.
  4. Write `IncidentAudit` record.
- **Fallback Compensation Path:** If any step fails on standalone MongoDB, compensating rollbacks revert preceding mutations before returning the error.

---

## 12. Audit Trail & Governance Logging

M4C.4 operations append structured, immutable records to [`IncidentAudit.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/IncidentAudit.js).

### 12.1 Audit Schema for M4C.4 Events

```javascript
// 1. Resolution Verified
{
  incidentId: incident._id,
  actorId: req.user._id,
  actorRole: req.user.role, // 'supervisor' | 'authority' | 'admin'
  action: 'resolution_verified',
  beforeState: {
    verificationStatus: 'pending_supervisor',
    incidentStatus: 'in_progress'
  },
  afterState: {
    resolutionId: resolution._id,
    verificationStatus: 'verified',
    incidentStatus: 'resolved',
    verifiedAt: new Date(),
    verificationNotes: req.body.verificationNotes || null
  },
  reason: 'Resolution verified by municipal supervisor; incident resolved'
}

// 2. Resolution Rejected / Rework Requested
{
  incidentId: incident._id,
  actorId: req.user._id,
  actorRole: req.user.role,
  action: 'resolution_rejected',
  beforeState: {
    resolutionId: resolution._id,
    verificationStatus: 'pending_supervisor',
    assignmentStatus: 'work_completed'
  },
  afterState: {
    resolutionId: resolution._id,
    verificationStatus: 'rejected_by_supervisor',
    assignmentStatus: 'rework_required',
    reworkReason: req.body.reason
  },
  reason: `Work rejected by supervisor: ${req.body.reason}`
}
```

---

## 13. Proposed API Design (M4C.4 Contract)

### 13.1 `GET /api/resolutions/pending`
- **Roles:** `supervisor`, `authority`, `admin`
- **Purpose:** Lists all resolutions awaiting supervisor verification.
- **Query Parameters:** `department`, `priority`, `page`, `limit`.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "data": [ /* Array of enriched pending resolution objects */ ],
    "pagination": { "total": 12, "page": 1, "pages": 1 }
  }
  ```

### 13.2 `GET /api/resolutions/:id`
- **Roles:** `supervisor`, `authority`, `admin`, `field_worker` (submitter only)
- **Purpose:** Retrieves complete resolution details, Before/After image URLs, assignment instructions, worker logs, and AI advisory data.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "data": {
      "resolution": { /* Resolution Document */ },
      "incident": { /* Incident Reference */ },
      "assignment": { /* Assignment Reference */ },
      "auditTrail": [ /* Verification History */ ]
    }
  }
  ```

### 13.3 `POST /api/resolutions/:id/verify`
- **Roles:** `supervisor`, `authority`, `admin`
- **Purpose:** Approves completed field work and transitions incident to resolved.
- **Request Body:**
  ```json
  {
    "verificationNotes": "Inspected on-site; water valve replacement conforms to municipal engineering standard WS-402."
  }
  ```
- **State Changes:**
  - `Resolution.verificationStatus`: `pending_supervisor` $\rightarrow$ `verified`
  - `Incident.status`: `in_progress` $\rightarrow$ `resolved`
  - `Incident.resolvedAt`: `Date.now()`
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Resolution verified successfully. Incident marked as resolved.",
    "data": {
      "resolution": { /* Updated Resolution */ },
      "incident": { /* Updated Incident */ }
    }
  }
  ```

### 13.4 `POST /api/resolutions/:id/reject`
- **Roles:** `supervisor`, `authority`, `admin`
- **Purpose:** Rejects submitted work and dispatches assignment back to worker for corrective rework.
- **Request Body:**
  ```json
  {
    "reason": "Cold-mix asphalt patch was not compacted level with curb line. Re-excavate edges and compact with vibratory roller."
  }
  ```
- **Validation:** `reason` is required (minimum 10 characters, maximum 2000 characters).
- **State Changes:**
  - `Resolution.verificationStatus`: `pending_supervisor` $\rightarrow$ `rejected_by_supervisor`
  - `Assignment.status`: `work_completed` $\rightarrow$ `rework_required`
  - `Incident.status`: remains `in_progress`
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Resolution rejected. Work order returned to field worker for rework.",
    "data": {
      "resolution": { /* Updated Resolution */ },
      "assignment": { /* Updated Assignment */ }
    }
  }
  ```

---

## 14. Frontend Integration Boundary

```
┌────────────────────────────────────────────────────────────────────────┐
│                   Future Desktop Supervisor Portal                     │
│ ┌────────────────────────────────────────────────────────────────────┐ │
│ │ Pending Verification Queue                                         │ │
│ │ • List of submitted tasks with department/priority filters        │ │
│ ├────────────────────────────────────────────────────────────────────┤ │
│ │ Verification Review Workspace                                      │ │
│ │ • Side-by-Side Before/After Photo Comparison                      │ │
│ │ • Worker Completion Summary & Materials Log                        │ │
│ │ • AI Advisory Change Detection Score & Notes                       │ │
│ │ • Direct "Verify & Resolve" and "Request Rework" Action Buttons     │ │
│ └────────────────────────────────────────────────────────────────────┘ │
└────────────────────────────────────────────────────────────────────────┘
```

- **M4C.4 Backend Scope:** Delivers the REST API layer (`/api/resolutions/*`), validation, transactions, and audit records.
- **Future Frontend Scope:** Consumes M4C.4 endpoints in the Authority/Supervisor Dashboard with interactive side-by-side photo comparison viewers.

---

## 15. M4C.6 Citizen Verification & Feedback Boundary

M4C.4 deliberately leaves clean interfaces for **Phase 4C Milestone M4C.6 (Citizen Verification & Closure)**:
- `Resolution.citizenFeedback.status` remains `'pending'`.
- `Resolution.closureStatus` remains `'open'`.
- In M4C.6, citizens receive notifications of verified resolutions, inspect Before/After evidence, and submit confirmation (`confirmed` $\rightarrow$ `closureStatus = 'closed'`) or dispute (`disputed` $\rightarrow$ municipal dispute queue).
- M4C.4 does **not** hardcode automatic closures or fixed dispute cycles.

---

## 16. Comprehensive Security Review

1. **Authentication & Token Validation:** Every resolution route requires valid JWT Bearer authentication (`protect` middleware).
2. **Horizontal Privilege Escalation (ID Enumeration):** Direct access to `GET /api/resolutions/:id` is checked against user role. Field workers can only view resolutions they authored; unauthorized workers receive `403 Forbidden`.
3. **Privilege Boundary Protection:** Citizens and Field Workers attempting to call `/verify` or `/reject` are blocked at route middleware level (`authorize('supervisor', 'authority', 'admin')`).
4. **State Machine Hijacking:** Conditional updates prevent skipping states (e.g. attempting to verify an assignment that has not submitted a resolution returns `409 Conflict`).
5. **No Blind Trust in AI:** The system rejects any API payload attempting to supply synthetic automated verification flags; verification decisions require authenticated human supervisor signatures.

---

## 17. Comprehensive Test Strategy for M4C.4

A targeted test suite (`server/tests/resolutionVerification.test.js`) will validate:

```
1. Authorization & RBAC
   ├── 401 Unauthorized for unauthenticated requests
   ├── 403 Forbidden for Citizen attempting to verify or reject
   ├── 403 Forbidden for Field Worker attempting to verify or reject
   ├── 403 Forbidden for Field Worker viewing another worker's resolution
   └── 200 OK for Supervisor, Authority, and Admin performing verification/rejection

2. Verification Workflow (POST /api/resolutions/:id/verify)
   ├── Transitions Resolution verificationStatus: pending_supervisor -> verified
   ├── Atomically transitions Incident status: in_progress -> resolved
   ├── Preserves Assignment status as work_completed
   ├── Preserves Report.status and Report.category unmodified
   ├── Creates resolution_verified and incident_resolved IncidentAudit records
   └── Rejects duplicate verification with 409 Conflict

3. Rejection & Rework Workflow (POST /api/resolutions/:id/reject)
   ├── Requires non-empty reason (min 10 chars); rejects missing reason with 400
   ├── Transitions Resolution verificationStatus: pending_supervisor -> rejected_by_supervisor
   ├── Atomically transitions Assignment status: work_completed -> rework_required
   ├── Preserves Incident status as in_progress (does NOT resolve)
   ├── Creates resolution_rejected IncidentAudit record
   └── Permits field worker to restart work on assignment (rework_required -> in_progress)

4. Concurrency & Atomicity
   ├── Dual concurrent verification requests result in exactly 1 success and 1 409 Conflict
   └── Simulated database failure during verification triggers rollback compensation

5. Queue & Retrieval (GET /api/resolutions/pending & GET /api/resolutions/:id)
   ├── Correctly lists only resolutions in pending_supervisor status
   ├── Supports department and priority filtering
   └── Projects sanitized incident context without exposing citizen PII
```

---

## 18. Architectural Risks & Recommendations

| Risk | Impact | Architectural Recommendation |
| :--- | :--- | :--- |
| **1. Stale Verification Race** | Supervisor approves a task after an admin reassigned it or worker submitted rework. | Enforce strict conditional query checking `Resolution.verificationStatus === 'pending_supervisor'` and `Assignment.status === 'work_completed'`. |
| **2. Missing Rejection Instructions** | Supervisor rejects work without actionable instructions, stranding the field worker. | Enforce schema and validation requirement for `reason` ($\ge 10$ characters) on `POST /reject`. |
| **3. Accidental Report Mutation** | Developer mistakenly updates linked citizen `Report.status = 'resolved'` during incident verification. | Strictly isolate Report mutations; enforce architectural invariant via regression tests. |
| **4. AI Automation Drift** | Future developers attempt to auto-verify tasks when AI confidence $> 0.95$. | Enforce human-in-the-loop requirement at the service layer; keep AI fields purely informative in `aiVerificationAssistance`. |

---

## 19. Implementation Sequence for M4C.4

1. **Step 1 — Resolution Service Extension (`server/src/services/resolutionService.js`):**
   - Implement `getPendingResolutions(filters, pagination)`
   - Implement `getResolutionById(id, user)`
   - Implement `verifyResolution(id, data, user)` with atomic incident resolution
   - Implement `rejectResolution(id, data, user)` with assignment rework dispatch
2. **Step 2 — Resolution Controller Layer (`server/src/controllers/resolutionController.js`):**
   - Implement HTTP handlers and express-validator error wrappers.
3. **Step 3 — Resolution Routes & Express Wiring (`server/src/routes/resolutionRoutes.js`):**
   - Mount `/api/resolutions` in `server/src/app.js` with `protect` and role-based `authorize` middleware.
4. **Step 4 — Automated Test Suite Execution:**
   - Implement `server/tests/resolutionVerification.test.js`.
   - Validate full backend suite (13+ suites), AI pytest (92 tests), and frontend build.

---

## 20. Final Gate Verdict

```
================================================================================
                    FINAL M4C.4 ARCHITECTURE GATE VERDICT:
                       READY FOR M4C.4 IMPLEMENTATION
================================================================================
```

The CivicSense codebase, data models, invariant boundaries, and audit logging structures are completely aligned and verified across M4C.1–M4C.3. The architecture for Supervisor / Authority Resolution Verification is fully specified, secure, and ready for immediate implementation.
