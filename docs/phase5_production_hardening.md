# CivicSense — Phase 5.2 Production Hardening & Packaging Report

**Milestone:** Phase 5.2 Production Hardening & Packaging  
**Branch:** `feature/phase5-production-hardening`  
**Date:** September 2026  
**Status:** COMPLETED & VALIDATED  

---

## 1. Overview & Objective

Phase 5.2 resolves the critical **Priority 0 (P0)** and **Priority 1 (P1)** deployment blockers identified during the Phase 5.1 Production Readiness Audit. The application codebase has been hardened with:
1. A provider-agnostic durable image storage abstraction (supporting private local filesystem and S3-compatible cloud object storage).
2. Hardened CORS configuration with configurable allowed origins and origin validation.
3. Strict, constant-time service-to-service authentication between Express and FastAPI (`AI_SERVICE_TOKEN`).
4. Vercel SPA client-side routing fallback configuration (`vercel.json`).
5. Render reverse proxy trust configuration (`trust proxy: 1`) for accurate rate limiting.
6. A multi-stage production Dockerfile and `.dockerignore` for the FastAPI AI microservice.
7. A minimal GitHub Actions CI/CD test and build workflow (`.github/workflows/ci.yml`).

---

## 2. P0-1: Durable Image Storage Abstraction

### Architecture
All private evidence images (citizen report evidence and field worker Before/After resolution photos) are now managed through a unified, provider-agnostic storage abstraction (`server/src/services/storage/`):

```
Application Controllers / Upload Middleware
                   │
                   ▼
       storageService (Singleton Interface)
                   │
         ┌─────────┴─────────┐
         ▼                   ▼
LocalStorageProvider   S3StorageProvider
(Disk / Mount Vol)    (AWS S3 / Cloudflare R2 / MinIO)
```

### Key Storage Invariants Preserved
- **Private Access:** Evidence images remain non-public; binary streams are served only through authenticated routes with RBAC verification.
- **Magic-Byte Validation:** JPEG (`FF D8 FF`), PNG (`89 50 4E 47`), and WebP (`RIFF...WEBP`) binary signatures are verified prior to storage.
- **Image Sanitization:** Sharp strips EXIF metadata, GPS location coordinates, validates dimensions (<= 4096px), auto-orients, and converts images to WebP (quality: 85).
- **Path Traversal Defense:** Both Local and S3 providers validate safe filenames via `path.basename` and boundary checks (`filePath.startsWith(baseDir)`).
- **Orphan Cleanup:** `cleanupUploadedFiles` invokes storage deletion if database write or validation fails.

### Storage Configuration
- `STORAGE_PROVIDER`: `'local'` (default) or `'s3'` / `'s3-compatible'`.
- `STORAGE_LOCAL_ROOT`: Custom root path (e.g. for Render Persistent Disk mounts).
- `S3_BUCKET_NAME`, `S3_REGION`, `S3_ENDPOINT`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE`.

---

## 3. P0-2: CORS Hardening

### Implementation
Replaced wildcard `app.use(cors())` with explicit origin resolution in `server/src/app.js`:
- In **development**, permits local frontend origins (`http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:3000`, `http://127.0.0.1:3000`).
- In **production**, strictly allows only origins specified in `CORS_ORIGINS` / `CORS_ORIGIN` / `FRONTEND_URL`.
- Server-to-server and same-origin requests (without an `Origin` header) are permitted.
- Preflight `OPTIONS` requests respond with valid headers and status 200.
- Unauthorized origins are rejected with HTTP 403.

---

## 4. P0-3: AI Service Token Enforcement

### Implementation
- Added `verify_service_token` dependency across all protected AI routes (`/api/v1/classify`, `/api/v1/civicfix/analyze`, `/api/v1/vision/analyze`, `/api/v1/vision/compare-resolution`, `/api/v1/similarity/score`, `/api/v1/similarity/rank`).
- Uses `secrets.compare_digest` for constant-time token comparison.
- **Production Invariant:** If `ENV=production`, `AI_SERVICE_TOKEN` is mandatory; missing token configuration triggers an internal server error, and unauthenticated client calls are rejected with HTTP 401/403.
- Documented in `server/.env.example` and `ai-services/.env.example`.

---

## 5. P0-4: Vercel SPA Routing Configuration

### Implementation
Created `frontend/vercel.json`:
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
Ensures direct browser navigation and page refresh on client-side routes (e.g. `/reports/:id`, `/field/tasks/:id`, `/supervisor/verifications/:id`) resolve to `/index.html` without HTTP 404 errors.

---

## 6. P1-1: Render Reverse Proxy Trust Configuration

### Implementation
In `server/src/app.js`:
```javascript
const isProd = process.env.NODE_ENV === 'production';
const trustProxySetting = process.env.TRUST_PROXY !== undefined
  ? (process.env.TRUST_PROXY === 'true' ? 1 : Number(process.env.TRUST_PROXY) || 0)
  : (isProd ? 1 : 0);

if (trustProxySetting) {
  app.set('trust proxy', trustProxySetting);
}
```
Enables Express and `express-rate-limit` to accurately resolve client IP addresses from `X-Forwarded-For` headers behind Render's reverse proxy.

---

## 7. P1-2: AI Microservice Dockerfile & Packaging

### Implementation
Created `ai-services/Dockerfile` and `ai-services/.dockerignore`:
- Multi-stage build (`builder` -> `runner`) using `python:3.11-slim`.
- Runs as non-root user `appuser` (UID 10001).
- Exposes port `8000`.
- Includes health check (`curl -f http://localhost:8000/health`).
- Excludes local weights, virtualenvs, `.env`, and test artifacts.
- Ollama models are not baked into the container image; Ollama runs as a sidecar/daemon on the GPU host.

---

## 8. P1-3: Minimal CI/CD Pipeline

### Implementation
Created `.github/workflows/ci.yml`:
- **Frontend CI:** Node 20, `npm ci`, `npm run lint`, `npm run build`.
- **Backend CI:** Node 20, `npm ci`, `npm test` with in-memory MongoDB.
- **AI Microservice CI:** Python 3.11, `pip install -r requirements.txt`, `pytest -q`.
- Runs on push to `develop`, `main`, `feature/**` and pull requests.
- Does not require cloud credentials or deploy any infrastructure.

---

## 9. P1-4: Timeout Hierarchy & Reverse Proxy Requirements

### Verified Application Timeout Hierarchy
- **Vision AI Inference:** Express (32s) -> FastAPI (28s) -> Ollama (25s).
- **CivicFix Multi-Agent Pipeline:** Express (60s) -> FastAPI (55s) -> Pipeline (52s) -> Single Ollama Call (16s).
- **Comprehensive Sequential Analysis:** Express (~95s bounded window).
- **Reverse Proxy Requirement:** The production reverse proxy / load balancer (Render / Cloudflare / ALB) must be configured with an ingress timeout of at least **120 seconds** to avoid 504 Gateway Timeouts.

---

## 10. Test Validation Summary

### Backend Tests (Jest)
```
Test Suites: 16 passed, 16 total
Tests:       221 passed, 221 total
Snapshots:   0 total
Time:        166.08 s
```
Includes new `tests/productionHardening.test.js` validating storage providers, path traversal blocking, CORS origin filtering, preflight handling, and trust proxy integration.

### AI Microservice Tests (Pytest)
```
105 passed in 59.09s (100%)
```
Includes new `tests/test_service_auth.py` validating token authentication, invalid token rejection, and mandatory production token enforcement.

### Frontend Quality & Build
- `npm run lint` (oxlint): 0 errors across 72 files.
- `npm run build` (vite build): Compiled cleanly into `dist/`.

---

## 11. Deferred to Phase 5.3 (Cloud Provisioning)

The following activities are intentionally deferred to Phase 5.3:
- Cloud infrastructure provisioning (AWS EC2 GPU instance, MongoDB Atlas cluster, Render web service, Vercel project).
- Production DNS routing and SSL certificate configuration.
- Creation of live S3 buckets / Cloudflare R2 buckets.
- Production environment variable injection and live secret generation.
