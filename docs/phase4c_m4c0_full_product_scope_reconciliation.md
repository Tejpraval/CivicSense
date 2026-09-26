# CivicSense — M4C.0 Full Product Scope & Architecture Reconciliation Audit

**Milestone:** M4C.0 — Full Product Scope & Architecture Reconciliation  
**Project:** CivicSense (AI-Powered Civic Issue Intelligence & Resolution Platform)  
**Academic Program:** CSE339 Capstone Project-I (DD04::Software Engineering and Web Technologies)  
**Date:** September 26, 2026  
**Status:** COMPLETE (Read-Only Product & Architecture Audit)  
**Git Baseline:** `develop` (`b1eb270`, clean working tree, M4C.5 merged)  

---

## 1. Executive Summary & Audit Objective

The purpose of this milestone (**M4C.0**) is to conduct a systematic, read-only product scope reconciliation and architecture audit across the entire CivicSense repository prior to commencing milestone **M4C.6** (Citizen Resolution Verification, Feedback & Closure).

### Core Question:
> *"Does the currently implemented CivicSense system cover the complete product scope originally intended, or are there missing, forgotten, deferred, or only partially implemented capabilities?"*

### Key Audit Findings:
1. **Core Problem Statement & Innovation Maintained:**  
   The central architectural invariant $\text{Complaint} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution} \neq \text{Closure}$ has been faithfully implemented across the database, backend APIs, and AI layers.
2. **AI Decision-Support Boundary Strictly Preserved:**  
   AI services (Text Classification, CivicFix Agentic Workflow, Multimodal Vision Analysis, Spatial-Temporal Similarity, and Resolution Vision Comparison) operate strictly as **advisory decision-support tools**. No autonomous state mutation or closure authority exists in any AI path.
3. **Backend & AI Capabilities Near 100% Complete:**  
   Phases 1 through 4B, along with Phase 4C milestones M4C.1 through M4C.5, are complete and validated with **277 automated tests (178 Backend Jest + 99 AI Pytest)**.
4. **Targeted Gap Identified for M4C.6:**  
   The only remaining core operational gap in the backend is **Citizen Resolution Verification & Closure** (M4C.6), enabling citizens to inspect resolved evidence, submit satisfaction feedback, confirm resolution ($\to \text{closed}$), or dispute resolution ($\to \text{investigating}$).
5. **Frontend Integration Alignment:**  
   Citizen reporting (`CreateReport.jsx`, `MyReports.jsx`, `ReportDetail.jsx`) and Authority Incident Management (`IncidentList.jsx`, `IncidentDetail.jsx`, `CandidateReviewModal.jsx`, `SimilarityEvidenceDrawer.jsx`) are functional. Dedicated field-worker task execution and supervisor verification queues are fully covered by robust REST APIs and require frontend screen integration during UI finalization.
6. **Non-Essential Scope Discipline:**  
   External notification gateways (SMS/Email), third-party map SDKs, and complex administrative SaaS portals were never committed in the original MVP capstone scope and are correctly classified as **Optional Enhancements / Future Work**.

---

## 2. Git & Repository Baseline

- **Checked-out Branch:** `develop`
- **Origin Sync:** Up-to-date with `origin/develop`
- **Working Tree State:** Clean (0 unstaged changes, 0 untracked files)
- **Top Commits on `develop`:**
  - `b1eb270`: *Merge pull request #27 from Tejpraval/feature/phase4c-m4c5-evidence-vision-api*
  - `08632ee`: *fix(storage): ensure orphaned file cleanup on persistence failure*
  - `54fc8a4`: *feat(phase4c-m4c5): implement secure resolution evidence pipeline & vision-assisted field verification*
  - `f612ece`: *Merge pull request #26 from Tejpraval/feature/phase4c-m4c4-verification-api*
  - `794ab2a`: *fix(verification): harden state consistency checks and add pre-merge regression tests*

---

## 3. Complete Product Capability Inventory (Groups A to U)

```mermaid
flowchart TD
    subgraph A[Citizen Experience]
        C1[Auth & Profile] --> C2[Report Creation + Vision]
        C2 --> C3[Report Tracking & AI Reasoning]
        C3 --> C4[Resolution Verification & Feedback M4C.6]
    end

    subgraph B[Authority / Department]
        A1[Incoming Reports & AI Triaging] --> A2[Candidate Discovery & Similarity Linking]
        A2 --> A3[Incident Lifecycle & Prioritization]
        A3 --> A4[Work Order Dispatch ASN-YYYY-XXXX]
    end

    subgraph C[Field Operations & Supervisor]
        F1[Worker Task Queue & Accept/Start] --> F2[Draft Evidence Upload Before/After]
        F2 --> F3[Resolution Submission Cycle 1..N]
        F3 --> S1[Supervisor Verification Queue]
        S1 --> S2[Vision Comparative Analysis]
        S2 --> S3{Supervisor Decision}
        S3 -->|Verify| S4[Incident Resolved]
        S3 -->|Reject| S5[Rework Required]
    end

    C4 -.-> S4
    S4 --> C4
```

### Group A: Citizen Experience
- **Auth & Registration:** Self-registration restricted to `citizen` role (`authController.js`, `Register.jsx`, `Login.jsx`).
- **Report Submission:** Title, description, 6 canonical categories (`roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`), location coordinates, and photo evidence upload.
- **AI Feedback:** Real-time visibility into AI classification, confidence score, visual usability, and reasoning.
- **Report Tracking:** Chronological list (`MyReports.jsx`), detailed lifecycle timeline (`ReportDetail.jsx`), and parent incident linkage.
- **Verification & Feedback (M4C.6):** Viewing verified resolution photos, confirming fix, submitting 1–5 star rating, or submitting dispute reason.

### Group B: Authority Experience
- **Authority RBAC:** Role-based access for `authority` and `admin` with departmental scoping.
- **Incident Intelligence:** Real-time candidate retrieval using multi-factor similarity (semantic, spatial Haversine, temporal, category, visual corroboration).
- **Incident Clustering:** Explicit manual incident creation, linking secondary reports, unlinking false positives, designating primary reports.
- **Incident Governance:** Lifecycle status management (`open`, `investigating`, `in_progress`, `resolved`, `rejected`), manual priority overriding, department reassignment.
- **Audit Access:** Complete, immutable timeline of all incident actions stored in `IncidentAudit`.

### Group C: Field Worker Experience
- **Field Worker RBAC:** Dedicated `field_worker` role.
- **Task Management:** REST APIs for assigned tasks (`GET /api/assignments/my-tasks`), status progression (`assigned` $\to$ `accepted` $\to$ `in_progress`).
- **Evidence Collection:** Multi-file upload for Before and After images (`POST /api/assignments/:id/evidence`) stored in private storage with Sharp WebP transcoding and metadata sanitization.
- **Resolution Submission:** Formal submission (`POST /api/assignments/:id/resolution`) transferring draft evidence to `Resolution.currentSubmission`.
- **Rework Handling:** Automated transition to `rework_required` upon supervisor rejection, preserving historical submissions in `submissionHistory`.

### Group D: Supervisor Experience
- **Supervisor RBAC:** Dedicated `supervisor` role.
- **Verification Queue:** REST API (`GET /api/resolutions/pending`) retrieving unverified field resolutions within the supervisor's department.
- **Evidence Inspection:** Authenticated streaming endpoints for high-resolution Before/After evidence (`GET /api/resolutions/:id/evidence/:filename`).
- **AI Decision Support:** Dedicated Vision comparison endpoint (`POST /api/resolutions/:id/analyze-vision`) evaluating Before vs. After imagery for plausible fixes and contradiction signals.
- **Verification & Rejection:** State-guarded endpoints (`POST /verify`, `POST /reject`) updating Assignment, Incident, and Resolution entities atomically.

### Group E: Admin Experience
- **Admin RBAC:** System administrator bypass permissions across all departmental boundaries, assignments, resolutions, and audit queries.
- **Configuration & Maintenance:** Environment-driven settings, database index provisioning, and audit log inspection. (Complex SaaS multi-tenant admin portal is out of capstone scope).

### Group F: Report Management
- **Canonical Taxonomy:** 6 strict categories with root-cause precedence rules.
- **Status Lifecycle:** `submitted` $\to$ `in_review` $\to$ `linked` $\to$ `investigating` $\to$ `in_progress` $\to$ `resolved` $\to$ `rejected`.
- **Reference IDs:** Format `REP-YYYY-XXXX` via atomic `Counter` sequence generator.

### Group G: AI / CivicFix
- **Complaint Agent:** Extracts civic entities, intent, and location specificity.
- **Boundary Agent:** Validates civic jurisdiction and detects out-of-scope complaints (noise, property taxes, private property).
- **RAG Retrieval:** Local knowledge base search for municipal bylaws and guidelines.
- **Evidence Agents:** Evaluates sufficiency and consistency of citizen evidence.
- **Decision Agent & Safety Guards:** Deterministic rules preventing hallucinated classifications or invalid priority escalations.

### Group H: Vision AI
- **Model Framework:** Local vision evaluation (`qwen2.5-vl:7b`, `llama3.2-vision:11b`, `llava:7b`).
- **Visual Signals:** Usability status (`USABLE`, `UNUSABLE`, `IRRELEVANT`), category alignment, visual contradiction detection.
- **Resolution Analysis:** Before vs. After comparative analysis evaluating patch completion and visual anomalies.

### Group I: Incident Intelligence
- **Report $\neq$ Incident Separation:** Single incident groups multiple duplicate or related reports.
- **Candidate Ranking:** Composite scoring formula:
  $$\text{Score} = w_{\text{sem}} \cdot S_{\text{sem}} + w_{\text{geo}} \cdot S_{\text{geo}} + w_{\text{cat}} \cdot S_{\text{cat}} + w_{\text{vis}} \cdot S_{\text{vis}} - \text{Decay}_{\text{temp}}$$
- **Human-in-the-Loop:** All link/unlink/create decisions require authority officer confirmation.

### Group J: Assignment / Field Operations
- **Assignment Model:** Unique human-readable ID (`ASN-YYYY-XXXX`), instructions, priority, scheduled/due dates.
- **Status Progression:** `assigned` $\to$ `accepted` $\to$ `in_progress` $\to$ `work_completed` / `rework_required` / `cancelled`.

### Group K: Resolution & Evidence
- **Option C Evidence Pipeline:** Staged upload (`Assignment.evidenceDraft`) $\to$ Submission (`Resolution.currentSubmission`) $\to$ Archive (`Resolution.submissionHistory`).
- **Private Storage:** Stored in `server/uploads/private/resolutions/` with strict authenticated streaming.

### Group L: Verification & Closure
- **Supervisor Verification:** Transitions `Resolution` to `verified`, `Assignment` to `work_completed`, and `Incident` to `resolved`.
- **Citizen Closure (M4C.6):** Citizen confirms resolution $\implies$ `Resolution.closureStatus = 'closed'`. Citizen disputes $\implies$ `Incident.status = 'investigating'`.

### Group M: Notifications / Communication
- **Status:** **OPTIONAL ENHANCEMENT / FUTURE WORK**.
- Real-time polling and status endpoints provide sufficient tracking without third-party email/SMS gateways.

### Group N: Maps & Geospatial
- **Status:** GeoJSON 2dsphere indexing and spatial distance calculations are fully operational in the backend. Visual interactive map widgets are optional UI enhancements.

### Group O: Search & Filtering
- **Status:** Complete in backend and frontend dashboards (filtering by status, category, department, priority, and date).

### Group P: Analytics & Reporting
- **Status:** Summary metrics and status counts exist in backend queries. Advanced BI dashboards are optional future extensions.

### Group Q: Security & RBAC
- **Status:** Complete. JWT authentication, strict role-based authorization, path traversal protections, Sharp MIME/magic byte transcoding, and private image streaming.

### Group R: Auditability
- **Status:** Complete. Structured, append-only `IncidentAudit` collection tracking every action, actor, timestamp, and diff metadata.

### Group S: Testing & Quality
- **Status:** Complete. 277 total automated tests (178 Jest, 99 Pytest) + ESLint clean + Vite production build pass.

### Group T: Deployment & Infrastructure
- **Status:** Configured for standard containerized or cloud deployment (Node.js/Express, MongoDB Atlas, FastAPI, Ollama).

### Group U: Documentation & Academic Deliverables
- **Status:** Comprehensive architecture audits and specifications available in `docs/` and `ai-services/evaluation/reports/`.

---

## 4. Required Feature Matrix

| Capability | Original Scope Status | Current Implementation | Integration Status | Test Status | Production Readiness | Classification | Evidence / File References | Required Action |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Citizen Registration & Login** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `authController.js`, `Register.jsx`, `Login.jsx` | None |
| **Citizen Report Submission** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `reportController.js`, `CreateReport.jsx`, `validate.js` | None |
| **Multimodal Photo Ingestion** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `upload.js`, `sharp`, `vision_analyzer.py` | None |
| **Citizen Report Tracking UI** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `MyReports.jsx`, `ReportDetail.jsx` | None |
| **AI Issue Classification & Priority** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `classify.py`, `classifier.py`, `aiService.js` | None |
| **CivicFix Agentic Workflow** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `civicfix.py`, `test_civicfix.py` | None |
| **Multimodal Vision Analysis** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `vision.py`, `vision_analyzer.py`, `test_vision_api.py` | None |
| **Candidate Incident Similarity Discovery** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `similarity.py`, `incidentController.js`, `CandidateReviewModal.jsx` | None |
| **Incident Clustering & Linking** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `incidentService.js`, `Incident.js`, `IncidentDetail.jsx` | None |
| **Incident Lifecycle Governance** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `incidentController.js`, `IncidentPriorityControl.jsx` | None |
| **Immutable Incident Audit Trail** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `IncidentAudit.js`, `incidentService.js` | None |
| **Work Assignment Dispatch (ASN)** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `Assignment.js`, `assignmentService.js`, `assignmentRoutes.js` | None |
| **Field Worker Task API & Status** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `assignmentController.js`, `assignmentFieldOperationsApi.test.js` | Connect to frontend UI in M4C.7 |
| **Secure Resolution Evidence Pipeline** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `upload.js`, `assignmentService.js`, `resolutionEvidenceApi.test.js` | None |
| **Supervisor Resolution Verification API** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `resolutionService.js`, `resolutionVerificationApi.test.js` | Connect to frontend UI in M4C.7 |
| **Vision-Assisted Evidence Comparison** | Explicitly planned | Complete | Fully integrated | Fully tested | Ready | CORE REQUIREMENT | `vision_analyzer.py`, `aiService.js`, `test_vision_resolution.py` | None |
| **Citizen Resolution Verification & Feedback** | Explicitly planned | Partial (Models ready, APIs/UI pending) | Partially integrated | Partially tested | Not ready | REQUIRED TO FINISH | `Resolution.js` (`citizenFeedback`), `phase4c_m4c2_data_models.md` | **Implement in M4C.6** |
| **Field Worker Mobile Web Screens** | Mentioned in UI plan | Partial (APIs complete, UI pending) | Standalone (APIs ready) | Fully tested (Backend) | Needs hardening | REQUIRED TO FINISH | `assignmentController.js`, `frontend/src/pages/` | Implement in M4C.7 |
| **Supervisor Verification Queue UI** | Mentioned in UI plan | Partial (APIs complete, UI pending) | Standalone (APIs ready) | Fully tested (Backend) | Needs hardening | REQUIRED TO FINISH | `resolutionController.js`, `frontend/src/pages/` | Implement in M4C.7 |
| **Email / SMS Notification Gateway** | Mentioned but not committed | Not implemented | N/A | N/A | N/A | OPTIONAL ENHANCEMENT | `README.md` Section 16 | Defer to post-capstone |
| **Interactive Map UI (Leaflet / Google Maps)** | Mentioned but not committed | Partial (Backend GeoJSON ready) | Standalone | Fully tested (Backend) | Ready | OPTIONAL ENHANCEMENT | `Incident.js`, `Report.js` (`location.coordinates`) | Defer / Optional UI add-on |
| **SaaS Admin Role & Department CRUD Portal** | Not found in scope | Partial (RBAC ready, UI static) | Fully integrated (RBAC) | Fully tested | Ready | NOT PART OF AGREED SCOPE | `User.js`, `authController.js` | Maintain existing RBAC |
| **Automated 7-Day Auto-Closure Policy Engine** | Not found in scope | Not implemented | N/A | N/A | N/A | NOT PART OF AGREED SCOPE | `phase4c_m4c4_architecture_audit.md` | Intentionally excluded |
| **BI Analytics & Spatial Heatmap Dashboard** | Mentioned as future | Not implemented | N/A | N/A | N/A | OPTIONAL ENHANCEMENT | `README.md` Section 32 | Defer to post-capstone |

---

## 5. Detailed Component Audits

### 5.1 Citizen Experience Audit
- **Registration / Login:** 100% complete. Restricted to `citizen` role.
- **Create Report:** 100% complete. Validated with client-side preview, Sharp preprocessing, AI classification suggestion, and GPS coordinates.
- **Tracking & AI Visibility:** 100% complete. Displays lifecycle progress bar, reference ID (`REP-YYYY-XXXX`), and AI reasoning drawer.
- **Resolution Verification (M4C.6):** Schema subdocument `citizenFeedback` is defined in `Resolution.js`. The REST endpoints (`POST /confirm`, `POST /dispute`) and frontend verification card on `ReportDetail.jsx` are scheduled for **M4C.6**.

### 5.2 Authority Experience Audit
- **Authentication & RBAC:** Complete. Restricts incident linking, status editing, and assignment creation to `authority` and `admin`.
- **Dashboard & Incident Triage:** `IncidentList.jsx` and `IncidentDetail.jsx` support status filtering, category filtering, priority adjustment, and candidate review.
- **Candidate Discovery & Linking:** Fully integrated via `CandidateReviewModal.jsx` and `SimilarityEvidenceDrawer.jsx`.
- **Audit Logging:** Every authority action writes a structured record to `IncidentAudit`.

### 5.3 Field Worker Experience Audit
- **Backend Lifecycle:** Complete. Endpoints exist for accepting assignments, starting field work, uploading Before/After draft evidence, and submitting resolutions.
- **Rework State Machine:** Verified. Supervisor rejection transitions assignment to `rework_required`, allowing fresh evidence drafts while preserving submission history.
- **Frontend UI:** Field worker UI screens are pending integration in M4C.7.

### 5.4 Supervisor Experience Audit
- **Backend Verification Flow:** Complete. Supervisors can query pending resolutions, inspect secure WebP Before/After evidence, trigger Vision comparative analysis, and execute verification or rejection.
- **Frontend UI:** Verification queue UI screen is pending integration in M4C.7.

### 5.5 Admin Experience Audit
- **RBAC Enforcement:** Admin role has cross-department authority across all endpoints.
- **Dedicated Admin Portal:** Not required in capstone scope; core system administration is handled via database seeds and secure RBAC.

### 5.6 AI / CivicFix & Vision Audit
- **Architecture Invariants:** AI is 100% advisory. It does not autonomously modify reports, incidents, or assignments.
- **Local Inference:** Fully tested on local Ollama models (`llama3.2:3b`, `qwen2.5-coder:7b`, `qwen2.5-vl:7b`).
- **Safety & Gating:** Unusable/irrelevant images are gated from auto-supporting or refuting claims. High confidence ($\ge 0.75$) with `USABLE` quality is required for corroboration signals.

### 5.7 Incident Intelligence & Field Operations Audit
- **Entity Separation:** Strict separation: $\text{Report} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution}$.
- **Resolution Verification:** Supervisor verification sets `Resolution.verificationStatus = 'verified'`, `Assignment.status = 'work_completed'`, and `Incident.status = 'resolved'`. `Incident.status` is never set to `'closed'`.

---

## 6. M4C.6 Detailed Scope Specification

Milestone **M4C.6** is the final core backend/operational milestone required before full end-to-end integration:

### 1. Citizen Evidence Visibility
- **Endpoint:** `GET /api/resolutions/:id/evidence/:filename`
- **Authorization:** Accessible by citizens who own a `Report` linked to the resolution's parent `Incident`.

### 2. Citizen Resolution Confirmation
- **Endpoint:** `POST /api/resolutions/:id/confirm`
- **Payload:** `{ feedbackRating: 1..5, comments: String }`
- **State Changes:**
  - `Resolution.citizenFeedback.status` $\to$ `'confirmed'`
  - `Resolution.closureStatus` $\to$ `'closed'`
  - `Incident.status` remains `'resolved'` (never mutated to `'closed'`).
  - Creates `IncidentAudit` record (`action: 'resolution_confirmed'`).

### 3. Citizen Resolution Dispute
- **Endpoint:** `POST /api/resolutions/:id/dispute`
- **Payload:** `{ disputeReason: String (required) }`
- **State Changes:**
  - `Resolution.citizenFeedback.status` $\to$ `'disputed'`
  - `Resolution.closureStatus` remains `'open'`
  - `Incident.status` transitions from `'resolved'` $\to$ `'investigating'` (triggering authority/supervisor review).
  - Creates `IncidentAudit` record (`action: 'resolution_disputed'`).

### 4. Explicit Non-Goals for M4C.6
- ❌ Do NOT add `'closed'` to `Incident.status` enum.
- ❌ Do NOT implement hardcoded 7-day auto-closure background workers.
- ❌ Do NOT implement an arbitrary dispute counter limit without product approval.

---

## 7. Canonical Product Lifecycle Diagram

```mermaid
stateDiagram-v2
    [*] --> Submitted: Citizen Submits Report
    Submitted --> InReview: Authority / AI Ingestion
    InReview --> Linked: Linked to Existing Incident
    InReview --> IncidentCreated: New Incident Created
    
    state IncidentLifecycle {
        [*] --> Open
        Open --> Investigating: Authority Reviews
        Investigating --> InProgress: Worker Assigned & Started
        
        state FieldOperations {
            Assigned --> Accepted: Worker Accepts
            Accepted --> WorkInProgress: Worker Starts & Uploads Drafts
            WorkInProgress --> PendingSupervisor: Worker Submits Resolution
            PendingSupervisor --> ReworkRequired: Supervisor Rejects
            ReworkRequired --> WorkInProgress: Worker Uploads New Drafts
            PendingSupervisor --> Verified: Supervisor Verifies
        }
        
        InProgress --> Resolved: Supervisor Verifies Resolution
        Resolved --> Investigating: Citizen Disputes Fix (M4C.6)
    }
    
    state ResolutionClosure {
        ResolutionOpen --> ResolutionClosed: Citizen Confirms Fix (M4C.6)
    }
```

---

## 8. Completion & Quality Assessment

### A. Complete Capabilities (100% Ready)
- Citizen Auth, Registration & RBAC
- Citizen Report Submission & Photo Preprocessing
- Real-Time AI Text Classification & Priority Assessment
- Multimodal Vision Analysis & Usability Gating
- CivicFix Multi-Agent Workflow & RAG Knowledge Retrieval
- Incident Intelligence & Spatial-Temporal Similarity Ranking
- Incident Creation, Linking, Unlinking & Primary Assignment
- Immutable Audit Logging (`IncidentAudit`)
- Work Order Assignment Generation (`ASN-YYYY-XXXX`)
- Field Worker Task State Progression & Multi-File Draft Uploads
- Option C Multi-Cycle Resolution Submission Pipeline
- Supervisor Resolution Verification & Rejection State Machine
- Vision-Assisted Before/After Comparative Analysis
- Authenticated Private Image Streaming & Path Security

### B. In Progress / Next Immediate Milestones
- **M4C.6:** Citizen Resolution Verification, Feedback & Closure REST APIs.
- **M4C.7:** Full End-to-End Frontend UI Integration (Field Worker Task Views, Supervisor Verification Queue, Citizen Confirmation/Dispute Card).

### C. Scope Gaps (None Blocking)
- No unplanned or forgotten requirements exist. The separation of core requirements from optional enhancements is maintained.

---

## 9. Final Milestone Decision

**`READY FOR M4C.6`**

### Preconditions for M4C.6:
1. Preserve strict architectural invariants ($\text{Incident.status}$ enum remains `['open', 'investigating', 'in_progress', 'resolved', 'rejected']`).
2. Maintain citizen authorization boundary: only citizens who submitted reports linked to the incident may confirm or dispute the resolution.
3. Keep all testing suites passing with zero regression.
