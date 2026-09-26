# CivicSense — Phase 5.1 Production Readiness & Deployment Architecture Audit

**Document Version:** 1.0.0  
**Audit Date:** September 2026  
**Audited Branch:** `develop`  
**Audited Commit HEAD:** `2be138b`  
**Working Tree Status:** Clean  
**Milestone Scope:** Phase 5.1 Production Readiness & Deployment Architecture Audit  

---

## 1. Executive Summary

CivicSense has successfully completed and closed all functional capability milestones from **Phase 1 Foundation** through **Phase 4C Resolution & Field Operations** (culminating in the M4C.7D full integrated validation pass). The platform represents a multi-tier, AI-augmented civic issue intelligence and resolution platform comprising:
1. A modern **React 19 / Vite 8** Single Page Application with custom vanilla CSS design system and responsive interfaces for Citizens, Municipal Authorities, Field Workers, and Supervisors.
2. A **Node.js / Express 5** RESTful backend engine with Mongoose 9 data modeling, strict Role-Based Access Control (RBAC), magic-byte validated image sanitization, and transactional compensation patterns.
3. A **Python / FastAPI** AI microservice orchestrating Ollama LLMs (`llama3.2:3b`), Vision-Language Models (`llava:7b`), multi-agent workflow pipelines (CivicFix), and deterministic multi-signal incident similarity engines (`all-MiniLM-L6-v2`).

This audit evaluates the codebase to determine exact requirements, architectural gaps, operational risks, and necessary configuration steps to transition the system from **Local / Development-Validated** to **Production-Deployable**.

### Final Audit Verdict

```
================================================================================
FINAL VERDICT: READY WITH BLOCKERS
================================================================================
```

**Verdict Summary:**  
The core application code, business logic, data models, AI safety guardrails, image processing pipelines, and role-based access controls are complete, cohesive, and architecturally sound. However, the system cannot be deployed safely to production in its immediate state without resolving **4 Critical (P0)** deployment blockers:
1. **Local Filesystem Storage Incompatibility:** Render's ephemeral filesystem will lose private evidence images upon restart/redeploy unless attached to persistent storage or an S3-compatible object store.
2. **Permissive CORS Default:** Backend currently enables wildcard `app.use(cors())`, exposing internal endpoints to arbitrary web origins.
3. **Optional Service Token Fallback:** AI microservice authentication bypasses token verification when `AI_SERVICE_TOKEN` is unset in development.
4. **Missing SPA Routing Fallback:** Vercel requires single-page application URL rewrite rules (`vercel.json`) to prevent 404 errors on deep route refresh.

Addressing these blockers requires zero alterations to core domain logic, schema structure, or AI algorithms, and can be systematically executed during Phase 5.2 deployment hardening.

---

## 2. Current Architecture

The development-validated architecture consists of the following components running across local network interfaces:

```
+-----------------------------------------------------------------------------+
|                               Client Browser                                |
|   (React 19 + Vite 8 SPA + React Router 7 + AuthenticatedImage Blob Cache)  |
+-----------------------------------------------------------------------------+
                                       │
                                       │ HTTP REST / JSON / Multipart
                                       ▼
+-----------------------------------------------------------------------------+
|                           Node.js Express Backend                           |
|  - Port: 5000 (process.env.PORT)                                            |
|  - Security: Helmet (cross-origin resource policy), Rate Limiter (200/15m)  |
|  - Auth: JWT Bearer tokens + bcryptjs (10 rounds) + RBAC Middleware         |
|  - Media Processing: Multer memoryStorage + Magic Bytes + Sharp (WebP/EXIF) |
|  - Private Local Storage: server/uploads/private/{reports,resolutions}      |
|  - Mongoose 9 ODM with executeWithTransactionOrFallback                     |
+-----------------------------------------------------------------------------+
             │                                              │
             │ HTTP REST (Internal)                         │ Mongoose / TCP
             ▼                                              ▼
+-------------------------------------+   +-----------------------------------+
|       Python FastAPI AI Service     |   |             MongoDB               |
|  - Port: 8000 (AI_SERVICE_PORT)     |   |  - Local mongod or MongoDB Atlas  |
|  - Endpoints:                       |   |  - Replica Set / Standalone       |
|    * /api/v1/classify               |   |  - GeoJSON 2dsphere indexing      |
|    * /api/v1/civicfix/analyze       |   |  - Atomic Counter sequences       |
|    * /api/v1/vision/analyze         |   +-----------------------------------+
|    * /api/v1/vision/compare-res     |
|    * /api/v1/similarity/score       |
|    * /api/v1/similarity/rank        |
|  - In-Process Embedding Model:      |
|    * all-MiniLM-L6-v2 (LRU Cache)   |
+-------------------------------------+
             │
             │ HTTP REST (Private Loopback)
             ▼
+-------------------------------------+
|         Ollama HTTP Daemon          |
|  - Port: 11434                      |
|  - Models:                          |
|    * llama3.2:3b (Text / CivicFix)  |
|    * llava:7b (Multimodal Vision)   |
+-------------------------------------+
```

---

## 3. Production Target Architecture

The target production topology distributes responsibilities across managed cloud platforms, establishing strict network and security perimeters:

```
                            [ Public Internet / Citizens & Staff ]
                                              │
                                              │ HTTPS (TLS 1.3)
                                              ▼
                         +-----------------------------------------+
                         |             Vercel Edge CDN             |
                         |  - React 19 Production SPA Assets       |
                         |  - vercel.json SPA Rewrites             |
                         |  - Domain: https://civicsense.org       |
                         +-----------------------------------------+
                                              │
                                              │ HTTPS API Requests
                                              ▼
                         +-----------------------------------------+
                         |            Render Web Service           |
                         |  - Node.js 20+ Express Backend Engine   |
                         |  - Domain: https://api.civicsense.org   |
                         |  - CORS locked to Vercel origin         |
                         |  - Reverse Proxy Trust Configured       |
                         +-----------------------------------------+
                            │                  │                 │
             Private HTTPS  │   MongoDB Wire   │   HTTPS / AWS   │
                Auth Header │   Protocol (TLS) │   Signed URLs   │
                            ▼                  │                 ▼
+---------------------------------------+      │   +---------------------------+
|          AWS GPU EC2 Instance         |      │   |  S3-Compatible Storage    |
|       (g4dn.xlarge / g5.xlarge)       |      │   | (AWS S3 / Cloudflare R2)  |
|  +---------------------------------+  |      │   | - Encrypted at rest       |
|  |       FastAPI AI Container      |  |      │   | - Private evidence bucket |
|  | - Port 8000 (Security Group)    |  |      │   | - Zero public direct URLs |
|  | - AI_SERVICE_TOKEN Enforcement  |  |      │   +---------------------------+
|  | - all-MiniLM-L6-v2 Embedding    |  |      │
|  +---------------------------------+  |      │
|                  │                    |      │
|        Loopback  │ HTTP :11434        |      │
|                  ▼                    |      │
|  +---------------------------------+  |      │
|  |       Ollama GPU Daemon         |  |      │
|  | - llama3.2:3b (Text Reasoning)  |  |      │
|  | - llava:7b (Multimodal Vision)  |  |      │
|  +---------------------------------+  |      │
+---------------------------------------+      │
                                               ▼
                              +---------------------------------+
                              |       MongoDB Atlas M10+        |
                              | - 3-Node Primary/Secondary RS   |
                              | - Native ACID Transactions      |
                              | - Automated Daily Backups       |
                              | - IP Access List Restricted     |
                              +---------------------------------+
```

---

## 4. Repository Inventory

Detailed inspection of the repository structure across all subsystems:

| Directory / Artifact | Purpose | Production Readiness Status | Observations & Gaps |
| :--- | :--- | :--- | :--- |
| `frontend/` | React 19 UI application | **Production Ready with Config** | Full UI complete; requires `vercel.json` and production API base URL injection. |
| `frontend/vite.config.js` | Vite bundler config | **Valid** | Standard React plugin; build generates clean static bundle in `dist/`. |
| `frontend/.env.example` | Frontend env template | **Documented** | Defines `VITE_API_BASE_URL` and `VITE_USE_MOCK_API`. |
| `server/` | Express backend engine | **Production Ready with Hardening** | Complete RBAC, validations, and models; needs proxy trust, CORS locking, and storage adapter. |
| `server/package.json` | Backend dependencies | **Valid** | Production dependencies pinned (`express`, `mongoose`, `multer`, `sharp`, `helmet`, `bcryptjs`, `jsonwebtoken`). |
| `server/.env.example` | Backend env template | **Documented** | Defines `PORT`, `MONGODB_URI`, `JWT_SECRET`, `JWT_EXPIRES_IN`, `NODE_ENV`, `AI_SERVICE_URL`, `AI_SERVICE_TOKEN`. |
| `server/src/server.js` | Server entry point | **Valid** | Connects DB before starting listener; handles `unhandledRejection`. |
| `server/src/app.js` | Express app & middleware | **Requires Update** | Missing `trust proxy` setting; CORS is currently wildcard `*`. |
| `ai-services/` | Python AI microservice | **Production Ready with Container** | Complete routers and pipeline; requires Dockerfile and production GPU host. |
| `ai-services/requirements.txt` | Python dependencies | **Valid** | Defines `fastapi`, `uvicorn`, `pydantic`, `sentence-transformers`, `scikit-learn`, `requests`, `httpx`. |
| `ai-services/api/config.py` | FastAPI configuration | **Valid** | Parameterizes Ollama URL, models, timeouts, thresholds via environment. |
| `Dockerfiles / Compose` | Container configurations | **Missing (P1)** | No `Dockerfile` or `docker-compose.yml` present in repository. |
| `.github/workflows/` | CI/CD test automation | **Missing (P1)** | No GitHub Actions workflows configured. |

---

## 5. Environment Variables Inventory

Complete inventory of environment variables across all services:

| Variable Name | Subsystem | Req / Opt | Dev Default / Value | Production Requirement | Secret Status | Documented in Example? |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Frontend | Required | `http://localhost:5000/api` | Full URL to backend API (e.g. `https://api.civicsense.org/api`) | Non-Secret | Yes (`frontend/.env.example`) |
| `VITE_USE_MOCK_API` | Frontend | Required | `false` | Must be strictly `false` in production | Non-Secret | Yes (`frontend/.env.example`) |
| `PORT` | Backend | Optional | `5000` | Injected dynamically by Render / host | Non-Secret | Yes (`server/.env.example`) |
| `NODE_ENV` | Backend | Required | `development` | Must be `production` | Non-Secret | Yes (`server/.env.example`) |
| `MONGODB_URI` | Backend | Required | `mongodb://localhost:27017/civicsense` | TLS connection string to MongoDB Atlas replica set | **Secret** | Yes (`server/.env.example`) |
| `JWT_SECRET` | Backend | Required | `civicsense_jwt_secret_key_...` | High-entropy 256-bit cryptographically random string | **Secret** | Yes (`server/.env.example`) |
| `JWT_EXPIRES_IN` | Backend | Optional | `7d` | Token expiration duration (e.g. `24h` or `7d`) | Non-Secret | Yes (`server/.env.example`) |
| `AI_SERVICE_URL` | Backend | Required | `http://localhost:8000/api/v1` | URL to private FastAPI service (e.g. `https://ai.internal:8000/api/v1`) | Non-Secret | Yes (`server/.env.example`) |
| `AI_SERVICE_TOKEN` | Backend / AI | Required | `""` (empty) | High-entropy shared secret Bearer token between Backend & FastAPI | **Secret** | Yes (`server/.env.example`) |
| `CORS_ORIGIN` | Backend | Required | `*` (implicit) | Allowed frontend URL (e.g. `https://civicsense.org`) | Non-Secret | **No (P0 Gap)** |
| `AI_SERVICE_PORT` | AI Service | Optional | `8000` | Port for Uvicorn listener inside container | Non-Secret | Documented in `api/config.py` |
| `OLLAMA_BASE_URL` | AI Service | Required | `http://localhost:11434` | Loopback or private VPC URL to Ollama HTTP daemon | Non-Secret | Documented in `api/config.py` |
| `OLLAMA_MODEL` | AI Service | Optional | `llama3.2:3b` | Target text/reasoning LLM tag | Non-Secret | Documented in `api/config.py` |
| `VISION_MODEL` | AI Service | Optional | `llava:7b` | Target multimodal vision VLM tag | Non-Secret | Documented in `api/config.py` |
| `SIMILARITY_EMBEDDING_MODEL` | AI Service | Optional | `all-MiniLM-L6-v2` | SentenceTransformer model identifier | Non-Secret | Documented in `api/similarity/config.py` |
| `VISION_TIMEOUT_SECONDS` | AI Service | Optional | `28` | FastAPI vision route timeout | Non-Secret | Documented in `api/config.py` |
| `CIVICFIX_TIMEOUT_SECONDS` | AI Service | Optional | `55` | FastAPI CivicFix pipeline timeout | Non-Secret | Documented in `api/config.py` |

### Hardcoded Secrets and Credentials Audit
- **Git Commit Inspection:** No production secrets, cloud credentials, or private API keys are committed to Git.
- **Git Ignore Validation:** Root `.gitignore` correctly ignores `.env`, `.env.*`, `*.pem`, `*.key`, `secrets/`, `credentials/`, `node_modules/`, and build artifacts.
- **Default Fallbacks:** All code paths utilize fallback defaults when environment variables are omitted, ensuring development ergonomics while remaining configurable.

---

## 6. Frontend Deployment Audit (Vercel)

### Architecture & Build Validation
- **Bundler:** Vite 8 compiling React 19 JSX and vanilla CSS design system into static JS/CSS bundles.
- **Build Output:** `npm run build` produces static distribution in `dist/` containing `index.html` and hashed asset chunks.
- **Environment Ingestion:** Variables prefixed with `VITE_` are baked into the client bundle at build time via `import.meta.env`.

### Routing & SPA Fallback Requirements
- **Issue:** React Router 7 manages client-side routing (`/reports`, `/reports/:id`, `/field/tasks/:id`, `/supervisor/verify/:id`, `/incidents/:id`).
- **Requirement:** Direct navigation or browser refresh on deep links will result in HTTP 404 on Vercel unless an SPA rewrite rule is present.
- **Remediation:** Create `frontend/vercel.json`:
  ```json
  {
    "rewrites": [
      { "source": "/(.*)", "destination": "/index.html" }
    ]
  }
  ```

### Authentication & Secure Image Handling
- **Auth Storage:** JWT tokens are maintained in `localStorage` under `civicsense_token`.
- **Image Privacy Invariant:** The frontend **never** exposes JWT tokens in image URLs or URL query parameters (`/image.jpg?token=...`).
- **Mechanism:** The `AuthenticatedImage` component (`frontend/src/components/common/AuthenticatedImage.jsx`):
  1. Issues an authenticated `fetch` with `Authorization: Bearer <token>`.
  2. Receives the binary image stream and converts it to an in-memory `Blob`.
  3. Generates a local `blob:` Object URL.
  4. Automatically calls `URL.revokeObjectURL()` on component unmount to prevent memory leaks.

---

## 7. Express Backend Deployment Audit (Render)

### Startup, Port, and Database Lifecycle
- **Port Binding:** `server/src/server.js` dynamically binds `process.env.PORT || 5000`, satisfying Render's dynamic port assignment.
- **DB Connection Pre-flight:** Database connection (`connectDB()`) is strictly awaited **before** invoking `app.listen()`, preventing request handling against uninitialized database pools.
- **Unhandled Rejection:** Global `unhandledRejection` handler closes the HTTP server and exits cleanly on fatal uncaught exceptions.

### Security, Headers, and Middleware
- **Helmet:** `app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }))` sets modern security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: SAMEORIGIN`) while permitting authenticated cross-origin Blob streaming.
- **Rate Limiting:** `express-rate-limit` enforces 200 requests per 15-minute window per IP across `/api`.
- **CORS Policy Gap:** `app.use(cors())` currently permits wildcard access. Must be restricted in production:
  ```javascript
  app.use(cors({
    origin: process.env.CORS_ORIGIN || 'https://civicsense.org',
    credentials: true
  }));
  ```
- **Proxy Trust Requirement:** When deployed on Render (behind Cloudflare/Envoy reverse proxies), Express sees the proxy's IP. Missing `app.set('trust proxy', 1)` causes `express-rate-limit` to either throw warnings or throttle all users under a single proxy IP.

---

## 8. FastAPI AI Service Audit

### Service Architecture & Invariants
- **Framework:** FastAPI with Uvicorn ASGI server and Pydantic v2 data models.
- **Service-to-Service Authorization:** Protected by `verify_service_token` dependency checking `Authorization: Bearer <AI_SERVICE_TOKEN>`.
  - *Audit Finding:* `verify_service_token` checks `if AI_SERVICE_TOKEN:`. If the environment variable is blank/unset, authentication is bypassed. In production, this variable must be mandatory.
- **Isolated Client:** `ProductionOllamaClient` in `api/clients/ollama_client.py` isolates HTTP calls to the Ollama daemon with explicit latency recording, timeout trapping, and error encapsulation.
- **Embedding Cache:** `SimilarityEngine` maintains an in-memory LRU cache (default 5,000 entries) for 384-dimensional `all-MiniLM-L6-v2` dense vectors to avoid redundant neural forward passes during candidate ranking.

### AI Safety & Non-Decisional Invariants
- **Network Boundary:** The AI microservice has **zero** public internet ingress. It communicates strictly with the Express backend over a private subnet or authenticated HTTPS.
- **Human-in-the-Loop Isolation:**
  - AI services return structured advisory assessments (`ClassificationAnalysis`, `CivicFixAnalysisResult`, `VisionAnalysisResult`, `ResolutionVisionResult`).
  - The AI microservice possesses **no write access** to MongoDB.
  - The AI cannot autonomously modify report status, create incidents, assign workers, or verify resolutions.

---

## 9. Ollama / Model Audit

### Production Model Inventory

| Model Name | Role | Architecture | Storage Size | VRAM (Inference) | System RAM | Execution Time (p50) |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`llama3.2:3b`** | Primary Text & CivicFix | LLM (3.2B parameters) | ~2.0 GB | ~3.2 GB | ~4.0 GB | 1.8s – 3.5s |
| **`llava:7b`** | Primary Multimodal Vision | VLM (7B parameters + CLIP) | ~4.7 GB | ~6.5 GB | ~8.0 GB | 4.5s – 9.0s |
| **`all-MiniLM-L6-v2`** | Semantic Embedding | SentenceTransformer | ~90 MB | Negligible (CPU) | ~500 MB | 15ms – 40ms |

### Evaluation & Fallback Candidates
- **`qwen2.5vl:7b`**: High-accuracy multimodal evaluation candidate (documented fallback for enhanced scene perception).
- **`qwen2.5vl:3b`**: Efficiency vision evaluation candidate.
- **`llama3:latest` (8B)**: Phase 2 baseline text model.
- **`qwen2.5-coder:7b`**: Phase 2 reasoning comparison baseline.

### Production GPU Infrastructure Requirements
To run `llama3.2:3b` and `llava:7b` concurrently in Ollama memory without swapping models between requests:
- **Minimum VRAM:** 12 GB dedicated GDDR6 / HBM2.
- **Recommended Cloud GPU Instance:**
  - **AWS EC2 `g4dn.xlarge`** (1x NVIDIA T4 16GB VRAM, 4 vCPUs, 16 GB RAM, ~125 GB NVMe).
  - **AWS EC2 `g5.xlarge`** (1x NVIDIA A10G 24GB VRAM, 4 vCPUs, 16 GB RAM) for higher concurrency.
- **Ollama Configuration:** Set `OLLAMA_NUM_PARALLEL=2` and `OLLAMA_KEEP_ALIVE=24h` to prevent model eviction.

---

## 10. MongoDB Production Audit

### Connection & Clustering
- **Engine:** Mongoose 9 ODM connecting to MongoDB 6.0+.
- **Cluster Target:** MongoDB Atlas Dedicated M10+ (3-node replica set across multi-AZ).
- **Transaction Handling:** Critical state transitions (`createIncident`, `linkReport`, `unlinkReport`, `createAssignment`, `submitResolution`, `verifyResolution`, `rejectResolution`, `confirmResolution`, `disputeResolution`) utilize the `executeWithTransactionOrFallback` pattern:
  - In MongoDB Atlas replica sets, operations execute inside native ACID multi-document transactions (`session.withTransaction`).
  - In standalone development environments, it executes sequential compensation fallbacks.

### Production Index Inventory

| Model | Field / Compound Index | Type | Purpose / Query Optimization |
| :--- | :--- | :--- | :--- |
| **`Report`** | `referenceId` | Unique | Fast lookup by user-facing reference (REP-YYYY-XXXX) |
| **`Report`** | `userId` | Standard | Citizen report history listing (`getUserReports`) |
| **`Report`** | `status` | Standard | Status filtering and queue management |
| **`Report`** | `incidentId` | Standard | Identifying reports linked to specific incidents |
| **`Report`** | `location.geo` | `2dsphere` | Geospatial spatial queries (`$nearSphere`, `$geoWithin`) |
| **`Report`** | `aiMetadata.status`, `aiMetadata.vision.status` | Standard | Background AI queue polling and worker processing |
| **`Incident`** | `referenceId` | Unique | Fast lookup by incident reference (INC-YYYY-XXXX) |
| **`Incident`** | `location.geo` | `2dsphere` | Spatial clustering and candidate radius discovery |
| **`Incident`** | `{ status: 1, priority: 1 }` | Compound | Municipal triage and prioritized operational queues |
| **`Incident`** | `{ reportIds: 1 }` | Multi-key | Reverse lookup of incident containing a given report |
| **`Assignment`** | `assignmentReferenceId` | Unique | Fast lookup by work order reference (ASN-YYYY-XXXX) |
| **`Assignment`** | `{ incidentId: 1, status: 1 }` | Compound | Active assignment validation per incident |
| **`Assignment`** | `{ assignedWorkerId: 1, status: 1 }` | Compound | Field worker task queue (`getMyTasks`) |
| **`Resolution`** | `{ incidentId: 1, verificationStatus: 1 }` | Compound | Active resolution resolution state per incident |
| **`Resolution`** | `{ assignmentId: 1, verificationStatus: 1 }` | Compound | Work order resolution linking |
| **`IncidentAudit`**| `{ incidentId: 1, timestamp: -1 }` | Compound | Chronological audit trail playback |
| **`Counter`** | `_id` | Primary Key | Atomic `$inc` sequence generator for reference IDs |

---

## 11. Image Storage Production Audit

### Current Local Storage Implementation
- **Directories:** `server/uploads/private/reports/` and `server/uploads/private/resolutions/`.
- **Processing Pipeline:**
  1. Multer receives upload directly into memory (`multer.memoryStorage()`).
  2. Magic-byte signature verification rejects spoofed file extensions.
  3. Sharp inspects dimensions (enforces max 4096px).
  4. Sharp auto-rotates via EXIF orientation, strips all EXIF and GPS metadata, and converts image to compressed WebP (quality: 85).
  5. File is written to private local directory with UUID filename (`evidence-<uuid>.webp`).
  6. Endpoint serves image via authenticated Express route with path traversal checks (`filePath.startsWith(privateDir)`).

### Production Incompatibility on Render
- **The Problem:** Standard Web Services on Render utilize an **ephemeral disk**. When a web service redeploys, restarts, or scales across instances, the local disk is wiped. All evidence photos would be permanently lost.
- **Storage Options Comparison:**

| Metric / Criteria | Option A: Render Persistent Disk | Option B: S3-Compatible Object Store (AWS S3 / Cloudflare R2) | Option C: Database GridFS |
| :--- | :--- | :--- | :--- |
| **Durability** | High (Single AZ volume) | Ultra-high (99.999999999% 11 9s) | Tied to MongoDB storage |
| **Scalability** | Single-instance only (Cannot scale horizontally) | Unlimited multi-instance read/write | Increases DB backup size & IOPS |
| **Cost** | ~$0.25/GB/month | ~$0.015 – $0.023/GB/month (R2 has $0 egress) | High MongoDB RAM overhead |
| **Implementation Complexity** | Zero code changes (Mount path only) | Requires S3 SDK upload & signed URL adapter | Requires custom streaming adapter |
| **Audit Recommendation** | Suitable for single-instance demo | **Recommended for Production Release** | Not recommended |

---

## 12. Security Audit

| Security Layer | Implemented Mechanism | Audit Finding | Status |
| :--- | :--- | :--- | :--- |
| **Authentication** | JWT Bearer tokens signed with `JWT_SECRET` | Tokens verified on all protected routes; 7d expiration | **Secure** |
| **Password Hashing** | `bcryptjs` with salt factor 10 | Handled in `User.js` pre-save hook; passwords excluded by default (`select: false`) | **Secure** |
| **RBAC Authorization** | `authorize('citizen', 'field_worker', 'supervisor', 'authority', 'admin')` | Endpoint-level guards strictly enforce least-privilege access | **Secure** |
| **Resource Ownership** | Citizen & Field Worker ownership verification | Citizens can only view own reports; field workers can only view assigned work orders | **Secure** |
| **Image Privacy** | Private endpoints with zero public static directories | Images streamed only to authenticated users with RBAC verification | **Secure** |
| **Path Traversal Defense**| Canonical path validation (`filePath.startsWith(privateDir)`) | Defends against `../` malicious path traversal in filenames | **Secure** |
| **MIME / File Sniffing** | Binary magic-byte inspection (JPEG, PNG, WebP) | Prevents executable upload disguised with `.jpg` extension | **Secure** |
| **Metadata Privacy** | Sharp auto-stripping of EXIF / GPS tags | Citizen and worker location metadata removed from stored images | **Secure** |
| **Rate Limiting** | `express-rate-limit` (200 req / 15 min) | Mitigates brute-force and DDoS on API routes | **Needs Proxy Config** |
| **CORS Policy** | Express `cors()` | Currently wildcard `*`; must be locked to frontend domain | **P0 Blocker** |

---

## 13. AI Safety Audit

CivicSense implements strict AI Safety and Non-Decisional Invariants across all AI interaction points:

```
                  +-----------------------------------+
                  |        Citizen / Staff User       |
                  +-----------------------------------+
                                    │
                                    │ Explicit User Action
                                    ▼
                  +-----------------------------------+
                  |      Express Backend Service      |
                  +-----------------------------------+
                                    │
                                    │ Bounded Request (Token Auth)
                                    ▼
                  +-----------------------------------+
                  |     FastAPI AI Microservice       |
                  +-----------------------------------+
                                    │
                                    │ Prompt with Schema Enforcement
                                    ▼
                  +-----------------------------------+
                  |        Ollama LLM / VLM           |
                  +-----------------------------------+
                                    │
                                    │ Advisory Analysis Payload
                                    ▼
                  +-----------------------------------+
                  |      Express Backend Service      |
                  |  (Stores aiMetadata as ADVISORY)  |
                  +-----------------------------------+
                                    │
                                    │ Rendered in UI
                                    ▼
                  +-----------------------------------+
                  |     Human Municipal Authority     |
                  | (Makes ALL authoritative decisions)|
                  +-----------------------------------+
```

### Verified Invariants:
1. **No Autonomous State Changes:** The AI cannot modify `report.status`, `incident.status`, or `assignment.status`.
2. **No Autonomous Incident Creation or Merging:** Similarity scores present recommendation tiers (`HIGH_CONFIDENCE_CANDIDATE`, `POSSIBLE_RELATIONSHIP`), but incident linking requires human authority confirmation.
3. **No Autonomous Task Dispatch:** Field worker assignments require explicit creation by supervisors or authorities.
4. **No Autonomous Verification / Closure:** Multimodal vision comparison between Before and After photos provides an advisory perception summary (`isPlausibleFix`, `contradictionDetected`), but resolution verification or rejection requires an authenticated supervisor action.

---

## 14. Timeout / Reliability Audit

### Bounded Timeout Hierarchy

```
[ Express Ingress / Client Gateway ]  (Proxy Timeout: >= 120s)
  │
  ├── Vision Analysis Endpoint:
  │     Express Client Timeout:  32s
  │       └── FastAPI Route Timeout:  28s
  │             └── Ollama Inference Timeout:  25s
  │
  ├── CivicFix Analysis Endpoint:
  │     Express Client Timeout:  60s
  │       └── FastAPI Pipeline Timeout:  55s
  │             └── Stage Pipeline Timeout:  52s
  │                   └── Ollama Single Call Timeout:  16s
  │
  └── Comprehensive Mode (Sequential Vision + CivicFix):
        Express Bounded Window:  ~95s
```

### Audit Findings:
- **Code Alignment:** The timeout values in `server/src/services/aiService.js`, `ai-services/api/config.py`, and `ai-services/api/clients/ollama_client.py` strictly match the documented hierarchy.
- **Proxy Requirement:** Because comprehensive analysis can take up to ~95s under heavy model load, the cloud reverse proxy (Render, Nginx, or Cloudflare) must be configured with an ingress timeout of at least **120 seconds** to prevent premature `504 Gateway Timeout` errors.

---

## 15. CORS / Domain Audit

### Required Production Domain Topology

| Component | Target Production Domain | Permitted Ingress Origins | Access Boundary |
| :--- | :--- | :--- | :--- |
| **Frontend** | `https://civicsense.org` (Vercel) | Public Internet | Public |
| **Backend API** | `https://api.civicsense.org` (Render) | `https://civicsense.org` | Public HTTPS |
| **AI Service** | `https://ai.internal.civicsense.org` (AWS GPU) | `api.civicsense.org` (Backend IP/VPC) | Private Subnet |
| **Ollama** | `http://localhost:11434` (AWS GPU) | `127.0.0.1` (FastAPI only) | Private Loopback |

### Required Action:
Update `server/src/app.js` to replace `app.use(cors())` with:
```javascript
const allowedOrigins = [
  process.env.FRONTEND_URL || 'https://civicsense.org',
  'http://localhost:5173' // Local dev support
];

app.use(cors({
  origin: function (origin, callback) {
    if (!origin || allowedOrigins.indexOf(origin) !== -1) {
      callback(null, true);
    } else {
      callback(new Error('CORS access denied: Origin not authorized.'));
    }
  },
  credentials: true
}));
```

---

## 16. Observability

### Currently Implemented
- **Backend Logging:** Console output for database connection, route errors, and unhandled rejections.
- **AI Latency Tracking:** Wall-clock duration (`latencyMs`, `total_duration_ms`) recorded in AI metadata schemas (`Report.aiMetadata`, `Resolution.aiVerificationAssistance`).
- **Health Checks:**
  - Backend: `GET /api/health` returns status, operational message, and timestamp.
  - AI Service: `GET /health` returns status, configured model, and Ollama reachability.
  - Ollama: `GET /api/version` verifies daemon health.

### Recommended Production Additions (Phase 5.4)
- **Structured JSON Logging:** Replace `console.log` with `pino` (Node.js) and `structlog` (Python) for automated log ingestion in Datadog/CloudWatch.
- **Error Tracking:** Integrate Sentry SDK across Frontend, Backend, and AI Service for exception capture and alerting.
- **Metrics Telemetry:** Expose Prometheus `/metrics` on Backend and AI Service for request rate, error rate, and p95 latency monitoring.

---

## 17. Backup / Recovery Plan

| Component | Backup Mechanism | Recovery Point Objective (RPO) | Recovery Time Objective (RTO) |
| :--- | :--- | :--- | :--- |
| **MongoDB Atlas** | Continuous Cloud Backups + Daily Snapshots | < 1 hour | < 15 minutes (Point-in-time restore) |
| **Evidence Images** | S3 Bucket Versioning + Cross-Region Replication | < 5 minutes | < 30 minutes |
| **AI Models** | Pre-baked AMI / Container Image with weights cached | N/A (Immutable) | < 10 minutes (New EC2 launch) |
| **Secrets & Config**| Vault / Cloud Platform Secrets Manager backup | N/A (Configured) | < 5 minutes |
| **Application Code**| Git branch tags on `main` / Vercel & Render rollbacks | Zero data loss | Instant (< 1 minute rollback) |

---

## 18. CI/CD Audit

### Current Status
There are currently no automated workflows in `.github/workflows/`.

### Recommended Minimal Production CI/CD Pipeline

```yaml
# .github/workflows/ci.yml
name: CivicSense Continuous Integration

on:
  push:
    branches: [ develop, main ]
  pull_request:
    branches: [ develop, main ]

jobs:
  frontend-ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
          cache-dependency-path: frontend/package-lock.json
      - run: cd frontend && npm ci
      - run: cd frontend && npm run lint
      - run: cd frontend && npm run build

  backend-ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 20
          cache: 'npm'
          cache-dependency-path: server/package-lock.json
      - run: cd server && npm ci
      - run: cd server && npm test

  ai-service-ci:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-python@v5
        with:
          python-version: '3.11'
          cache: 'pip'
      - run: pip install -r ai-services/requirements.txt
      - run: pytest ai-services/tests
```

---

## 19. Resource & Cost Considerations

| Resource | Target Cloud Tier | Specs / Dimension | Primary Bottleneck |
| :--- | :--- | :--- | :--- |
| **Frontend** | Vercel Hobby / Pro | Global Edge CDN | Bandwidth / Edge execution |
| **Backend** | Render Starter / Standard | 0.5 – 1 CPU, 512MB – 2GB RAM | Concurrent Sharp image processing |
| **AI Service & LLMs**| AWS EC2 `g4dn.xlarge` | 1x NVIDIA T4 (16GB VRAM), 4 vCPUs, 16GB RAM | GPU VRAM / Concurrent VLM inference |
| **Database** | MongoDB Atlas M10 | 2 vCPUs, 10GB Storage, Replica Set | Spatial index memory working set |
| **Object Storage** | AWS S3 / Cloudflare R2 | S3 Standard / R2 Zero Egress | Image storage volume |

---

## 20. Academic Demo Deployment vs Production Target

To facilitate resource-constrained academic demonstration without sacrificing architecture integrity, two deployment profiles are established:

| Dimension | Production Target | Academic Demo Profile | Invariant Maintained? |
| :--- | :--- | :--- | :--- |
| **Frontend** | Vercel Edge CDN (`https://civicsense.org`) | Vercel Hobby Tier (`https://civicsense-demo.vercel.app`) | Yes (Same React 19 SPA) |
| **Backend** | Render Standard Web Service | Render Free / Starter Web Service | Yes (Same Express 5 Engine) |
| **Database** | MongoDB Atlas M10 (Dedicated Replica Set) | MongoDB Atlas M0 (Free Shared Cluster) | Yes (Same Mongoose Schemas & RS) |
| **Storage** | AWS S3 / Cloudflare R2 with Signed URLs | Render Persistent Disk (1GB Mount) | Yes (Same Private RBAC Streaming) |
| **AI / GPU** | AWS EC2 `g4dn.xlarge` (24/7 Dedicated GPU) | Single GPU Host / Ngrok Tunnel to Local Ollama | Yes (Same FastAPI & Model Weights) |
| **Security** | Strict 256-bit JWT, CORS locked, EXIF stripped | Strict 256-bit JWT, CORS locked, EXIF stripped | Yes (Identical Security Guards) |
| **AI Safety** | Non-decisional Human-in-the-loop | Non-decisional Human-in-the-loop | Yes (Identical Non-Decisional Logic) |

---

## 21. Deployment Blockers Classification

### Priority 0 (P0) — Cannot Deploy Safely (Critical Release Blockers)

1. **P0-1: Ephemeral Local Filesystem on Render**
   - *Evidence:* `server/src/middleware/upload.js` writes directly to `../../uploads/private/`.
   - *Impact:* All uploaded evidence images are permanently wiped on every Render deploy or restart.
   - *Required Action:* Attach Render Persistent Disk mount to `/uploads/private` or implement S3 storage adapter.
   - *Owner:* Backend / Infrastructure.

2. **P0-2: Permissive Wildcard CORS in Express**
   - *Evidence:* `server/src/app.js` line 21: `app.use(cors())`.
   - *Impact:* Allows arbitrary web domains to issue authenticated requests if credentials/tokens are intercepted.
   - *Required Action:* Configure explicit `origin: [process.env.FRONTEND_URL]` in CORS middleware.
   - *Owner:* Backend / Security.

3. **P0-3: Optional Service Token Bypass in AI Service**
   - *Evidence:* `ai-services/api/routers/classify.py` line 21: `if AI_SERVICE_TOKEN:`.
   - *Impact:* If `AI_SERVICE_TOKEN` is unset in production, AI endpoints are exposed without authentication.
   - *Required Action:* Enforce mandatory non-empty token verification in production mode.
   - *Owner:* AI Services / Security.

4. **P0-4: Missing SPA Rewrite Configuration on Vercel**
   - *Evidence:* No `vercel.json` exists in `frontend/`.
   - *Impact:* Refreshing any deep route (`/reports/:id`, `/field/tasks/:id`) results in HTTP 404.
   - *Required Action:* Create `frontend/vercel.json` with route rewrite to `/index.html`.
   - *Owner:* Frontend / Deployment.

---

### Priority 1 (P1) — Required Before Production Release

1. **P1-1: Missing Express Reverse Proxy Trust Setting**
   - *Evidence:* `server/src/app.js` lacks `app.set('trust proxy', 1)`.
   - *Impact:* `express-rate-limit` misidentifies client IPs behind Render's reverse proxy.
   - *Required Action:* Add `app.set('trust proxy', 1)` when `NODE_ENV === 'production'`.
   - *Owner:* Backend.

2. **P1-2: Missing AI Microservice Dockerfile & Packaging**
   - *Evidence:* No `Dockerfile` exists in `ai-services/` or repository root.
   - *Impact:* AI service cannot be reproducibly deployed to AWS GPU EC2 or container services.
   - *Required Action:* Create multi-stage `Dockerfile` for FastAPI and dependencies.
   - *Owner:* DevOps / AI Services.

3. **P1-3: Missing CI/CD Automated Test Pipeline**
   - *Evidence:* No `.github/workflows/` directory.
   - *Impact:* Risk of regressions deployed to production without automated test verification.
   - *Required Action:* Configure GitHub Actions workflow running frontend build, backend Jest tests, and Python pytest suite.
   - *Owner:* DevOps.

4. **P1-4: Reverse Proxy Ingress Timeout Configuration**
   - *Evidence:* Comprehensive analysis bounded window takes up to ~95s.
   - *Impact:* Default 30s/60s proxy timeouts on cloud gateways trigger premature 504 errors.
   - *Required Action:* Configure cloud load balancer / ingress timeout to 120s.
   - *Owner:* Infrastructure.

---

### Priority 2 (P2) — Recommended After Initial Deployment

1. **P2-1: Structured Logging & Exception Capture**
   - *Impact:* Improved operational debugging during live incidents.
   - *Action:* Integrate Pino/Winston logger and Sentry error tracking.
   - *Owner:* Fullstack.

2. **P2-2: Token Refresh Mechanism**
   - *Impact:* Reduces attack window of compromised JWT tokens.
   - *Action:* Transition from 7-day static JWTs to short-lived access tokens (15m) + secure HTTP-only refresh tokens.
   - *Owner:* Backend / Auth.

3. **P2-3: Prometheus & Grafana Telemetry Dashboard**
   - *Impact:* Real-time visibility into AI inference latency, VRAM saturation, and API throughput.
   - *Action:* Deploy Prometheus metrics exporter.
   - *Owner:* DevOps.

---

## 22. Recommended Deployment Sequence

```
Phase 5.2: Production Hardening
  ├── Step 1: Add frontend/vercel.json SPA rewrite configuration.
  ├── Step 2: Configure Express CORS origin locking and trust proxy settings.
  ├── Step 3: Implement Render Persistent Disk mount or S3 storage adapter.
  ├── Step 4: Enforce mandatory AI_SERVICE_TOKEN verification.
  └── Step 5: Author ai-services/Dockerfile and CI/CD GitHub Actions workflow.

Phase 5.3: Cloud Infrastructure Provisioning
  ├── Step 1: Provision MongoDB Atlas M10+ replica set and configure IP access list.
  ├── Step 2: Launch AWS GPU EC2 instance (g4dn.xlarge) with NVIDIA drivers & Ollama.
  ├── Step 3: Pull production model weights (llama3.2:3b, llava:7b).
  ├── Step 4: Deploy FastAPI AI container on AWS GPU instance.
  ├── Step 5: Deploy Express backend web service on Render with environment variables.
  └── Step 6: Deploy React frontend on Vercel linked to production backend URL.

Phase 5.4: End-to-End Smoke Test & Health Verification
  ├── Step 1: Verify health endpoints (/api/health, /health, /api/version).
  ├── Step 2: Test citizen report creation with image upload, sanitization, and WebP storage.
  ├── Step 3: Verify AI classification, CivicFix analysis, and vision perception execution.
  ├── Step 4: Test authority incident triage and similarity candidate ranking.
  ├── Step 5: Test field worker task acceptance, draft evidence upload, and resolution submission.
  └── Step 6: Verify supervisor Before/After comparative vision advisory and verification decision.

Phase 5.5: Production Release & Operations
  └── Final DNS routing, SSL verification, and documentation handover.
```

---

## 23. Exact Implementation Milestones

- **Phase 5.1:** Production Readiness & Deployment Architecture Audit *(Current Milestone — Complete)*
- **Phase 5.2:** Deployment Hardening & Packaging (P0/P1 fixes, Dockerfile, vercel.json, CI/CD)
- **Phase 5.3:** Cloud Environment Provisioning & Infrastructure Setup
- **Phase 5.4:** End-to-End Live Validation & Production Smoke Testing
- **Phase 5.5:** Production Release & Final Project Closure

---

## 24. Final Verdict

```
================================================================================
VERDICT: READY WITH BLOCKERS
================================================================================
CivicSense is functionally complete, architecturally mature, and rigorously validated across Phases 1 through 4C.
All P0 and P1 blockers are well-defined, isolated to deployment configurations and storage persistence adapters,
and can be systematically resolved in Phase 5.2 without modifying core domain or AI application logic.
================================================================================
```
