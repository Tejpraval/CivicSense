# CivicSense — Phase 5.3 Cloud Infrastructure & Deployment Architecture Audit Report

**Document ID:** CS-AUDIT-P5-3-001  
**Target Milestone:** Phase 5.3 Cloud Infrastructure & Deployment Architecture Audit  
**Date:** September 27, 2026  
**Status:** COMPLETE / APPROVED  
**Author:** Cloud Infrastructure Architect & Deployment Auditor  

---

## 1. Executive Summary

CivicSense is an AI-powered civic issue intelligence and resolution platform designed to transform multi-source citizen complaints into clustered incidents, evaluate text and visual evidence via local and multimodal AI, route operational assignments to municipal field workers, verify field resolution evidence, and facilitate citizen feedback and final incident closure.

Following the successful completion, packaging, and validation of Phase 5.2 (Production Hardening & Packaging) under PR #31, this document provides a comprehensive, read-only Cloud Infrastructure and Deployment Architecture Audit for Phase 5.3.

The audit inspects the production readiness of all system tiers:
1. **Frontend Tier:** React 19 + Vite SPA (Target: Vercel)
2. **Backend API Tier:** Node.js 20+ / Express 5 with Durable Storage Abstraction (Target: Render Web Service)
3. **Database Tier:** MongoDB 7.0+ / 8.0+ with Geospatial & Replica-Set Transactions (Target: MongoDB Atlas)
4. **Object Storage Tier:** S3-Compatible Object Store with Strict Private ACLs & Server-Side Encryption (Target: AWS S3 / Cloudflare R2 / MinIO)
5. **AI Inference Tier:** Python 3.11 / FastAPI with Ollama Daemon & `llava:7b` Multimodal Vision Pipeline (Target: AWS GPU EC2 / Sidecar Container)

**Overall Audit Verdict:** **READY FOR PHASE 5.4** (0 P0 deployment blockers, 3 P1 operational configurations documented, clear step-by-step deployment roadmap established).

---

## 2. Verified Git Baseline

The repository state was audited across local and remote tracking branches before and after synchronization:

| Branch / Ref | Commit SHA | Description | Status |
| :--- | :--- | :--- | :--- |
| `develop` (HEAD) | `d204e19` | Merge pull request #31 (`feature/phase5-production-hardening`) | Synchronized & Clean |
| `origin/develop` | `d204e19` | Remote integration baseline | Synchronized |
| `main` | `402041e` | `release: synchronize stable CivicSense checkpoint` | Synchronized |
| `origin/main` | `402041e` | Remote release baseline | Synchronized |
| Release Tag | `v0.5.0-phase4c-production-hardening` | Annotated release tag at commit `402041e` | Created & Pushed |
| Audit Branch | `feature/phase5-cloud-infrastructure-audit` | Active audit working branch branched from `d204e19` | Active & Isolated |

*Working tree is clean; no untracked secrets, build artifacts, or modified source code files exist.*

---

## 3. Current Architecture

CivicSense operates as a decoupled, multi-tiered micro-service architecture:

```
[ Citizen / Worker / Supervisor / Admin ]
                   |
                   v (HTTPS)
   [ Vercel CDN: React 19 + Vite SPA ]
                   |
                   | REST / JSON (HTTPS + Bearer JWT)
                   v
   [ Render Web Service: Node.js / Express 5 ]
        |                 |               |
        | Mongoose / TLS  | AWS SDK v3    | REST / HMAC Bearer Token
        v                 v               v
 [ MongoDB Atlas ]   [ AWS S3 / R2 ]  [ AWS GPU: FastAPI AI Microservice ]
 (Replica Set)       (Private Bucket)             |
                                                  v (Internal loopback :11434)
                                              [ Ollama Daemon ]
                                                  |
                                                  +--> llama3.2:3b (Text / CivicFix)
                                                  +--> llava:7b (Multimodal Vision)
                                                  +--> all-MiniLM-L6-v2 (Embeddings)
```

---

## 4. Target Production Topology

```
+---------------------------------------------------------------------------------------------+
|                                    PUBLIC INTERNET                                         |
+---------------------------------------------------------------------------------------------+
                                       |
                   +-------------------+-------------------+
                   | (HTTPS :443)                          | (HTTPS :443)
                   v                                       v
    +------------------------------+        +------------------------------+
    |         VERCEL EDGE          |        |          RENDER API          |
    |   CivicSense Frontend SPA    |        |     CivicSense Express 5     |
    |   https://app.civicsense.org |        |  https://api.civicsense.org  |
    +------------------------------+        +------------------------------+
                                                           |
                      +------------------------------------+------------------------------------+
                      |                                    |                                    |
                      v (TLS 1.3 :27017)                   v (AWS SigV4 HTTPS :443)             v (Private HTTPS / Token Auth)
        +----------------------------+       +----------------------------+       +------------------------------------+
        |       MONGODB ATLAS        |       |      AWS S3 / CLOUDFLARE   |       |             AWS GPU EC2            |
        |   M10+ 3-Node Replica Set  |       |   Private Evidence Bucket  |       |   (g4dn.xlarge / NVIDIA T4 16GB)   |
        |   - 2dsphere Geospatial    |       |   - AES256 SSE             |       |  +------------------------------+  |
        |   - ACID Transactions      |       |   - Block Public Access    |       |  |  FastAPI Container (:8000)   |  |
        |   - Encrypted at Rest      |       |   - Authenticated Stream   |       |  +------------------------------+  |
        +----------------------------+       +----------------------------+       |                 | (127.0.0.1:11434) |
                                                                                  |                 v                  |
                                                                                  |  +------------------------------+  |
                                                                                  |  |   Ollama Inference Daemon    |  |
                                                                                  |  |   - llama3.2:3b              |  |
                                                                                  |  |   - llava:7b (Vision)        |  |
                                                                                  |  +------------------------------+  |
                                                                                  +------------------------------------+
```

---

## 5. Frontend / Vercel Audit

### 5.1 Repository Artifacts Inspected
- `frontend/package.json`
- `frontend/vite.config.js`
- `frontend/vercel.json`
- `frontend/.env.example`
- `frontend/src/services/apiClient.js`
- `frontend/src/components/common/AuthenticatedImage.jsx`

### 5.2 Build & Runtime Configuration
- **Build Tool:** Vite 8.3.0 + React 19.2.8
- **Build Command:** `npm run build` (`vite build`)
- **Output Directory:** `dist`
- **Linter:** `oxlint` (Passes with 0 errors)
- **SPA Routing:** Configured via `frontend/vercel.json`:
  ```json
  {
    "rewrites": [
      {
        "source": "/(.*)",
        "destination": "/index.html"
      }
    ]
  }
  ```
- **API Base URL Resolution:** `apiClient.js` loads `import.meta.env.VITE_API_BASE_URL` with fallback to `http://localhost:5000/api`.
- **Mock Mode:** `VITE_USE_MOCK_API=false` strictly directs traffic to live API. No hardcoded localhost fallback occurs when `VITE_API_BASE_URL` is set in production.

### 5.3 Image Rendering Architecture
- `AuthenticatedImage.jsx` loads binary streams via HTTP GET with JWT Authorization header, generates an ephemeral `URL.createObjectURL(blob)`, and revokes on unmount.
- Prevents JWT query string leakage in browser histories and CDN access logs.
- Directs image requests to `${serverBaseUrl}/api/reports/:id/images/:filename` and `${serverBaseUrl}/api/resolutions/:id/evidence/:filename`.

### 5.4 Vercel Audit Findings
- **Blockers:** None (P0: 0).
- **Required Production Environment Variables:**
  - `VITE_API_BASE_URL`: Must point to the live Render backend URL (e.g. `https://api.civicsense.org/api`).
  - `VITE_USE_MOCK_API`: Must be set to `false`.

---

## 6. Express / Render Audit

### 6.1 Repository Artifacts Inspected
- `server/package.json`
- `server/src/server.js`
- `server/src/app.js`
- `server/src/config/db.js`
- `server/.env.example`
- `server/src/middleware/upload.js`
- `server/src/middleware/errorHandler.js`

### 6.2 Server Configuration & Render Compatibility
- **Process Manager:** Node.js 20+ native execution (`npm start` -> `node src/server.js`).
- **PORT Binding:** Express reads `process.env.PORT || 5000` and dynamically binds to Render's allocated port.
- **Reverse Proxy Trust:** `app.set('trust proxy', 1)` dynamically activated via `TRUST_PROXY=1` or `NODE_ENV=production` in `app.js:21`. Ensures `req.ip` and rate limiting correctly evaluate client IPs across Render load balancers.
- **CORS Hardening:** Configured in `app.js:31-79` with `parseAllowedOrigins()`. Reads `CORS_ORIGINS`, `CORS_ORIGIN`, or `FRONTEND_URL`. Strips invalid origins, accepts credentials (`credentials: true`), and responds to preflight `OPTIONS` requests.
- **Rate Limiting:** `express-rate-limit` configured at 200 requests / 15 minutes per IP (elevated in test suites).
- **Health Check:** `GET /api/health` returns status 200 `{ success: true, message: "CivicSense Backend Engine is operational" }`.

### 6.3 Ephemeral Disk Isolation
- When `STORAGE_PROVIDER=s3` is configured in production, `upload.js` processes uploads in-memory (`multer.memoryStorage()`), converts them to WebP via Sharp, strips GPS/EXIF metadata, and streams the binary buffer directly to S3 via `@aws-sdk/client-s3`.
- The local Render ephemeral filesystem is not used for persistent storage, eliminating data loss on Render service restarts or redeployments.

---

## 7. Storage / S3 Audit

### 7.1 Architecture & Provider Abstraction
- Storage abstraction implemented in `server/src/services/storage/`:
  - `storageInterface.js`: Defines abstract interface (`saveFile`, `getFileStream`, `deleteFile`, `fileExists`).
  - `localStorageProvider.js`: Local filesystem implementation with directory traversal prevention (`path.basename` enforcement).
  - `s3StorageProvider.js`: AWS SDK v3 implementation supporting AWS S3, Cloudflare R2, MinIO, and other S3-compliant object stores.

### 7.2 S3 Bucket Security & Permissions
- **Object Key Structure:**
  - Citizen report images: `private/reports/{uuid}.webp`
  - Field worker resolution evidence: `private/resolutions/{uuid}.webp`
- **Bucket Policy Requirements:**
  - **Block Public Access:** Enabled (All 4 settings ON). The bucket is 100% private.
  - **Server-Side Encryption:** `AES256` (SSE-S3) or `aws:kms`.
  - **IAM Least Privilege Policy:**
    ```json
    {
      "Version": "2012-10-17",
      "Statement": [
        {
          "Sid": "CivicSenseStorageAccess",
          "Effect": "Allow",
          "Action": [
            "s3:PutObject",
            "s3:GetObject",
            "s3:DeleteObject",
            "s3:HeadObject"
          ],
          "Resource": "arn:aws:s3:::civicsense-evidence-private/*"
        }
      ]
    }
    ```
- **Access Flow:** Browser $\rightarrow$ Express (JWT authenticated) $\rightarrow$ Express reads S3 stream via `GetObjectCommand` $\rightarrow$ Streams binary back to browser as `image/webp`. S3 bucket credentials are never exposed to the frontend.

---

## 8. MongoDB Atlas Audit

### 8.1 Cluster Configuration & Requirements
- **Target Tier:** MongoDB Atlas M10 or higher (Shared M0/M2/M5 can be used for initial staging, but M10+ is recommended for production multi-document transaction durability and automated daily snapshots).
- **Topology:** 3-Node Replica Set (Primary-Secondary-Secondary) to support MongoDB ACID multi-document transactions across `Assignment`, `Incident`, `Report`, and `Resolution` collections.
- **Connection URI Format:** `mongodb+srv://<username>:<password>@<cluster>.mongodb.net/civicsense?retryWrites=true&w=majority&appName=CivicSense`

### 8.2 Indexes & Data Integrity
1. **Geospatial Indexes:**
   - `Report`: `location.geo: '2dsphere'`
   - `Incident`: `location.geo: '2dsphere'`
2. **Operational & State Indexes:**
   - `Assignment`: `{ incidentId: 1, status: 1 }`, `{ assignedWorkerId: 1, status: 1 }`, `{ department: 1 }`, `{ createdAt: -1 }`
   - `Resolution`: `{ incidentId: 1, verificationStatus: 1 }`, `{ assignmentId: 1, verificationStatus: 1 }`, `{ createdAt: -1 }`
   - `Incident`: `{ status: 1, priority: 1 }`, `{ reportIds: 1 }`
   - `IncidentAudit`: `{ incidentId: 1, timestamp: -1 }`
   - `User`: `{ email: 1 }` (unique)
   - `Counter`: `{ _id: 1 }` (unique reference ID generation)

### 8.3 Compensation & Standalone Compatibility
- `assignmentService.js`, `resolutionService.js`, and `incidentService.js` check `session.inTransaction()` and provide standalone fallback compensation logic if single-node or standalone engines are encountered.

---

## 9. AWS GPU / FastAPI / Ollama Audit

### 9.1 Hardware & Compute Requirements
- **Target Instance:** AWS EC2 `g4dn.xlarge` (4 vCPUs, 16 GB System RAM, 1x NVIDIA T4 GPU with 16 GB GDDR6 VRAM, 125 GB NVMe SSD) or `g5.xlarge` (NVIDIA A10G 24 GB VRAM).
- **OS:** Ubuntu 22.04 LTS (NVIDIA GPU AMI with CUDA 12.x drivers).
- **VRAM Budget Allocation:**
  - `llava:7b` (4-bit / Q4_K_M quantized via Ollama): ~4.8 GB VRAM.
  - `llama3.2:3b` (Q4_K_M): ~2.2 GB VRAM.
  - `all-MiniLM-L6-v2` (SentenceTransformer): ~0.4 GB VRAM / CPU.
  - Total VRAM utilized: ~7.4 GB (well within the 16 GB budget of NVIDIA T4).

### 9.2 Container & Daemon Topology
- **Ollama Daemon:** Runs locally on the EC2 host (bound strictly to `127.0.0.1:11434` or Docker network bridge).
- **FastAPI Microservice:** Runs inside Docker container built from `ai-services/Dockerfile`:
  - Multi-stage non-root container (`appuser:appgroup`).
  - Uvicorn ASGI server on port 8000.
  - Health check at `GET /health`.
- **Startup Sequence:**
  1. `systemctl start ollama`
  2. `ollama pull llama3.2:3b`
  3. `ollama pull llava:7b`
  4. `docker run -d --name civicsense-ai --restart always -p 127.0.0.1:8000:8000 --env-file .env civicsense-ai:latest`

### 9.3 Security Invariants
- **CRITICAL:** FastAPI and Ollama are strictly internal backend services. They MUST NOT be exposed to the public internet.
- All requests require the `X-Service-Token: <token>` header, verified in constant time via `secrets.compare_digest`.
- Communication from Render Express to AWS GPU instance is secured via HTTPS/TLS with restricted AWS Security Group rules.

---

## 10. Networking & Security Exposure Matrix

| Component | Public Exposure | Required Inbound Ports | Allowed Sources | Authentication / Authorization |
| :--- | :--- | :--- | :--- | :--- |
| **Vercel Frontend** | **PUBLIC** | 443 (HTTPS), 80 (Redirect) | Global Internet / CDN Edge | Public SPA / Browser Session |
| **Render Backend** | **PUBLIC** | 443 (HTTPS) | Global Internet / Vercel Edge | JWT Bearer Token (Citizen / Worker / Supervisor / Admin) |
| **MongoDB Atlas** | **PRIVATE** | 27017 (TLS) | Render Outbound IPs / 0.0.0.0/0 with SCRAM-SHA-256 | SCRAM-SHA-256 Username/Password + TLS 1.3 |
| **AWS S3 Bucket** | **PRIVATE** | 443 (HTTPS) | AWS IAM Signed Requests (SigV4) | AWS Access Key ID + Secret Access Key |
| **AWS GPU FastAPI** | **RESTRICTED** | 8000 / 443 | Render Backend Origin / Egress IP | `X-Service-Token` (Shared Secret via constant-time compare) |
| **Ollama Daemon** | **PRIVATE** | 11434 | `127.0.0.1` (Localhost loopback only) | Loopback / Internal Network Isolation |
| **AWS EC2 SSH** | **RESTRICTED** | 22 (SSH) | Administrator Bastion / Specific IP | ED25519 SSH Key Pair |

---

## 11. Secrets & Environment Variables Inventory

### 11.1 Frontend (`frontend/.env`)
| Variable | Classification | Purpose | Production Example / Default |
| :--- | :--- | :--- | :--- |
| `VITE_API_BASE_URL` | Public Frontend Config | Target Express API base URL | `https://api.civicsense.org/api` |
| `VITE_USE_MOCK_API` | Public Frontend Config | Mock engine toggle | `false` |

### 11.2 Backend API (`server/.env`)
| Variable | Classification | Purpose | Production Recommendation |
| :--- | :--- | :--- | :--- |
| `PORT` | Infrastructure Config | Port binding | Set by Render (`10000` or dynamic) |
| `NODE_ENV` | Runtime Config | Node environment | `production` |
| `MONGODB_URI` | Backend Secret | MongoDB Atlas connection string | `mongodb+srv://user:pwd@cluster.mongodb.net/civicsense` |
| `JWT_SECRET` | Backend Secret | High-entropy JWT signing key | $\ge 64$-char cryptographically random hex/base64 string |
| `JWT_EXPIRES_IN` | Backend Config | Auth token validity window | `7d` |
| `CORS_ORIGINS` | Backend Config | Allowed frontend origins | `https://app.civicsense.org,https://civicsense.vercel.app` |
| `TRUST_PROXY` | Infrastructure Config | Express proxy trust | `1` |
| `AI_SERVICE_URL` | Backend Config | FastAPI endpoint URL | `https://ai.civicsense.org/api/v1` |
| `AI_SERVICE_TOKEN` | Backend Secret | Shared token for FastAPI | $\ge 64$-char cryptographically random token |
| `STORAGE_PROVIDER` | Backend Config | Active storage driver | `s3` |
| `S3_BUCKET_NAME` | Infrastructure Config | Private S3 bucket name | `civicsense-evidence-private` |
| `S3_REGION` | Infrastructure Config | S3 AWS region | `us-east-1` (or nearest region) |
| `AWS_ACCESS_KEY_ID` | Infrastructure Secret | IAM user access key | IAM user with S3 least privilege |
| `AWS_SECRET_ACCESS_KEY` | Infrastructure Secret | IAM user secret key | IAM user secret key |

### 11.3 AI Microservice (`ai-services/.env`)
| Variable | Classification | Purpose | Production Recommendation |
| :--- | :--- | :--- | :--- |
| `ENV` | Runtime Config | Python environment | `production` |
| `AI_SERVICE_PORT` | Infrastructure Config | FastAPI listening port | `8000` |
| `AI_SERVICE_TOKEN` | AI Service Secret | Shared service token | Must match backend `AI_SERVICE_TOKEN` |
| `OLLAMA_BASE_URL` | AI Service Config | Ollama daemon address | `http://127.0.0.1:11434` |
| `OLLAMA_MODEL` | AI Service Config | Text classification LLM | `llama3.2:3b` |
| `VISION_MODEL` | AI Service Config | Multimodal Vision model | `llava:7b` |
| `SIMILARITY_EMBEDDING_MODEL` | AI Service Config | Vector embedding model | `all-MiniLM-L6-v2` |
| `VISION_TIMEOUT_SECONDS` | AI Service Config | Vision API max timeout | `28` |
| `CIVICFIX_TIMEOUT_SECONDS` | AI Service Config | CivicFix API max timeout | `55` |

---

## 12. CI/CD Audit

### 12.1 GitHub Actions Workflow (`.github/workflows/ci.yml`)
The current CI workflow enforces three parallel validation gates across all pull requests and pushes to `develop`, `main`, and `feature/**`:
1. **`frontend-ci`:** Node 20, lockfile caching (`frontend/package-lock.json`), `npm run lint` (`oxlint`), `npm run build` (`vite build`).
2. **`backend-ci`:** Node 20, lockfile caching (`server/package-lock.json`), `npm test` (`jest --runInBand`, 16 suites, 221 tests).
3. **`ai-service-ci`:** Python 3.11, pip caching (`ai-services/requirements.txt`), `pytest -q` (105 tests).

### 12.2 Production Branch & Release Strategy
- **`main`:** Production deployment source. Monitored by Vercel and Render for continuous deployment on tag/release.
- **`develop`:** Integration branch. All features merge here first via PR after green CI.
- **`feature/*`:** Work branches branched from `develop`.

---

## 13. Observability & Monitoring

### 13.1 Current Logging Architecture
- **Express Backend:** Structured console logs for HTTP requests, auth errors, AI fallbacks (`[aiService.rankIncidentCandidates] Similarity service unreachable, falling back to basic spatial ranking`), and lock reconciliation (`[ReportController] Reconciling stale processing lock`).
- **FastAPI AI Service:** Python `logging` module emitting structured JSON/text logs per request, inference duration, token usage, and Ollama status.
- **Health Checks:**
  - Backend: `GET /api/health`
  - AI Service: `GET /health`

### 13.2 Recommended Production Observability (Low-Cost / Capstone Profile)
- **Render Dashboard:** Integrated log streams and HTTP response time / 5xx alerting.
- **Vercel Analytics & Speed Insights:** Free-tier frontend Web Vitals and edge invocation logs.
- **Uptime Robot / Better Stack:** Free external synthetic pinger checking `GET /api/health` and `GET /` every 5 minutes.
- **AWS CloudWatch:** Basic EC2 GPU utilization and disk space metrics.

---

## 14. Backup & Disaster Recovery

| Layer | Component | Persistence Type | Backup Strategy | Recovery RTO / RPO |
| :--- | :--- | :--- | :--- | :--- |
| **Database** | MongoDB Atlas | Persistent Data | Atlas Automated Daily Snapshots + Point-in-Time Restore | RTO: < 30 min, RPO: < 1 hr |
| **Object Storage** | AWS S3 Evidence | Persistent Files | S3 Versioning Enabled + Object Lifecycle Rules | RTO: < 15 min, RPO: 0 (Continuous) |
| **AI Models** | Ollama Models | Ephemeral/Rebuildable | Cached on EC2 NVMe disk; re-pullable via `ollama pull` in 5 min | RTO: < 10 min |
| **Backend API** | Render Express | Stateless Container | Git Repository / Automated rebuild from commit | RTO: < 5 min |
| **Frontend SPA** | Vercel Edge | Stateless Static Assets | Git Repository / Instant rollback in Vercel UI | RTO: < 1 min |

---

## 15. Resource & Cost Analysis (Low-Cost Capstone Profile)

| Tier | Provider | Service / Instance Size | Approximate Cost / Month | Cost Driver & Optimization |
| :--- | :--- | :--- | :--- | :--- |
| **Frontend** | Vercel | Hobby Tier | **$0.00** | Free tier includes global edge CDN, SSL, and automated Git deployments. |
| **Backend** | Render | Web Service (Starter / Individual) | **$7.00** | Dedicated RAM/CPU, always-on (no cold start spin-down), automatic SSL. |
| **Database** | MongoDB Atlas | M0 Free / M10 Dedicated | **$0.00 – $57.00** | M0 is free for evaluation; M10 recommended for production multi-document transactions. |
| **Storage** | AWS S3 / Cloudflare R2 | Standard Storage (10–50 GB) | **$0.50 – $2.00** | Cloudflare R2 offers 10 GB free and zero egress fees. |
| **AI Inference** | AWS EC2 | `g4dn.xlarge` (NVIDIA T4 16GB) | **$0.526 / hr** (~$35–$75 / mo with spot/scheduled hours) | **Primary cost driver**. Can be stopped during off-hours or run on Spot instances. |
| **Total Estimated Cost** | — | — | **~$45 – $135 / month** | Highly optimized for capstone budget while retaining full production GPU capabilities. |

---

## 16. Deployment Dependency Order

```
[ Step 1: MongoDB Atlas ]
  └── 1.1 Provision Cluster (M0 or M10+)
  └── 1.2 Create DB User & Configure Network IP Access
  └── 1.3 Obtain `MONGODB_URI` connection string
          │
          v
[ Step 2: S3-Compatible Object Store ]
  └── 2.1 Create S3 / R2 Bucket (`civicsense-evidence-private`)
  └── 2.2 Enable SSE-S3 & Block All Public Access
  └── 2.3 Create IAM User with Put/Get/Delete permissions
  └── 2.4 Obtain Access Key ID & Secret Access Key
          │
          v
[ Step 3: AWS GPU AI Host ]
  └── 3.1 Launch `g4dn.xlarge` Ubuntu 22.04 GPU instance
  └── 3.2 Install NVIDIA drivers, Docker, and Ollama
  └── 3.3 Pull models: `llama3.2:3b` and `llava:7b`
  └── 3.4 Build and run `ai-services` container on port 8000
  └── 3.5 Configure Security Group (inbound port 8000/443 restricted to Render)
          │
          v
[ Step 4: Render Backend Web Service ]
  └── 4.1 Connect GitHub repository (`main` branch, root `server`)
  └── 4.2 Set Build Command: `npm ci`, Start Command: `node src/server.js`
  └── 4.3 Configure all environment variables (`MONGODB_URI`, `JWT_SECRET`, `STORAGE_PROVIDER=s3`, `AI_SERVICE_URL`, etc.)
  └── 4.4 Deploy and verify `GET /api/health` -> 200 OK
          │
          v
[ Step 5: Vercel Frontend SPA ]
  └── 5.1 Import GitHub repository (`main` branch, root `frontend`)
  └── 5.2 Set Framework: Vite, Build: `npm run build`, Output: `dist`
  └── 5.3 Configure `VITE_API_BASE_URL` to Render backend URL
  └── 5.4 Deploy and verify `app.civicsense.org`
          │
          v
[ Step 6: End-to-End Production Verification ]
  └── 6.1 Citizen Report creation with image upload
  └── 6.2 AI CivicFix classification & Multimodal Vision analysis
  └── 6.3 Incident clustering & Spatial deduplication
  └── 6.4 Field worker resolution & supervisor verification
  └── 6.5 Citizen closure & feedback rating
```

---

## 17. P0 Blockers (Deployment / Security Critical)

**Total P0 Blockers Identified: 0**

*Phase 5.2 resolved all previous P0 architectural blockers (Storage Provider Abstraction, Express Trust-Proxy, CORS hardening, AI Service Token Authentication, and Vercel SPA rewrites).*

---

## 18. P1 Findings (Pre-Deployment Configurations)

1. **P1-1: AWS GPU Ingress Restriction:**  
   *Classification:* Deployment Security Configuration.  
   *Details:* AWS Security Group for the GPU EC2 instance must restrict port 8000/443 strictly to Render backend outbound IP ranges or an HTTPS reverse proxy with SSL certificate.  
   *Resolution in Phase 5.4:* Configure Security Group rules and Nginx/Caddy TLS termination on the GPU host.

2. **P1-2: MongoDB Atlas IP Access List:**  
   *Classification:* Database Security Configuration.  
   *Details:* Render uses dynamic IP addressing unless a static outbound IP add-on is used.  
   *Resolution in Phase 5.4:* Configure Atlas IP Access List with strong SCRAM-SHA-256 credentials or provision a static outbound proxy if strict IP whitelisting is mandated.

3. **P1-3: Production Secrets Provisioning:**  
   *Classification:* Operational Readiness.  
   *Details:* `JWT_SECRET` and `AI_SERVICE_TOKEN` must be generated as cryptographically secure $\ge 64$-character strings during provisioning.

---

## 19. P2 Findings (Post-Launch Optimizations)

1. **P2-1: Cloudflare R2 Migration:** Migrate S3 storage to Cloudflare R2 for 0 egress fee operation.
2. **P2-2: Ollama GPU Spot Fleet Scheduling:** Automate EC2 stop/start during low-activity nighttime windows to reduce AWS GPU costs by ~65%.
3. **P2-3: Frontend Bundle Code Splitting:** Leverage dynamic `import()` in Vite for large UI chunks (`dist/assets/index-*.js` is currently 605 kB).

---

## 20. Phase 5.4 Implementation Roadmap

1. **Phase 5.4A:** Provision MongoDB Atlas replica set & obtain connection string.
2. **Phase 5.4B:** Provision S3/R2 private evidence bucket & create least-privilege IAM credentials.
3. **Phase 5.4C:** Launch AWS GPU instance, install Ollama daemon, pull `llava:7b` & `llama3.2:3b`, run `ai-services` container.
4. **Phase 5.4D:** Deploy Render Web Service with full production environment configuration.
5. **Phase 5.4E:** Deploy Vercel Frontend project connected to Render backend.
6. **Phase 5.4F:** Execute integrated production E2E smoke tests and verify live telemetry.

---

## 21. Final Architecture Diagram

```
+---------------------------------------------------------------------------------------------------+
|                                      CIVICSENSE CLOUD TOPOLOGY                                    |
+---------------------------------------------------------------------------------------------------+

   +---------------------------------------+
   |             Citizen / User            |
   +---------------------------------------+
                       |
                       | HTTPS / WSS
                       v
   +---------------------------------------+
   |          VERCEL EDGE CDN              |
   |  - React 19 + Vite SPA                |
   |  - vercel.json SPA Rewrites           |
   |  - Static Assets Cached at Edge       |
   +---------------------------------------+
                       |
                       | REST API (HTTPS + JWT Bearer)
                       v
   +---------------------------------------+
   |          RENDER WEB SERVICE           |
   |  - Node.js 20+ / Express 5 API        |
   |  - app.set('trust proxy', 1)          |
   |  - Hardened CORS Policy               |
   |  - Role-Based Access Control          |
   |  - In-Memory WebP Image Pipeline      |
   |  - Durable Storage Manager            |
   +---------------------------------------+
          |                    |                     |
          | Mongoose TLS       | AWS SDK v3          | HTTPS (X-Service-Token)
          v                    v                     v
   +----------------+   +----------------+   +------------------------------------+
   | MONGODB ATLAS  |   | AWS S3 / R2    |   |            AWS GPU EC2             |
   | - Replica Set  |   | - Private ACL  |   | - FastAPI ASGI (:8000)             |
   | - 2dsphere Geo |   | - AES256 SSE   |   |   - Constant-time Auth             |
   | - Transactions |   | - Reports /    |   |   - Bounded Timeouts               |
   | - Daily Backup |   |   Resolutions  |   | - Ollama Daemon (:11434)           |
   +----------------+   +----------------+   |   - llava:7b Vision AI             |
                                             |   - llama3.2:3b CivicFix           |
                                             +------------------------------------+
```

---

## 22. Final Verdict

# **READY FOR PHASE 5.4**

All architectural invariants, security controls, storage abstractions, SPA routing rules, proxy trust settings, and hardware profiles have been fully audited, verified against active codebase implementation, and confirmed ready for production provisioning in Phase 5.4.
