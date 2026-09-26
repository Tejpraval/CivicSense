# CivicSense — Phase 4C: M4C.6 Citizen Resolution Verification & Closure Architecture Audit

**Milestone:** Phase 4C — M4C.6A: Citizen Resolution Verification & Closure Architecture Audit  
**Project:** CivicSense (AI-Powered Civic Issue Intelligence & Resolution Platform)  
**Academic Program:** CSE339 Capstone Project-I (DD04::Software Engineering and Web Technologies)  
**Date:** September 26, 2026  
**Status:** COMPLETE (Architecture Audit Only — No Production Code Modified)  
**Git Baseline:** `develop` (`b1eb270`, clean working tree)  

---

## 1. Executive Summary & Objective

This audit establishes the exact architectural contract, security boundary, state machine, REST API contracts, and user experience for **Milestone M4C.6: Citizen Resolution Verification, Feedback & Closure**.

### Core Workflow:
```
Municipal Supervisor verifies field work (POST /api/resolutions/:id/verify)
         │
         ▼
Incident status becomes 'resolved' & Resolution.closureStatus becomes 'open'
         │
         ▼
Citizen views verified Before / After resolution evidence on Report Detail
         │
         ├─── Citizen Confirms (POST /api/resolutions/:id/confirm)
         │      ├── Resolution.citizenFeedback.status = 'confirmed'
         │      ├── Resolution.closureStatus = 'closed'
         │      ├── Incident.status remains 'resolved'
         │      └── IncidentAudit logs 'citizen_confirmed' & 'resolution_closed'
         │
         └─── Citizen Disputes (POST /api/resolutions/:id/dispute)
                ├── Resolution.citizenFeedback.status = 'disputed'
                ├── Resolution.closureStatus = 'open'
                ├── Incident.status transitions 'resolved' -> 'investigating'
                └── IncidentAudit logs 'citizen_disputed'
```

---

## 2. Established Invariants & Scope Boundaries

1. **Separation of Concerns:**
   $$\text{Report} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution} \neq \text{Closure}$$
2. **Incident Status Invariant:**
   `Incident.status` enum strictly remains: `['open', 'investigating', 'in_progress', 'resolved', 'rejected']`.
   `"closed"` is **NEVER added to `Incident.status`**. Closure is tracked strictly on `Resolution.closureStatus` (`'open' | 'closed'`).
3. **AI Is Advisory Only:**
   AI perception never automatically confirms, disputes, or closes a resolution. Citizen confirmation and dispute are purely human decisions.
4. **Zero Unapproved Business Policies:**
   - ❌ No hardcoded 7-day auto-closure timers or cron daemons.
   - ❌ No arbitrary dispute limits or dispute locks without human escalation.
   - ❌ No third-party email/SMS gateways.

---

## 3. Existing Model Schema Reusability Analysis

The `Resolution.js` model created in M4C.2 already contains the required subdocuments:

```javascript
// In Resolution.js
citizenFeedback: {
  status: {
    type: String,
    enum: ['pending', 'confirmed', 'disputed', 'closed_by_policy'],
    default: 'pending',
    index: true
  },
  respondedBy: { type: ObjectId, ref: 'User', default: null },
  respondedAt: { type: Date, default: null },
  feedbackRating: { type: Number, min: 1, max: 5, default: null },
  disputeReason: { type: String, trim: true, maxlength: 2000, default: null }
},
closureStatus: {
  type: String,
  enum: ['open', 'closed'],
  default: 'open',
  index: true
}
```

- **Reusability Verdict:** **100% Reusable**. Zero schema additions or model migrations needed.

---

## 4. Citizen Authorization & Evidence Security Architecture

### 4.1 Ownership Verification Rule
A citizen can only confirm, dispute, or view resolution evidence if they are an **authorized stakeholder**:
$$\text{Citizen owns Report } R \text{ WHERE } R.\text{incidentId} == \text{Resolution}.\text{incidentId}$$

### 4.2 Endpoint Security Matrix

| Role | View Resolution Metadata | Stream Resolution Images | Confirm Resolution | Dispute Resolution |
| :--- | :---: | :---: | :---: | :---: |
| **Citizen (Report Owner)** | ✅ (via Report / Resolution API) | ✅ (Only linked resolution images) | ✅ (If verified & open) | ✅ (If verified & open) |
| **Citizen (Unrelated)** | ❌ 403 Forbidden | ❌ 403 Forbidden | ❌ 403 Forbidden | ❌ 403 Forbidden |
| **Field Worker** | ✅ (Submitting worker) | ✅ (Own submissions) | ❌ 403 Forbidden | ❌ 403 Forbidden |
| **Supervisor / Authority** | ✅ (Department scope) | ✅ (Department scope) | ❌ 403 Forbidden (Citizen only) | ❌ 403 Forbidden (Citizen only) |
| **Admin** | ✅ System-wide | ✅ System-wide | ✅ (Administrative override) | ✅ (Administrative override) |

### 4.3 Authenticated Evidence Streaming (`GET /api/resolutions/:id/images/:filename`)
- Update [`getResolutionImage`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/controllers/resolutionController.js#L117-L208) authorization:
  1. If `user.role === 'citizen'`: Query `Report.exists({ userId: user._id, incidentId: resolution.incidentId })`.
  2. If false $\implies$ Return `403 Forbidden`.
  3. Validate path traversal (`path.basename`, `safeFilename`, no `..`).
  4. Verify filename is referenced in `currentSubmission` or `submissionHistory`.
  5. Serve from `server/uploads/private/resolutions/` with `image/webp` headers.

---

## 5. REST API Specifications

### 5.1 Citizen Confirmation Endpoint
- **Method & Route:** `POST /api/resolutions/:id/confirm`
- **Access:** Private (`citizen`, `admin`)
- **Preconditions:**
  - Resolution exists with `verificationStatus === 'verified'`.
  - Resolution `closureStatus === 'open'`.
  - Resolution `citizenFeedback.status === 'pending'`.
  - Citizen owns a report linked to `resolution.incidentId`.
  - Parent `Incident.status === 'resolved'`.
- **Request Body:**
  ```json
  {
    "feedbackRating": 5, // Optional: Integer 1..5
    "comments": "Great work fixing the pothole!" // Optional: String max 2000 chars
  }
  ```
- **State Mutations:**
  - `Resolution.citizenFeedback.status` $\to$ `'confirmed'`
  - `Resolution.citizenFeedback.respondedBy` $\to$ `req.user._id`
  - `Resolution.citizenFeedback.respondedAt` $\to$ `new Date()`
  - `Resolution.citizenFeedback.feedbackRating` $\to$ `feedbackRating || null`
  - `Resolution.closureStatus` $\to$ `'closed'`
  - `Incident.status` remains `'resolved'`
- **Audit Records Generated:**
  1. `action: 'citizen_confirmed'` on `IncidentAudit`.
  2. `action: 'resolution_closed'` on `IncidentAudit`.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Resolution confirmed and officially closed",
    "data": {
      "resolutionId": "...",
      "closureStatus": "closed",
      "citizenFeedback": { "status": "confirmed", "feedbackRating": 5, "respondedAt": "..." }
    }
  }
  ```

---

### 5.2 Citizen Dispute Endpoint
- **Method & Route:** `POST /api/resolutions/:id/dispute`
- **Access:** Private (`citizen`, `admin`)
- **Preconditions:**
  - Resolution exists with `verificationStatus === 'verified'`.
  - Resolution `closureStatus === 'open'`.
  - Resolution `citizenFeedback.status === 'pending'`.
  - Citizen owns a report linked to `resolution.incidentId`.
  - Parent `Incident.status === 'resolved'`.
  - `disputeReason` is provided ($\ge 10$ and $\le 2000$ characters).
- **Request Body:**
  ```json
  {
    "disputeReason": "The asphalt was only partially filled and water is still pooling dangerously."
  }
  ```
- **State Mutations:**
  - `Resolution.citizenFeedback.status` $\to$ `'disputed'`
  - `Resolution.citizenFeedback.respondedBy` $\to$ `req.user._id`
  - `Resolution.citizenFeedback.respondedAt` $\to$ `new Date()`
  - `Resolution.citizenFeedback.disputeReason` $\to$ `disputeReason.trim()`
  - `Resolution.closureStatus` remains `'open'`
  - `Incident.status` transitions from `'resolved'` $\to$ `'investigating'`
- **Audit Record Generated:**
  1. `action: 'citizen_disputed'` on `IncidentAudit`.
- **Response `200 OK`:**
  ```json
  {
    "success": true,
    "message": "Resolution disputed. Incident returned to investigation for municipal review.",
    "data": {
      "resolutionId": "...",
      "closureStatus": "open",
      "incidentStatus": "investigating",
      "citizenFeedback": { "status": "disputed", "disputeReason": "...", "respondedAt": "..." }
    }
  }
  ```

---

## 6. Complete State Transition Matrix

| Initial Resolution State | Initial Incident State | Action Attempted | Caller | Resulting Resolution State | Resulting Incident State | HTTP Code / Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `pending_supervisor` | `in_progress` | Confirm | Citizen | *No Change* | *No Change* | `409 Conflict` (Not verified) |
| `pending_supervisor` | `in_progress` | Dispute | Citizen | *No Change* | *No Change* | `409 Conflict` (Not verified) |
| `rejected_by_supervisor` | `in_progress` | Confirm | Citizen | *No Change* | *No Change* | `409 Conflict` (Rejected) |
| `rejected_by_supervisor` | `in_progress` | Dispute | Citizen | *No Change* | *No Change* | `409 Conflict` (Rejected) |
| `verified` (`open`) | `resolved` | Confirm | Unlinked Citizen | *No Change* | *No Change* | `403 Forbidden` |
| `verified` (`open`) | `resolved` | Confirm | Linked Citizen | `verified` (`closed`, `confirmed`) | `resolved` | `200 OK` |
| `verified` (`open`) | `resolved` | Dispute | Linked Citizen | `verified` (`open`, `disputed`) | `investigating` | `200 OK` |
| `verified` (`closed`) | `resolved` | Confirm | Linked Citizen | *No Change* | *No Change* | `409 Conflict` (Already closed) |
| `verified` (`closed`) | `resolved` | Dispute | Linked Citizen | *No Change* | *No Change* | `409 Conflict` (Already closed) |
| `verified` (`disputed`) | `investigating` | Confirm | Linked Citizen | *No Change* | *No Change* | `409 Conflict` (Already disputed) |
| `verified` (`disputed`) | `investigating` | Dispute | Linked Citizen | *No Change* | *No Change* | `409 Conflict` (Already disputed) |

---

## 7. Frontend User Experience Design (`ReportDetail.jsx`)

When a citizen visits `ReportDetail.jsx`:
1. **Resolution Discovery:** If `report.incidentId` is present and has a verified resolution, fetch the active resolution data via [`resolutionService.getResolutionForReport`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/services/reportService.js).
2. **Resolution Card Display:**
   - Displays **"Field Resolution & Verified Evidence"** banner.
   - Shows supervisor verification timestamp and field worker summary.
   - Renders **Before vs. After Photo Comparison Grid** using [`AuthenticatedImage`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/components/common/AuthenticatedImage.jsx).
3. **Citizen Decision Interface:**
   - **If `citizenFeedback.status === 'pending'`:**
     - Renders **[Confirm Resolution]** button (opens star rating + comments modal/popover).
     - Renders **[Dispute Resolution]** button (opens dispute reason modal).
   - **If `citizenFeedback.status === 'confirmed'`:**
     - Displays green verified badge: *"Resolution Confirmed & Officially Closed on [Date]"* with star rating.
   - **If `citizenFeedback.status === 'disputed'`:**
     - Displays amber badge: *"Resolution Disputed on [Date] — Returned to Municipal Investigation"*.
4. **Responsive Integrity:**
   - Mobile ($320\text{px}$–$430\text{px}$): Single-column Before/After evidence stack; minimum touch target $\ge 44\text{px}$.
   - Tablet/Desktop ($768\text{px}$+): Side-by-side comparative gallery with lightbox preview.

---

## 8. Implementation Plan & File Change Map

| File | Purpose of Change |
| :--- | :--- |
| `server/src/services/resolutionService.js` | Implement `confirmResolution`, `disputeResolution`, and citizen report query helper `getResolutionForReport`. |
| `server/src/controllers/resolutionController.js` | Add `confirmResolution`, `disputeResolution`, `getResolutionForReport`, update `getResolutionImage` authorization. |
| `server/src/routes/resolutionRoutes.js` | Register `POST /:id/confirm`, `POST /:id/dispute`, `GET /report/:reportId`. |
| `server/src/routes/reportRoutes.js` | Wire resolution lookup if accessed via report path. |
| `server/tests/citizenVerificationApi.test.js` | Dedicated Jest test suite for confirmation, dispute, authorization, concurrency, and regression. |
| `frontend/src/services/resolutionService.js` | Frontend API client methods for confirm, dispute, and getResolution. |
| `frontend/src/components/reports/CitizenResolutionCard.jsx` | Modular citizen resolution evidence card with confirm/dispute dialogs. |
| `frontend/src/pages/ReportDetail.jsx` | Mount `CitizenResolutionCard` when incident has a verified resolution. |

---

## 9. Final Decision

**`READY FOR M4C.6 IMPLEMENTATION`**
