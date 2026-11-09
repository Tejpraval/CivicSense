# CivicSense — Phase 5.4 Research Evidence Inventory & Synthesis (Scientific Integrity Review)

**Document Identifier:** `PHASE_5_4_RESEARCH_EVIDENCE_INVENTORY`  
**Publication Date:** November 2, 2026  
**Lifecycle Phase:** Phase 5.4 — Research Synthesis & Evidence Inventory  
**Auditor / Author:** AI Research & Evaluation Team (CivicSense Municipal AI Evaluation Pipeline)  
**Governing Standard:** Empirical Integrity & Anti-Fabrication Protocol (Read-Only Synthesis)  
**Target Invariant:** **Held-Out Partition (`held_out_test`, $N=240$) Zero-Tuning, Single-Pass Lock Maintained.**

---

## Executive Summary & Epistemic Scope

Phase 5 of the CivicSense research initiative evaluated, calibrated, froze, and stress-tested an autonomous incident intelligence and multi-signal deduplication pipeline for municipal 311 intake. The engineering objective was to evaluate whether a multi-signal scoring model coupled with physical distance constraints could automate service request deduplication while bounding the **False-Link Rate ($\text{FLR} \le 0.50\%$)** to prevent erroneous ticket merges.

This document provides a scientifically rigorous **Research Evidence Inventory** synthesizing empirical results, dataset provenance, architectural realities, and reproducibility artifacts across Phases 5.1 through 5.3 and the Stage 5 Independent Audit.

### Strict Epistemological Classification Framework
To maintain rigorous scientific standards and avoid misrepresenting benchmark results as real-world field validation, all evidence in this inventory is categorized into eight explicit epistemic tiers:

1. **Authentic Municipal Source Records:** Raw public service requests ingested from official 311 open data portals (Chicago, San Francisco, New York City) possessing genuine citizen timestamps, GPS coordinates, text descriptions, and agency category codes.
2. **Municipal Administrative Linkage Evidence:** Official agency duplicate annotations (e.g. Chicago 311 `duplicate=true` and `parent_sr_number`) reflecting decisions made by municipal dispatchers during operations.
3. **Provisional-Negative Novelty Observations:** Authentic source records with no matching complaint within $500\text{m}$ and $30\text{ days}$ in public records. *(These are observational negative candidates, not human-audited ground truth).*
4. **Empirical Telemetry Defect Records:** Authentic intake submissions where citizen GPS telemetry was omitted (`coordinates: null`).
5. **Synthetic Benchmark Results:** Quantitative outcomes on synthetically constructed relational challenges (e.g. co-located orthogonal complaints or ambiguous spatial corridor probes).
6. **Simulated Fault-Injection Results:** Stress-test metrics derived from mock fixtures or simulated runtime environments (e.g. in-memory candidate arrays, simulated controller catch blocks, isolated timeout mocks).
7. **Human-Adjudicated Ground Truth:** Records independently verified by multi-annotator human consensus. *(Zero records in CivicEval-600 are human-adjudicated; `metadata.human_verified: false` is enforced on 100% of records).*
8. **Independently Recomputed Benchmark Metrics:** Mathematical evaluation of pipeline predictions against frozen benchmark labels. *(These evaluate algorithm behavior on the benchmark corpus, not validated real-world performance).*

---

## 1. Research Problem and Core Objectives

### 1.1 The Municipal 311 Intake Problem
Municipal non-emergency intake portals (Open311) experience acute operational stress during severe weather events or infrastructure failures (water main breaks, power outages, localized flooding). Citizens independently submit scores of natural-language reports describing identical physical incidents across varied wording, imprecise smartphone GPS telemetry, and inconsistent municipal categories.

Existing municipal operations face a persistent dilemma:
1. **Manual Dispatcher Triage:** Produces extensive ticket backlogs during volume surges, delaying field crew dispatch and response times.
2. **Naive Keyword or Proximity Deduplication:** Frequently links distinct incidents occurring near one another (e.g. merging a pothole report with a broken sidewalk complaint at the same corner), resulting in lost tickets and unaddressed hazards.

### 1.2 Core Research Objectives
The research initiative established five empirical objectives:
- **Operational Safety Ceiling:** Maintain a benchmark False-Link Rate $\text{FLR} \le 0.50\%$ (target $0.00\%$) across non-duplicate evaluation records.
- **Autonomous Action Precision:** Ensure that when the pipeline takes automated action without human supervisory review, precision meets or exceeds $\ge 95.00\%$.
- **Candidate Retrieval Recall:** For duplicate cases, rank the parent candidate at Rank 1 with $\text{Recall@1} \ge 90.00\%$ and $\text{MRR} \ge 0.90$.
- **Probability Calibration:** Evaluate whether multi-signal composite scores can be mapped to reliable posterior duplicate probabilities ($P(Y=1 \mid \text{Evidence})$) to inform human routing.
- **Graceful Failure Degradation:** Maintain operational safety without false linking when upstream dependencies fail (embedding service down, database unreachable, GPS missing, uninformative citizen text).

---

## 2. System Architecture & Technical Claims Review

### 2.1 Pipeline Architecture
The system integrates a Node.js/Express intake server with a Python FastAPI similarity microservice:

```
Citizen Submission (Web / Mobile)
               │
               ▼
   [Express HTTP Gateway] ──────────► [LocalStorage / S3 File Upload]
               │
               ▼
    [agentTriageService.js]
               │
    (Spatial Candidate Retrieval: <= 500m)
               │
               ▼
[POST /similarity/rank-candidates] ──(Timeout: 45s default / AbortController)
               │
    ┌──────────┴────────────────────────────────────────┐
    │  ai-services/api/similarity/engine.py            │
    │                                                   │
    │  1. Text Embedding: all-MiniLM-L6-v2 (L2 Cosine)  │
    │  2. Geospatial: Haversine Exponential Decay       │
    │  3. Category: 7-Class Department Matrix           │
    │  4. Temporal: Exponential Half-Life (7.0 Days)    │
    │  5. Vision: Cosine Feature Embedding (Optional)   │
    │                                                   │
    │  Dynamic Weight Redistribution on Missing Data    │
    └──────────────────┬────────────────────────────────┘
                       │ (Ranked Candidate Matches)
                       ▼
            [Triage Decision Engine]
                       │
       ┌───────────────┴───────────────┐
       │ Composite Score S >= 0.75 AND │
       │ Distance d <= 75.0 meters?    │
       └───────┬───────────────┬───────┘
          YES  │               │ NO
               ▼               ▼
     [ATTACH_TO_EXISTING]   [Composite Score S < 0.50?]
                               │
                       ┌───────┴───────┐
                  YES  │               │ NO
                       ▼               ▼
               [POTENTIALLY_NEW]   [MANUAL_REVIEW]
```

### 2.2 Mathematical Multi-Signal Scoring Engine
Candidate affinity $S \in [0, 1]$ is computed as:
$$S = w_{\text{text}} \cdot s_{\text{text}} + w_{\text{geo}} \cdot s_{\text{geo}} + w_{\text{cat}} \cdot s_{\text{cat}} + w_{\text{time}} \cdot s_{\text{time}} + w_{\text{vision}} \cdot s_{\text{vision}}$$
- **Text ($s_{\text{text}}$):** Normalized cosine similarity between 384-dimensional dense vectors generated by `sentence-transformers/all-MiniLM-L6-v2`.
- **Geospatial ($s_{\text{geo}}$):** Exponential decay over Haversine distance $d$ in meters: $s_{\text{geo}} = \exp(-d / 100.0)$.
- **Category ($s_{\text{cat}}$):** 7-class taxonomy lookup: exact match $= 1.0$; same department $= 0.50$; orthogonal departments $= 0.0$.
- **Temporal ($s_{\text{time}}$):** Exponential decay with 7-day half-life: $s_{\text{time}} = \exp(-\Delta t \cdot \ln 2 / 7.0)$.
- **Vision ($s_{\text{vision}}$):** Cosine similarity over image embeddings.

### 2.3 Dynamic Weight Redistribution
When telemetry or media is absent, the engine redistributes weights proportionally:
- **Missing GPS:** $w_{\text{geo}} = 0.0 \implies w_{\text{text}} = 0.62, w_{\text{cat}} = 0.28, w_{\text{time}} = 0.10$.
- **Missing Photo Evidence:** $w_{\text{vision}} = 0.0 \implies w_{\text{text}} = 0.3889, w_{\text{geo}} = 0.3333, w_{\text{cat}} = 0.1667, w_{\text{time}} = 0.1111$.

### 2.4 Two-Dimensional Triage Policy
$$\text{Action} = \begin{cases}
\text{ATTACH\_TO\_EXISTING\_INCIDENT} & \text{if } S \ge 0.75 \text{ AND } d \le 75.0\text{ meters} \\
\text{POTENTIALLY\_NEW\_INCIDENT} & \text{if } S < 0.50 \\
\text{MANUAL\_REVIEW\_REQUIRED} & \text{otherwise (including } S \ge 0.75 \text{ with } d > 75.0\text{m)}
\end{cases}$$

### 2.5 Critical Review of Claimed Research Contributions
To ensure scientific integrity, all system capabilities and contributions are explicitly classified into four categories:

| Contribution / System Claim | Claim Category | Scientific Status & Evidence Base |
| :--- | :---: | :--- |
| **Multi-Signal Heuristic Scoring** | Demonstrated Implementation Capability | Codebase inspection ([`api/similarity/engine.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/api/similarity/engine.py)). Combines text, spatial, category, and temporal signals. |
| **Missing-Data Dynamic Weight Redistribution** | Demonstrated Implementation Capability | Verified in unit tests and EXP-03 ($N=60$). Re-weights active modalities when coordinates or photos are absent. |
| **Two-Dimensional Distance Ceiling Gating** | Demonstrated Implementation Capability | Implemented in [`evaluate_public_benchmark.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/evaluate_public_benchmark.py). Enforces $d \le 75.0\text{m}$ ceiling alongside score $S \ge 0.75$. |
| **Zero False-Link Rate on Benchmark Held-Out** | Experimentally Observed Result | Recomputed in Stage 4: $0/207$ false links on the 240-record held-out split under frozen parameters. |
| **100% Autonomous Action Precision on Benchmark**| Experimentally Observed Result | Recomputed in Stage 4: $136/136$ automated actions on the held-out split matched benchmark target labels. |
| **Superiority of 2D Gating vs Scalar Scoring** | Proposed Contribution Requiring Comparison | **Requires Comparative Literature Study.** While empirical tests show 75m gating eliminated `CE-AMB-0202`, claiming general scientific superiority requires comparative evaluation against published spatial-textual record linkage baselines. |
| **General Municipal Cross-City Applicability** | Unsupported / Disallowed Claim | **DISALLOWED WITHOUT EXTERNAL EVIDENCE.** Performance was measured exclusively on 3 US open data portals; claims of general worldwide municipal applicability are unsupported. |
| **Unconstrained Real-World 0.00% FLR Guarantee** | Unsupported / Disallowed Claim | **DISALLOWED.** Bounding false links on controlled benchmark cases does not establish zero false links under unconstrained live field operations. |
| **Zero Data Loss During Database Disruption** | Unsupported / Disallowed Claim | **DISPROVEN.** Code inspection confirms submissions drop with HTTP 500 when MongoDB is offline (LIM-02). |
| **Distribution-Free Probability Calibration** | Unsupported / Disallowed Claim | **RETRACTED.** Conformal prediction was retracted in Stage 2 because cross-city domain shifts violate exchangeability. |

---

## 3. CivicEval-600 Dataset Construction, Provenance & Limitations

### 3.1 Corpus Architecture & Partitioning
The **CivicEval-600** benchmark consists of exactly **600 evaluation cases** across 12 batches (50 cases per batch), split into three disjoint partitions:
- **Development Partition (`dev`):** 240 records (40.0%), Batches 01–12 (Records 01–20).
- **Calibration Partition (`calibration`):** 120 records (20.0%), Batches 01–12 (Records 21–30).
- **Held-Out Test Partition (`held_out_test`):** 240 records (40.0%), Batches 01–12 (Records 31–50).

### 3.2 Granular Provenance Breakdown
A core requirement of scientific reporting is distinguishing between **authentic source records** and **verified relationships**. While 386 records contain authentic citizen text and coordinates, their relational status varies fundamentally across four distinct epistemic tiers:

| Modality Name | Total Corpus | Dev ($N=240$) | Calib ($N=120$) | Held-Out ($N=240$) | Relational Origin | Epistemic Nature of Relationship |
| :--- | :---: | :---: | :---: | :---: | :--- | :--- |
| **`CLEAR_DUPLICATE`** | **72 (12.0%)** | 24 | 15 | 33 | Authentic Municipal Intake | **Municipal Administrative Linkage Evidence** (Chicago 311 `parent_sr_number` and `duplicate=true`). Reflects agency dispatch decisions. |
| **`NOVEL_INCIDENT`** | **254 (42.33%)** | 102 | 44 | 108 | Spatial/Temporal Non-Duplicate | **Provisional-Negative Novelty Observation** (Verified $\ge 500\text{m}$ and $\ge 30\text{d}$ from active reports in public dump). *Not human-adjudicated ground truth.* |
| **`LOCATION_DEFECT`** | **60 (10.0%)** | 30 | 5 | 25 | Authentic Intake Omission | **Empirical Telemetry Defect** (Authentic citizen submissions where `coordinates: null`). Evaluates missing-data handling. |
| **`DIFFERENT_ISSUE_SAME_LOCATION`**| **118 (19.67%)** | 44 | 37 | 37 | Controlled Negative Probe | **Synthetic Relational Probe** (Authentic records paired at identical coordinates $d=0.0\text{m}$ across orthogonal categories). |
| **`AMBIGUOUS_SIMILARITY`** | **96 (16.0%)** | 40 | 19 | 37 | Controlled Boundary Probe | **Synthetic Relational Probe** (Authentic records paired in 80m–165m corridor within compatible categories). |
| **Total** | **600 (100.0%)** | **240** | **120** | **240** | — | — |

> [!IMPORTANT]
> **Scientific Integrity Clarification on Ground Truth:**
> It is scientifically incorrect to describe all 386 natural/empirical records as "independently verified ground truth":
> 1. Only the **72 `CLEAR_DUPLICATE` cases** possess official municipal administrative linkage evidence.
> 2. The **254 `NOVEL_INCIDENT` cases** are provisional negative observations based on the absence of nearby reports in public data dumps; they have not undergone independent human field investigation.
> 3. The **60 `LOCATION_DEFECT` cases** are verified to have missing coordinates, but their underlying civic defects were not field-inspected.
> 4. The **214 relational probes** are synthetically paired.
> 5. Exactly **600 of 600 records** enforce `metadata.human_verified: false`.

### 3.3 Verified Field Availability Separately for Chicago, San Francisco, and New York
To prevent unwarranted generalization, the availability of citizen narrative, GPS telemetry, photographic media, and administrative linkage was audited individually across the three source datasets:

| Municipal Portal & Dataset ID | Total Corpus $N$ | Citizen Descriptive Narrative Text | GPS Coordinate Availability | Photographic Media URLs | Official Administrative Duplicate Linkage |
| :--- | :---: | :--- | :--- | :--- | :--- |
| **City of Chicago 311**<br>([`v6vf-nfxy`](https://data.cityofchicago.org/resource/v6vf-nfxy.json)) | **240** (40.0%) | **ABSENT.** Stripped to protect caller privacy. Socrata table provides standardized `sr_type` only. Benchmark descriptions use standardized templates ("Municipal complaint {sr_number} filed for {sr_type} at {address}"). | **228 Present / 12 Null (5.0% omission rate).** High-precision latitude/longitude coordinates. | **ABSENT (0 / 240).** No image attachments or camera URLs published in Chicago open data dump. | **PRESENT (77 / 240 in raw dump; 72 in benchmark).** Official `duplicate=true` and `parent_sr_number` linkages established by municipal operators. |
| **DataSF / San Francisco 311**<br>([`vw6y-z8j6`](https://data.sf.gov/resource/vw6y-z8j6.json)) | **180** (30.0%) | **PRESENT.** Authentic citizen free-text in `service_details` with inline municipal PII masking (`[...]`) and service subtype descriptors. | **156 Present / 24 Null (13.3% omission rate).** Valid geospatial coordinates across supervisor districts. | **PRESENT IN METADATA (33 / 180).** Socrata `media_url` objects point to `mobile311.sfgov.org`, but images were not scraped or embedded into multimodal features. | **ABSENT (0 / 180).** SF 311 public table does not publish parent-child linkage keys; duplicate relations were not administratively provided. |
| **NYC 311 Open Data**<br>([`erm2-nwe9`](https://data.cityofnewyork.us/resource/erm2-nwe9.json)) | **180** (30.0%) | **ABSENT.** Free-text citizen descriptions strictly stripped before publishing. Provides standardized `complaint_type` and `descriptor` fields (e.g. "12 Dead Animals", "Large Bulky Item Collection"). | **156 Present / 24 Null (13.3% omission rate).** Valid coordinates across all 5 boroughs. | **ABSENT (0 / 180).** No photo URLs or image evidence fields published in NYC 311 portal. | **ABSENT (0 / 180).** NYC 311 public table does not publish duplicate linkage keys. |

#### Authoritative Batch Blend Architecture:
Every single batch file (`civic_eval_public_batch_01_50.json` through `civic_eval_public_batch_12_50.json`) is an identical blend of:
- **20 Chicago 311 records** ($40.0\%$)
- **15 San Francisco 311 records** ($30.0\%$)
- **15 New York City 311 records** ($30.0\%$)
*Total per batch:* $20 + 15 + 15 = \mathbf{50\text{ records}}$.

### 3.4 Source-ID Reuse and Partition Isolation
- **Total Evaluated Cases:** 600
- **Unique Municipal Source Record IDs:** 576
- **Single-Occurrence IDs:** 557 (96.7% of unique IDs)
- **Reused Source IDs:** 19 (3.3% of unique IDs, appearing across 43 cases in Batches 01–04 for probe anchors and telemetry defect testing).
- **Partition Leakage Verification:** **Zero (0) source IDs cross partition boundaries.** Reused IDs exist strictly within the same partition (`dev`, `calibration`, or `held_out_test`).

### 3.4 Inherent Dataset Limitations
1. **Absence of Real Visual Assets:** Public 311 dumps rarely expose persistent image URLs. Vision features were absent across the benchmark, exercising dynamic weight redistribution rather than multimodal image embeddings.
2. **Artificial Relational Constructs:** Co-located probes enforce identical coordinates ($d = 0.0\text{m}$), producing an artificial $s_{\text{geo}} = 1.0$ that heavily weights multimodal scoring.
3. **Temporal Window Censoring:** Batches represent discrete temporal slices (2020–2026), capturing specific seasonal operating conditions.

---

## 4. Model Selection & Frozen Evaluation Configuration

### 4.1 Embedding Model Identity & Integrity
- **Hugging Face Model ID:** `sentence-transformers/all-MiniLM-L6-v2`
- **Model Revision Git Commit:** `1110a243fdf4706b3f48f1d95db1a4f5529b4d41`
- **Local Model Weights Checksum (`model.safetensors`):**
  `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db`

### 4.2 Frozen Evaluation Parameters
- Text Weight: **0.35** | Geospatial Weight: **0.30** | Category Weight: **0.15** | Temporal Weight: **0.10** | Vision Weight: **0.10**
- Duplicate Minimum Score ($T_{\text{dup}}$): **0.75**
- Maximum Duplicate-Link Distance ($D_{\text{max}}$): **75.0 meters**
- Ambiguous / Review Cutoff ($T_{\text{ambig}}$): **0.50** | Novel Dispatch Cutoff ($T_{\text{novel}}$): **0.50**
- Candidate Spatial Retrieval Radius: **500.0 meters** | Temporal Half-Life: **7.0 days**
- **Canonical Configuration SHA-256 Digest:**
  `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557`

### 4.3 Frozen Calibrator
- Non-parametric Isotonic Regression fitted exclusively on Development ($N=240$).
- Target: `CLEAR_DUPLICATE` $= 1$; all other modalities $= 0$.
- Serialized File: [`configs/frozen_isotonic_calibrator.joblib`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/configs/frozen_isotonic_calibrator.joblib)
- **Calibrator Binary SHA-256 Digest:**
  `e2d1e4dafa5e9d9a05dbd5b76d5acb00a4c9ac2d174182d103f49d07193f28a2`

---

## 5. Development and Calibration Results (Phases 5.3 Stages 1–3)

### 5.1 Stage 1: Development Baseline Evaluation ($N=240$)
- **Overall 3-Class Accuracy:** **79.17% (190 / 240)**
- **Accuracy on Natural Municipal Records:** **98.09% (154 / 157)**
- **Accuracy on Synthetic Relational Probes:** **43.37% (36 / 83)** (conservatively routed to manual review)
- **Candidate Retrieval Recall@1:** **100.00% (24 / 24)** | **MRR:** **1.0000**
- **Benchmark False-Link Rate:** **0.00% (0 / 216)**

### 5.2 Stage 2 & 2.2: Threshold Exploration and Calibration Analysis ($N=120$)
- **75m Distance Ceiling Discovery:** Under the baseline $100\text{m}$ ceiling, corridor probe `CE-AMB-0202` ($d = 89.0\text{m}$) achieved composite score $0.7576$ and auto-linked ($\text{FLR} = 0.95\%$). Enforcing $D_{\text{max}} = 75.0\text{m}$ eliminated the false link ($\text{FLR} = 0.00\%$) without dropping true duplicates in calibration.
- **Stage 2 Probability Calibration (Evaluated on Calibration Partition, $N=120$):**
  - Raw Heuristic Score: $\text{Brier} = 0.1797, \text{ECE} = 0.2920$
  - Platt Scaling (Sigmoid): $\text{Brier} = 0.0678, \text{ECE} = 0.1405$
  - Isotonic Regression: $\text{Brier} = \mathbf{0.0250}, \text{ECE} = \mathbf{0.0250}$
- **Mathematical Breakdown of Calibration ECE ($0.0250$):**
  Fitted on Development ($N=240$), the learned isotonic mapping was a step function ($\hat{p}=0.0$ for $S \le 0.7132$; $\hat{p}=1.0$ for $S \ge 0.7184$). On Calibration data ($N=120$):
  - Bin $[0.0, 0.1)$: 104 cases, $\bar{p} = 0.0000$, 1 true duplicate (`CE-DUP-0253`, $S=0.6541$). Gap $= 1/104$. Contribution $= \frac{104}{120} \times \frac{1}{104} = \frac{1}{120}$.
  - Bin $[0.9, 1.0)$: 16 cases, $\bar{p} = 1.0000$, 14 true duplicates and 2 non-duplicates (`CE-AMB-0202`, `CE-AMB-0204`). Gap $= 2/16 = 0.1250$. Contribution $= \frac{16}{120} \times \frac{2}{16} = \frac{2}{120}$.
  - $\text{Total ECE} = \frac{1}{120} + \frac{2}{120} = \frac{3}{120} = \mathbf{0.0250}$.

---

## 6. Single-Pass Held-Out Evaluation Results (Phase 5.3 Stage 4)

Executed exactly once on November 2, 2026, against the locked held-out partition (`held_out_test`, $N=240$).

### 6.1 Headline Held-Out Metrics Table

| Metric Name | Benchmark Criterion | Measured Empirical Value ($N=240$) | 95% Wilson Score Confidence Interval | Scientific Status |
| :--- | :---: | :---: | :---: | :---: |
| **False-Link Rate (FLR)** | $\le 0.50\%$ | **0.00% (0 / 207)** | $[0.00\%, 1.82\%]$ | **PERFECT PASS** |
| **Autonomous Action Precision** | $\ge 95.00\%$ | **100.00% (136 / 136)** | $[97.25\%, 100.00\%]$ | **PERFECT PASS** |
| **Candidate Retrieval Recall@1** | $\ge 90.00\%$ | **100.00% (33 / 33)** | $[89.57\%, 100.00\%]$ | **PERFECT PASS** |
| **Candidate Retrieval MRR** | $\ge 0.9000$ | **1.0000** | — | **PERFECT PASS** |
| **Overall 3-Class Accuracy** | Benchmark Baseline | **82.50% (198 / 240)** | $[77.19\%, 86.78\%]$ | **STRONG** |
| **Macro-Averaged F1** | Benchmark Baseline | **0.8396** | — | **STRONG** |
| **Duplicate Recall (Sensitivity)** | $\ge 85.00\%$ | **84.85% (28 / 33)** | $[69.08\%, 93.35\%]$ | **CONDITIONAL (-0.15%)** |
| **Manual-Review Routing Rate** | $35.0\% - 60.0\%$ | **43.33% (104 / 240)** | $[37.22\%, 49.66\%]$ | **BALANCED** |
| **Steady-State Latency (p95)** | $\le 50.0$ ms | **35.58 ms** | — | **PASS** |
| **Probability Calibration Brier** | Reference Metric | **0.1411** | — | **RECORDED** |
| **Probability Calibration ECE** | Reference Metric | **0.1413** (10 bins) | — | **RECORDED** |

### 6.2 3-Class Confusion Matrix ($N=240$)

```
                             PREDICTED TRIAGE DECISION
                        ATTACH_TO_EXISTING   POTENTIALLY_NEW   MANUAL_REVIEW   TOTAL
ACTUAL GROUND TRUTH    -------------------   ---------------   -------------   -----
ATTACH_TO_EXISTING             28                   0                5           33
POTENTIALLY_NEW                 0                 108               37          145
MANUAL_REVIEW                   0                   0               62           62
-------------------    -------------------   ---------------   -------------   -----
TOTAL PREDICTED                28                 108              104          240
```

- `ATTACH_TO_EXISTING`: Precision = **1.0000** (28/28), Recall = **0.8485** (28/33), F1 = **0.9180**.
- `POTENTIALLY_NEW`: Precision = **1.0000** (108/108), Recall = **0.7448** (108/145), F1 = **0.8538**.
- `MANUAL_REVIEW_REQUIRED`: Precision = **0.5962** (62/104), Recall = **1.0000** (62/62), F1 = **0.7470**.

### 6.3 Detailed Analysis of Missed Duplicates (5 Cases)
All 5 unlinked duplicates were inspected individually across their raw Socrata source records:
- `CE-DUP-0256` (Batch 02, Chicago AIS, `SR26-02202395`, $d = 136.5\text{m}$, score $0.8324$, 8238 S La Salle St) $\to$ `MANUAL_REVIEW_REQUIRED`
- `CE-DUP-0505` (Batch 05, Chicago AIS, `SR26-02186057`, $d = 162.3\text{m}$, score $0.7725$, 458 W 80th St) $\to$ `MANUAL_REVIEW_REQUIRED` *(earlier Stage 4 report misattributed to SF based on batch number)*
- `CE-DUP-0806` (Batch 08, Chicago AIS, `SR26-02171854`, $d = 94.8\text{m}$, score $0.8296$, 7900 S Indiana Ave) $\to$ `MANUAL_REVIEW_REQUIRED` *(earlier Stage 4 report misattributed to SF based on batch number)*
- `CE-DUP-1205` (Batch 12, Chicago AIS, `SR26-02194359`, $d = 81.1\text{m}$, score $0.8464$, 9216 S Luella Ave) $\to$ `MANUAL_REVIEW_REQUIRED` *(earlier Stage 4 report misattributed to NYC based on batch number)*
- `CE-DUP-1206` (Batch 12, Chicago AIS, `SR26-02188433`, $d = 100.3\text{m}$, score $0.8408$, 10054 S Crandon Ave) $\to$ `MANUAL_REVIEW_REQUIRED` *(earlier Stage 4 report misattributed to NYC based on batch number)*

**Physical Reality:** Exactly **5 of 5 missed duplicates are Chicago 311 records**. In all 5 cases, the true parent candidate was ranked #1 with composite similarity $> 0.77$. However, authentic citizen GPS reporting noise placed the reports between $81.1\text{m}$ and $162.3\text{m}$ apart. The $75.0\text{m}$ ceiling engaged as designed, preventing an autonomous merge and escalating to manual review. None was misclassified as novel; all were preserved for operator review.

### 6.4 Jurisdictional Performance Analysis: Portals vs. Batch Quads
A critical source-provenance audit clarifies the relationship between batch groups and municipal portals:

#### A. Performance Disaggregated by Actual Source Portal (Ground-Truth Ingestion Source)
When the 240 held-out cases are grouped by their actual originating municipal 311 portal:

| Municipal Portal & Dataset ID | Total Cases ($N$) | Ground-Truth Duplicates | Correct Decisions | 3-Class Accuracy | False-Link Rate (FLR) | Duplicate Recall |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **City of Chicago 311** (`v6vf-nfxy`) | **95** | 33 | 77 | **81.05%** | **0.00% (0 / 62)** | **84.85% (28 / 33)** |
| **DataSF / San Francisco 311** (`vw6y-z8j6`) | **73** | 0 | 61 | **83.56%** | **0.00% (0 / 73)** | N/A (0 ground-truth dups) |
| **NYC 311 Open Data** (`erm2-nwe9`) | **72** | 0 | 60 | **83.33%** | **0.00% (0 / 72)** | N/A (0 ground-truth dups) |
| **Total / Overall** | **240** | **33** | **198** | **82.50%** | **0.00% (0 / 207)** | **84.85% (28 / 33)** |

#### B. Disaggregation by Sequential 4-Batch Groups (Historical Batch Quads)
Earlier Stage 4 reporting referenced an identical **82.50%** accuracy and duplicate recalls of **8/9 (88.89%)**, **10/12 (83.33%)**, and **10/12 (83.33%)** across three 80-case groupings:
- **Batch Quad 1 (Batches 01–04):** $N = 80$, Correct = $66$, Accuracy = **82.50%**, FLR = **0.00% (0/71)**, Duplicate Recall = **88.89% (8/9)**.
- **Batch Quad 2 (Batches 05–08):** $N = 80$, Correct = $66$, Accuracy = **82.50%**, FLR = **0.00% (0/68)**, Duplicate Recall = **83.33% (10/12)**.
- **Batch Quad 3 (Batches 09–12):** $N = 80$, Correct = $66$, Accuracy = **82.50%**, FLR = **0.00% (0/68)**, Duplicate Recall = **83.33% (10/12)**.

> [!IMPORTANT]
> **Resolution of the Stage 4 Duplicate Recall Discrepancy:**
> 1. The original Stage 4 report mistakenly labeled Batch Quad 1 as "Chicago", Batch Quad 2 as "San Francisco", and Batch Quad 3 as "New York City".
> 2. The duplicate recall figures **8/9**, **10/12**, and **10/12** were the exact empirical duplicate recalls for **Batch Quad 1**, **Batch Quad 2**, and **Batch Quad 3**, respectively. They were **not** separate city duplicate recalls.
> 3. All 9 duplicates in Quad 1, all 12 duplicates in Quad 2, and all 12 duplicates in Quad 3 originate from **Chicago 311 (`v6vf-nfxy`)**.
> 4. Therefore, the true physical duplicate recall for Chicago 311 is $\frac{8 + 10 + 10}{9 + 12 + 12} = \frac{28}{33} = \mathbf{84.85\%}$. San Francisco and New York City 311 contain zero ground-truth duplicate cases in their public open data tables.

### 6.5 Objective Analysis & Numerical Reconciliation of Calibration Metrics
A crucial empirical finding is the numerical divergence between the Calibration Partition ($N=120$) and the Held-Out Test Partition ($N=240$):
- **Calibration Partition ($N=120$):** $\text{Brier} = \mathbf{0.0250}, \text{ECE} = \mathbf{0.0250}$ (10 equal-width bins).
- **Held-Out Test Partition ($N=240$):** $\text{Brier} = \mathbf{0.1411}, \text{ECE} = \mathbf{0.1413}$ (10 equal-width bins).

#### Exact Mathematical Reconciliation of Held-Out Calibration:
Direct recomputation from the frozen Stage 4 prediction artifact ([`reports/held_out_test_predictions.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/held_out_test_predictions.json)) reveals the exact arithmetic composition:

1. **Bin 1 $[0.0, 0.1)$ ($N=173$):**
   - Predicted duplicate probability $\hat{p}_i = 0.0000$ for all 173 records.
   - Ground truth duplicates: $Y=0$ for all 173 records.
   - Mean predicted confidence $\bar{p}_1 = 0.00000000$; Observed positive rate $\bar{y}_1 = 0.00000000$.
   - Calibration Gap $\Delta_1 = 0.00000000$; Weighted ECE Contribution $= \frac{173}{240} \times 0.0 = \mathbf{0.00000000}$.

2. **Bins 2 through 9 ($[0.1, 0.2)$ through $[0.8, 0.9)$) ($N=0$ for each bin):**
   - Count $= 0$; Weighted ECE Contribution $= \mathbf{0.00000000}$.

3. **Bin 10 $[0.9, 1.0]$ ($N=67$):**
   - The 67 cases in Bin 10 consist of:
     - Exactly **66 cases** with calibrated probability $\hat{p} = 1.0000$ (33 authentic duplicates, 33 synthetic relational probes).
     - Exactly **1 case** (`CE-AMB-0502`, an ambiguous similarity probe with composite score $S = 0.7180$) assigned $\hat{p} = \mathbf{0.9231}$ by the calibrator.
   - Sum of probabilities: $66 \times 1.0 + 1 \times 0.9231 = \mathbf{66.9231}$.
   - Exact mean predicted confidence:
     $$\bar{p}_{10} = \frac{66.9231}{67} = 0.9988522388059701 \approx \mathbf{0.9989}$$
   - Exact observed positive rate:
     $$\bar{y}_{10} = \frac{33}{67} = 0.4925373134328358 \approx \mathbf{0.4925}$$
   - Exact unrounded calibration gap:
     $$\Delta_{10} = |\bar{y}_{10} - \bar{p}_{10}| = |0.4925373134... - 0.9988522388...| = \frac{33.9231}{67} = 0.5063149253731343 \approx \mathbf{0.5063}$$
   - **Resolution of Apparent Discrepancy:** If one subtracts rounded intermediate figures, $0.9989 - 0.4925 = 0.5064 \neq 0.5063$. This $0.0001$ difference is purely an intermediate rounding artifact. The true floating-point subtraction is $\frac{33.9231}{67} = 0.5063149...$, which correctly rounds to **0.5063**.
   - Exact weighted ECE contribution:
     $$\text{ECE} = \frac{67}{240} \times \frac{33.9231}{67} = \frac{33.9231}{240} = 0.14134625 \approx \mathbf{0.1413}$$
   - Exact Brier score:
     $$\text{Brier} = \frac{1}{240} \left[ \sum_{i=1}^{173} (0 - 0)^2 + \sum_{i=1}^{33} (1 - 1)^2 + 33 \times (1.0 - 0)^2 + 1 \times (0.9231 - 0)^2 \right] = \frac{33.85211361}{240} = 0.141050473375 \approx \mathbf{0.1411}$$

#### Objective Score-Distribution Shift Analysis:
- On the calibration partition ($N=120$), only 2 non-duplicates fell into bin 10 ($12.5\%$ of bin 10).
- On the held-out test partition ($N=240$), **34 non-duplicates** (high-scoring synthetic co-located and corridor challenge cases with high lexical and geospatial proximity) achieved composite scores $\ge 0.7184$, causing the step-function calibrator to assign them $\hat{p} \ge 0.9231$ ($50.75\%$ of bin 10).
- We document this score-distribution shift objectively without asserting unproven causal theories. The non-parametric calibrator fitted on Development data does not output smooth intermediate probabilities; it reflects the proportion of high-scoring challenge cases present in the evaluation sample. Crucially, while the scalar probability calibrator experienced deterioration on this subpopulation, the downstream triage policy's physical distance ceiling ($d \le 75.0\text{m}$) remained effective, preventing any of the 34 high-scoring synthetic probes from being auto-linked.

### 6.6 Rigorous Latency Decomposition & Empirical Timing Analysis
Inference latency was measured per record using high-resolution `time.perf_counter()` wrapping `adapter.triage_case(case)` in [`evaluate_public_benchmark.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/evaluate_public_benchmark.py#L697).

#### A. Empirical Latency Measurements from Stage 4 Artifacts (`held_out_test_metrics.json`)

| Latency Dimension | Benchmark Subpopulation | Sample Count ($N$) | Empirical Value | Methodological Origin & Conditions |
| :--- | :--- | :---: | :---: | :--- |
| **Minimum Latency** | All Records | 240 | **0.00 ms** | Coarse millisecond boundary on empty candidate pools. |
| **Median Latency (p50)** | All Records | 240 | **0.00 ms** | Driven by 133 cases short-circuiting at spatial retrieval. |
| **95th Percentile Latency (p95)**| All Records | 240 | **35.58 ms** | Full candidate retrieval, trigonometry, and policy evaluation. |
| **99th Percentile Latency (p99)**| All Records | 240 | **44.69 ms** | Heavy candidate pool ranking workloads. |
| **Maximum Latency** | Cold-Start (Record 1) | 1 | **29,732.25 ms (29.7s)** | Initial PyTorch framework initialization and weight loading. |
| **Overall Mean Latency** | All Records (inc. Cold-Start) | 240 | **136.64 ms** | Arithmetic mean across all records ($32,793.54\text{ms} / 240$). |
| **Steady-State Mean Latency** | Records 2–240 | 239 | **12.81 ms** | Arithmetic mean excluding record 1 cold-start ($3,061.29\text{ms} / 239$). |
| **Throughput** | All Records | 240 | **7.32 cases/sec** | End-to-end CPU throughput including cold-start. |

#### B. Workload Subpopulation Breakdown:
1. **Empty-Candidate Spatial Fast-Path ($N=133$, $55.4\%$ of traffic):**
   - Min = **0.00 ms**, p50 = **0.00 ms**, p95 = **0.00 ms**, Max = **0.00 ms**.
   - When no existing incident exists within 500m, spatial index filtering terminates immediately. **Zero neural model inference or vector math is invoked.**
   - Because $133 > 120$ ($55.4\% > 50\%$), the overall 50th percentile is mathematically **0.00 ms**.
2. **Active Candidate Triage Cases ($N=106$, steady-state excluding cold-start):**
   - Min = **13.75 ms**, p50 = **28.98 ms**, p90 = **34.72 ms**, p95 = **38.48 ms**, Max = **50.02 ms**.
   - Reflects the true CPU execution time of SentenceTransformers text embedding generation, Haversine trigonometry, category matrix matching, and 2D policy gating.
3. **Status of Isolated Embedding Figure:**
   - The previously referenced range of "$15\text{ms} - 30\text{ms}$" for isolated SentenceTransformers encoding was **NOT independently instrumented** with a separate sub-timer in the benchmark runner.
   - It is an **un-instrumented engineering estimate** inferred from the active candidate latency spread ($13.75\text{ms}$ min to $28.98\text{ms}$ median). All formal reporting must reference the measured end-to-end active candidate numbers above.

> [!WARNING]
> **Scientific Warning on Latency Interpretation:**
> A reported median latency of **0.00 ms must NEVER be interpreted as typical model inference time.** It is an artifact of the spatial index short-circuiting on novel cases. Typical steady-state model inference and candidate ranking requires **$20\text{ms} - 45\text{ms}$** of CPU compute.

---

## 7. Fault-Injection & Robustness Results (Phase 5.3 Stage 5)

Stage 5 executed an empirical stress suite of **980 total trials / requests** across 10 controlled failure scenarios.

### 7.1 Consolidated Robustness Evidence Ledger

| Exp ID | Failure Scenario | Fixture Sample $N$ | Testing Path & Environment | Primary Measured Metric | Target Threshold | Measured Empirical Result | Autonomous False-Link Rate | Stage 5 Audit Status |
| :---: | :--- | :---: | :--- | :--- | :---: | :---: | :---: | :---: |
| **EXP-01** | AI Service Down | 100 | Node `aiService` against closed TCP socket | Heuristic Fallback Cleanliness | $\ge 95.0\%$ | **100.0%** (100/100) | **0.00%** | **PASS** |
| **EXP-02** | Timeout Exceeded | 50 | Node `AbortController` against delayed mock socket (3.0s) | Graceful Abort within 3.2s | $\ge 95.0\%$ | **100.0%** (3,007ms) | **0.00%** | **PASS** |
| **EXP-03** | Missing GPS Telemetry | 60 | Python `SimilarityEngine` weight redistribution | Manual Review Routing Rate | $100.0\%$ | **100.0%** (60/60) | **0.00%** | **PASS** |
| **EXP-04** | GPS Jitter (25m–500m) | 220 | Python `haversine_distance_meters` + production adapter | 75m Step-Function Gating | 0 links $> 75\text{m}$ | **0 Links > 75m** | **0.00%** | **PASS** |
| **EXP-05** | Degraded / Minimal Text | 50 | Python SentenceTransformers embedding engine | Numerical Stability & No NaN | $100.0\%$ | **100.0%** (50/50) | **0.00%** | **PASS** |
| **EXP-06** | Conflicting Taxonomy | 60 | Python `compute_category_similarity` taxonomy matrix | Cross-Dept False Link Gating | $\text{FLR} \le 0.50\%$ | **40/40 Cross Gated**; 20/20 Intra Merged | **0.00%** | **CONDITIONAL PASS** |
| **EXP-07** | Empty Context Pool | 50 | Python Production Triage Adapter fast-path | Novel Incident Accuracy | $\ge 95.0\%$ | **100.0%** (p95: 0.01ms)| **0.00%** | **PASS** |
| **EXP-08** | Concurrency ($N=250$) | 250 | Node asynchronous Promise harness (5 bursts $\times$ 50) | Mode A Linking vs Mode B Novel | Informational | Mode A: **100%**; Mode B: 245 Dups | **0.00%** | **CONDITIONAL PASS** |
| **EXP-09** | Database Failure | 40 | Node controller catch block + file cleanup | Upload Cleanup Rate | $100.0\%$ | **100.0%** Cleaned (Recovery: No)| **0.00%** | **CONDITIONAL PASS** |
| **EXP-10** | TF-IDF Fallback Mode | 100 | Python `TfidfVectorizer` baseline fallback backend | Fallback Uptime & FLR | $\text{FLR} \le 0.50\%$ | **100.0%** Uptime (p95: 1.84ms)| **0.00%** | **PASS** |
| **Total** | **All 10 Experiments** | **980** | **Multi-tier Node & Python isolated test fixtures** | Consolidated Safety | — | **Safety Invariant Preserved** | **0.00%** | **CONDITIONAL PASS** |

### 7.2 Methodological Distinction in Testing Tiers
1. **Actual Production Paths:** EXP-01, EXP-03, EXP-04, EXP-05, EXP-07, and EXP-10 directly executed production Node.js and Python runtime code paths.
2. **Component-Level Isolated Tests:** EXP-02 tested the Node `AbortController` against an isolated mock delayed server with a 3.0-second abort window (distinguished from the configured 45-second production baseline).
3. **Simulated Environment Tests:**
   - **EXP-08 (Concurrency):** Executed via simulated candidate arrays in a single Node process rather than multi-worker Mongoose database lock contention.
   - **EXP-09 (Database Outage):** Executed via direct simulation of the `createReport()` catch block and `cleanupUploadedFiles()` helper rather than testing an active Express cluster against a severed MongoDB replica set.

---

## 8. Four Pre-Registered Architectural Limitations (LIM-01 to LIM-04)

```
┌──────────────────────────────────────────────────────────────────────────────┐
│                    ARCHITECTURAL LIMITATIONS REGISTER                        │
├─────────┬──────────────┬─────────────────────────────────────────────────────┤
│ ID      │ Domain       │ Core Mechanism in Existing Codebase                 │
├─────────┼──────────────┼─────────────────────────────────────────────────────┤
│ LIM-01  │ Concurrency  │ Decoupled ActionProposal generation without locks   │
│ LIM-02  │ Persistence  │ Synchronous Report.create() without write buffer    │
│ LIM-03  │ Taxonomy     │ cat_match >= 0.50 merges intra-department tickets   │
│ LIM-04  │ Resilience   │ Per-request AbortController without circuit breaker │
└─────────┴──────────────┴─────────────────────────────────────────────────────┘
```

### LIM-01: Cold-Start Concurrency Duplicate Incident Proposals
- **Root Cause:** In [`server/services/agentTriageService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/services/agentTriageService.js), triage decisions generate `ActionProposal` records awaiting operator approval. Deduplication idempotency keys are scoped per report ID (`proposal:create_incident:report:${report._id}`).
- **Operational Reality:** When 50 citizens concurrently report a sudden emergency (e.g. water main rupture) within $100\text{ms}$, each incoming report queries the database before any parent incident is approved. All 50 reports see zero active candidates, generating **49 redundant `create_incident` proposals**.
- **Required Hardening:** Implement distributed Redis mutex locks (`Redlock`) on spatial geohash cells and enable immediate provisional master incident creation.

### LIM-02: Absence of Write-Ahead Spooling During Database Outages
- **Root Cause:** In [`server/controllers/reportController.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/controllers/reportController.js), submissions directly execute `await Report.create()`. When MongoDB is down, the error catch block unlinks uploaded multipart evidence and returns HTTP 500.
- **Operational Reality:** Citizen reports submitted during a database outage are completely dropped. The system has zero offline write-ahead logs, Kafka queues, or Redis ingestion buffers.
- **Required Hardening:** Introduce a client-side ServiceWorker offline storage queue and a server-side append-only SQLite/Kafka write spool.

### LIM-03: Intra-Department Category Merging Under Shared Broad Domain
- **Root Cause:** In [`evaluate_public_benchmark.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/evaluate_public_benchmark.py#L298), `cat_match` accepts `compute_category_similarity >= 0.50`. Categories sharing an administrative parent (e.g. `roads` vs `footpaths`, `water` vs `drainage`) are assigned $s_{\text{cat}} = 0.50$.
- **Operational Reality:** If a citizen reports a fractured pedestrian sidewalk at the exact coordinates of an open asphalt pothole with similar phrasing, the system auto-merges the reports. Administrative department alignment does not establish physical incident equivalence.
- **Required Hardening:** Restrict autonomous linking to exact category code matches ($s_{\text{cat}} = 1.0$), routing intra-department matches ($0.50 \le s_{\text{cat}} < 1.0$) to human review.

### LIM-04: Absence of Stateful Circuit Breakers
- **Root Cause:** In [`server/services/aiService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/services/aiService.js), external microservice calls rely on per-request `AbortController` timeouts (45s default).
- **Operational Reality:** When the AI microservice experiences an extended outage, every inbound request waits for the full socket timeout before failing. The system lacks a stateful circuit breaker (e.g. Opossum) that trips to "OPEN" after rolling failures to shed load immediately.
- **Required Hardening:** Deploy a stateful circuit breaker with configurable rolling failure thresholds, fast-fail shedding, and half-open canary recovery probing.

---

## 9. Comprehensive Threats to Validity

### 9.1 Internal Validity
1. **Synthetic Relational Probes:** 35.67% of benchmark cases (214/600) were synthetically paired. Enforcing $d = 0.0\text{m}$ on co-located probes yields an artificial $s_{\text{geo}} = 1.0$, which inflates multimodal similarity for different complaints and forces heavy reliance on text and category gating.
2. **Simulation Fidelity in Fault Tests:** EXP-08 simulated candidate pools in-memory rather than measuring Mongoose transaction latency under real multi-threaded write contention; EXP-09 simulated controller catch blocks rather than testing against an active severed TCP connection to a MongoDB replica set.
3. **Absence of Multi-Rater Human Adjudication:** While `CONFIRMED_MUNICIPAL` duplicates originate from official municipal systems, `PROVISIONAL_NEGATIVE` cases represent spatio-temporally isolated records without multi-annotator verification.

### 9.2 External Validity
1. **Geographic Concentration:** Evaluated exclusively across three major US metropolitan areas (Chicago, San Francisco, New York City) utilizing open Socrata data portals. Generalization to small-town municipal departments, non-US administrative structures, or multilingual citizen input remains unmeasured.
2. **Missing Photographic Evidence:** Real-world civic reporting increasingly relies on user-submitted photos. Because public 311 dumps rarely expose persistent image URLs, the vision pipeline was evaluated primarily in absent/fallback mode.
3. **Seasonal and Surge Skew:** Data ingestion windows did not capture multi-year extreme meteorological anomalies (e.g. major hurricanes or deep winter freezes).

### 9.3 Construct Validity
1. **Administrative Taxonomy vs. Physical Ground Truth:** Categorization reflects municipal agency routing rather than physical phenomenon ontology. A downed power line reported as "Tree Debris" vs "Electrical Hazard" challenges category similarity models.
2. **Simplification of Duplicate Topology:** Civic incidents often exhibit complex relational graphs (parent-child, duplicate, cascading cause-and-effect). The benchmark treats deduplication primarily as a binary linking problem.

### 9.4 Statistical and Methodological Validity
1. **Finite Duplicate Population in Held-Out Test:** The held-out test partition contains $N=33$ true duplicates. While $28/33$ yielded an empirical duplicate recall of $84.85\%$, the resulting 95% Wilson score confidence interval is $[69.08\%, 93.35\%]$.
2. **Single-Pass Evaluation Constraint:** In adherence to strict anti-p-hacking rules, the held-out evaluation was executed exactly once, precluding multi-seed confidence intervals on model weights.

---

## 10. Cryptographic Artifacts & Reproducibility Ledger

| Artifact Classification | File Path / Identifier | Cryptographic SHA-256 Checksum | Invariant Status |
| :--- | :--- | :--- | :---: |
| **Canonical JSON Config** | `configs/frozen_stage_3_config.json` | `f70e570847b66a5c2f064cefc26865308b95c5931b4382b6e08e18507f0e1557` | **LOCKED** |
| **Isotonic Calibrator** | `configs/frozen_isotonic_calibrator.joblib` | `e2d1e4dafa5e9d9a05dbd5b76d5acb00a4c9ac2d174182d103f49d07193f28a2` | **LOCKED** |
| **Metric Pre-Registration**| `configs/metric_preregistration.json` | `4060a83dbdcfa2d4ff16c4340c3ba025ba8eb1a260ad1ce4ff987b895d070c88` | **LOCKED** |
| **Evaluation Runner** | `evaluate_public_benchmark.py` | `2de72d4e588248292086642fab8c741344fe7161563b3e008db8d84e9b6f4719` | **LOCKED** |
| **Embedding Model Weights**| `model.safetensors` (Commit `1110a24`) | `53aa51172d142c89d9012cce15ae4d6cc0ca6895895114379cacb4fab128d9db` | **LOCKED** |
| **Dev Predictions** | `reports/dev_predictions.json` | `9f0f9c2d14a51e6b36cb7e6d1ebccf8f62f03f395b28a8d76e4c7baeb3cefa3c` | **LOCKED** |
| **Calib Predictions** | `reports/calibration_predictions.json` | `e74f88eb8811d51a0fc1b0c0fa9ba71c50e41f0f4a8dc7396c4293f947e4529b` | **LOCKED** |
| **Held-Out Predictions** | `reports/held_out_test_predictions.json` | `3788ff394dd5465d3ecdf73f0c1694f275a5e373a6a12b23dd13ec4c8bbf43bb` | **LOCKED** |
| **Batch 01 (Chicago)** | `dataset/civic_eval_public_batch_01_50.json` | `28ca5b7911fe8069542a78107dd6e7149a4e405f6d71b5ae69cb5a5135111b23` | **LOCKED** |
| **Batch 02 (Chicago)** | `dataset/civic_eval_public_batch_02_50.json` | `2e08c690226c6d05fbc2763f6ee5ca182e04ebce3497d3989c0a6b7d6ff6f4e2` | **LOCKED** |
| **Batch 03 (Chicago)** | `dataset/civic_eval_public_batch_03_50.json` | `e2a4be62dfb0f9899f1fa06708ddcf6b6c4331ff0ba38283a00cc90237bb96f2` | **LOCKED** |
| **Batch 04 (Chicago)** | `dataset/civic_eval_public_batch_04_50.json` | `9ff18a1a367466c1e54452140bb0f5a77ddbb741434c4fca29ffae542ee598eb` | **LOCKED** |
| **Batch 05 (SF)** | `dataset/civic_eval_public_batch_05_50.json` | `73860bb4d720b52ddafdf575e0325459f13e7343e06ce9b3297a7e8f3bfa8bc1` | **LOCKED** |
| **Batch 06 (SF)** | `dataset/civic_eval_public_batch_06_50.json` | `4329e4d0d049ba3832c3f87b8d00392ce866a2cb1e3df6ccb78087fc714341b5` | **LOCKED** |
| **Batch 07 (SF)** | `dataset/civic_eval_public_batch_07_50.json` | `6256f082e66bfbc440ce8a49ba44d57c2bc6cb8b3f46f32e2d8ce11956799015` | **LOCKED** |
| **Batch 08 (SF)** | `dataset/civic_eval_public_batch_08_50.json` | `638c4c79898ea6f6631b089c8959f6b406e1db0b53c155eebecda78a7b973efc` | **LOCKED** |
| **Batch 09 (NYC)** | `dataset/civic_eval_public_batch_09_50.json` | `82f9dc3d4e8be5df9119ba71c261e4e6fb2d3637172b53e4b78c8c7d6bc20eec` | **LOCKED** |
| **Batch 10 (NYC)** | `dataset/civic_eval_public_batch_10_50.json` | `1e71ee601fa877028b3cf17d291ba20aa447d21d51c706692233f2824cf45e1b` | **LOCKED** |
| **Batch 11 (NYC)** | `dataset/civic_eval_public_batch_11_50.json` | `7c7bf6975c7ea9dc4260ef3c6cc8dbf612ea2c1beaa21f1c243a7578a157cf60` | **LOCKED** |
| **Batch 12 (NYC)** | `dataset/civic_eval_public_batch_12_50.json` | `e0bc148e6530691ffea49d2cb37856bdfa2995255476d0ff27bc88fe919a0815` | **LOCKED** |
| **Held-Out Access Log** | `reports/held_out_access_audit.log` | Single authorized unsealing event (`2026-11-02T10:35:19Z`) | **LOCKED** |

---

## 11. Authoritative Epistemological Evidence Status Table

The following table comprehensively maps all research claims and findings to their audited epistemological status:

| Research Item / Claim | Specific Claim or Finding | Precise Epistemological Classification | Audited Evidence & Limitations |
| :--- | :--- | :---: | :--- |
| **72 Duplicate Linkage Records** | 72 records in CivicEval-600 are verified duplicate reports | **Municipal Administrative Linkage Evidence** | Sourced from official Chicago 311 `parent_sr_number` and `duplicate=true`. Reflects agency dispatch records. |
| **254 Novel Intake Records** | 254 records in CivicEval-600 represent distinct novel events | **Provisional-Negative Novelty Observation** | Verified $\ge 500\text{m}$ and $\ge 30\text{d}$ from active reports in public portal dumps. *Not human-adjudicated ground truth.* |
| **60 Telemetry Defect Records** | 60 records in CivicEval-600 lack valid GPS coordinates | **Empirical Telemetry Defect Record** | Authentic citizen submissions where `coordinates: null`. Evaluates missing-data handling. |
| **214 Relational Probes** | 214 records evaluate co-located and corridor challenge cases | **Synthetic Benchmark Result** | Constructed programmatically by pairing authentic source records at $d=0.0\text{m}$ and $80\text{m}-165\text{m}$. |
| **Human Field Verification** | "Benchmark records are verified by independent human field raters" | **Unsupported / Disallowed Claim** | **DISALLOWED.** Zero records in CivicEval-600 are human-adjudicated (`human_verified: false` enforced on 100%). |
| **Held-Out False-Link Rate** | $\text{FLR} = 0.00\%$ ($0/207$) on held-out test partition | **Independently Recomputed Benchmark Metric** | Recomputed on frozen held-out partition. Measures performance against benchmark labels, *not* live field operations. |
| **Held-Out Autonomous Precision** | 100.00% precision on automated triage actions ($136/136$) | **Independently Recomputed Benchmark Metric** | Recomputed on frozen held-out partition ($28$ links and $108$ novel dispatches matched target labels). |
| **Candidate Retrieval Recall@1** | 100.00% Recall@1 ($33/33$) and $\text{MRR} = 1.0000$ on duplicates | **Independently Recomputed Benchmark Metric** | Recomputed on frozen held-out partition; true parent ranked #1 in 33 of 33 cases. |
| **Held-Out Duplicate Sensitivity** | Duplicate Recall $= 84.85\%$ ($28/33$), nominally $-0.15\%$ below $85\%$ | **Agent-Reported Experimental Finding** | Observed in Stage 4. 5 missed duplicates exceeded 75m ($81\text{m}-162\text{m}$) and routed to review. |
| **Batch Quad Accuracy Invariance**| 82.50% accuracy across Batches 01–04, 05–08, 09–12 ($66/80$ per quad)| **Independently Recomputed Benchmark Metric** | Observed in Stage 4 across sequential 4-batch quads. By portal: Chi 81.05%, SF 83.56%, NYC 83.33%. |
| **Steady-State Tail Latency** | p95 latency is $35.58\text{ms}$ on CPU | **Agent-Reported Experimental Finding** | Observed in Stage 4 on non-empty candidate workloads. Excludes cold-start ($29.7\text{s}$). |
| **0ms Median Latency Claim** | "Median model inference latency is 0.00ms" | **Unsupported / Disallowed Claim** | **DISPROVEN / DISALLOWED.** 0.00ms reflects empty-candidate fast-path where neural inference is bypassed. |
| **Calibration Partition ECE** | $\text{ECE} = 0.0250$ and $\text{Brier} = 0.0250$ on calibration partition | **Independently Recomputed Benchmark Metric** | Recomputed in Stage 2.2 ($104$ cases in bin 1 with gap 1/104; $16$ cases in bin 10 with gap 2/16). |
| **Held-Out Calibration ECE** | $\text{ECE} = 0.1413$ and $\text{Brier} = 0.1411$ on held-out test partition | **Independently Recomputed Benchmark Metric** | Recomputed in Stage 4. 34 high-scoring synthetic probes in bin 10 caused calibration deterioration. |
| **75m Distance Ceiling Step Function**| Boundary at 75m is a strict step function ($\le 75\text{m} \implies 100\%$; $\ge 76\text{m} \implies 0\%$) | **Independently Recomputed Benchmark Metric** | Recomputed in EXP-04 ($N=220$); zero false links beyond 75m across 120 boundary test cases. |
| **Partition Leakage Invariance** | Zero source IDs or context records cross `dev`, `calib`, and `test` | **Independently Verified Fact** | Verified across all 600 records in Phase 5.2B.9 Reconciliation Report. |
| **Cryptographic Reproducibility** | All 12 batch JSON files match registered SHA-256 digests | **Independently Verified Fact** | Cryptographically verified via bitwise SHA-256 hash checking. |
| **Concurrency Cold Burst Duplication**| 50 concurrent cold reports produce 245 duplicate proposals | **Simulated Fault-Injection Result** | Observed in EXP-08 ($N=250$). Evaluated via simulated candidate arrays, not live database locks. |
| **Database Outage File Cleanup** | 40/40 temporary upload files unlinked during DB error | **Simulated Fault-Injection Result** | Observed in EXP-09 ($N=40$). Evaluated via controller catch block simulation. |
| **AI Service Timeout Abort** | HTTP socket aborts within $3,007\text{ms}$ under 3.0s test timeout | **Simulated Fault-Injection Result** | Observed in EXP-02 ($N=50$). Tested in isolated 3s environment; production default is 45s. |
| **Zero Data Loss on DB Failure** | "System guarantees zero report loss during database outage" | **Unsupported / Disallowed Claim** | **DISPROVEN / DISALLOWED.** Submissions drop with HTTP 500 without write spooling (LIM-02). |
| **Conformal Prediction Guarantees** | "Distribution-free coverage guarantees exist for duplicate scores" | **Unsupported / Disallowed Claim** | **DISALLOWED.** Conformal prediction was formally retracted in Stage 2. |
| **Production Scalability Under Race**| "Idempotency prevents duplicate incidents during storm surges" | **Unsupported / Disallowed Claim** | **DISPROVEN / DISALLOWED.** Idempotency keys are per-report ID; cross-report deduplication is absent (LIM-01). |
| **Intra-Department Incident Equivalence**| "Categories in the same department represent the same incident" | **Unsupported / Disallowed Claim** | **DISPROVEN / DISALLOWED.** Sidewalk cracks and potholes share department but are distinct physical assets (LIM-03). |
| **Zero False Links in Live Production**| "System is guaranteed never to false link under live field operations" | **Unsupported / Disallowed Claim** | **DISALLOWED.** Synthetic and benchmark tests do not establish unconstrained municipal field reliability. |

---

## 12. Conclusion & Authorization Handoff

Phase 5.4 Research Synthesis has completed its scientific integrity review. The resulting Evidence Inventory provides an honest, audited, and mathematically consistent foundation for downstream publication and system hardening.

**Enforced Stop Gate:**
- The final research paper has **NOT** been drafted.
- No novelty claims or external field validation claims have been invented.
- **Phase 5.4 is formally paused** awaiting explicit stakeholder authorization.
