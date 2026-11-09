# CivicSense — Comprehensive Reproducibility & Replication Guide

**Document Status:** Complete & Verified  
**Date:** November 9, 2026  
**Repository Working Directory:** `CivicSense/`  
**Purpose:** Step-by-step instructions for independent researchers and auditors to reproduce all reported empirical evaluations, execute test suites, build the frontend, and run the operational annotation interface.

---

## 1. System Requirements & Environment Setup

### 1.1 Prerequisites
- **Operating System:** Windows 10/11, macOS (Apple Silicon or Intel), or Linux (Ubuntu 22.04+ LTS).
- **Python:** Version `3.10` through `3.13` (Tested on Python `3.13.7`).
- **Node.js:** Version `18.x` or `20.x+` (Tested on Node `v20+`).
- **Memory:** Minimum 8 GB RAM (16 GB recommended for transformer embeddings).
- **Disk Space:** ~2 GB for node_modules, Python virtualenv, and Hugging Face model weights.

### 1.2 Repository Structure
```
CivicSense/
├── ai-services/              # Python FastAPI AI microservices & evaluation engine
│   ├── app/                  # FastAPI routers, similarity engine, vision service
│   ├── evaluation/           # Benchmarks, evaluation harnesses, and test suites
│   │   ├── dataset/          # CivicEval-600, CivicEval-II, CivicEval-III
│   │   ├── scripts/          # Benchmark evaluation runners
│   │   └── tests/            # Public & restricted pytest suites
│   └── tests/                # AI service unit & integration tests
├── server/                   # Node.js Express backend & MongoDB data services
│   ├── src/                  # Express routes, controllers, auth middleware
│   └── tests/                # Jest security and API test suites
├── frontend/                 # React + Vite web client & annotation interface
│   ├── src/                  # React components, pages, routing, state contexts
│   └── tests/                # Node test runner annotation interface tests
└── docs/                     # Architectural, research, and audit documentation
    └── research/             # Phase 5, Phase 6, Phase 7 reports and paper
```

---

## 2. Dependency Installation

### 2.1 Python Environment (`ai-services`)
From the repository root:
```bash
cd ai-services
python -m venv .venv
# On Windows (PowerShell):
.venv\Scripts\Activate.ps1
# On Linux / macOS:
source .venv/bin/activate

pip install --upgrade pip
pip install -r requirements.txt
cd ..
```

### 2.2 Node.js Backend (`server`)
```bash
cd server
npm install
cd ..
```

### 2.3 Node.js Frontend (`frontend`)
```bash
cd frontend
npm install
cd ..
```

---

## 3. Test Suite Execution & Verification

### 3.1 Public Evaluation Tests (Python)
Executes all 281 public pytest tests, verifying data integrity, Stage A blinding, distance decay invariants, and absence of ground-truth leakage:
```bash
cd ai-services
python -m pytest evaluation/tests/ --ignore=evaluation/tests/restricted
cd ..
```
*Expected Result:* `281 passed in ~15s`.

### 3.2 AI Services Unit & Integration Tests (Python)
Executes 151 tests covering the FastAPI router, similarity engine, vision fusion, provider factory, and service authentication:
```bash
cd ai-services
python -m pytest tests/
cd ..
```
*Expected Result:* `151 passed in ~70s`.

### 3.3 Restricted Ground-Truth Provenance Tests (Authorized Local Environments Only)
Verifies the cryptographic integrity of restricted Milestone 3 source artifacts:
```bash
cd ai-services
python -m pytest evaluation/tests/restricted/
cd ..
```
*Expected Result:* `13 passed in ~1.2s`.

### 3.4 Backend Annotation Security Tests (Jest)
Verifies bcrypt credential authentication, 5-attempt rate-limit lockout, role-based access control, submission immutability, and Stage B hard gating:
```bash
cd server
npx jest tests/annotationApi.test.js
cd ..
```
*Expected Result:* `23 passed in ~7s`.

### 3.5 Frontend Annotation Subsystem Tests (Node Test Runner)
Verifies route isolation, blinded payload contracts, PRNG sequence permutation, and absence of hardcoded frontend credentials:
```bash
cd frontend
node --test tests/annotationInterface.test.js
cd ..
```
*Expected Result:* `12 passed in ~0.12s`.

### 3.6 Frontend Production Build Verification (Vite)
Compiles production client bundle and checks for packaging anomalies:
```bash
cd frontend
npm run build
cd ..
```
*Expected Result:* `built in ~1.0s` with zero errors.

---

## 4. Reproducing Empirical Research Benchmarks

### 4.1 Reproducing CivicEval-600 Single-Pass Held-Out Evaluation
To replicate the locked held-out test evaluation reported in Section 21.1 of the research paper:
```bash
cd ai-services
python evaluation/scripts/evaluate_public_benchmark.py \
    --config evaluation/configs/frozen_stage_3_config.json \
    --calibrator evaluation/configs/frozen_isotonic_calibrator.joblib \
    --split held_out_test \
    --output evaluation/reports/reproduced_held_out_metrics.json
cd ..
```
*Key Invariants to Verify:*
- False Linkage Rate (FLR): **0.00%** (0 / 207)
- Autonomous Decision Precision: **100.00%** (136 / 136)
- Candidate Retrieval Recall@1: **100.00%** (33 / 33)
- Mean Reciprocal Rank (MRR): **1.0000**
- 3-Class Overall Accuracy: **82.50%** (198 / 240)

### 4.2 Reproducing Phase 7 Comparative Baseline Experiments (CivicEval-II)
To replicate the comparative baseline evaluation across all 9 model configurations on CivicEval-II ($N=240$):
```bash
cd ai-services
python evaluation/scripts/run_phase_7_comparative_experiment.py \
    --dataset evaluation/dataset/civic_eval_ii/civic_eval_ii_dataset.json \
    --output evaluation/reports/reproduced_phase_7_comparative_results.json
cd ..
```
*Key Invariants to Verify:*
- Okapi BM25 FLR: **56.0%** (Catastrophic lexical linking)
- Classical TF-IDF FLR: **29.5%**
- ST-DBSCAN FLR: **25.0%** (Spatial corridor chaining)
- CivicSense Complete System FLR: **0.0%** (Strictly bounded; 95% Wilson CI upper bound 1.9%)
- CivicSense Conditional Recall@1: **92.5%** (37 / 40 duplicates placed at Rank 1)
- CivicSense Caseworker Deferral Rate: **97.5%** (234 / 240 routed to manual review)

### 4.3 Verifying Cryptographic Integrity Manifest
To cryptographically verify all 94 sealed files in the CivicEval-III benchmark:
```bash
cd ai-services
python evaluation/scripts/verify_integrity_manifest.py \
    --manifest evaluation/dataset/civic_eval_iii/civic_eval_iii_integrity_manifest.json
cd ..
```
*Expected Result:* `94 / 94 files MATCH verified SHA-256 hashes`.

---

## 5. Running the Operational Annotation Interface Locally

### 5.1 Step 1: Start Backend API Server
```bash
cd server
npm start
# Server listens on http://localhost:5000
```

### 5.2 Step 2: Start Frontend Web Client
```bash
cd frontend
npm run dev
# Vite client listens on http://localhost:5173
```

### 5.3 Step 3: Accessing the Annotation Subsystem
1. Navigate to: `http://localhost:5173/annotation/login`
2. Authenticate using individually provisioned credentials:
   - **Rater 1:** `rater1` (Inspects sequence seeded by PRNG `101`)
   - **Rater 2:** `rater2` (Inspects sequence seeded by PRNG `202`)
   - **Rater 3:** `rater3` (Inspects sequence seeded by PRNG `303`)
   - **Adjudicator:** `adjudicator` (Adjudication panel locked until all 3 raters complete submissions)
3. Review blinded cases in Stage A: observe distance-ordered candidates and zero administrative duplicate clues.
4. Submit locked ratings.

---

## 6. Strict Quarantine Compliance for Independent Auditors
- **Quarantined Files:** Milestone 3 encompasses 90 restricted ground-truth files located in:
  - `ai-services/evaluation/dataset/civic_eval_iii/civic_eval_iii_cases.json`
  - `ai-services/evaluation/dataset/civic_eval_iii/civic_eval_iii_annotation_manifest.json`
  - `ai-services/evaluation/dataset/civic_eval_iii/civic_eval_iii_stage_b_reference_manifest.json`
  - `ai-services/evaluation/dataset/civic_eval_iii/raw_cache/`
  - `ai-services/evaluation/tests/restricted/`
- **Audit Mandate:** These files must remain excluded from any public repository commits until the formal multi-rater empirical study is completed and authorized for public disclosure.
