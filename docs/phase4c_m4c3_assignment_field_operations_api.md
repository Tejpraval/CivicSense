# Phase 4C — M4C.3: Assignment & Field Operations REST API Architecture & Implementation Report

**Milestone:** Phase 4C — M4C.3 REST API Layer for Assignment & Field Operations  
**Status:** Completed & Validated (100% Tests Passing)  
**Date:** September 2026  
**Author:** Backend Architecture & Integration Lead (Tej)

---

## 1. Overview & Primary Objective

Milestone M4C.3 implements the backend REST API layer for field work order dispatch, field worker task management, operational status progression, and resolution evidence submission.

### Core Architectural Invariant
$$\text{Report} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution} \neq \text{Verification} \neq \text{Closure}$$

> [!IMPORTANT]
> **Assignment completion and Resolution submission do not resolve the Incident.**
> When a field worker marks an assignment as `work_completed` and submits resolution evidence, `Incident.status` remains `open` / `in_progress`. The Resolution transitions to `verificationStatus: 'pending_supervisor'`. Formal resolution of the Incident occurs only when an authorized municipal supervisor verifies the completed work in subsequent milestones (M4C.6).

---

## 2. API Endpoints & Contracts

### 2.1 Dispatch Assignment (POST `/api/incidents/:id/assignments`)
- **Actor:** `authority`, `supervisor`, `admin`
- **Purpose:** Dispatches an operational work order for an existing incident.
- **Request Body:**
  ```json
  {
    "department": "Water Supply Board",
    "assignedWorkerId": "66f3a1b2c4d5e6f7a8b9c0d1", // optional
    "priority": "high", // optional: 'low', 'medium', 'high', 'critical'
    "instructions": "Excavate damaged 4-inch pipe section, replace connector, and repave.",
    "scheduledDate": "2026-09-28T09:00:00.000Z", // optional
    "dueDate": "2026-09-30T18:00:00.000Z" // optional
  }
  ```
- **Validation & Business Logic:**
  - Incident must exist and cannot be in `rejected` status.
  - If `assignedWorkerId` is provided, user must exist and have role `field_worker` (rejects non-workers with `422 Unprocessable Entity`).
  - Enforces single-active-assignment rule per incident (rejects duplicate active assignments with `409 Conflict`).
  - Generates atomic, concurrency-safe reference ID (`ASN-YYYY-XXXX`).
  - Atomically sets `Incident.activeAssignmentId` and logs `assignment_created` in `IncidentAudit`.
- **Response:** `201 Created`

### 2.2 List Incident Assignments (GET `/api/incidents/:id/assignments`)
- **Actor:** `authority`, `supervisor`, `admin`
- **Purpose:** Retrieves all historical and active assignments dispatched for an incident, along with resolution statuses.
- **Response:** `200 OK`

### 2.3 Field Worker My Tasks (GET `/api/assignments/my-tasks`)
- **Actor:** `field_worker` (strictly restricted from citizens and unauthorized roles)
- **Purpose:** Retrieves tasks assigned to the authenticated field worker.
- **Query Filters:** `status`, `priority`, `page`, `limit`.
- **Data Minimization (Zero PII Exposure):**
  - Populates only sanitized incident context (`referenceId`, `title`, `category`, `priority`, `location.address`, `location.coordinates`, `confirmedAt`, `createdAt`).
  - Strictly **NO** citizen PII is exposed (no citizen names, emails, phone numbers, account IDs, embeddings, AI prompts, or similarity internals).
- **Response:** `200 OK`

### 2.4 Get Assignment Details (GET `/api/assignments/:id`)
- **Actor:** `field_worker` (assigned worker only), `supervisor`, `authority`, `admin`.
- **Purpose:** Retrieves detailed work order specifications, location coordinates, instructions, and associated resolution.
- **Authorization Check:** Field workers attempting to access assignments assigned to another worker are rejected with `403 Forbidden`.
- **Response:** `200 OK`

### 2.5 Accept Assignment (POST `/api/assignments/:id/accept`)
- **Actor:** `field_worker` (assigned worker only)
- **Purpose:** Acknowledges receipt of work order.
- **State Transition:** `assigned` $\rightarrow$ `accepted`.
- **Validation:** Only assignments in `assigned` status can be accepted. Rejects repeated or invalid transitions with `409 Conflict`.
- **Audit:** Records `assignment_accepted` in `IncidentAudit`. Does not mutate `Incident.status` or `Report.status`.
- **Response:** `200 OK`

### 2.6 Start Assignment (POST `/api/assignments/:id/start`)
- **Actor:** `field_worker` (assigned worker only)
- **Purpose:** Marks initiation of on-site work execution.
- **State Transition:** `accepted` (or `rework_required`) $\rightarrow$ `in_progress`.
- **Validation:** Rejects invalid transitions (e.g. attempting to start from `assigned` without accepting first) with `409 Conflict`.
- **Audit:** Records `assignment_started` in `IncidentAudit`. Does not mutate `Incident.status` or `Report.status`.
- **Response:** `200 OK`

### 2.7 Complete Work & Submit Resolution (POST `/api/assignments/:id/resolution`)
- **Actor:** `field_worker` (assigned worker only)
- **Purpose:** Submits completion claims and Before/After resolution evidence metadata.
- **Request Body:**
  ```json
  {
    "summary": "Replaced ruptured 4-inch valve, pressurized at 60 PSI with zero leaks, and compacted cold-mix patch.",
    "beforeImages": [
      {
        "url": "/api/resolutions/res123/evidence/before-1.webp",
        "originalName": "pothole_leak_before.jpg",
        "mimeType": "image/webp",
        "size": 142000
      }
    ],
    "afterImages": [
      {
        "url": "/api/resolutions/res123/evidence/after-1.webp",
        "originalName": "pothole_leak_after.jpg",
        "mimeType": "image/webp",
        "size": 158000
      }
    ]
  }
  ```
- **State Transitions:**
  - `Assignment.status`: `in_progress` $\rightarrow$ `work_completed` (`completedAt = Date.now()`).
  - `Resolution`: Created with `verificationStatus: 'pending_supervisor'`, `citizenFeedback: { status: 'pending' }`, `closureStatus: 'open'`.
- **Safety Invariant:** `Incident.status` remains `in_progress` / `open`. `Report.status` remains untouched.
- **Audit:** Records `work_submitted` in `IncidentAudit`.
- **Response:** `201 Created`

---

## 3. RBAC Authorization Matrix

| Route | Method | Citizen | Field Worker | Supervisor | Authority | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| `/api/incidents/:id/assignments` | POST | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| `/api/incidents/:id/assignments` | GET | ❌ (403) | ❌ (403) | ✅ | ✅ | ✅ |
| `/api/assignments/my-tasks` | GET | ❌ (403) | ✅ (Own Only) | ❌ (403) | ❌ (403) | ❌ (403) |
| `/api/assignments/:id` | GET | ❌ (403) | ✅ (Assigned Only) | ✅ | ✅ | ✅ |
| `/api/assignments/:id/accept` | POST | ❌ (403) | ✅ (Assigned Only) | ❌ (403) | ❌ (403) | ❌ (403) |
| `/api/assignments/:id/start` | POST | ❌ (403) | ✅ (Assigned Only) | ❌ (403) | ❌ (403) | ❌ (403) |
| `/api/assignments/:id/resolution` | POST | ❌ (403) | ✅ (Assigned Only) | ❌ (403) | ❌ (403) | ❌ (403) |

---

## 4. Operational Lifecycles & State Transitions

```mermaid
stateDiagram-v2
    [*] --> assigned: Authority / Supervisor Dispatches
    assigned --> accepted: Worker Accepts (POST /accept)
    accepted --> in_progress: Worker Starts (POST /start)
    in_progress --> work_completed: Worker Submits Resolution (POST /resolution)
    rework_required --> in_progress: Worker Resumes Work (POST /start)
    assigned --> cancelled: Authority Cancels
    accepted --> cancelled: Authority Cancels
    in_progress --> cancelled: Authority Cancels
```

---

## 5. Transaction & Standalone Compensation Strategy

To ensure data consistency across clustered MongoDB instances and standalone development environments:
- **Clustered / Replica Sets:** Operations (`Assignment` creation + `Incident.activeAssignmentId` update + `IncidentAudit` log) run inside a MongoDB transaction session via `session.withTransaction()`.
- **Standalone MongoDB Fallback:** When replica sessions are unsupported, `executeWithTransactionOrFallback` employs compensating rollback:
  - If `Incident.activeAssignmentId` or `IncidentAudit` creation fails, the newly created `Assignment` document is deleted (`Assignment.deleteOne`).
  - If `Resolution` creation or `Assignment.status` update fails during work submission, the `Resolution` document is cleaned up and the assignment status is restored.

---

## 6. Security Boundaries & Zero PII Exposure

1. **No Citizen PII in Field Worker APIs:** The `getWorkerAssignments` service projects only the operational location address, geographic coordinates, priority, and reference ID. Submitter contact details and user IDs are strictly excluded.
2. **Public Registration Lockdown:** Public self-registration (`POST /api/auth/register`) strictly permits only the `citizen` role. Privileged accounts (`field_worker`, `supervisor`, `authority`, `admin`) cannot be self-registered.
3. **No Unauthenticated Access:** All assignment endpoints are protected behind JWT Bearer token authentication and role authorization middleware.

---

## 7. Test Coverage & Validation Results

- **Targeted M4C.3 Tests (`tests/fieldOperationsApi.test.js`):** **23/23 PASS**
  - Authentication & 401 unauthenticated enforcement.
  - Citizen 403 authorization blocks.
  - Authority, supervisor, and admin dispatch capabilities.
  - Field worker task scoping (worker 1 cannot see worker 2's tasks).
  - Strict status transitions (`assigned` $\rightarrow$ `accepted` $\rightarrow$ `in_progress` $\rightarrow$ `work_completed`).
  - Invalid transition rejections (409 Conflict).
  - Duplicate resolution submission prevention (409 Conflict).
  - Verification that `Incident.status` and `Report.status` remain completely unmodified during work execution and resolution submission.
- **Full Backend Jest Suite:** 12 Test Suites, **130/130 Tests PASS (100%)**
- **AI Services Python Suite:** `pytest` $\rightarrow$ **92/92 Tests PASS (100%)**
- **Frontend Production Build:** `npm run build` $\rightarrow$ **PASS (0 errors)**

---

## 8. Deferred Work for Subsequent Milestones

1. **M4C.4:** Field worker responsive mobile web UI and task card dashboard.
2. **M4C.5:** Dedicated Before/After image upload endpoint (`POST /api/assignments/:id/evidence`), WebP Sharp sanitization pipeline, and authenticated resolution image streaming.
3. **M4C.6:** Supervisor verification queue, evidence review approval/rejection endpoints, and citizen feedback/dispute workflow.
4. **M4C.7:** AI Before/After change detection assistant integration.
