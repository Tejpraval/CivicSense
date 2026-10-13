# CivicSense — Phase 5.4A: Production Configuration & Deployment Runbook

**Document ID:** CS-RUNBOOK-P5-4A-001  
**Milestone:** Phase 5.4A: Production Configuration & Deployment Artifacts  
**Date:** October 13, 2026  
**Target Environment:** Production Cloud Infrastructure  
**Author:** Senior DevOps & Production Readiness Engineer  
**Status:** COMPLETE & VERIFIED  

---

## 1. Executive Summary & Changes Made

Phase 5.4A establishes the complete production configuration and deployment artifacts for CivicSense across all three system tiers:
1. **Frontend Tier (Vercel):** React 19 + Vite Single Page Application.
2. **Backend API Tier (Render):** Node.js 20+ / Express 5 REST API with S3-compatible evidence storage.
3. **AI Microservice Tier (AWS GPU EC2):** Python 3.11 / FastAPI microservice with Ollama daemon and `llava:7b` multimodal vision model.

In accordance with strict M5.4A scope limitations, **no live services were deployed, no cloud resources provisioned, no DNS records modified, and no real credentials or secret values hard-coded or committed.**

### 1.1 Summary of Changes

| Component | File Path | Action | Description |
| :--- | :--- | :--- | :--- |
| **Backend** | `server/src/config/validateEnv.js` | Created | Production environment validator enforcing non-fallback invariants (`MONGODB_URI`, `JWT_SECRET`, `STORAGE_PROVIDER=s3`, `AI_SERVICE_URL`, `AI_SERVICE_TOKEN`, `PORT`, `CORS_ORIGINS`) without secret leakage. |
| **Backend** | `server/src/server.js` | Modified | Integrated startup configuration validation, platform port binding, and graceful shutdown listeners for `SIGTERM` and `SIGINT` (closing HTTP server and MongoDB connections). |
| **Backend** | `server/src/app.js` | Modified | Hardened `GET /api/health` (liveness) and added dedicated dependency readiness endpoint `GET /api/health/ready` (checks MongoDB `readyState === 1`, returns 503 on outage). |
| **Backend** | `server/src/services/storage/s3StorageProvider.js` | Modified | Added credential compatibility fallback for `S3_ACCESS_KEY_ID` and `S3_SECRET_ACCESS_KEY` alongside standard `AWS_*` variables. |
| **Backend** | `server/src/services/aiService.js` | Modified | Prevented loopback fallback in production; returns null and executes graceful degraded mode if AI service is not configured. |
| **Backend** | `server/tests/productionConfig.test.js` | Created | 16 automated unit and integration tests covering environment validation, storage enforcement, secret isolation, liveness, and database readiness states. |
| **Backend** | `server/.env.example` | Updated | Comprehensive production environment template documenting all variables, security invariants, required/optional status, and operator generation steps. |
| **AI Services**| `ai-services/api/main.py` | Modified | Sanitized `GET /health` endpoint by removing `ollamaBaseUrl` from response to prevent internal infrastructure address leakage. |
| **AI Services**| `ai-services/tests/test_api.py` | Modified | Added regression assertion verifying `ollamaBaseUrl` is never exposed in `/health` payload. |
| **AI Services**| `ai-services/.env.example` | Updated | Comprehensive microservice environment template documenting model settings, token security, and Ollama integration. |
| **Frontend** | `frontend/.env.example` | Updated | Documented public browser environment variables with explicit security warnings and `VITE_USE_MOCK_API=false` invariant. |
| **Manifests**| `render.yaml` | Created | Root declarative Render Blueprint for `civicsense-backend` web service with all secrets explicitly set to `sync: false`. |

---

## 2. Environment-Variable Matrix

The following matrix documents every runtime configuration variable across all CivicSense components:

| Component | Variable Name | Classification | Required in Prod? | Default / Dev Value | Production Example / Format | Purpose & Behavior |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **Frontend** | `VITE_API_BASE_URL` | Public (Client) | **YES** | `http://localhost:5000/api` | `https://api.civicsense.org/api` | Base URL for all REST API requests from the browser SPA. |
| **Frontend** | `VITE_USE_MOCK_API` | Public (Client) | **YES** | `false` | `false` | Mock engine toggle. **Must always be `false` in production** to prevent silent fallback to synthetic data. |
| **Backend** | `PORT` | Public (Config) | **YES** | `5000` | Platform injected (e.g., `10000`) | Network port on which the Express server listens. |
| **Backend** | `NODE_ENV` | Public (Config) | **YES** | `development` | `production` | Runtime mode. When `production`, activates strict validation and disables localhost fallbacks. |
| **Backend** | `TRUST_PROXY` | Public (Config) | **YES** | `1` | `1` | Reverse proxy hop count for Render / Cloudflare / ALB to enable accurate client IP rate limiting. |
| **Backend** | `MONGODB_URI` | **SECRET** | **YES** | `mongodb://localhost:27017/civicsense` | `mongodb+srv://user:pass@cluster.mongodb.net/dbname?retryWrites=true&w=majority` | Connection string for MongoDB Atlas replica set. Rejects `localhost` and `127.0.0.1` in production. |
| **Backend** | `JWT_SECRET` | **SECRET** | **YES** | `civicsense_jwt_secret...` | Generated $\ge 32$-char hex string | HMAC secret key used for signing citizen and staff JWT tokens. Rejects development defaults. |
| **Backend** | `JWT_EXPIRES_IN` | Public (Config) | Optional | `7d` | `7d` | Token expiration duration string. |
| **Backend** | `CORS_ORIGINS` | Public (Config) | **YES** | `http://localhost:5173,http://localhost:3000` | `https://app.civicsense.org,https://civicsense.vercel.app` | Comma-separated list of allowed frontend origins for CORS. |
| **Backend** | `STORAGE_PROVIDER` | Public (Config) | **YES** | `local` | `s3` | Active evidence storage provider (`local` or `s3`). Must be `s3` in production. |
| **Backend** | `STORAGE_LOCAL_ROOT` | Public (Config) | Optional | Empty | Empty | Filesystem root for local storage (used only when `STORAGE_PROVIDER=local`). |
| **Backend** | `S3_BUCKET_NAME` | Public (Config) | **YES** (if S3) | Empty | `civicsense-evidence-private` | Private bucket name for storing report and resolution media. |
| **Backend** | `S3_REGION` | Public (Config) | **YES** (if S3) | `us-east-1` | `us-east-1` (or `auto` for Cloudflare R2) | AWS region hosting the S3 bucket. |
| **Backend** | `S3_ENDPOINT` | Public (Config) | Optional | Empty | `https://<account>.r2.cloudflarestorage.com` | Custom endpoint URL for Cloudflare R2, MinIO, or LocalStack. |
| **Backend** | `AWS_ACCESS_KEY_ID` | **SECRET** | **YES** (if S3) | Empty | Operator IAM access key | AWS IAM access key ID with least-privilege bucket access (s3:PutObject, GetObject, DeleteObject). |
| **Backend** | `AWS_SECRET_ACCESS_KEY` | **SECRET** | **YES** (if S3) | Empty | Operator IAM secret key | AWS IAM secret access key matching `AWS_ACCESS_KEY_ID`. |
| **Backend** | `S3_FORCE_PATH_STYLE` | Public (Config) | Optional | `false` | `false` | Set `true` for MinIO/LocalStack path-style addressing; `false` for AWS/R2 virtual-hosted. |
| **Backend** | `AI_SERVICE_URL` | Internal (URL) | **YES** | `http://localhost:8000/api/v1` | `https://ai.internal.civicsense.org/api/v1` | URL of the internal Python FastAPI AI microservice. |
| **Backend** | `AI_SERVICE_TOKEN` | **SECRET** | **YES** | Empty | Generated $\ge 32$-char hex string | Shared secret bearer token for authenticating calls to the AI microservice. |
| **AI Service** | `ENV` | Public (Config) | **YES** | `development` | `production` | Service runtime environment. When `production`, strictly enforces service token authorization. |
| **AI Service** | `AI_SERVICE_PORT` | Public (Config) | Optional | `8000` | `8000` | FastAPI HTTP bind port. |
| **AI Service** | `AI_SERVICE_TOKEN` | **SECRET** | **YES** | Empty | Generated $\ge 32$-char hex string | Shared secret bearer token verified using constant-time comparison against backend token. |
| **AI Service** | `OLLAMA_BASE_URL` | Internal (URL) | **YES** | `http://localhost:11434` | `http://127.0.0.1:11434` | Loopback address for the local Ollama inference daemon on the GPU host. |
| **AI Service** | `OLLAMA_MODEL` | Public (Config) | Optional | `llama3.2:3b` | `llama3.2:3b` | Primary text classification and CivicFix workflow intelligence model. |
| **AI Service** | `VISION_MODEL` | Public (Config) | Optional | `llava:7b` | `llava:7b` | Multimodal Vision model. **Established production model; do not alter.** |
| **AI Service** | `SIMILARITY_EMBEDDING_MODEL` | Public (Config) | Optional | `all-MiniLM-L6-v2` | `all-MiniLM-L6-v2` | Sentence embedding model for incident similarity clustering. |
| **AI Service** | `VISION_TIMEOUT_SECONDS` | Public (Config) | Optional | `28` | `28` | Overall timeout for vision inference request. |
| **AI Service** | `VISION_OLLAMA_CALL_TIMEOUT` | Public (Config) | Optional | `25` | `25` | Ollama HTTP client timeout for vision inference. |
| **AI Service** | `CIVICFIX_TIMEOUT_SECONDS` | Public (Config) | Optional | `55` | `55` | Overall timeout for CivicFix composite pipeline. |
| **AI Service** | `CIVICFIX_PIPELINE_TIMEOUT_SECONDS` | Public (Config) | Optional | `52` | `52` | Internal CivicFix workflow pipeline timeout. |
| **AI Service** | `CIVICFIX_OLLAMA_CALL_TIMEOUT` | Public (Config) | Optional | `16` | `16` | Ollama HTTP client timeout for CivicFix text generation. |
| **AI Service** | `VISUAL_LOW_CONFIDENCE_THRESHOLD` | Public (Config) | Optional | `0.60` | `0.60` | Confidence threshold below which visual analysis is flagged low-confidence. |
| **AI Service** | `VISUAL_CONTRADICTION_THRESHOLD` | Public (Config) | Optional | `0.75` | `0.75` | Confidence threshold above which visual contradiction triggers workflow escalation. |

---

## 3. Required Production Secrets (Names Only)

Operators must generate and configure the following secrets in their respective hosting provider dashboards. **Never commit these values to source control or log them.**

1. `MONGODB_URI`: MongoDB Atlas connection string including username, password, cluster endpoint, and database name.
2. `JWT_SECRET`: High-entropy authentication token signing key ($\ge 32$ characters).
3. `AI_SERVICE_TOKEN`: High-entropy shared service-to-service authorization token ($\ge 32$ characters).
4. `AWS_ACCESS_KEY_ID` (or `S3_ACCESS_KEY_ID`): IAM access key ID with scoped object storage permissions.
5. `AWS_SECRET_ACCESS_KEY` (or `S3_SECRET_ACCESS_KEY`): IAM secret access key matching the access key ID.

### 3.1 Operator Secret Generation Commands

Run the following commands locally on an administrative workstation to generate secure values for tokens and keys:

```bash
# Generate JWT_SECRET (64 hex characters / 256 bits of entropy)
openssl rand -hex 32

# Generate AI_SERVICE_TOKEN (64 hex characters / 256 bits of entropy)
openssl rand -hex 32
```

---

## 4. Frontend Configuration

- **Platform:** Vercel
- **Project Root:** `frontend`
- **Framework Preset:** Vite
- **Build Command:** `npm run build`
- **Output Directory:** `dist`
- **SPA Routing:** Configured via `frontend/vercel.json` rewrites (`/(.*)` -> `/index.html`).

### 4.1 Production Environment Variables (Vercel Project Settings)
```ini
VITE_API_BASE_URL=https://api.civicsense.org/api
VITE_USE_MOCK_API=false
```

> [!IMPORTANT]
> Frontend variables are bundled into the public client-side JavaScript. Never configure database strings, JWT secrets, or cloud credentials in Vercel frontend environment variables.

---

## 5. Backend Configuration

- **Platform:** Render (Web Service)
- **Repository Root Directory:** `server`
- **Runtime:** Node.js 20+
- **Build Command:** `npm ci`
- **Start Command:** `node src/server.js`
- **Port:** Render automatically assigns the `PORT` environment variable (e.g. 10000). The server binds dynamically to `process.env.PORT || 5000`.

### 5.1 Declarative Render Blueprint (`render.yaml`)

The repository includes a declarative `render.yaml` blueprint. All secrets are flagged `sync: false`, ensuring no credential data is committed:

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
```

### 5.2 Graceful Shutdown Lifecycle

`server/src/server.js` implements clean termination handling:
1. Listens for `SIGTERM` and `SIGINT` signals from the hosting container manager.
2. Stops accepting new HTTP connections via `server.close()`.
3. Closes active Mongoose/MongoDB connections via `mongoose.connection.close(false)`.
4. Enforces a 10-second unref timeout to prevent hanging process exits.

---

## 6. Storage Configuration

- **Provider Abstraction:** `S3StorageProvider` (`server/src/services/storage/s3StorageProvider.js`).
- **Target Topology:** Private S3-Compatible Object Store (AWS S3 or Cloudflare R2).
- **Access Pattern:** Strict private bucket access. All evidence files are stored with AES256 server-side encryption. Images are never accessible via public URLs; they are streamed securely through authenticated backend routes (`GET /api/reports/:id/image`, `GET /api/resolutions/:id/evidence`).

### 6.1 Least-Privilege IAM Policy

Attach the following policy to the IAM user or role used by the backend:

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

---

## 7. AI Service and Ollama Configuration

- **Platform:** AWS GPU EC2 Instance (`g4dn.xlarge` with NVIDIA T4 16GB VRAM, Ubuntu 22.04 LTS).
- **Containerization:** Multi-stage Docker build running under non-root user `appuser` (UID 10001).
- **Inference Models:**
  - Text & CivicFix: `llama3.2:3b` (~2.0 GB VRAM).
  - Multimodal Vision: `llava:7b` (~4.8 GB VRAM). **Established production Vision model; do not alter.**
  - Embeddings: `all-MiniLM-L6-v2` (~0.3 GB VRAM).
- **Model Storage Persistence:** Ollama models are stored outside ephemeral container layers on an attached EBS volume mounted at `/root/.ollama` (or `/home/ubuntu/.ollama`).
- **Security:** Ollama binds strictly to loopback `127.0.0.1:11434`. Inbound traffic to the GPU host is restricted to the FastAPI port (8000) or HTTPS reverse proxy, protected by `AI_SERVICE_TOKEN` verification.

---

## 8. Health and Readiness Behavior

The system provides decoupled liveness and readiness endpoints:

### 8.1 Backend Liveness (`GET /api/health`)
- **Purpose:** Verifies that the Express process is running and accepting HTTP requests.
- **Payload:**
  ```json
  {
    "success": true,
    "message": "CivicSense Backend Engine is operational",
    "status": "operational",
    "timestamp": "2026-10-13T10:56:00.000Z",
    "environment": "production"
  }
  ```
- **HTTP Code:** `200 OK`
- **Security:** Contains zero credentials, hostnames, IP addresses, or internal network topology details.

### 8.2 Backend Readiness (`GET /api/health/ready`)
- **Purpose:** Distinguishes application process uptime from critical dependency availability (MongoDB connection).
- **When MongoDB is connected (`mongoose.connection.readyState === 1`):**
  - Returns `200 OK`:
    ```json
    {
      "success": true,
      "status": "ready",
      "message": "CivicSense Backend Engine and dependencies are ready",
      "database": "connected",
      "timestamp": "2026-10-13T10:56:00.000Z"
    }
    ```
- **When MongoDB is disconnected (`readyState !== 1`):**
  - Returns `503 Service Unavailable`:
    ```json
    {
      "success": false,
      "status": "not_ready",
      "message": "Database dependency is unavailable",
      "database": "disconnected",
      "timestamp": "2026-10-13T10:56:00.000Z"
    }
    ```
- **AI Dependency Policy:** An optional outage of the external AI service does **not** fail the backend readiness check, preventing a cascading outage of citizen report ingestion.

### 8.3 AI Microservice Health (`GET /health`)
- **Purpose:** Verifies FastAPI microservice liveness.
- **Payload:**
  ```json
  {
    "success": true,
    "service": "CivicSense AI Service",
    "status": "operational",
    "configuredModel": "llama3.2:3b",
    "configuredVisionModel": "llava:7b"
  }
  ```
- **HTTP Code:** `200 OK`
- **Behavior:** Does **not** trigger LLM inference on health checks. Internal `ollamaBaseUrl` is completely omitted to avoid leaking private addresses.

### 8.4 Degraded Mode AI Behavior and Operational Safety

CivicSense is designed to operate with high availability even during AI microservice outages or maintenance windows:
1. **Mandatory Configuration Gate:** In production (`NODE_ENV=production`), `AI_SERVICE_URL` is required by default. The backend will refuse to boot if `AI_SERVICE_URL` is omitted, unless the operator explicitly declares `ALLOW_DEGRADED_AI=true`.
2. **Citizen Ingestion Resilience:** When running in degraded mode or when the AI service is temporarily unreachable:
   - Report creation (`POST /api/reports`) continues uninterrupted. Reports are safely saved to MongoDB with `aiMetadata.status = 'failed'` and an appropriate diagnostic note.
   - Multimodal Vision analysis degrades to text-only processing without blocking report lifecycle progression.
   - Incident Intelligence clustering seamlessly switches to basic spatial candidate ranking (`model: 'spatial-fallback'`), calculating geographic proximity and category alignment without requiring vector embeddings.
   - Municipal field operations (task assignment, worker updates, evidence photo submission) and supervisor verification continue without degradation.
   - Citizen resolution feedback and ratings proceed normally.
3. **Safety Rationale:** Decoupling the transactional core from the AI inference engine guarantees that critical municipal issue reporting and field resolution workflows are never blocked by GPU capacity exhaustion, network partition to the GPU host, or model reload cycles.

---

## 9. Build and Startup Commands

### 9.1 Frontend (Vercel)
```bash
# Installation
npm ci

# Production Build
npm run build

# Preview Production Build Locally
npm run preview
```

### 9.2 Backend (Render / Local Production Mode)
```bash
# Installation
npm ci

# Startup
node src/server.js
```

### 9.3 AI Microservice (Docker)
```bash
# Build production container image
docker build -t civicsense-ai:latest -f Dockerfile .

# Run container with persistent model volume and runtime environment
docker run -d \
  --name civicsense-ai \
  --restart unless-stopped \
  -p 8000:8000 \
  -e ENV=production \
  -e AI_SERVICE_TOKEN="<operator-secret-token>" \
  -e OLLAMA_BASE_URL="http://172.17.0.1:11434" \
  civicsense-ai:latest
```

---

## 10. Deployment Preflight Checklist

Before initiating Phase 5.4B provisioning and deployment, operators must execute this preflight checklist:

- [ ] **1. MongoDB Atlas:**
  - [ ] M0 (Staging) or M10+ (Production) cluster created in target AWS region.
  - [ ] Database user created with SCRAM-SHA-256 credentials.
  - [ ] Network Access IP whitelist configured (or `0.0.0.0/0` with strong authentication if Render dynamic IPs used).
  - [ ] Obtain URI: `mongodb+srv://<user>:<password>@<cluster>.mongodb.net/civicsense?retryWrites=true&w=majority`.
- [ ] **2. Object Storage (AWS S3 / Cloudflare R2):**
  - [ ] Bucket created: `civicsense-evidence-private`.
  - [ ] "Block Public Access" enabled on bucket.
  - [ ] Default encryption enabled: SSE-S3 (AES256).
  - [ ] IAM User created with least-privilege policy (`PutObject`, `GetObject`, `DeleteObject`).
  - [ ] Obtain `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY`.
- [ ] **3. AI Microservice Host (AWS GPU EC2):**
  - [ ] `g4dn.xlarge` instance launched with NVIDIA GPU drivers and Docker installed.
  - [ ] Ollama daemon running on `127.0.0.1:11434`.
  - [ ] Models pulled: `ollama pull llama3.2:3b` and `ollama pull llava:7b`.
  - [ ] Generate `AI_SERVICE_TOKEN` via `openssl rand -hex 32`.
- [ ] **4. Backend Web Service (Render):**
  - [ ] Generate `JWT_SECRET` via `openssl rand -hex 32`.
  - [ ] Configure all environment variables in Render Dashboard from Section 2.
  - [ ] Verify `STORAGE_PROVIDER=s3` and `TRUST_PROXY=1`.
- [ ] **5. Frontend SPA (Vercel):**
  - [ ] Configure `VITE_API_BASE_URL` to backend service URL.
  - [ ] Ensure `VITE_USE_MOCK_API=false`.

---

## 11. Rollback Procedure

### 11.1 Frontend (Vercel)
1. Open Vercel Project Dashboard -> **Deployments**.
2. Select the previously verified healthy deployment.
3. Click the three dots (`...`) -> **Instant Rollback**.
4. Traffic is routed instantly (within seconds) to the previous immutable deployment artifact.

### 11.2 Backend (Render)
1. Open Render Dashboard -> `civicsense-backend` -> **Deploys**.
2. Select the prior healthy deploy commit.
3. Click **Rollback to this deploy**.
4. If the failure is due to configuration/secret error:
   - Navigate to **Environment**.
   - Revert changed environment variables.
   - Click **Save Changes** (triggers automatic redeploy).

### 11.3 AI Microservice
```bash
# Revert to previous image tag on the GPU host
docker stop civicsense-ai
docker rm civicsense-ai
docker run -d --name civicsense-ai --restart unless-stopped -p 8000:8000 \
  --env-file /etc/civicsense/ai.env civicsense-ai:<previous-healthy-tag>
```

---

## 12. Secret Rotation Guidance

### 12.1 JWT Secret Rotation
1. Update `JWT_SECRET` in Render environment settings.
2. Render initiates zero-downtime rolling restart.
3. *Impact:* Existing citizen and staff JWT sessions will be invalidated. Users will need to log in again. No database or operational data is affected.

### 12.2 AI Service Token Rotation
1. Generate new token: `NEW_TOKEN=$(openssl rand -hex 32)`.
2. Update `AI_SERVICE_TOKEN` on the AI Microservice host first.
3. Update `AI_SERVICE_TOKEN` in Render backend environment settings.
4. Verify backend can communicate with AI service via report test.

### 12.3 MongoDB Atlas Credential Rotation
1. In MongoDB Atlas, create a new database user or update password.
2. Update `MONGODB_URI` in Render environment settings.
3. Render restarts web service with new credentials without dropped requests.
4. Delete old database user in Atlas.

### 12.4 S3 IAM Access Key Rotation
1. In AWS IAM, create a second access key for the service user.
2. Update `AWS_ACCESS_KEY_ID` and `AWS_SECRET_ACCESS_KEY` in Render environment settings.
3. Verify report image upload and retrieval.
4. Deactivate and delete old access key in AWS IAM.

---

## 13. Known Limitations

1. **Cross-Cloud Private Networking:** Render web services communicate with AWS EC2 instances over the public internet unless an AWS VPN / Direct Connect or reverse proxy with TLS and IP filtering is configured. For Phase 5.4, traffic between Render and the AI service must use HTTPS and Bearer token authentication.
2. **Ephemeral Local Storage:** If `STORAGE_PROVIDER=local` were configured on Render, uploaded images would be lost upon container restart. Production configuration strictly validates and requires `STORAGE_PROVIDER=s3`.

---

## 14. Deferred Phase 5.4B–5.4E Work

The following operational tasks are strictly deferred to subsequent sub-phases:
- **Phase 5.4B:** Cloud resource provisioning (MongoDB Atlas cluster & AWS S3 private evidence bucket creation).
- **Phase 5.4C:** GPU EC2 instance launch, NVIDIA driver configuration, Ollama daemon deployment, and model pulling (`llava:7b`).
- **Phase 5.4D:** Live Render backend service deployment and DNS routing.
- **Phase 5.4E:** Live Vercel frontend deployment and custom domain binding.
- **Phase 5.4F:** End-to-end live production integration verification.

---

## 15. Validation Results

All checks passed with 100% compliance across all tiers:

| Suite | Command | Total Tests / Checks | Passed | Failed | Status |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Backend API** | `npm test` (Jest) | 17 Test Suites / 237 Tests | 237 | 0 | **PASS** |
| **AI Services** | `pytest -q` (Pytest) | 105 Tests | 105 | 0 | **PASS** |
| **Frontend Lint** | `npm run lint` (Oxlint) | 31 Files Audited | 0 Errors | 0 | **PASS** |
| **Frontend Build** | `npm run build` (Vite) | Production Bundle Output (`dist`) | Built in 1.45s | 0 | **PASS** |
| **Git Diff Check** | `git diff --check` | Whitespace & Formatting | Clean | 0 | **PASS** |

---

## 16. Exact Git Branch and Commits

- **Active Feature Branch:** `feature/phase5-m54a-production-config`
- **Base Commit (develop):** `d204e19` (Merge pull request #31)
- **Stable Production Baseline (main):** `402041e` (`v0.5.0-phase4c-production-hardening`)
- **Working Tree:** Clean, synchronized, and isolated on feature branch.
