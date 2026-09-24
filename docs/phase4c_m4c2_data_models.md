# Phase 4C — M4C.2: Data Models & Core Schemas Implementation Report

**Milestone:** Phase 4C — M4C.2 Data Models & Core Schemas  
**Status:** Completed & Validated (100% Tests Passing)  
**Date:** September 2026  
**Author:** Backend Architecture & Data Layer Engineering Lead (Tej)

---

## 1. What Was Implemented

In accordance with the approved M4C.1 architecture audit, M4C.2 implemented the core schema and data layer foundation for municipal issue resolution and field operations without altering Phase 1–4B capabilities:

1. **User Role Extensions & Registration Security:**
   Extended the User model schema enum to support `field_worker` and `supervisor` alongside existing roles (`citizen`, `authority`, `admin`). Hardened the public registration endpoint (`validate.js` and `authController.js`) to strictly restrict public self-registration to `citizen` accounts only, preventing unauthorized self-elevation to privileged roles.
2. **Assignment Model (`Assignment.js`):**  
   Created the operational work assignment entity with reference ID generation (`ASN-YYYY-XXXX`), priority/status enums, instructions constraints, timestamps, and indexes.
3. **Resolution Model (`Resolution.js`):**  
   Created the field worker resolution entity encapsulating claimed work completion summary, Before/After image metadata arrays, supervisor verification state, citizen feedback subdocument, and resolution closure status.
4. **Incident Integration:**  
   Added optional nullable `activeAssignmentId` convenience pointer on `Incident.js`. Strictly preserved `Incident.status` enum as `['open', 'investigating', 'in_progress', 'resolved', 'rejected']` (no `"closed"` added to Incident).
5. **IncidentAudit Actions & Actor Roles:**  
   Extended `IncidentAudit.js` action enum with 9 Phase 4C operational actions and updated `actorRole` to support all platform user roles.
6. **Concurrency-Safe Reference ID Generator:**  
   Implemented atomic sequence generator `generateAssignmentReferenceId()` using the shared `Counter` model.
7. **Comprehensive Test Suite:**  
   Implemented 23 model-level validation, reference generation, security role restriction, and backward-compatibility tests in `server/tests/assignmentResolution.test.js`.

---

## 2. Files Changed

| File | Type | Description |
| :--- | :--- | :--- |
| [`server/src/models/User.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/User.js) | Modified | Extended role enum with `field_worker` and `supervisor`; exported `userRoles`. |
| [`server/src/controllers/authController.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/controllers/authController.js) | Modified | Enforced `role: 'citizen'` strictly on public registration. |
| [`server/src/middleware/validate.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/middleware/validate.js) | Modified | Restricted public registration `role` validation strictly to `citizen`. |
| [`server/src/models/Assignment.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Assignment.js) | Created | Defined Assignment schema, enums, indexes, and `generateAssignmentReferenceId`. |
| [`server/src/models/Resolution.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Resolution.js) | Created | Defined Resolution schema, verification/closure enums, and subdocuments. |
| [`server/src/models/Incident.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/Incident.js) | Modified | Added nullable `activeAssignmentId` pointer to Assignment. `Incident.status` unmodified. |
| [`server/src/models/IncidentAudit.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/models/IncidentAudit.js) | Modified | Added 9 Phase 4C audit actions; extended `actorRole` enum to all 5 roles. |
| [`server/tests/assignmentResolution.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/assignmentResolution.test.js) | Created | Added 23 comprehensive unit, security, and integration tests for M4C.2. |
| [`server/tests/report.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/report.test.js) | Modified | Provisioned test authority user via `User.create` and login. |
| [`server/tests/imageSecurity.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/imageSecurity.test.js) | Modified | Provisioned test authority user via `User.create` and login. |
| [`server/tests/visionReport.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/visionReport.test.js) | Modified | Provisioned test authority user via `User.create` and login. |
| [`server/tests/aiReport.test.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/tests/aiReport.test.js) | Modified | Provisioned test authority user via `User.create` and login. |

---

## 3. Schema Summary & Data Contracts

### 3.1 Assignment Schema (`Assignment.js`)
```javascript
{
  assignmentReferenceId: { type: String, required: true, unique: true, index: true }, // ASN-YYYY-XXXX
  incidentId: { type: ObjectId, ref: 'Incident', required: true, index: true },
  department: { type: String, required: true, trim: true },
  assignedWorkerId: { type: ObjectId, ref: 'User', default: null, index: true },
  assignedBy: { type: ObjectId, ref: 'User', required: true, index: true },
  priority: { type: String, enum: ['low', 'medium', 'high', 'critical'], default: 'medium', index: true },
  status: {
    type: String,
    enum: ['assigned', 'accepted', 'in_progress', 'work_completed', 'rework_required', 'cancelled'],
    default: 'assigned',
    index: true
  },
  instructions: { type: String, required: true, maxlength: 2000, trim: true },
  scheduledDate: { type: Date, default: null },
  dueDate: { type: Date, default: null },
  acceptedAt: { type: Date, default: null },
  startedAt: { type: Date, default: null },
  completedAt: { type: Date, default: null },
  timestamps: true
}
```

### 3.2 Resolution Schema (`Resolution.js`)
```javascript
{
  incidentId: { type: ObjectId, ref: 'Incident', required: true, index: true },
  assignmentId: { type: ObjectId, ref: 'Assignment', required: true, index: true },
  submittedBy: { type: ObjectId, ref: 'User', required: true, index: true },
  summary: { type: String, required: true, maxlength: 2000, trim: true },
  beforeImages: [{ url: String, originalName: String, mimeType: String, size: Number, uploadedAt: Date }],
  afterImages: [{ url: String, originalName: String, mimeType: String, size: Number, uploadedAt: Date }],
  verificationStatus: {
    type: String,
    enum: ['pending_supervisor', 'verified', 'rejected_by_supervisor'],
    default: 'pending_supervisor',
    index: true
  },
  verifiedBy: { type: ObjectId, ref: 'User', default: null, index: true },
  verifiedAt: { type: Date, default: null },
  verificationNotes: { type: String, maxlength: 2000, default: null },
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
    disputeReason: { type: String, maxlength: 2000, default: null }
  },
  closureStatus: {
    type: String,
    enum: ['open', 'closed'],
    default: 'open',
    index: true
  },
  aiVerificationAssistance: {
    confidenceScore: Number,
    detectedChanges: String,
    isPlausibleFix: Boolean,
    analyzedAt: Date
  },
  timestamps: true
}
```

---

## 4. Indexing Strategy

| Model | Index Definition | Purpose |
| :--- | :--- | :--- |
| `Assignment` | `{ assignmentReferenceId: 1 }` (unique) | Fast lookup and uniqueness guarantee for human-readable work order IDs. |
| `Assignment` | `{ incidentId: 1, status: 1 }` | Fast retrieval of active/historical work orders for an incident. |
| `Assignment` | `{ assignedWorkerId: 1, status: 1 }` | Powers the field worker's "My Tasks" query filtering by status. |
| `Assignment` | `{ department: 1 }` | Departmental queue management for supervisors. |
| `Assignment` | `{ createdAt: -1 }` | Default reverse chronological ordering. |
| `Resolution` | `{ incidentId: 1, verificationStatus: 1 }` | Quick verification checks during incident detail rendering. |
| `Resolution` | `{ assignmentId: 1, verificationStatus: 1 }` | Direct binding between assignment work order and verification review. |
| `Resolution` | `{ closureStatus: 1 }` | Fast filtering for open vs closed resolutions. |
| `Resolution` | `{ createdAt: -1 }` | Chronological audit sorting. |

---

## 5. Reference ID Strategy

Assignment reference IDs use the format `ASN-YYYY-XXXX` (e.g. `ASN-2026-0001`).
- Implemented via `generateAssignmentReferenceId()` using atomic `Counter.findByIdAndUpdate({ _id: 'assignment_ref_YYYY' }, { $inc: { seq: 1 } })`.
- Fully concurrency-safe, deterministic, zero in-memory locks, and strictly guaranteed uniqueness.

---

## 6. Incident Compatibility & Resolution Closure Model

- **`Incident.status`:** Retains strictly `['open', 'investigating', 'in_progress', 'resolved', 'rejected']`.
- **Operational Alignment:**
  - When supervisor verifies resolution evidence $\rightarrow$ `Incident.status` becomes `'resolved'`.
  - When citizen confirms fix $\rightarrow$ `Incident.status` remains `'resolved'`, while `Resolution.closureStatus` transitions to `'closed'`.
  - When citizen disputes $\rightarrow$ `Incident.status` transitions from `'resolved'` back to `'investigating'` (triggering municipal review without breaking schema rules).

---

## 7. Tests Executed & Results

- **Targeted M4C.2 Tests:** `tests/assignmentResolution.test.js` $\rightarrow$ **23/23 PASS**
- **Full Backend Jest Suite:** 11 Test Suites, **107/107 PASS (100%)**
- **AI Services Python Suite:** `pytest` $\rightarrow$ **92/92 PASS (100%)**
- **Frontend Production Build:** `npm run build` $\rightarrow$ **PASS (0 errors)**

---

## 8. Deferred Work for M4C.3+

1. **M4C.3:** Assignment dispatch REST APIs, worker status update endpoints, resolution submission endpoints, and RBAC route middleware.
2. **M4C.4:** Field worker responsive mobile web UI and task list view.
3. **M4C.5:** Secure Before/After resolution image upload pipeline and authenticated image streaming.
4. **M4C.6:** Supervisor verification queue and citizen feedback/dispute UI workflow.
5. **M4C.7:** AI Before/After change detection assistant integration.

---

## 9. Architectural Invariants Verification

- ✅ $\text{Report} \neq \text{Incident} \neq \text{Assignment} \neq \text{Resolution} \neq \text{Verification} \neq \text{Closure}$
- ✅ `Incident.status` enum remains strictly unchanged (`open`, `investigating`, `in_progress`, `resolved`, `rejected`).
- ✅ `"closed"` is NOT added to `Incident.status`.
- ✅ No raw image binary or EXIF GPS dependency stored in `Resolution`.
- ✅ No hardcoded 7-day auto-closure or dispute limit policies.
- ✅ AI services remain decision-support only with zero autonomous resolution authority.
