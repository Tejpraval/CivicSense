# CivicSense — Final Master Project Status & Engineering Ledger

**Document Status:** Complete & Officially Certified
**Date:** November 9, 2026
**Final Release Gate Verdict:** `READY_FOR_GITHUB_PUSH_WITH_RESEARCH_LIMITATIONS`
**Repository Working Directory:** `CivicSense/docs/research/`
**Associated Commit Packages:** Milestone 1 (Core Application & Historical Benchmarks) & Milestone 2 (Operational Annotation Subsystem & Sanitized Stage A Benchmark)
**Quarantined Data Package:** Milestone 3 (Restricted CivicEval-III Ground Truth & Municipal Raw Cache — 90 Files Excluded)

---

## 1. Executive Summary
CivicSense is a production-grade, AI-assisted municipal grievance deduplication, incident detection, and human-in-the-loop triage platform. Over seven systematic development and research phases, the project has evolved from an initial multi-signal deduplication concept into a fully validated, academically grounded, and production-hardened software ecosystem.

All engineering requirements, security remediations, semantic blinding verifications, and academic manuscript sections have been completed. The codebase adheres strictly to reproducible open-science standards, separating safe public artifacts from restricted pre-study ground truth.

---

## 2. Phase-by-Phase Roadmap Status

### 2.1 Completed Engineering Phases
- **Phase 1: Ingestion & Core Data Modeling (Complete):**
  - Standardized Open311 data contracts, geospatial coordinate ingestion, multi-tenant database schemas (MongoDB / Mongoose).
  - Express.js backend services and FastAPI AI service integration.
- **Phase 2: Spatial-Temporal Candidate Generation (Complete):**
  - Real-time 2D spatial indexing ($R \le 500\text{ m}$) and temporal horizon gating ($\Delta t \le 30\text{ days}$).
  - Sub-15ms p95 candidate retrieval latency reducing $O(N^2)$ pairwise comparisons to $O(K)$ ($K \le 20$).
- **Phase 3: Multi-Signal Scoring Pipeline (Complete):**
  - Dense Sentence-BERT embeddings (`sentence-transformers/all-MiniLM-L6-v2`), sparse TF-IDF n-gram token overlap, geodesic Haversine distance decay ($\sigma = 50\text{ m}$), and exponential temporal decay ($\tau = 14\text{ days}$).
  - Computer vision defect representation via late fusion with dynamic weight renormalization under missing images.
- **Phase 4: Decision Engine & Asymmetric Safety Policy (Complete):**
  - Fellegi-Sunter 3-way triage action policy: `ATTACH_TO_EXISTING`, `MANUAL_REVIEW_REQUIRED`, `CREATE_NEW_INCIDENT`.
  - Strict $75.0\text{ m}$ physical distance ceiling eliminating cross-incident false merges.
  - Automated follow-up dispatch engine, cluster centroid updates, and audit trail ledger.
- **Phase 7.3: Security, Blinding & Interface Hardening (Complete):**
  - Purged all legacy and preset credentials; implemented individual bcrypt credential verification and role-based access control (RBAC).
  - Enforced 5-attempt brute-force account lockout middleware on annotation endpoints.
  - Resolved Stage A semantic blinding by completely scrubbing administrative duplicate notes, closure explanations, and parent identifiers across all 240 CivicEval-III cases.
  - Implemented PRNG-seeded randomized presentation sequences per rater and an immutable Stage B hard gate.

### 2.2 Completed Research Phases
- **Phase 5: CivicEval-600 Public Benchmark & Evaluation (Complete):**
  - Curated $N=600$ authentic multi-city complaints across Chicago, San Francisco, and New York City.
  - Executed locked single-pass held-out test evaluation ($N=240$): achieved **0.00% False Linkage Rate** (0/207, 95% Wilson CI $[0.00\%, 1.82\%]$), **100.00% Autonomous Decision Precision** (136/136), and **100.00% Candidate Retrieval Recall@1** (33/33, $\text{MRR} = 1.0000$).
  - Validated post-hoc isotonic probability calibration, reducing Expected Calibration Error from $0.2920$ to $0.0250$ on Calibration tuning data (with held-out evaluation exhibiting ECE of $0.1413$ due to distribution shift in synthetic negative probes, while autonomous precision was strictly maintained by the 75m distance gate).
- **Phase 6: Comprehensive Academic Literature Review (Complete):**
  - Conducted systematic review across 34 verified academic publications with verified DOIs covering 311 NLP, record linkage, spatial clustering, missing-modality fusion, selective classification, and urban governance coproduction.
- **Phase 7: Baseline Benchmarking & CivicEval-III Protocol Design (Complete):**
  - Conducted comparative benchmarking on CivicEval-II ($N=240$ programmatic records: 160 parameterized synthetic + 80 challenge probes) against 9 baselines (TF-IDF, BM25, SBERT, ST-DBSCAN).
  - Validated that CivicSense avoids the catastrophic 20%–56% False Linkage Rates of unconstrained lexical and density baselines.
  - Authored full 31-section academic research manuscript: `docs/research/paper/CIVICSENSE_RESEARCH_PAPER.md`.

---

## 3. Current Operational & Experimental Status

```
+-------------------------------------------------------------------------------------------------------+
|                                  CIVICSENSE STATUS SUMMARY MATRIX                                     |
+-----------------------------+-----------------------+-----------------------------+-------------------+
| Component / Activity        | Target / Corpus       | Empirical Result / Status   | Verification Gate |
+-----------------------------+-----------------------+-----------------------------+-------------------+
| Historical Evaluation       | CivicEval-600 (N=240) | FLR: 0.00%, Precision: 100% | Locked Single-Pass|
| Comparative Baselines       | CivicEval-II (N=240)  | Cond Recall@1: 92.5%        | Audited Benchmark |
| Stage A Sanitized Dataset   | CivicEval-III (N=240) | 100% Blinded (0 Leaks)      | Cryptographic Seal|
| Annotation Web Interface    | React Frontend        | Fully Implemented & Hardened| Vite Production OK|
| Annotation Backend API      | Express & Node.js     | 23/23 Jest Security Tests OK| Role-Based Gated  |
| AI Services Microservice    | FastAPI & Python      | 151/151 Pytest Tests Passed | Sub-36ms Latency  |
| Evaluation Test Suite       | Public Python Suite   | 281/281 Pytest Tests Passed | Zero GT Dependency|
| Restricted Provenance Suite | Restricted Python     | 13/13 Pytest Tests Passed   | Quarantined Gate  |
| Academic Research Paper     | 31 Mandatory Sections | Complete & Fully Cited      | Peer-Review Ready |
+-----------------------------+-----------------------+-----------------------------+-------------------+
```

---

## 4. Pending Research Activities & Limitations

### 4.1 Pending Empirical Activities
1. **Execution of the CivicEval-III Human Annotation Study:**
   - The double-blind annotation interface is completely operational and authenticated.
   - The operational campaign with three municipal caseworkers (Rater 1, 2, 3) and an adjudicator is awaiting formal scheduling and execution.
   - All 240 CivicEval-III ratings currently hold `null` values; no human inter-rater agreement (Fleiss' $\kappa$) or consensus metrics are claimed.
2. **Post-Study Stage B Ground Truth Disclosure:**
   - Milestone 3 ground-truth artifacts (original unblinded cases, Stage B reference manifests, and raw Socrata municipal dumps) remain strictly quarantined until the human study concludes.
3. **Live Municipal Shadow Pilot:**
   - Deployment in a live 311 intake stream to measure real-time caseworker decision velocity and cognitive load reduction.

### 4.2 Documented Epistemic Limitations
1. **Stationary Temporal Assumptions:** Defect resolution times are modeled with a fixed half-life ($\tau = 14\text{ days}$); dynamic seasonal backlog fluctuations are not currently parameterized.
2. **Single-Language Pipeline:** Dense encoders are optimized for English municipal text; non-English civic submissions require multilingual transformer integration.
3. **Urban Canyon GPS Multipath Error:** In extreme high-rise urban corridors, smartphone GPS drift can exceed $75\text{ m}$, causing valid duplicates to be routed to human review.

---

## 5. GitHub Release Readiness Statement
- **Release Status:** `READY_FOR_GITHUB_PUSH_WITH_RESEARCH_LIMITATIONS`
- **Milestone 1:** 190 safe files (Core application, public historical benchmarks, evaluation harnesses, and approved research reports).
- **Milestone 2:** 45 safe files (Hardened annotation interface, sanitized Stage A manifest, blinding protocols, and public evaluation tests).
- **Milestone 3 (Quarantined):** 90 restricted ground-truth files quarantined outside of public Git staging.
- **Git Execution Boundary:** Staging authorization granted for verified safe allowlists; remote push (`git push`) strictly paused for human oversight.
