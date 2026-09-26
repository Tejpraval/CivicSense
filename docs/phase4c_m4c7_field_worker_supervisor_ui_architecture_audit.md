# CivicSense Phase 4C — Milestone M4C.7 Architecture & Implementation Audit
## Operational Frontend for Field Operations Lifecycle (Field Worker & Supervisor UI)

**Document Version:** 1.0.0  
**Status:** COMPLETE / APPROVED  
**Date:** September 2026  
**Repository Branch:** `develop`  
**Git HEAD:** `a254b86`  
**Milestone:** Phase 4C Milestone M4C.7 (Operational UI for Field Operations)

---

## 1. Executive Summary

Milestone **M4C.7** delivers the operational frontend user interface for the complete municipal field operations lifecycle in CivicSense. Following the backend completion of M4C.1–M4C.5 and the citizen verification frontend in M4C.6, M4C.7 bridges the gap between field execution and municipal oversight.

### The Operational Lifecycle:
```
Citizen Report / Incident Candidate
       ↓
Incident Confirmed (Authority / Admin)
       ↓
Work Order Assignment Dispatched (POST /api/incidents/:id/assignments)
       ↓
Field Worker Accepts Task (POST /api/assignments/:id/accept)
       ↓
Field Worker Starts On-Site Work (POST /api/assignments/:id/start)
       ↓
Field Worker Captures & Uploads Photographic Evidence (POST /api/assignments/:id/evidence)
       ↓
Field Worker Submits Resolution (POST /api/assignments/:id/resolution)
       ↓
Supervisor Reviews in Verification Queue (GET /api/resolutions/pending)
       ↓
Vision AI Advisory Assessment (POST /api/resolutions/:id/analyze-vision) [Advisory Only]
       ↓
Supervisor Decision:
  ├── REJECT / REWORK (POST /api/resolutions/:id/reject) ──→ Assignment = rework_required (Worker re-uploads & resubmits)
  └── VERIFY (POST /api/resolutions/:id/verify) ──────────→ Incident = resolved, Resolution = verified
                                                                ↓
                                                    Citizen Reviews (M4C.6 Frontend)
                                                      ├── CONFIRM ──→ Resolution & Incident Closed
                                                      └── DISPUTE ──→ Incident = investigating
```

### Audit Invariants & Constraints:
1. **AUDIT-ONLY Milestone:** No production code, backend APIs, AI models, or existing frontend components have been modified during this audit.
2. **Conformity to Existing Backend:** All UI forms, buttons, states, and transitions adhere strictly to the established REST APIs implemented and tested across M4C.3, M4C.4, M4C.5, and M4C.6.
3. **Citizen UI Protection:** The citizen-side resolution review, feedback, confirmation, and dispute UI delivered in M4C.6 (`CitizenResolutionCard.jsx`, `ReportDetail.jsx`) remains 100% intact and functional.
4. **AI is Strictly Advisory:** Multimodal Vision AI comparative assessments are presented as advisory assistance; final verification is solely performed by authorized supervisors/authorities.
5. **Private Evidence Streaming:** Images are served through authenticated streams (`AuthenticatedImage.jsx`) with Bearer tokens; JWT tokens are never exposed in query parameters.

---

## 2. Current Frontend & Backend Architecture

### 2.1 Technology Stack Baseline
- **Frontend Framework:** React 19.2.8 with Vite 8.3.0 (`frontend/src/`)
- **Routing:** `react-router-dom` v7.18.4
- **State & Auth:** `AuthContext.jsx` supplying `user` (`{ _id, name, email, role, token }`), `isAuthenticated`, `login`, `logout`
- **Route Protection:** `ProtectedRoute.jsx` with `allowedRoles` array filtering
- **UI Design System:** Vanilla CSS design tokens in `index.css` (primary brand blues, surface slates, semantic status badges, modals, cards, touch-friendly targets)
- **Icons:** `lucide-react` v1.46.0
- **Secure Image Component:** `AuthenticatedImage.jsx` streaming binary WebP files into object URLs with authentication headers.

### 2.2 Backend Service Baseline
- **Runtime:** Node.js / Express 4
- **Database:** MongoDB / Mongoose with atomic Counter sequences (`ASN-YYYY-XXXX`, `INC-YYYY-XXXX`)
- **Image Pipeline:** Multer $\to$ Sharp WebP conversion $\to$ Private storage `uploads/private/resolutions/`
- **Current Automated Test Suite:** 212 backend integration tests across 18 test suites + 99 pytest AI validation tests.

---

## 3. Existing Backend Contract Verification

All required endpoints for M4C.7 are implemented, verified, and operational on `develop`. The frontend must adhere precisely to these verified schemas.

### 3.1 Work Order Assignments API (`server/src/routes/assignmentRoutes.js` & `incidentRoutes.js`)

| Method | Endpoint | Allowed Roles | Request Body / Query | Success Response | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/incidents/:id/assignments` | `authority`, `supervisor`, `admin` | `{ department, assignedWorkerId, priority, instructions, scheduledDate, dueDate }` | `{ success: true, data: assignment }` | `201 Created` |
| `GET` | `/api/incidents/:id/assignments` | `authority`, `supervisor`, `admin` | None | `{ success: true, data: assignment[] }` | `200 OK` |
| `GET` | `/api/assignments/my-tasks` | `field_worker` | Query: `status`, `priority`, `page`, `limit` | `{ success: true, data: assignment[], pagination: { total, page, pages } }` | `200 OK` |
| `GET` | `/api/assignments/:id` | `field_worker` (assigned), `supervisor`, `authority`, `admin` | None | `{ success: true, data: assignment, resolution: resolution \| null }` | `200 OK` |
| `POST` | `/api/assignments/:id/accept` | `field_worker` (assigned) | Empty | `{ success: true, data: assignment, message: 'Assignment accepted' }` | `200 OK` |
| `POST` | `/api/assignments/:id/start` | `field_worker` (assigned) | Empty | `{ success: true, data: assignment, message: 'Assignment started' }` | `200 OK` |
| `POST` | `/api/assignments/:id/evidence` | `field_worker` (assigned), `admin` | Multipart: `type` (`before` \| `after`), `caption` (optional), `images` (1–3 files) | `{ success: true, data: { assignmentId, evidenceDraft }, message }` | `201 Created` |
| `GET` | `/api/assignments/:id/evidence/:filename` | `field_worker` (assigned), `supervisor`, `authority`, `admin` | None (Auth header required) | Binary WebP stream (`image/webp`) | `200 OK` |
| `POST` | `/api/assignments/:id/resolution` | `field_worker` (assigned) | `{ summary, beforeImages?, afterImages? }` | `{ success: true, data: { resolution, assignment }, message }` | `201 Created` |

### 3.2 Resolution & Verification API (`server/src/routes/resolutionRoutes.js`)

| Method | Endpoint | Allowed Roles | Request Body / Query | Success Response | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/resolutions/pending` | `supervisor`, `authority`, `admin` | Query: `department`, `priority`, `page`, `limit` | `{ success: true, data: resolution[], pagination: { total, page, pages } }` | `200 OK` |
| `GET` | `/api/resolutions/:id` | `field_worker` (submitter), `supervisor`, `authority`, `admin`, linked `citizen` | None | `{ success: true, data: { resolution, incident, assignment, auditTrail } }` | `200 OK` |
| `POST` | `/api/resolutions/:id/verify` | `supervisor`, `authority`, `admin` | `{ verificationNotes?: string }` | `{ success: true, data: { resolution, incident }, message }` | `200 OK` |
| `POST` | `/api/resolutions/:id/reject` | `supervisor`, `authority`, `admin` | `{ reason: string }` | `{ success: true, data: { resolution, assignment }, message }` | `200 OK` |
| `POST` | `/api/resolutions/:id/analyze-vision` | `supervisor`, `authority`, `admin` | None | `{ success: true, data: { resolutionId, aiVerificationAssistance }, message }` | `200 OK` |
| `GET` | `/api/resolutions/:id/images/:filename` | `field_worker`, `supervisor`, `authority`, `admin`, linked `citizen` | None (Auth header required) | Binary WebP stream (`image/webp`) | `200 OK` |
| `GET` | `/api/resolutions/report/:reportId` | `citizen` (owner), `supervisor`, `authority`, `admin` | None | `{ success: true, data: { resolution, incident, message } }` | `200 OK` |
| `POST` | `/api/resolutions/:id/confirm` | `citizen` (owner) | `{ feedbackRating?: number, comments?: string }` | `{ success: true, data: { resolution, incident }, message }` | `200 OK` |
| `POST` | `/api/resolutions/:id/dispute` | `citizen` (owner) | `{ disputeReason: string }` | `{ success: true, data: { resolution, incident }, message }` | `200 OK` |

### 3.3 Domain Enums & Schema Data Invariants

#### Assignment Statuses (`Assignment.js`):
- `assigned`: Created by municipal authority, awaiting field worker acceptance.
- `accepted`: Field worker acknowledged assignment, ready for travel / staging.
- `in_progress`: Field worker arrived on-site, work underway, draft evidence enabled.
- `work_completed`: Field worker submitted work notes and resolution; awaiting supervisor verification.
- `rework_required`: Supervisor rejected resolution; assignment returned to worker for remediation.
- `cancelled`: Revoked by municipal authority.

#### Resolution Verification Statuses (`Resolution.js`):
- `pending_supervisor`: Newly submitted by worker or resubmitted after rework.
- `verified`: Approved by municipal supervisor/authority $\to$ marks `Incident.status = resolved`.
- `rejected_by_supervisor`: Rejected with mandatory reason $\to$ marks `Assignment.status = rework_required`.

#### Citizen Feedback Statuses (`Resolution.js`):
- `pending`: Awaiting citizen confirmation or dispute.
- `confirmed`: Citizen approved repair quality $\to$ marks `closureStatus = closed`.
- `disputed`: Citizen reported incomplete repair $\to$ marks `Incident.status = investigating`.
- `closed_by_policy`: Auto-closed if no citizen dispute within timeout window.

---

## 4. Field Worker UI Requirements

The Field Worker UI is designed to be lean, task-oriented, and highly usable on mobile handheld devices.

### 4.1 Field Worker Dashboard (`/field/tasks`)
- **Route:** `ROUTES.FIELD_TASKS` (`/field/tasks`)
- **Access:** `field_worker`, `admin`
- **Features:**
  - **Quick Status Tabs:** `All`, `Active Tasks` (`assigned`, `accepted`, `in_progress`, `rework_required`), `Completed` (`work_completed`).
  - **Task Cards:**
    - Assignment Reference (`ASN-2026-XXXX`) with priority badge (`critical`, `high`, `medium`, `low`).
    - Incident Title & Category badge.
    - Assigned Department & Scheduled / Due Dates.
    - Location / Address with visual pin.
    - Primary Action Button contextual to status (e.g. "Accept Task", "Start Work", "Upload & Submit", "View Submitted").
  - **Empty States:** Friendly empty state when no tasks are assigned.

### 4.2 Field Worker Task Detail (`/field/tasks/:id`)
- **Route:** `ROUTES.FIELD_TASK_DETAIL` (`/field/tasks/:id`)
- **Access:** Assigned `field_worker`, `supervisor`, `authority`, `admin`
- **Sections:**
  1. **Header & Context:** Reference ID, Status badge, Priority badge, Incident reference link.
  2. **Work Order Instructions:** Assigned department, detailed dispatcher instructions, due dates.
  3. **Location Card:** Incident title, full address, coordinates if available.
  4. **Rework Alert Banner (if `status === 'rework_required'`):** Prominently displays Supervisor Rejection Reason and timestamp to guide corrective work.
  5. **Draft Evidence Studio (if `status === 'in_progress'` or `'rework_required'`):**
     - Separate sections for **Before Work** and **After Work** photos.
     - Maximum 3 images per category.
     - Drag-and-drop or mobile camera file picker.
     - Draft image previews rendered via `AuthenticatedImage` with delete/remove options.
  6. **Resolution Submission Form:**
     - Work Completion Summary textarea ($\ge 1$ char, $\le 2000$ chars).
     - Submit button triggers `POST /api/assignments/:id/resolution`.
     - Confirmation modal to prevent accidental submissions.
  7. **Submitted Resolution View (if `status === 'work_completed'`):**
     - Read-only display of submitted summary, before/after evidence photos, and current supervisor verification status.

---

## 5. Supervisor UI Requirements

The Supervisor UI provides operational oversight, verification queue management, and resolution review.

### 5.1 Supervisor Verification Queue (`/supervisor/verifications`)
- **Route:** `ROUTES.SUPERVISOR_VERIFICATIONS` (`/supervisor/verifications`)
- **Access:** `supervisor`, `authority`, `admin`
- **Features:**
  - **Filtering & Search:** Filter by Department, Priority, and Verification Status (`pending_supervisor`, `verified`, `rejected_by_supervisor`).
  - **Resolution Cards / Table:**
    - Resolution Reference ID & Incident Title.
    - Assigned Department & Submitting Field Worker name.
    - Submission Date & Current Cycle number.
    - Vision AI Quick Status indicator (e.g. `Plausible Fix`, `Degraded`, `Pending`).
    - Action button linking to Resolution Detail.
  - **Badge Counter:** Real-time count of pending resolutions.

### 5.2 Supervisor Resolution Verification Detail (`/supervisor/verifications/:id`)
- **Route:** `ROUTES.SUPERVISOR_VERIFICATION_DETAIL` (`/supervisor/verifications/:id`)
- **Access:** `supervisor`, `authority`, `admin`
- **Sections:**
  1. **Incident & Assignment Header:** Incident reference, category, priority, field worker name, submission timestamp.
  2. **Field Worker Work Summary:** Complete summary text submitted by field technician.
  3. **Side-by-Side Photographic Evidence Gallery:**
     - Left column: Before Work Photos (up to 3).
     - Right column: After Work Photos (up to 3).
     - Lightbox preview on click.
  4. **Vision AI Comparative Assessment Panel (Details in Section 6).**
  5. **Submission History Timeline:** For rework cycles ($cycle > 1$), shows previous submission summaries, evidence, and supervisor rejection reasons.
  6. **Supervisor Action Toolbar:**
     - **Verify Resolution Button:** Opens modal with optional verification notes $\to$ executes `POST /api/resolutions/:id/verify`.
     - **Reject / Request Rework Button:** Opens modal with mandatory rejection reason $\to$ executes `POST /api/resolutions/:id/reject`.
     - **State Lock:** Action buttons disabled if resolution is already `verified` or closed.

---

## 6. Vision-Assisted Verification UI

The Vision AI integration leverages the M4C.5 comparative intelligence model (`aiVerificationAssistance`).

### 6.1 UI Presentation Rules
1. **Advisory Banner:** "AI assistance is advisory. Final verification is performed by authorized personnel."
2. **Comparative Findings Display:**
   - **Fix Plausibility:** `Plausible Fix Detected` (Green) or `Inconclusive / Incomplete` (Amber).
   - **Model Confidence Score:** Visual progress bar / percentage (e.g. `88% confidence`).
   - **Quality & Usability:** Flags for low light, blurriness, or obstruction (`USABLE`, `DEGRADED`, `UNUSABLE`).
   - **Relevance & Contradictions:** Explicit highlight if contradiction or irrelevance is flagged by Vision AI.
   - **AI Summary Text:** Concise explanation of visual differences between Before and After images.
3. **Manual Re-Analysis Trigger:**
   - Button "Re-analyze with Vision AI" calls `POST /api/resolutions/:id/analyze-vision`.
   - Loading spinner during analysis.
4. **Graceful Degradation:**
   - If AI service is unavailable (`status: 'degraded'` or `'failed'`), display informative advisory card without disabling human verification or rejection controls.

---

## 7. Role & RBAC Matrix

| Route / Capability | Citizen | Field Worker | Supervisor | Authority | Admin |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **View My Reports** (`/reports`) | ✅ | ❌ | ❌ | ✅ (All) | ✅ (All) |
| **Submit Citizen Report** (`/reports/new`) | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Citizen Confirm/Dispute** (`CitizenResolutionCard`) | ✅ (Owner) | ❌ | ❌ | ❌ | ❌ |
| **Field Worker Dashboard** (`/field/tasks`) | ❌ | ✅ (Own) | ❌ | ❌ | ✅ |
| **Field Worker Detail** (`/field/tasks/:id`) | ❌ | ✅ (Assigned) | ✅ | ✅ | ✅ |
| **Accept / Start Task** | ❌ | ✅ (Assigned) | ❌ | ❌ | ❌ |
| **Upload Draft Evidence** | ❌ | ✅ (Assigned) | ❌ | ❌ | ✅ |
| **Submit Resolution** | ❌ | ✅ (Assigned) | ❌ | ❌ | ❌ |
| **Supervisor Queue** (`/supervisor/verifications`) | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Supervisor Detail** (`/supervisor/verifications/:id`) | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Verify / Reject Resolution** | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Trigger Vision AI Analysis** | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Authority Incident Console** (`/authority/incidents`) | ❌ | ❌ | ✅ | ✅ | ✅ |
| **Dispatch Work Assignment** | ❌ | ❌ | ✅ | ✅ | ✅ |

---

## 8. Frontend Routing Architecture

### 8.1 Route Constants (`frontend/src/constants/routes.js`)
```javascript
export const ROUTES = {
  HOME: '/',
  LOGIN: '/login',
  REGISTER: '/register',
  REPORTS: '/reports',
  CREATE_REPORT: '/reports/new',
  REPORT_DETAIL: (id = ':id') => `/reports/${id}`,
  AUTHORITY_INCIDENTS: '/authority/incidents',
  AUTHORITY_INCIDENT_DETAIL: (id = ':id') => `/authority/incidents/${id}`,
  
  // Field Operations Routes (M4C.7)
  FIELD_TASKS: '/field/tasks',
  FIELD_TASK_DETAIL: (id = ':id') => `/field/tasks/${id}`,
  
  // Supervisor Verification Routes (M4C.7)
  SUPERVISOR_VERIFICATIONS: '/supervisor/verifications',
  SUPERVISOR_VERIFICATION_DETAIL: (id = ':id') => `/supervisor/verifications/${id}`
};
```

### 8.2 Navigation Bar Updates (`frontend/src/components/layout/Navbar.jsx`)
- **Field Worker Role:** Displays "My Tasks" (`/field/tasks`) with active task counter.
- **Supervisor Role:** Displays "Verification Queue" (`/supervisor/verifications`) and "Incidents" (`/authority/incidents`).
- **Authority / Admin Role:** Displays "Incidents", "Verification Queue", and "All Reports".
- **Citizen Role:** Displays "My Reports" and "New Report" (Unchanged).

---

## 9. Desktop vs Responsive Ownership

| Role / Scope | Primary Engineer | Responsibilities |
| :--- | :--- | :--- |
| **Desktop / Core Architecture** | **Caleb** | • Service integrations (`assignmentService.js`, `resolutionService.js`)<br>• Core page templates & data fetching<br>• Desktop layout ($1024\text{px}+$)<br>• Modal dialogs & business validation logic |
| **Mobile / Responsive UX** | **Sai** | • Mobile touch target optimization ($\ge 44\text{px}$)<br>• Viewport testing ($320\text{px}$, $375\text{px}$, $430\text{px}$, $768\text{px}$)<br>• Mobile camera `<input capture="environment" />` capture<br>• Bottom sticky action toolbar on mobile devices<br>• Touch-friendly evidence preview carousels / galleries |

---

## 10. Mobile Field Worker Usability Requirements

1. **Touch Target Sizing:** All buttons, file selectors, and interactive cards must adhere to a minimum touch target size of $44\text{px} \times 44\text{px}$.
2. **Camera Integration:** Evidence file upload inputs must include `accept="image/*"` and `capture="environment"` attributes on mobile viewports for instant camera access.
3. **Sticky Action Bar:** On viewports $< 768\text{px}$, the primary workflow button ("Accept Task", "Start Work", "Submit Resolution") is pinned in a sticky bottom toolbar for single-thumb accessibility.
4. **No Horizontal Scroll:** Tables and galleries collapse to stacked card views below $768\text{px}$.
5. **Network Resilience:** Loading states and error toast notifications provide immediate feedback on slow field cellular connections.

---

## 11. Data Minimization & Privacy

1. **Field Worker Views:** Contain only operational incident details (location, address, category, priority, work instructions). Citizen personally identifiable information (reporter email, reporter phone number, reporter name) is omitted from worker payloads.
2. **Token Security:** Bearer tokens are kept in memory and passed solely through HTTP `Authorization` headers. No JWT tokens appear in query parameters or image URLs.
3. **Draft Evidence Privacy:** Draft evidence endpoints verify worker ownership; draft images cannot be enumerated by third parties.

---

## 12. M4C.6 Regression Protection Checklist

- [x] Citizen `ReportDetail.jsx` continues to fetch and render active resolutions.
- [x] `CitizenResolutionCard.jsx` remains functional for resolution confirmation with star ratings.
- [x] Citizen dispute submission returns incident to `investigating` status as expected.
- [x] Authenticated streaming for citizen report images and resolution images remains functional.
- [x] Municipal authority incident lifecycle updates (`in_progress`, `resolved`, `closed`) operate without regression.

---

## 13. Exact Files Expected to Change During Implementation

### A. New Service Modules:
- `frontend/src/services/assignmentService.js` (My tasks, get assignment, accept, start, upload draft evidence, submit resolution)

### B. Updated Service Modules:
- `frontend/src/services/resolutionService.js` (Add `getPendingResolutions`, `getResolutionById`, `verifyResolution`, `rejectResolution`, `analyzeVision`)

### C. New Components:
- `frontend/src/components/field/FieldTaskCard.jsx`
- `frontend/src/components/field/FieldEvidenceUploader.jsx`
- `frontend/src/components/field/FieldSubmitResolutionModal.jsx`
- `frontend/src/components/supervisor/SupervisorVerificationCard.jsx`
- `frontend/src/components/supervisor/VisionAdvisoryPanel.jsx`
- `frontend/src/components/supervisor/SupervisorDecisionModal.jsx`

### D. New Pages:
- `frontend/src/pages/field/FieldTaskList.jsx`
- `frontend/src/pages/field/FieldTaskDetail.jsx`
- `frontend/src/pages/supervisor/SupervisorVerificationQueue.jsx`
- `frontend/src/pages/supervisor/SupervisorVerificationDetail.jsx`

### E. Modified Application Files:
- `frontend/src/App.jsx` (Add field and supervisor protected routes)
- `frontend/src/constants/routes.js` (Add route path definitions)
- `frontend/src/components/layout/Navbar.jsx` (Add role-conditional navigation links)

---

## 14. Testing Plan

1. **Frontend Role-Based Routing Tests:**
   - Verify unauthenticated users redirect to `/login`.
   - Verify citizens accessing `/field/tasks` or `/supervisor/verifications` redirect to `/reports`.
   - Verify field workers accessing `/authority/incidents` redirect to `/reports`.
2. **Field Worker Workflow Tests:**
   - Load tasks list $\to$ Click task $\to$ Accept $\to$ Start $\to$ Upload Before/After draft photos $\to$ Submit resolution.
   - Verify rework task flow: View rejection reason $\to$ Upload replacement evidence $\to$ Resubmit.
3. **Supervisor Workflow Tests:**
   - Load pending queue $\to$ View resolution detail $\to$ Review side-by-side photos $\to$ View Vision AI advisory panel $\to$ Trigger verify or reject.
4. **Mobile Responsiveness Verification:**
   - Test UI rendering across $320\text{px}$, $375\text{px}$, $430\text{px}$, $768\text{px}$, and $1024\text{px}$ viewports.
   - Test camera upload attributes on mobile browser agents.
5. **Backend Regression Testing:**
   - Run complete test suite (`npm test`) to guarantee zero backend regression across 212 tests.

---

## 15. Risks & Gaps Classification

| Item | Classification | Description | Mitigation Strategy |
| :--- | :---: | :--- | :--- |
| **Backend API Completeness** | **No Blocker** | All assignment, evidence, and verification REST APIs are fully implemented. | Use exact verified contracts. |
| **Private Image Streaming** | **P1** | Draft and submitted images require JWT authentication headers. | Reuse `AuthenticatedImage.jsx` for all evidence previews. |
| **Mobile Camera UX** | **P1** | Field workers need fast photo capture on mobile devices. | Include `capture="environment"` and large touch buttons. |
| **Offline Storage** | **P2** | Network drops in field might lose unsaved draft summary text. | Optional `localStorage` draft saving for textarea input. |

---

## 16. Out-of-Scope (Strict Invariants)

The following features are explicitly **OUT OF SCOPE** for M4C.7:
- Autonomous AI verification, rejection, or closure.
- Automatic worker assignment algorithms.
- Third-party map SDK integrations (e.g. Google Maps SDK).
- SMS or external push notification microservices.
- Custom chat or messaging systems between workers and citizens.
- Modifications to backend database models or REST route contracts.

---

## 17. Implementation Sequence

1. **Phase 1 (Services & Routes):**
   - Create `frontend/src/services/assignmentService.js`.
   - Extend `frontend/src/services/resolutionService.js` with supervisor verification functions.
   - Update `frontend/src/constants/routes.js` and `frontend/src/App.jsx`.
2. **Phase 2 (Field Worker UI — Desktop + Mobile):**
   - Build `FieldTaskList.jsx` and `FieldTaskCard.jsx`.
   - Build `FieldTaskDetail.jsx`, `FieldEvidenceUploader.jsx`, and `FieldSubmitResolutionModal.jsx`.
   - Apply Sai's mobile adaptations ($\ge 44\text{px}$ touch targets, sticky bottom action bar).
3. **Phase 3 (Supervisor UI — Desktop + Mobile):**
   - Build `SupervisorVerificationQueue.jsx` and `SupervisorVerificationCard.jsx`.
   - Build `SupervisorVerificationDetail.jsx`, `VisionAdvisoryPanel.jsx`, and `SupervisorDecisionModal.jsx`.
4. **Phase 4 (Navbar & UX Polish):**
   - Update `Navbar.jsx` with role-aware navigation links and badge indicators.
5. **Phase 5 (Testing & Validation):**
   - Validate full lifecycle: Citizen $\to$ Authority $\to$ Field Worker $\to$ Supervisor $\to$ Citizen.
   - Run frontend build (`npm run build`) and backend tests (`npm test`).

---

## 18. Final Verdict

# `READY FOR IMPLEMENTATION`

All backend REST APIs, data models, state transitions, security layers, and AI advisory endpoints required for the field operations and supervisor verification lifecycle are complete, verified, and tested on `develop`. The architecture plan for M4C.7 is sound and ready for implementation upon user approval.
