# CivicSense — Phase 5.4D: Vercel & Render Deployment Configuration & Preflight Report

**Document ID:** CS-DEPLOY-P5-54D-001  
**Milestone:** Phase 5.4D: Vercel & Render Deployment Configuration  
**Target Architecture:** React SPA on Vercel + Express Node.js API on Render + Python FastAPI on AWS GPU (M5.4C)  
**Role:** Senior DevOps Engineer and Deployment Architect  
**Status:** COMPLETE (Configuration Preparation & Local Preflight Gate — Zero Cloud Resources Deployed)

---

## 1. Verified Git Baseline

The deployment preparation and configuration audits for Phase 5.4D were established from the following verified baseline:

| Item | Expected | Verified State | Status |
| :--- | :--- | :--- | :--- |
| **Repository** | `CivicSense` | `CivicSense` | Verified |
| **Develop Branch HEAD** | `1e51594` | `1e51594dc97acf5830dba35659cd444e34750139` | Synchronized with `origin/develop` |
| **Main Branch Baseline** | `402041e` | `402041ed1724e4a23b37b1857dd182909900f274` | Clean, Unmodified |
| **Stable Release Tag** | `v0.5.0-phase4c-production-hardening` | Tag object `c35bf3c` pointing to `402041e` | Verified |
| **M5.4A Merge Status** | PR #32 (`3a79db3`) | Present in `develop` ancestry | Verified |
| **M5.4B Merge Status** | PR #33 (`fa81e5d`) | Present in `develop` ancestry | Verified |
| **M5.4C Merge Status** | PR #34 (`1e51594`) | Present in `develop` ancestry | Verified |
| **Feature Branch** | `feature/phase5-m54d-vercel-render-config` | Created directly from `1e51594` | Active |
| **Working Tree Safety** | Clean | Clean, isolated | Confirmed |

> [!IMPORTANT]
> Neither `main` nor `develop` have been modified during this milestone. No live cloud resources on Vercel, Render, AWS, or MongoDB Atlas were provisioned or modified.

---

## 2. Vercel Frontend Configuration

The CivicSense frontend is a modern single-page application built with React 19 and Vite 8 (`frontend/package.json`).

### 2.1 Manifest Audit (`frontend/vercel.json`)
The Vercel deployment manifest is located at [frontend/vercel.json](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/vercel.json) and configures SPA routing and production HTTP response headers:

```json
{
  "rewrites": [
    {
      "source": "/(.*)",
      "destination": "/index.html"
    }
  ],
  "headers": [
    {
      "source": "/(.*)",
      "headers": [
        {
          "key": "X-Content-Type-Options",
          "value": "nosniff"
        },
        {
          "key": "X-Frame-Options",
          "value": "DENY"
        },
        {
          "key": "Referrer-Policy",
          "value": "strict-origin-when-cross-origin"
        }
      ]
    },
    {
      "source": "/assets/(.*)",
      "headers": [
        {
          "key": "Cache-Control",
          "value": "public, max-age=31536000, immutable"
        }
      ]
    }
  ]
}
```

### 2.2 Vercel Project Settings

| Setting | Required Value | Rationale |
| :--- | :--- | :--- |
| **Framework Preset** | `Vite` | Configures Vercel build optimizer for Vite. |
| **Root Directory** | `frontend` | Isolates frontend build from root and server directories. |
| **Build Command** | `npm run build` (or `vite build`) | Compiles production assets into `dist/`. |
| **Output Directory** | `dist` | Default Vite build output target. |
| **Install Command** | `npm ci` | Ensures reproducible, lockfile-pinned dependencies. |
| **Node.js Version** | `20.x` | Aligns with CI runner and production target. |

### 2.3 Frontend Environment Variables (Build-Time)
Vite embeds variables prefixed with `VITE_` into static JavaScript bundles during build execution:

- **`VITE_API_BASE_URL`**: Fully qualified URL path to the backend API.
  - Production format: `https://<render-service-name>.onrender.com/api` or `https://api.civicsense.org/api`.
  - Invariant: Must **never** point to `http://localhost:*` or loopback in production.
- **`VITE_USE_MOCK_API`**: Boolean toggle controlling in-browser mock storage.
  - Production value: `false` (Mandatory).
  - Safety check: If omitted or set to `false`, all client requests route to the real Express backend.

> [!CAUTION]
> Because `VITE_*` variables are baked into static client bundles, **never** define backend secrets, database connection strings, JWT secrets, or AWS access keys in Vercel environment variables.

---

## 3. Render Backend Configuration

The CivicSense backend is an Express 5 REST API running on Node.js 20+ ([server/src/server.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/server.js)).

### 3.1 Declarative Manifest Audit (`render.yaml`)
The Render deployment blueprint is declared at the repository root [render.yaml](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/render.yaml):

```yaml
services:
  - type: web
    name: civicsense-backend
    runtime: node
    plan: starter
    region: oregon
    rootDir: server
    buildCommand: npm ci
    startCommand: node src/server.js
    healthCheckPath: /api/health
    envVars:
      - key: NODE_ENV
        value: production
      - key: PORT
        value: 10000
      - key: TRUST_PROXY
        value: "1"
      - key: MONGODB_URI
        sync: false
      - key: JWT_SECRET
        sync: false
      - key: JWT_EXPIRES_IN
        value: 7d
      - key: CORS_ORIGINS
        sync: false
      - key: STORAGE_PROVIDER
        value: s3
      - key: S3_BUCKET_NAME
        sync: false
      - key: S3_REGION
        value: us-east-1
      - key: S3_ENDPOINT
        sync: false
      - key: AWS_ACCESS_KEY_ID
        sync: false
      - key: AWS_SECRET_ACCESS_KEY
        sync: false
      - key: S3_FORCE_PATH_STYLE
        value: "false"
      - key: AI_SERVICE_URL
        sync: false
      - key: AI_SERVICE_TOKEN
        sync: false
      - key: ALLOW_DEGRADED_AI
        value: "false"
```

### 3.2 Key Operational Invariants
1. **Port Binding:** The service binds to `process.env.PORT || 5000`. Render injects `PORT=10000` into the container environment.
2. **Reverse Proxy Trust:** `TRUST_PROXY=1` instructs Express to trust Render's reverse proxy header (`X-Forwarded-For`) for accurate client IP identification in rate limiters and audit trails.
3. **Secret Hygiene (`sync: false`):** All sensitive production credentials (`MONGODB_URI`, `JWT_SECRET`, `S3_BUCKET_NAME`, `AWS_SECRET_ACCESS_KEY`, `AI_SERVICE_TOKEN`) are marked `sync: false`, ensuring zero secrets exist in source control.
4. **Mandatory S3 Storage:** `STORAGE_PROVIDER=s3` is enforced in production. Ephemeral local container storage is strictly prohibited by `getStorageProvider()` ([server/src/services/storage/index.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/storage/index.js)).
5. **AI Degraded Mode Flag:** `ALLOW_DEGRADED_AI` defaults to `"false"`. If deploying the backend prior to provisioning the AWS GPU host, operators can temporarily set `ALLOW_DEGRADED_AI: "true"` to permit startup without `AI_SERVICE_URL`.

---

## 4. Environment-Variable Matrix

### 4.1 Frontend Environment Variables (Vercel)

| Variable | Environment | Required | Example Production Value | Purpose / Rule |
| :--- | :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Production | **YES** | `https://civicsense-backend.onrender.com/api` | Target base URL for all REST API endpoints. |
| `VITE_USE_MOCK_API` | Production | **YES** | `false` | Must be `false` in production. Disables synthetic client mocks. |

### 4.2 Backend Environment Variables (Render)

| Variable | Required in Prod | Secret? | Source / Configuration | Description / Validation Rule |
| :--- | :--- | :--- | :--- | :--- |
| `NODE_ENV` | Yes | No | `render.yaml` (`production`) | Triggers production validation rules and secure defaults. |
| `PORT` | Yes | No | Render Injected (`10000`) | Port on which the HTTP server listens. |
| `TRUST_PROXY` | Yes | No | `render.yaml` (`1`) | Enables trusted reverse proxy headers for rate limiting. |
| `MONGODB_URI` | **YES** | **YES** | Render Dashboard (`sync: false`) | MongoDB Atlas replica set URI (`mongodb+srv://...`). Loopback addresses rejected. |
| `JWT_SECRET` | **YES** | **YES** | Render Dashboard (`sync: false`) | Secret key for JWT signing. Minimum 32 chars; default placeholder rejected. |
| `JWT_EXPIRES_IN` | No | No | `render.yaml` (`7d`) | Token expiration lifespan. |
| `CORS_ORIGINS` | **YES** | No | Render Dashboard (`sync: false`) | Comma-separated allowed frontend origins (e.g., `https://civicsense.vercel.app`). |
| `STORAGE_PROVIDER` | **YES** | No | `render.yaml` (`s3`) | Must be `'s3'`, `'s3-compatible'`, or `'aws'`. Local storage forbidden in prod. |
| `S3_BUCKET_NAME` | **YES** | No | Render Dashboard (`sync: false`) | Target private S3 bucket name. |
| `S3_REGION` | Yes | No | `render.yaml` (`us-east-1`) | AWS region for bucket operations. |
| `S3_ENDPOINT` | No | No | Render Dashboard (`sync: false`) | Custom endpoint for Cloudflare R2 / MinIO (optional). Must use `https://` in prod. |
| `AWS_ACCESS_KEY_ID` | Optional* | **YES** | Render Dashboard (`sync: false`) | S3 IAM user access key (optional if using instance profile). |
| `AWS_SECRET_ACCESS_KEY` | Optional* | **YES** | Render Dashboard (`sync: false`) | S3 IAM user secret access key. |
| `S3_FORCE_PATH_STYLE` | No | No | `render.yaml` (`false`) | Virtual hosted style for AWS S3; true for MinIO. |
| `AI_SERVICE_URL` | Conditional | No | Render Dashboard (`sync: false`) | HTTPS URL to FastAPI AI microservice on AWS EC2 (`https://ai.civicsense.org/api/v1`). |
| `AI_SERVICE_TOKEN` | Conditional | **YES** | Render Dashboard (`sync: false`) | Cryptographic Bearer token shared with FastAPI. Minimum 16 chars. |
| `ALLOW_DEGRADED_AI` | No | No | `render.yaml` (`false`) | Explicit toggle allowing startup without AI microservice. |

---

## 5. Frontend/Backend API Relationships & Contracts

All frontend communication routes exclusively through the Express API gateway ([frontend/src/services/apiClient.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/frontend/src/services/apiClient.js)). The browser has **zero** direct network connectivity to FastAPI or Ollama.

```
+-------------------------------------------------------------------------------------------------------+
|  BROWSER CLIENT (Vercel SPA: https://civicsense.vercel.app)                                            |
|                                                                                                       |
|  apiClient.js (Prefixes all requests with VITE_API_BASE_URL: https://civicsense-backend.onrender.com)  |
|  - Bearer Token injection: Authorization: Bearer <civicsense_token>                                    |
|  - AuthenticatedImage.jsx: Fetches binary stream via GET /api/reports/:id/images/:filename             |
+-------------------------------------------------------------------------------------------------------+
                                                   |
                                                   | HTTPS (TLS 1.3) + Bearer JWT
                                                   v
+-------------------------------------------------------------------------------------------------------+
|  EXPRESS BACKEND (Render Web Service: https://civicsense-backend.onrender.com)                         |
|                                                                                                       |
|  - /api/health (Liveness) & /api/health/ready (Readiness)                                             |
|  - /api/auth/register, /api/auth/login                                                                |
|  - /api/reports, /api/reports/:id, /api/reports/:id/images/:filename                                  |
|  - /api/reports/:id/analyze -> proxies to AI microservice                                             |
|  - /api/incidents, /api/incidents/candidates/:id, /api/incidents/:id/link                              |
|  - /api/assignments/my-tasks, /api/assignments/:id/start, /api/assignments/:id/evidence              |
|  - /api/resolutions/report/:id, /api/resolutions/:id/confirm, /api/resolutions/:id/verify              |
+-------------------------------------------------------------------------------------------------------+
                                                   |
                                                   | Authenticated HTTPS + Bearer AI_SERVICE_TOKEN
                                                   v
+-------------------------------------------------------------------------------------------------------+
|  FASTAPI AI SERVICE (AWS EC2 GPU Host: https://ai.civicsense.org/api/v1)                              |
|                                                                                                       |
|  - /health (Liveness) & /health/ready (Readiness)                                                     |
|  - /api/v1/classify                                                                                   |
|  - /api/v1/civicfix/analyze                                                                           |
|  - /api/v1/vision/analyze (multimodal VLM llava:7b)                                                   |
|  - /api/v1/vision/compare-resolution (Before/After VLM comparison)                                     |
|  - /api/v1/similarity/score, /api/v1/similarity/rank                                                  |
+-------------------------------------------------------------------------------------------------------+
                                                   |
                                                   | Loopback HTTP (127.0.0.1:11434 ONLY)
                                                   v
+-------------------------------------------------------------------------------------------------------+
|  OLLAMA DAEMON (EC2 Systemd Host Service) -> Persistent EBS Models (llava:7b, llama3.2:3b)            |
+-------------------------------------------------------------------------------------------------------+
```

> [!IMPORTANT]
> **Render-to-AWS Security State & Deployment Gate:**
> The TLS 1.3 reverse-proxy termination, domain name (`ai.civicsense.org`), security groups, and Bearer token enforcement shown between Render and AWS represent documented architectural preparation and deployment targets. They do **NOT** constitute a deployed or live secured endpoint. The AI endpoint cannot be claimed as secured until the actual reverse proxy (NGINX/Caddy), TLS certificates, firewall rules, and token authentication are provisioned, running, and validated against the live EC2 host in milestone M5.4E.

### 5.1 Endpoint Contract Catalog

| Workflow Domain | Client Service | HTTP Method & Path | Auth Guard | Payload Type |
| :--- | :--- | :--- | :--- | :--- |
| **Authentication** | `authService.js` | `POST /api/auth/register` | Public | JSON (`{ name, email, password, role }`) |
| **Authentication** | `authService.js` | `POST /api/auth/login` | Public | JSON (`{ email, password }`) |
| **Citizen Reports** | `reportService.js` | `POST /api/reports` | JWT (Citizen) | `multipart/form-data` (images) or JSON |
| **Report Listing** | `reportService.js` | `GET /api/reports` | JWT (User) | Query params (filters, pagination) |
| **Report Detail** | `reportService.js` | `GET /api/reports/:id` | JWT (RBAC) | Path parameter |
| **Evidence Image** | `AuthenticatedImage.jsx` | `GET /api/reports/:id/images/:filename` | JWT (RBAC) | Binary stream -> Blob URL |
| **AI Analysis Trigger** | `reportService.js` | `POST /api/reports/:id/analyze` | JWT (Staff/Citizen) | JSON (`{ analysisType: 'comprehensive' }`) |
| **Incident List** | `incidentService.js` | `GET /api/incidents` | JWT (Authority) | Query params (`status, category, priority`) |
| **Incident Candidate Ranking** | `incidentService.js` | `GET /api/incidents/candidates/:id` | JWT (Authority) | Path parameter + Query params |
| **Link Report** | `incidentService.js` | `POST /api/incidents/:id/link` | JWT (Authority) | JSON (`{ reportId, reason }`) |
| **Field Tasks** | `assignmentService.js` | `GET /api/assignments/my-tasks` | JWT (Worker) | Query params (`status, priority, page`) |
| **Accept Work Order** | `assignmentService.js` | `POST /api/assignments/:id/accept` | JWT (Worker) | Path parameter |
| **Upload Evidence Draft** | `assignmentService.js` | `POST /api/assignments/:id/evidence` | JWT (Worker) | `multipart/form-data` (`type: 'before'/'after'`) |
| **Submit Resolution** | `assignmentService.js` | `POST /api/assignments/:id/resolution` | JWT (Worker) | JSON (`{ summary, beforeImages, afterImages }`) |
| **Citizen Confirmation** | `resolutionService.js` | `POST /api/resolutions/:id/confirm` | JWT (Citizen) | JSON (`{ feedbackRating, comments }`) |
| **Citizen Dispute** | `resolutionService.js` | `POST /api/resolutions/:id/dispute` | JWT (Citizen) | JSON (`{ disputeReason }`) |
| **Supervisor Verification Queue** | `resolutionService.js` | `GET /api/resolutions/pending` | JWT (Supervisor) | Query params (`department, priority`) |
| **Supervisor Vision Assessment** | `resolutionService.js` | `POST /api/resolutions/:id/analyze-vision` | JWT (Supervisor) | Path parameter |
| **Approve Resolution** | `resolutionService.js` | `POST /api/resolutions/:id/verify` | JWT (Supervisor) | JSON (`{ verificationNotes }`) |
| **Reject / Rework Resolution** | `resolutionService.js` | `POST /api/resolutions/:id/reject` | JWT (Supervisor) | JSON (`{ reason }`) |

---

## 6. CORS, Authentication and Cookie Policy

### 6.1 Authentication Transport
- **Mechanism:** Stateless JSON Web Tokens (JWT) signed with HMAC-SHA256 via `JWT_SECRET`.
- **Client Storage:** `localStorage` under `civicsense_token`.
- **Header Transport:** Transmitted via standard HTTP request header:
  ```
  Authorization: Bearer <civicsense_token>
  ```
- **Cookie Usage:** The application does **not** rely on ambient session cookies for authentication. JWTs are transmitted explicitly in headers. This eliminates CSRF attack vectors on API endpoints.
- **Image URL Sanitization:** JWTs are **never** appended to image URLs or query strings (e.g., `?token=...`). The `AuthenticatedImage` component fetches binary image data via authenticated `fetch` and converts the stream to an in-memory `blob:` URL, revoking it on component unmount.

### 6.2 Cross-Origin Resource Sharing (CORS) Policy
Configured in [server/src/app.js](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/app.js):
- **Allowed Origins:** Populated strictly from `CORS_ORIGINS` environment variable (e.g., `https://civicsense.vercel.app`).
- **No Wildcards:** Wildcard origins (`*`) are prohibited when credentials are enabled.
- **Production Validation:** `validateEnv.js` mandates `CORS_ORIGINS` in production; missing configuration prevents server startup.
- **Supported Methods:** `GET, POST, PUT, PATCH, DELETE, OPTIONS`.
- **Supported Headers:** `Content-Type, Authorization, X-Requested-With`.
- **Preflight Success:** Options preflight responds with HTTP 200.

---

## 7. Health and Readiness Checks

### 7.1 Backend Liveness Probe (`GET /api/health`)
- **Target:** Configured as Render's native health check path (`healthCheckPath: /api/health`).
- **Behavior:** Returns HTTP 200 immediately if the Node.js process is active.
- **Response:**
  ```json
  {
    "success": true,
    "message": "CivicSense Backend Engine is operational",
    "status": "operational",
    "timestamp": "2026-10-13T14:30:00.000Z",
    "environment": "production"
  }
  ```
- **Information Leak Audit:** Confirms zero secrets, database connection strings, or internal IPs are exposed.

### 7.2 Backend Readiness Probe (`GET /api/health/ready`)
- **Target:** External synthetic monitors and load balancer readiness gates.
- **Behavior:** Checks MongoDB connection state (`mongoose.connection.readyState === 1`).
- **Response (Ready - 200 OK):**
  ```json
  {
    "success": true,
    "status": "ready",
    "message": "CivicSense Backend Engine and dependencies are ready",
    "database": "connected",
    "timestamp": "2026-10-13T14:30:00.000Z"
  }
  ```
- **Response (Not Ready - 503 Service Unavailable):**
  ```json
  {
    "success": false,
    "status": "not_ready",
    "message": "Database dependency is unavailable",
    "database": "disconnected",
    "timestamp": "2026-10-13T14:30:00.000Z"
  }
  ```

---

## 8. Build, Startup, and Preflight Commands

### 8.1 Deployment Preflight Script (`scripts/validate_deployment_config.js`)
An automated preflight validator checks configuration syntax and security invariants without sending network requests:

```bash
# Run deployment configuration preflight validation
node scripts/validate_deployment_config.js
```

### 8.2 Build and Start Commands by Service

| Service | Build Command | Start / Preview Command | Working Directory |
| :--- | :--- | :--- | :--- |
| **Frontend (Vercel)** | `npm run build` (`vite build`) | `vite preview` | `frontend/` |
| **Backend (Render)** | `npm ci` | `node src/server.js` | `server/` |
| **AI Service (AWS)** | `docker build -t civicsense-ai:1.3.0 .` | `docker run --network host ...` | `ai-services/` |

---

## 9. Rollback Procedures

### 9.1 Vercel Frontend Rollback (Instant)
1. Open the **Vercel Dashboard** -> Project `civicsense-frontend` -> **Deployments**.
2. Locate the previously verified stable deployment.
3. Click the three dots menu (`...`) -> **Promote to Production** (Instant atomic alias cutover).
4. **Estimated MTTR:** < 10 seconds.

### 9.2 Render Backend Rollback
1. Open the **Render Dashboard** -> Web Service `civicsense-backend` -> **Deploys**.
2. Select the previous successful deployment -> Click **Rollback to this deploy**.
3. Render immediately boots the previous immutable container image.
4. **Estimated MTTR:** < 60 seconds.

### 9.3 Degraded AI Emergency Fallback
If the AWS AI microservice experiences an outage while the backend remains operational:
1. In Render Dashboard, set `ALLOW_DEGRADED_AI="true"` and temporarily clear `AI_SERVICE_URL`.
2. Save changes (triggers zero-downtime rolling restart).
3. Express enters verified degraded mode: citizen reporting and field operations continue uninterrupted using rule-based spatial fallbacks.

---

## 10. Continuous Integration (CI) Audit

GitHub Actions CI status for develop baseline (`1e51594`) and feature branch (`feature/phase5-m54d-vercel-render-config` at commits `2b06395` & `8a8e209`):

| Job Name | CI Target | Event | Status | Conclusion |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend (Lint & Build)** | `develop` (`1e51594`) | `push` / `pull_request` | `completed` | **`success`** |
| **AI Services (Pytest Suite)** | `develop` (`1e51594`) | `push` / `pull_request` | `completed` | **`success`** |
| **Backend (Unit & Integration Tests)** | `develop` (`1e51594`) | `push` / `pull_request` | `completed` | **`success`** |
| **Frontend (Lint & Build)** | `feature/phase5-m54d...` (`2b06395`) | `push` | `completed` | **`success`** |
| **AI Services (Pytest Suite)** | `feature/phase5-m54d...` (`2b06395`) | `push` | `completed` | **`success`** |
| **Backend (Unit & Integration Tests)** | `feature/phase5-m54d...` (`2b06395`) | `push` | `completed` | **`success`** |
| **Frontend (Lint & Build)** | `feature/phase5-m54d...` (`8a8e209`) | `push` | `completed` | **`success`** |
| **AI Services (Pytest Suite)** | `feature/phase5-m54d...` (`8a8e209`) | `push` | `completed` | **`success`** |
| **Backend (Unit & Integration Tests)** | `feature/phase5-m54d...` (`8a8e209`) | `push` | `completed` | **`success`** |

All CI check runs passed cleanly across both the integration baseline and the feature branch commits.

---

## 11. Remaining Cloud and Network Dependencies (Deployment Gates)

The following items are formal external prerequisites that must be provisioned in an approved deployment phase before live production traffic can be served:

1. **Private S3-Compatible Object Store:**
   - Creation of an S3 bucket (or Cloudflare R2 bucket) with public access blocked and AES-256 server-side encryption enabled.
   - IAM user credentials (`AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`) scoped strictly to `s3:PutObject`, `s3:GetObject`, `s3:DeleteObject`.
2. **MongoDB Atlas Production Replica Set:**
   - Production M10+ replica set with 2dsphere indexing and IP access list permitting Render egress IPs.
3. **AWS GPU EC2 Host Provisioning (`g4dn.xlarge`):**
   - Host launch, NVIDIA 535+ driver installation, CUDA 12.2+ setup.
   - Systemd Ollama installation with persistent storage on EBS (`/opt/ollama/models`).
   - Execution of `ollama pull llava:7b` and `ollama pull llama3.2:3b`.
4. **Render-to-AWS Network Connectivity:**
   - Due to Render's dynamic multi-tenant egress pool, the primary access boundary is TLS 1.3 reverse proxy (NGINX/Caddy) with Bearer token authentication (`AI_SERVICE_TOKEN`).
   - DNS record creation (e.g., `ai.civicsense.org`) and Let's Encrypt TLS certificate provisioning on the EC2 host.
   - Optional dedicated egress NAT proxy add-on on Render (Fixie / QuotaGuard) if single-IP Security Group whitelisting is required.
   - **Deployment Gate:** This transport is documented preparation only. No claim is made that the endpoint is secured or reachable until live reverse proxy, TLS, firewall, and token authorization are deployed and validated in M5.4E.
5. **End-to-End Live Integration Validation:**
   - Live smoke test (`scripts/smoke_test.py`) execution on the deployed GPU host.
   - Live cross-service smoke testing after Render environment variables are populated.

---

## 12. Tests Performed and Verification Scope

### 12.1 Local Automated Verification Performed

| Verification Suite | Target | Test Count | Result | Runtime |
| :--- | :--- | :--- | :--- | :--- |
| **Deployment Preflight Script** | `scripts/validate_deployment_config.js` | 10 checks | **10 / 10 PASSED** | 50ms |
| **Backend Regression Suite** | `server/tests/` | 18 suites / 266 tests | **266 / 266 PASSED** | 182.4s |
| **AI Microservice Pytest Suite** | `ai-services/tests/` | 8 files / 108 tests | **108 / 108 PASSED** | 42.87s |
| **Frontend Linter** | `frontend/` (oxlint) | 72 files | **0 ERRORS**, 31 warnings | 84ms |
| **Frontend Production Build** | `frontend/` (vite build) | 1944 modules | **PASSED** (exit 0) | 675ms |
| **Git Diff Whitespace Check** | Repository | Diff inspection | **PASSED** (clean) | Instant |

### 12.2 Tests Not Performed in This Environment
- Live HTTP requests between Vercel and Render (services not yet provisioned).
- Live cloud S3 PUT/GET against real AWS S3 bucket (validated via in-memory mock in `objectStorage.test.js`).
- Live GPU CUDA tensor generation on AWS EC2 (validated via mocked Ollama in pytest).

---

## 13. Final Readiness Checklist

- [x] `develop` baseline verified at `1e51594`; M5.4A, M5.4B, M5.4C confirmed merged.
- [x] Feature branch `feature/phase5-m54d-vercel-render-config` isolated from `main`.
- [x] `frontend/vercel.json` configured with SPA rewrites, security headers, and asset caching.
- [x] `render.yaml` declares valid web service blueprint (`rootDir: server`, `npm ci`, `node src/server.js`, `/api/health`).
- [x] `render.yaml` contains `ALLOW_DEGRADED_AI: "false"` with zero hardcoded secrets (`sync: false`).
- [x] All 11 required production backend variables match `validateEnv.js`.
- [x] `scripts/validate_deployment_config.js` created and passing 10/10 preflight checks.
- [x] S3-compatible storage confirmed strictly mandatory in production.
- [x] Authenticated report and resolution image routes stream via JWT Authorization headers (no tokens in URLs).
- [x] Client SPA makes zero direct requests to FastAPI or Ollama; all requests proxy through Express API.
- [x] External cloud dependencies (S3, AWS GPU host, DNS/TLS) documented as explicit deployment gates.

---

## 14. Git Branch and Commits

- **Feature Branch:** `feature/phase5-m54d-vercel-render-config`
- **Starting Commit:** `1e51594`
- **Commits on Branch:**
  - `2b06395`: `feat(deploy): prepare Vercel and Render deployment configuration for M5.4D`
  - `8a8e209`: `docs(deploy): document verified GitHub Actions check runs for M5.4D`
- **Tracking:** Pushed to `origin/feature/phase5-m54d-vercel-render-config`.
- **Branch Invariant:** Zero commits to `main` or `develop`. Zero cloud resources provisioned.
