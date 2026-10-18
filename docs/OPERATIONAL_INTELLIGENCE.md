# CivicSense Phase G — Complete Operational Intelligence & Worker Performance Architecture

## 1. Executive Summary & Objective

CivicSense Phase G establishes an authoritative municipal operational visibility and field performance intelligence system. Authorized municipal leaders, supervisors, and department authorities can now inspect:
1. **Operational Workload & Velocity:** Real-time visibility into active work-orders, pending acceptance, in-progress tasks, and overdue work.
2. **Supervisor Verification Throughput:** Work awaiting supervisory evidence review, verified completions, and rework directives.
3. **Citizen Resolution Closure:** Final citizen satisfaction, verified closures, ratings, disputes, and reopenings.
4. **Department Workload & Backlogs:** Cross-department backlog distribution, overdue rates, rework rates, and completion velocity.
5. **Field Worker Outcomes & Quality:** Objective worker-level workload and performance visibility with strict privacy guarantees, sample-size transparency, and fair assessment principles.
6. **Time-Series Operational Trends:** Continuous daily and weekly tracking of work-order dispatch, completion, verification, closure, and rework events.

---

## 2. API Endpoints & Response Contracts

All endpoints are mounted under `/api/analytics` and strictly enforced by JWT authentication (`protect`) and Role-Based Access Control (`authorize('supervisor', 'authority', 'admin')`).

### A. Operational Overview
- **Endpoint:** `GET /api/analytics/overview` (and alias `GET /api/analytics/summary`)
- **Query Parameters:**
  - `range` (optional): `'7d'` | `'30d'` (default) | `'90d'` | `'year'` | `'all'` | `'custom'`
  - `startDate` (optional): ISO date string (`YYYY-MM-DD`)
  - `endDate` (optional): ISO date string (`YYYY-MM-DD`)
  - `department` (optional): Department name to filter by
  - `dateField` (optional): Event date base (`createdAt` default, `completedAt`, `verifiedAt`)
- **Response Shape:**
```json
{
  "success": true,
  "data": {
    "period": {
      "range": "30d",
      "startDate": "2026-09-19T00:00:00.000Z",
      "endDate": "2026-10-19T23:59:59.999Z",
      "dateField": "createdAt"
    },
    "scope": {
      "department": "All Departments",
      "userRole": "supervisor"
    },
    "workload": {
      "totalAssignments": 169,
      "activeAssignments": 45,
      "awaitingAcceptance": 8,
      "inProgress": 35,
      "reworkRequired": 2,
      "completedAssignments": 118,
      "cancelledAssignments": 6,
      "overdueActive": 5,
      "overdueRate": 11.1
    },
    "verificationAndClosure": {
      "totalResolutions": 118,
      "awaitingVerification": 13,
      "verifiedResolutions": 101,
      "rejectedBySupervisor": 4,
      "closedResolutions": 94,
      "citizenConfirmed": 94,
      "citizenDisputed": 3,
      "citizenReopened": 2,
      "reworkCount": 7,
      "reworkRate": 6.7
    },
    "efficiency": {
      "avgCompletionHours": 23.4,
      "medianCompletionHours": 19.5,
      "avgVerificationHours": 7.2,
      "avgCitizenRating": 4.65,
      "citizenRatingsCount": 73
    },
    "civicVolume": {
      "totalReports": 245,
      "totalIncidents": 154,
      "incidentsByStatus": { "open": 22, "in_progress": 38, "resolved": 88 }
    },
    "departmentBacklog": [ ... ]
  }
}
```

### B. Department Performance
- **Endpoint:** `GET /api/analytics/departments`
- **Response Shape:**
```json
{
  "success": true,
  "data": {
    "period": { "range": "30d" },
    "scope": { "department": "All Departments" },
    "totalDepartments": 7,
    "departments": [
      {
        "department": "Roads & Infrastructure",
        "totalAssignments": 42,
        "activeAssignments": 14,
        "completedAssignments": 26,
        "overdueAssignments": 3,
        "overdueRate": 21.4,
        "pendingVerification": 4,
        "verifiedResolutions": 22,
        "rejectedBySupervisor": 2,
        "closedResolutions": 19,
        "reworkCount": 3,
        "reworkRate": 12.5,
        "avgCompletionHours": 28.4,
        "medianCompletionHours": 24.0,
        "avgCitizenRating": 4.6,
        "citizenRatingsCount": 15,
        "activeWorkersCount": 8
      }
    ]
  }
}
```

### C. Worker Operations & Performance
- **Endpoint:** `GET /api/analytics/workers`
- **Query Parameters:** `page`, `limit`, `sortBy`, `sortOrder`, `search`, `department`, `range`, `startDate`, `endDate`
- **Response Shape:**
```json
{
  "success": true,
  "data": {
    "period": { "range": "30d" },
    "scope": { "department": "All Departments" },
    "pagination": { "total": 24, "page": 1, "limit": 15, "pages": 2 },
    "workers": [
      {
        "_id": "673f...",
        "workerId": "WRK-2026-0001",
        "name": "Marcus Worker",
        "email": "marcus@cityworks.gov",
        "department": "Roads & Infrastructure",
        "approvalStatus": "approved",
        "isActive": true,
        "workload": {
          "totalAssigned": 18,
          "activeTasks": 5,
          "awaitingAcceptance": 1,
          "inProgress": 4,
          "completedTasks": 13,
          "overdueTasks": 1,
          "overdueRate": 20.0
        },
        "outcomes": {
          "pendingVerification": 2,
          "verifiedTasks": 11,
          "rejectedBySupervisor": 1,
          "closedTasks": 10,
          "reworkCount": 1,
          "reworkRate": 8.3
        },
        "qualityAndSpeed": {
          "avgCompletionHours": 26.5,
          "medianCompletionHours": 22.0,
          "avgCitizenRating": 4.8,
          "ratingsCount": 9
        },
        "activity": {
          "lastAssignedAt": "2026-10-18T10:30:00.000Z",
          "lastCompletedAt": "2026-10-19T02:00:00.000Z",
          "joinedAt": "2026-01-15T00:00:00.000Z"
        }
      }
    ]
  }
}
```

### D. Time-Series Trends
- **Endpoint:** `GET /api/analytics/trends`
- **Query Parameters:** `interval` (`'day'` | `'week'`), `range`, `startDate`, `endDate`, `department`
- **Response Shape:**
```json
{
  "success": true,
  "data": {
    "period": { "range": "14d", "interval": "day", "startDate": "...", "endDate": "..." },
    "scope": { "department": "All Departments" },
    "totalDataPoints": 14,
    "timeline": [
      {
        "date": "2026-10-06",
        "label": "Oct 6",
        "dispatched": 12,
        "completed": 9,
        "verified": 8,
        "closed": 7,
        "rework": 1
      }
    ]
  }
}
```

---

## 3. Metric Definitions & Authoritative Formulas

| Metric | Definition & Formula | Underlying Model Fields |
| :--- | :--- | :--- |
| **Active Workload** | Total assignments currently being processed. | `Assignment.status IN ['assigned', 'accepted', 'in_progress', 'rework_required']` |
| **Awaiting Worker Acceptance** | Dispatched assignments waiting on worker acknowledgment. | `Assignment.status == 'assigned'` |
| **In Progress** | Work accepted and currently underway in the field. | `Assignment.status IN ['accepted', 'in_progress']` |
| **Work Completed** | Repaired by worker and submitted for verification. | `Assignment.status == 'work_completed'` |
| **Overdue Work** | Active assignments where scheduled deadline has passed. | `dueDate != null AND dueDate < now AND status IN active` |
| **Overdue Rate (%)** | Proportion of active tasks currently overdue. | `(overdueActive / activeAssignments) * 100` |
| **Pending Verification** | Field evidence submitted awaiting supervisor review. | `Resolution.verificationStatus == 'pending_supervisor'` |
| **Verified Resolutions** | Work approved by municipal supervisor. | `Resolution.verificationStatus == 'verified'` |
| **Citizen Confirmed & Closed** | Final ticket closure verified by reporting citizen. | `Resolution.closureStatus == 'closed' OR citizenFeedback.status == 'confirmed'` |
| **Rework Count** | Resolutions rejected or sent back for corrective rework. | `currentCycle > 1 OR submissionHistory.length > 0 OR verificationStatus == 'rejected_by_supervisor'` |
| **Rework Rate (%)** | Frequency of repair rework out of evaluated resolutions. | `(reworkCount / (verifiedResolutions + rejectedBySupervisor)) * 100` |
| **Average Completion Time** | Mean duration between work dispatch and completion. | `AVG(completedAt - createdAt)` in hours |
| **Median Completion Time** | Median duration (outlier-resistant). | 50th percentile of valid completion durations |
| **Citizen Satisfaction** | Mean citizen rating on 1-5 scale. | `AVG(Resolution.citizenFeedback.feedbackRating)` |

---

## 4. Date Filtering Semantics

- **Default Cohort:** Filtering applies to `Assignment.createdAt` (the work-order dispatch timestamp). This prevents cohort dilution across different stages of the repair lifecycle.
- **Preset Boundaries:**
  - `7d`: Exactly the last 7 calendar days from current time.
  - `30d`: Exactly the last 30 calendar days (standard default).
  - `90d`: Exactly the last 90 calendar days.
  - `year`: Exactly the last 365 calendar days.
  - `all`: Unbounded historical lifetime view.
- **Custom Dates:**
  - When passing `startDate=YYYY-MM-DD`, it is converted to `00:00:00.000Z` UTC.
  - When passing `endDate=YYYY-MM-DD`, it is converted to `23:59:59.999Z` UTC.
  - Server validation enforces `startDate <= endDate`; invalid formats or inverted dates reject with `400 Bad Request`.

---

## 5. Security & Role-Based Access Control Matrix

| Role | Access Level | Jurisdiction Scoping | Privacy Guarantees |
| :--- | :---: | :--- | :--- |
| **Admin** | Full Global | All municipal departments | Can view global worker performance. |
| **Supervisor** | Full Global | All municipal departments | Can view global worker performance. |
| **Authority** | Department Scoped | Locked to `user.department` (if set) | Cannot query outside assigned department. |
| **Field Worker** | **Forbidden (403)** | None | Prohibited from global worker comparisons and privileged metrics. |
| **Citizen** | **Forbidden (403)** | None | Prohibited from internal operational intelligence. |
| **Guest / Anonymous** | **Unauthorized (401)** | None | Blocked at JWT gate. |

### Privacy & Fair Worker Evaluation Safeguards
1. **No Sensitive Leaks:** Worker endpoints omit password hashes, JWT secrets, authentication tokens, OTPs, and citizen phone numbers.
2. **No Opaque Leaderboards:** The dashboard provides factual metrics (completed tasks, active tasks, verified tasks, citizen ratings) rather than gamified ranking scores.
3. **Sample Size Transparency:** Ratings display the count of submitted citizen reviews to prevent penalizing workers with few evaluations.

---

## 6. Testing & Validation Runbook

### Backend Tests
Execute the operational analytics test suite:
```bash
npx jest tests/operationalAnalyticsApi.test.js
```
Expected output:
```text
PASS tests/operationalAnalyticsApi.test.js
  Phase G — Complete Operational Intelligence & Worker Performance REST API Suite
    1. Role-Based Access Control & Permission Enforcement (6 tests passed)
    2. Operational Overview Calculations & Robust Aggregations (3 tests passed)
    3. Department Performance & Backlog Metrics (2 tests passed)
    4. Worker Operations & Workload Visibility (2 tests passed)
    5. Time-Series Trends Aggregation (2 tests passed)
    6. Query Validation & Error Handling (3 tests passed)
Test Suites: 1 passed, 1 total
Tests:       18 passed, 18 total
```

### Frontend Tests
Execute the frontend operational dashboard test suite:
```bash
cd frontend && npm test
```
Expected output:
```text
# tests 105
# suites 35
# pass 105
# fail 0
```

### Production Build
Execute Vite production compilation:
```bash
cd frontend && npm run build
```
Expected output:
```text
✓ 1959 modules transformed.
dist/index.html                   0.92 kB │ gzip:   0.49 kB
dist/assets/index-DyD5z4GQ.css   22.58 kB │ gzip:   4.51 kB
dist/assets/index-DleQq895.js   772.71 kB │ gzip: 185.86 kB
✓ built in 838ms (0 errors)
```

### Frontend Linter
Execute oxlint verification:
```bash
cd frontend && npm run lint
```
Expected output:
```text
Found 41 warnings and 0 errors.
Exit code: 0
```
