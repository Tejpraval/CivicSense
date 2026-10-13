# CivicSense — Phase 5.4C: AWS GPU, FastAPI & Ollama Deployment Preparation Runbook

**Document ID:** CS-RUNBOOK-P5-54C-001  
**Milestone:** Phase 5.4C: AWS GPU, FastAPI & Ollama Deployment Preparation  
**Target Architecture:** AWS EC2 GPU Host (`g4dn.xlarge` / NVIDIA T4 16GB VRAM) + FastAPI Microservice + Ollama Daemon  
**Role:** Senior AI Infrastructure Engineer, Cloud DevOps Engineer, and Security Architect  
**Status:** COMPLETE (Preparation Milestone — Read-Only to Cloud Infrastructure)

---

## 1. Verified Starting Commit and Branch

The implementation and preparation for Phase 5.4C was performed from the following verified repository baseline:

| Item | Value | Verification Status |
| :--- | :--- | :--- |
| **Repository** | `CivicSense` | Verified |
| **Stable Main Baseline** | `402041e` (`v0.5.0-phase4c-production-hardening`) | Clean, Unmodified |
| **Develop Baseline Commit** | `fa81e5d` (Merged PR #33: Phase 5.4B Object Storage Readiness) | Synchronized with `origin/develop` |
| **Preceding Milestones Merged** | M5.4A (PR #32) + M5.4B (PR #33) | Verified present in `develop` git log |
| **Feature Branch** | `feature/phase5-m54c-ai-infrastructure` | Created directly from `fa81e5d` |
| **Working Tree State** | Clean, zero uncommitted scratch files | Verified |

> [!IMPORTANT]
> Neither `main` nor `develop` have been modified or merged during this milestone. All preparation artifacts reside strictly within `feature/phase5-m54c-ai-infrastructure`.

---

## 2. Architecture and Component Responsibilities

CivicSense utilizes a decoupled AI architecture consisting of an Express API gateway, a FastAPI AI microservice orchestration layer, and an Ollama VLM/LLM inference daemon.

```
+----------------------------------------------------------------------------------------------------+
|                                      RENDER CLOUD BACKEND                                          |
|                                                                                                    |
|  +-----------------------+     Authenticated HTTPS + Bearer AI_SERVICE_TOKEN                        |
|  | Express Node.js API   | ------------------------------------------------------------------+     |
|  | (CivicSense Core)     |                                                                   |     |
|  +-----------------------+                                                                   |     |
+----------------------------------------------------------------------------------------------|-----+
                                                                                               |
                                                                                               v
+----------------------------------------------------------------------------------------------------+
|                                    AWS EC2 GPU HOST (g4dn.xlarge)                                  |
|                                                                                                    |
|  PRIVATE / RESTRICTED NETWORK PERIMETER                                                            |
|                                                                                                    |
|  +----------------------------------------------------------------------------------------------+  |
|  | FASTAPI DOCKER CONTAINER (ai-services)                                                        |  |
|  | - Port: 8000 (Host/Private IP)                                                               |  |
|  | - Non-root execution (`appuser`: uid 10001, gid 10001)                                      |  |
|  | - Validates Bearer token via `AI_SERVICE_TOKEN`                                              |  |
|  | - Exposes /health (liveness) & /health/ready (readiness) probes                              |  |
|  | - Enforces strict schema validation (Pydantic) & advisory-only Vision output                  |  |
|  +----------------------------------------------------------------------------------------------+  |
|                                                  |                                                 |
|                                                  | Loopback HTTP (127.0.0.1:11434 ONLY)             |
|                                                  v                                                 |
|  +----------------------------------------------------------------------------------------------+  |
|  | OLLAMA SYSTEM DAEMON (Host systemd service)                                                  |  |
|  | - Bound strictly to 127.0.0.1:11434 (NEVER 0.0.0.0)                                          |  |
|  | - Direct access to NVIDIA Driver & CUDA Runtime via host kernel                             |  |
|  | - Loads models into 16 GB GPU VRAM on-demand with keep-alive TTL                             |  |
|  +----------------------------------------------------------------------------------------------+  |
|                                                  |                                                 |
|                                                  | Persistent Storage Mount                        |
|                                                  v                                                 |
|  +----------------------------------------------------------------------------------------------+  |
|  | PERSISTENT MODEL STORAGE (/opt/ollama/models on AWS EBS gp3 volume)                          |  |
|  | - Primary Vision VLM: llava:7b (~4.8 GB Q4 weights)                                         |  |
|  | - Core Classification/Workflow LLM: llama3.2:3b (~2.2 GB Q4 weights)                         |  |
|  | - Persistent across host reboot, AMI patching, and container updates                         |  |
|  +----------------------------------------------------------------------------------------------+  |
|                                                                                                    |
+----------------------------------------------------------------------------------------------------+
```

### Component Responsibility Matrix

| Component | Technology | Runtime Location | Primary Responsibilities |
| :--- | :--- | :--- | :--- |
| **Express Backend** | Node.js / Express | Render Web Service | Citizen/authority auth, database persistence, image storage handling, advisory AI consumption, transaction lifecycle. |
| **AI Microservice** | Python 3.11 / FastAPI | Docker Container on EC2 | Request sanitization, Bearer token authorization, schema normalization, multi-agent CivicFix pipeline, prompt assembly. |
| **Inference Daemon** | Ollama | Systemd on EC2 Host | CUDA GPU kernel execution, tensor parallelization, model weights loading/caching in VRAM, LLM/VLM generation. |
| **Model Weights** | GGUF Q4 Quantized | EBS Volume (`/opt/ollama/models`) | Persistent model storage outside container layers; survives container recreations. |

---

## 3. AWS Host Candidate and Resource Assumptions

### Instance Specification Evaluation: `g4dn.xlarge`

The AWS `g4dn.xlarge` EC2 instance type was evaluated as the primary deployment candidate:

- **vCPUs:** 4 (Intel Cascade Lake)
- **Host System RAM:** 16 GB
- **GPU Accelerator:** 1 x NVIDIA Turing T4 (16 GB GDDR6 VRAM, 320 Turing Tensor Cores)
- **Local Ephemeral Storage:** 125 GB NVMe SSD (usable for scratch / fast swap)
- **Root / Persistent Storage:** AWS EBS gp3 (recommended 100 GB minimum for OS, Docker layers, and models)
- **Network Bandwidth:** Up to 25 Gbps

### VRAM & Memory Allocation Plan

| Model / Workload | Parameter Size | Format / Quantization | Dedicated VRAM Budget | System RAM Budget |
| :--- | :--- | :--- | :--- | :--- |
| **`llava:7b`** (Production Vision Primary) | 7 Billion | GGUF Q4_K_M | ~4.8 GB | ~1.5 GB |
| **`llama3.2:3b`** (Workflow & Classification) | 3 Billion | GGUF Q4_K_M | ~2.2 GB | ~0.8 GB |
| **FastAPI Microservice + Python Runtime** | N/A | Uvicorn ASGI | 0 GB (CPU only) | ~0.6 GB |
| **OS + Docker Engine + Ollama Overhead** | N/A | Linux kernel + drivers | ~0.5 GB VRAM | ~2.5 GB |
| **KV Cache & Inference Workspace** | Context window | 4096 tokens | ~2.5 GB VRAM | ~1.0 GB |
| **Headroom / Unallocated Safety Buffer** | N/A | Dynamic safety margin | **~6.0 GB VRAM** | **~9.6 GB** |
| **Total Available Host Capacity** | — | — | **16.0 GB VRAM** | **16.0 GB RAM** |

> [!NOTE]
> The active model footprint (`llava:7b` + `llama3.2:3b` + KV cache) requires ~9.5 GB to 10.0 GB of VRAM, leaving a comfortable 6.0 GB safety margin on the 16 GB NVIDIA T4. This permits concurrent or sequential execution without out-of-memory (OOM) evictions.

### Concurrency and Throughput Constraints
- **Concurrency limit:** 1 concurrent multimodal vision request or up to 2 concurrent text classification requests.
- **Inference serialization:** When concurrent requests arrive, Ollama queues requests sequentially. The FastAPI timeout hierarchy accounts for queuing latency.

---

## 4. GPU Runtime Prerequisites

Before deploying the AI container or Ollama daemon on an AWS EC2 `g4dn.xlarge` instance, the following host software stack must be provisioned:

### 1. Base OS
- **AMI:** Ubuntu 22.04 LTS (Jammy) x86_64 or Canonical Ubuntu 24.04 LTS.

### 2. NVIDIA Proprietary Driver & CUDA
```bash
# Verify NVIDIA GPU hardware detection
lspci | grep -i nvidia

# Install NVIDIA driver (535 or 550 series recommended for T4 Turing)
sudo apt-get update
sudo apt-get install -y linux-headers-$(uname -r)
sudo apt-get install -y nvidia-driver-535-server nvidia-utils-535-server

# Verify driver initialization (requires host reboot)
sudo reboot
nvidia-smi
```

Expected `nvidia-smi` output confirms:
- GPU: Tesla T4
- Driver Version: 535.x+
- CUDA Version: 12.2+
- Memory: 15360 MiB / 16384 MiB

### 3. NVIDIA Container Toolkit (Docker GPU Runtime)
If Ollama is run inside a container rather than as a host systemd daemon:
```bash
curl -fsSL https://nvidia.github.io/libnvidia-container/gpgkey | sudo gpg --dearmor -o /usr/share/keyrings/nvidia-container-toolkit-keyring.gpg
curl -s -L https://nvidia.github.io/libnvidia-container/stable/deb/nvidia-container-toolkit.list | \
  sed 's#deb https://#deb [signed-by=/usr/share/keyrings/nvidia-container-toolkit-keyring.gpg] https://#g' | \
  sudo tee /etc/apt/sources.list.d/nvidia-container-toolkit.list

sudo apt-get update
sudo apt-get install -y nvidia-container-toolkit
sudo nvidia-ctk runtime configure --runtime=docker
sudo systemctl restart docker
```

---

## 5. Docker Build and Runtime Instructions

The AI microservice container (`ai-services`) uses a multi-stage production Dockerfile (`ai-services/Dockerfile`) with zero secrets baked into image layers, non-root user execution, and stripped test artifacts.

### 5.1 Docker Context Isolation (`.dockerignore`)
The build context strictly excludes developer files, secrets, Git metadata, and test trees:
```
tests/
.git
.gitignore
.env
.env.*
__pycache__/
*.pyc
evaluation/reports/
sample_photos/
```

### 5.2 Image Build Command
```bash
cd ai-services

# Build reproducible production image
docker build -t civicsense-ai:1.3.0 -t civicsense-ai:latest -f Dockerfile .
```

### 5.3 Image Security Validation
```bash
# Verify non-root execution
docker run --rm civicsense-ai:latest whoami
# Output: appuser (uid 10001)

# Verify no credentials or test files baked in
docker run --rm civicsense-ai:latest ls -la /app
# Confirms absence of tests/, .git, or .env
```

### 5.4 Container Run Command (Host Network / Bridge Mode)
To communicate with Ollama listening on the host's loopback interface:

```bash
docker run -d \
  --name civicsense-ai \
  --restart unless-stopped \
  --network host \
  -e ENV=production \
  -e AI_SERVICE_PORT=8000 \
  -e AI_SERVICE_TOKEN="<STRONG_RANDOMLY_GENERATED_SECRET_TOKEN>" \
  -e OLLAMA_BASE_URL="http://127.0.0.1:11434" \
  -e OLLAMA_MODEL="llama3.2:3b" \
  -e VISION_MODEL="llava:7b" \
  -e SIMILARITY_MODEL="all-MiniLM-L6-v2" \
  -e SIMILARITY_PROVIDER="sentence_transformers" \
  -e LOG_LEVEL="INFO" \
  civicsense-ai:1.3.0
```

> [!IMPORTANT]
> When using `--network host`, the container accesses `http://127.0.0.1:11434` directly as localhost without requiring public exposure of Ollama. If running in a custom bridge network, set `OLLAMA_BASE_URL="http://172.17.0.1:11434"` and allow traffic via host firewall only from the Docker subnet.

---

## 6. Ollama Setup and Model Persistence

Ollama should run as a native systemd host service for maximum performance and direct access to NVIDIA GPU drivers.

### 6.1 Ollama Host Installation
```bash
curl -fsSL https://ollama.com/install.sh | sh
```

### 6.2 Dedicated Model Storage & Systemd Hardening
By default, Ollama stores models in `~/.ollama/models`. In production, bind this to persistent EBS volume storage `/opt/ollama/models`:

```bash
# Create persistent model directory on EBS mount
sudo mkdir -p /opt/ollama/models
sudo chown -R ollama:ollama /opt/ollama

# Configure systemd drop-in override
sudo mkdir -p /etc/systemd/system/ollama.service.d
sudo bash -c 'cat <<EOF > /etc/systemd/system/ollama.service.d/override.conf
[Service]
# Strict loopback binding: NEVER bind to 0.0.0.0
Environment="OLLAMA_HOST=127.0.0.1:11434"
# Persistent model storage path
Environment="OLLAMA_MODELS=/opt/ollama/models"
# Keep models loaded in VRAM for 60 minutes
Environment="OLLAMA_KEEP_ALIVE=60m"
# Limit concurrency to prevent GPU memory thrashing
Environment="OLLAMA_NUM_PARALLEL=1"
EOF'

sudo systemctl daemon-reload
sudo systemctl restart ollama
sudo systemctl status ollama
```

### 6.3 Model Download & Warm-Up Sequence
Execute sequential model downloads before directing traffic to the host:

```bash
# 1. Download primary Vision VLM (llava:7b)
ollama pull llava:7b

# 2. Download workflow intelligence LLM (llama3.2:3b)
ollama pull llama3.2:3b

# 3. Verify models in local catalog
ollama list
```

Expected catalog:
```
NAME            ID              SIZE      MODIFIED
llava:7b        8dd30f6b0cb1    4.7 GB    About a minute ago
llama3.2:3b     a80c4f17acd5    2.0 GB    About a minute ago
```

### 6.4 Warm-Up Verification
Run an initial warmup prompt to trigger weight loading into GPU VRAM:
```bash
curl -s http://127.0.0.1:11434/api/generate -d '{
  "model": "llama3.2:3b",
  "prompt": "ping",
  "stream": false
}' > /dev/null

nvidia-smi
# Confirms process "ollama_llama_server" allocated in VRAM
```

---

## 7. Environment-Variable Matrix

The following configuration matrix governs the AI microservice in production:

| Variable | Required in Prod | Default | Purpose / Rule |
| :--- | :--- | :--- | :--- |
| `ENV` | Yes | `production` | Set to `production` to activate strict token validation. |
| `AI_SERVICE_PORT` | No | `8000` | Port on which FastAPI binds. |
| `AI_SERVICE_TOKEN` | **YES** | None | Cryptographic bearer token shared between Express and FastAPI. Missing token in prod aborts request with 500 error. |
| `OLLAMA_BASE_URL` | Yes | `http://localhost:11434` | Internal URL to Ollama daemon. Must resolve to loopback. |
| `OLLAMA_MODEL` | Yes | `llama3.2:3b` | Primary text classification & CivicFix agent model. |
| `VISION_MODEL` | Yes | `llava:7b` | **Primary Vision model. Preserved invariant.** |
| `SIMILARITY_MODEL` | Yes | `all-MiniLM-L6-v2` | SentenceTransformer embedding model. |
| `SIMILARITY_PROVIDER` | Yes | `sentence_transformers` | Embedding engine provider. |
| `VISION_TIMEOUT_SECONDS` | No | `28.0` | Maximum internal timeout for VLM inference. |
| `CIVICFIX_TIMEOUT_SECONDS` | No | `55.0` | Timeout for workflow intelligence. |
| `CIVICFIX_PIPELINE_TIMEOUT_SECONDS` | No | `52.0` | Pipeline execution bounded timeout. |
| `SIMILARITY_TIMEOUT_SECONDS` | No | `15.0` | Embedding and ranking timeout. |
| `LOG_LEVEL` | No | `INFO` | Python logging level (`INFO`, `WARNING`, `ERROR`). |

---

## 8. Secret Provisioning Instructions

Zero secrets or credentials may be committed to version control or baked into container images.

### Secret Lifecycle:
1. **Generation:** Generate a high-entropy secret token (minimum 32 bytes):
   ```bash
   openssl rand -hex 32
   ```
2. **Storage:** Store the generated token in an approved enterprise secret manager (e.g., AWS Secrets Manager, AWS SSM Parameter Store, or 1Password).
3. **Provisioning to Express (Render):** In the Render Dashboard under CivicSense Web Service -> Environment -> Add `AI_SERVICE_TOKEN = <GENERATED_TOKEN>`.
4. **Provisioning to FastAPI (AWS EC2):** Supply via an environment file (`/etc/civicsense/ai.env`) with permissions `0600` owned by `root`:
   ```bash
   sudo mkdir -p /etc/civicsense
   sudo bash -c 'cat <<EOF > /etc/civicsense/ai.env
   AI_SERVICE_TOKEN=<GENERATED_TOKEN>
   ENV=production
   OLLAMA_BASE_URL=http://127.0.0.1:11434
   EOF'
   sudo chmod 600 /etc/civicsense/ai.env
   ```

---

## 9. Private Networking Architecture and Options

### 9.1 Architecture Constraint Analysis
Render is a multi-tenant managed PaaS platform. Render web services have dynamic outbound IP addresses that can change over time. Crucially:
- **Render Outbound IPs are Dynamic and Shared:** Render publishes regional egress IP CIDR blocks (e.g., Oregon, Ohio, Frankfurt), but these addresses are shared across all Render tenants in that region and are subject to additions or rotations by Render operations without prior notice.
- **IP Filtering Alone is Not a Complete Isolation Boundary:** Permitting traffic from Render's regional egress IP block in an AWS Security Group allows ingress from other Render customers in the same region if they attempt connections to the public IP.
- **Direct VPC Peering Unavailable:** Render does not support native AWS VPC peering or AWS PrivateLink into standard web service tiers.

```
Render Express Backend (Multi-tenant shared egress pool)
                     |
                     | Authenticated HTTPS Request (TLS 1.3 + Bearer AI_SERVICE_TOKEN)
                     v
AWS GPU Host (Port 443 NGINX Reverse Proxy terminating TLS -> 127.0.0.1:8000 FastAPI)
                     |
                     | Loopback HTTP (127.0.0.1:11434 ONLY)
                     v
Ollama Inference Daemon (Never exposed externally)
```

### 9.2 Evaluated Networking Options:

| Option | Architecture | Feasibility / Evaluation | Recommendation |
| :--- | :--- | :--- | :--- |
| **Option A: AWS VPC Peering / Direct Connect** | Direct L3 VPC connection | **Infeasible:** Render does not support AWS VPC peering directly into shared web service tiers. | Rejected |
| **Option B: Tailscale / WireGuard Overlay VPN** | Mesh VPN daemon inside Render container & EC2 | **Complex Dependency:** Requires running WireGuard user-space client inside standard Node.js buildpack on Render. Viable if strict L3 network isolation is required by compliance. | Secondary option |
| **Option C: Restricted HTTPS Endpoint with Reverse Proxy & Cryptographic Service Authentication** | NGINX TLS reverse proxy on EC2 port 443 with Let's Encrypt TLS + Mandatory Bearer Token (`AI_SERVICE_TOKEN`) + Defense-in-depth Rate Limiting | **Viable & Standard:** Industry standard for PaaS-to-IaaS connectivity. Protects transport via TLS 1.3, authenticates requests via `AI_SERVICE_TOKEN`, and restricts network exposure. | **RECOMMENDED BASELINE** |
| **Option D: Render Static Outbound Proxy (Egress NAT Add-on)** | Render -> Static Proxy (Fixie/QuotaGuard) -> AWS Security Group with strictly dedicated IP filter | **High Isolation:** Provides a dedicated, invariant static IP for Render egress, enabling strict single-IP AWS Security Group whitelisting. | Recommended for Enterprise Compliance |

### 9.3 Recommended Approach & Deployment Dependencies
For the baseline production architecture (Option C with Option D enhancement):
1. **Primary Security Perimeter:** Rely on the application-level cryptographic Bearer token (`AI_SERVICE_TOKEN`) transmitted exclusively over TLS 1.3. The token must be 256-bit cryptographically random.
2. **Reverse Proxy Hardening:** NGINX or Caddy on the EC2 host terminates TLS on port 443, enforces TLS 1.3 / strong ciphers, proxies requests to `127.0.0.1:8000`, and implements rate limiting (`limit_req_zone`).
3. **Ollama Strict Loopback:** Ollama MUST bind strictly to `127.0.0.1:11434` and must NEVER bind to `0.0.0.0` or be reachable on any external interface.
4. **FastAPI Port Isolation:** FastAPI port 8000 must NOT be exposed in AWS Security Groups. It must only listen on `127.0.0.1:8000` behind the reverse proxy.
5. **Formal Deployment Dependency:** Establishing the public DNS record (e.g., `ai.civicsense.org`), issuing the TLS certificate, and configuring either the static egress proxy or regional CIDR filtering is a **mandatory prerequisite dependency for Phase 5.4D**.

> [!WARNING]
> Live network connectivity between Render and AWS remains an **UNRESOLVED DEPLOYMENT BLOCKER** until live AWS infrastructure is provisioned, DNS is configured, and TLS certificates are provisioned in an approved deployment phase.

---

## 10. FastAPI Service-Token Verification

Authentication between the Express gateway and FastAPI is strictly enforced:

1. **Header Requirement:** Protected endpoints (`/api/v1/classify`, `/api/v1/civicfix/*`, `/api/v1/vision/*`, `/api/v1/similarity/*`) require:
   ```
   Authorization: Bearer <AI_SERVICE_TOKEN>
   ```
2. **Rejection Semantics:**
   - **Missing Header:** HTTP 401 Unauthorized (`{"detail": "Authorization header is required"}`).
   - **Invalid Token:** HTTP 403 Forbidden (`{"detail": "Invalid service authorization token"}`).
   - **Production Unset Token:** HTTP 500 Internal Server Error (`{"detail": "AI_SERVICE_TOKEN is not configured in production mode"}`).
3. **Public Probes:**
   - `/health` (Liveness) remains public.
   - `/health/ready` (Readiness) remains public to allow network load balancers to assess host health without holding secrets.

---

## 11. Health and Smoke Tests

### 11.1 Built-in Endpoints
- **Liveness:** `GET /health`
  - Returns: HTTP 200 with `{"success": true, "status": "operational", "configuredModel": "llama3.2:3b", "configuredVisionModel": "llava:7b"}`
  - Leak prevention: Does not expose internal IP addresses, Ollama URLs, or file paths.
- **Readiness:** `GET /health/ready` or `GET /ready`
  - Verifies Ollama connectivity via `check_health()` without initiating inference.
  - Returns: HTTP 200 when Ollama is online; HTTP 503 when Ollama is unreachable.

### 11.2 Automated Preflight Script (`ai-services/scripts/smoke_test.py`)
An automated smoke-test script is provided in the repository to validate host readiness before directing production traffic:

```bash
# Run preflight smoke test on the host
python ai-services/scripts/smoke_test.py \
  --url http://localhost:8000 \
  --ollama-url http://localhost:11434 \
  --token "<AI_SERVICE_TOKEN>"
```

The script systematically tests:
1. FastAPI Liveness (`/health`)
2. FastAPI Readiness (`/health/ready`)
3. Ollama Loopback Connectivity (`/api/version`)
4. Model Presence in Local Catalog (`llava:7b`, `llama3.2:3b`)
5. Missing Token Rejection (HTTP 401)
6. Invalid Token Rejection (HTTP 403)
7. Valid Token Authentication (HTTP 200)

---

## 12. Timeout Hierarchy

To prevent runaway requests, deadlocks, and connection exhaustion across the distributed stack, the following strict timeout hierarchy is maintained:

```
[ Express Backend Client Timeout ] (Upper ceiling)
  |-- Express /classify: 15s
  |-- Express /vision/analyze: 32s
  |-- Express /vision/compare-resolution: 32s
  |-- Express /civicfix/analyze: 60s
  |
  +--> [ FastAPI Endpoint Internal Timeouts ]
         |-- VISION_TIMEOUT_SECONDS: 28s (< Express 32s)
         |-- CIVICFIX_PIPELINE_TIMEOUT_SECONDS: 52s (< Express 60s)
         |-- CIVICFIX_TIMEOUT_SECONDS: 55s (< Express 60s)
         |-- SIMILARITY_TIMEOUT_SECONDS: 15s
         |
         +--> [ Ollama Raw HTTP Request Timeouts ]
                |-- Text generation timeout: 16s
                |-- Vision inference timeout: 25s
```

### Invariant:
FastAPI timeouts are strictly shorter than upstream Express timeouts. This guarantees that FastAPI returns a structured JSON error (`{"detail": "..."}`) to Express before Express aborts with a network drop.

---

## 13. Startup and Recovery Sequence

### 13.1 Host Boot / Reboot Sequence
When the AWS EC2 GPU instance starts or reboots:

```mermaid
sequenceDiagram
    autonumber
    participant Host as EC2 Host OS
    participant NV as NVIDIA Driver
    participant Ollama as Ollama Service
    participant Disk as EBS Model Storage
    participant Docker as Docker Daemon
    participant API as FastAPI Container

    Host->>NV: Initialize Kernel Modules (nvidia, nvidia_uvm)
    Host->>Disk: Mount /opt/ollama (EBS volume)
    Host->>Ollama: Start systemd ollama.service
    Ollama->>Disk: Detect persistent models (llava:7b, llama3.2:3b)
    Host->>Docker: Start dockerd
    Docker->>API: Start container civicsense-ai (restart: unless-stopped)
    API->>API: Bind port 8000
    Note over API: /health is now 200 OK (Live)
    API->>Ollama: Poll 127.0.0.1:11434 (/health/ready)
    Note over API: /health/ready is now 200 OK (Ready)
```

### 13.2 Failure Recovery Scenarios

| Failure Event | Automatic Behavior | Operator Recovery Action |
| :--- | :--- | :--- |
| **Ollama Daemon Crash** | Systemd automatically restarts Ollama (`Restart=always`). | If crash loops, inspect `journalctl -u ollama -n 50`. Check `dmesg \| grep -i nvidia` for GPU reset events. |
| **FastAPI Container Crash** | Docker daemon restarts container (`--restart unless-stopped`). | Check container logs: `docker logs civicsense-ai --tail 100`. |
| **Model Weights Missing on Startup** | `/health/ready` returns 503; smoke test fails step 4. | Run `ollama pull llava:7b && ollama pull llama3.2:3b`. |
| **GPU Out of Memory (OOM)** | Ollama evicts idle model or returns 500 error; FastAPI returns 503. Express degrades gracefully. | Restart Ollama daemon (`sudo systemctl restart ollama`) to clear VRAM. |
| **Complete AI Host Offline** | Express backend catches `ECONNREFUSED` or timeout, logs warning, and degrades to rule-based fallback without blocking citizen workflows. | Troubleshoot EC2 instance status checks in AWS Console. |

---

## 14. Deployment Procedure (For Later Approved Stage)

> [!CAUTION]
> This procedure is prepared for execution during a separate, explicitly approved cloud deployment milestone. Do NOT execute these steps during Phase 5.4C.

1. **Launch EC2 Instance:** Launch `g4dn.xlarge` in target AWS region and VPC. Attach 100 GB gp3 EBS root volume.
2. **Configure Security Group:** Permit inbound port 22 from bastion, port 443 from Render outbound IPs. Deny all else.
3. **Install Drivers & Ollama:** Execute Section 4 and Section 6 commands.
4. **Pull Models:** Execute `ollama pull llava:7b` and `ollama pull llama3.2:3b`.
5. **Provision Secrets:** Write `/etc/civicsense/ai.env` with `AI_SERVICE_TOKEN`.
6. **Launch Docker Container:** Execute Section 5.4 command.
7. **Configure TLS Reverse Proxy:** Setup NGINX with TLS certificate for public domain (e.g., `ai.civicsense.org`).
8. **Run Smoke Test:** Execute `python scripts/smoke_test.py`.
9. **Update Express Configuration:** In Render Dashboard, set `AI_SERVICE_URL="https://ai.civicsense.org/api/v1"` and matching `AI_SERVICE_TOKEN`.

---

## 15. Rollback Procedure

If the AI service experiences degradation or failure after deployment:

### 15.1 Immediate Express AI Degraded Mode (Zero Downtime)
In Render Dashboard:
1. Clear or delete the `AI_SERVICE_URL` environment variable.
2. Trigger a deploy / restart of the Express backend.
3. **Result:** Express enters verified degraded AI mode. Reports are submitted without blocking; fallback spatial similarity is used; vision analysis is bypassed safely.

### 15.2 Container Rollback on EC2
```bash
# Roll back to previous image tag
docker stop civicsense-ai
docker rm civicsense-ai
docker run -d --name civicsense-ai --restart unless-stopped --network host \
  --env-file /etc/civicsense/ai.env civicsense-ai:PREVIOUS_STABLE_TAG
```

### 15.3 Full Host Deprovisioning / Suspension
Stop the EC2 instance via AWS Management Console or CLI. Express automatically falls back to degraded mode within 15 seconds without user-facing 500 errors.

---

## 16. Log and Diagnostic Guidance

### Useful Diagnostic Commands on Host:
```bash
# Check GPU memory allocation and active processes
nvidia-smi

# Check Ollama daemon systemd logs
sudo journalctl -u ollama -f -n 100

# Check FastAPI container logs
docker logs civicsense-ai -f --tail 100

# Inspect open network ports on host (confirm Ollama NOT on 0.0.0.0)
sudo ss -tulpn | grep 11434
# Expected output: 127.0.0.1:11434 (LISTEN)

# Verify local Ollama response
curl -s http://127.0.0.1:11434/api/tags | jq .
```

---

## 17. Security Checklist

- [x] Zero hard-coded credentials or secret values in repository.
- [x] `.dockerignore` excludes `.git`, `.env*`, and `tests/`.
- [x] Dockerfile specifies non-root user (`appuser`, uid 10001).
- [x] Production mode (`ENV=production`) strictly enforces Bearer token authentication.
- [x] Health checks (`/health`, `/health/ready`) reveal no secrets, internal IPs, or model paths.
- [x] Ollama daemon strictly constrained to loopback `127.0.0.1:11434`.
- [x] Advisory-only Vision AI semantics preserved (no automated binding decisions).
- [x] `llava:7b` preserved as primary Vision model.
- [x] No cloud resources provisioned during this milestone.

---

## 18. Validation Performed

| Validation Suite | Test Count | Result | Execution Environment |
| :--- | :--- | :--- | :--- |
| **AI Microservice Pytest Suite** (`ai-services`) | 107 tests | **107 PASSED** (57.23s) | Python 3.11 / Pytest / FastAPI TestClient |
| **Backend Regression Suite** (`server`) | 18 suites / 264 tests | **264 PASSED** (236.55s) | Node.js v24 / Jest / MongoMemoryServer |
| **Frontend Lint** (`frontend`) | 72 files | **0 ERRORS**, 31 warnings | Node.js / ESLint / Oxlint |
| **Frontend Production Build** (`frontend`) | 1944 modules | **PASSED** (1.27s) | Vite 8.3.0 |
| **Git Diff Whitespace / Format Check** | All commits | **PASSED** (Exit 0) | `git diff --check` |

---

## 19. Tests Not Possible in the Current Environment

The following items could NOT be executed in the local preparation environment and remain explicitly unverified:

1. **Live AWS GPU Execution:** Local Docker Desktop Linux engine was inactive, and local execution occurred on a Windows host. Real NVIDIA T4 CUDA kernel inference on AWS EC2 remains unverified.
2. **Live Cloud Network Connectivity:** No live AWS EC2 host or Render-to-AWS network bridge exists. Private HTTPS / IP-restricted egress between Render and AWS remains unverified.
3. **Live Model Download on Cloud Host:** Actual multi-gigabyte weight pull from Ollama model registry onto an AWS EBS volume has not occurred.
4. **TLS Termination on Cloud Domain:** NGINX / Let's Encrypt automated certificate provisioning has not been executed.

---

## 20. Remaining Blockers and Next Milestone

### Remaining Blockers for Production Deployment:
1. **Cloud Provisioning Approval:** AWS EC2 instance (`g4dn.xlarge`), Elastic IP, and Security Group must be formally provisioned in a dedicated deployment milestone.
2. **Network Egress Verification:** Render outbound IP range must be identified and whitelisted in the AWS Security Group, or an overlay VPN must be configured.
3. **Domain & TLS Setup:** An authorized DNS record (e.g., `ai.civicsense.org`) must be pointed to the EC2 host with TLS 1.3 certificates.

### Next Milestone:
**Phase 5.4D: End-to-End Cloud Deployment & Live Infrastructure Integration** (pending stakeholder review and approval).
