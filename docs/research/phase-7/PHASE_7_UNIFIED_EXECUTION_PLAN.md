# CivicSense — Phase 7: Unified Research Execution Plan & Dependency Architecture

**Document Status:** ACTIVE EXECUTION PLAN & DEPENDENCY BLUEPRINT  
**Program Authorization:** Full Unified Phase 7 Execution Authorized (Workstreams 1–10)  
**Execution Lead:** Senior Academic Research Analyst & AI Evaluation Engineering Team  
**Date:** November 2026  
**Repository Working Directory:** `CivicSense/`  

---

## 1. Program Mission & Scope

The objective of Phase 7 is to execute the definitive comparative research evaluation and ablation study of the CivicSense intelligent grievance deduplication, incident detection, and human-in-the-loop triage system against nine competitive baselines on the newly designed **`CivicEval-II` evaluation dataset ($N=240$)**.

This program resolves all historical limitations identified in Phase 5.4, Phase 6, and the Phase 7 methodological audits:
1. Replaces historical unsealed test data with an untouched, independently adjudicated evaluation corpus (`CivicEval-II`).
2. Slices candidate retrieval into operational candidate generation (Stage A) versus candidate ranking (Stage B), eliminating oracle bias.
3. Formulates independent multi-annotator ground truth (`SAME_INCIDENT`, `DIFFERENT_INCIDENT`, `INSUFFICIENT_EVIDENCE`) decoupled from operational system decisions.
4. Executes all nine baselines (B1–B9) and CivicSense (CS) under identical frozen candidate pools and input contracts.
5. Applies formal confirmatory hypothesis testing with Holm-Bonferroni Family-Wise Error Rate (FWER) control, exact asymmetric confidence intervals, and power-bounded inference.

---

## 2. Integrated Workstream Dependency Graph (DAG)

The program is structured as a single sequential pipeline with strict dependency gates:

```mermaid
flowchart TD
    WS1["Workstream 1: Final Protocol Freeze<br/>• Reconcile H5 cases (N=15)<br/>• Lock four-partition roles<br/>• Lock 0.75 production threshold"]
    
    WS2["Workstream 2: CivicEval-II Construction<br/>• 160 authentic municipal records (Chi, SF, NYC)<br/>• 80 synthetic challenge probes<br/>• Deterministic candidate generation (500m/30d)<br/>• Frozen candidate pools (K<=20)"]
    
    WS3["Workstream 3: Independent Annotation<br/>• 3-annotator panel rubric<br/>• Epistemic labels: SAME, DIFF, INSUFFICIENT<br/>• Disagreement escalation & Fleiss' kappa >= 0.80"]
    
    WS4["Workstream 4: Dataset Integrity & Leakage Audit<br/>• 100% closed sample & city totals (96/72/72)<br/>• Cluster & spatiotemporal leakage audit<br/>• Seal evaluation labels & register SHA-256"]
    
    WS5["Workstream 5: Baseline Implementation<br/>• B1 (TF-IDF), B2 (BM25), B3 (SBERT)<br/>• B4 (Sem), B5 (Geo), B6 (ST-DBSCAN)<br/>• B7 (Static), B8 (w/o 75m), B9 (Human Ref)<br/>• CS (Complete CivicSense)"]
    
    WS6["Workstream 6: Development Tuning & Calibration<br/>• Hyperparameter grid search on Dev (N=240)<br/>• Isotonic calibrator fitting on Calib (N=120)<br/>• Freeze all baseline parameters & seeds"]
    
    WS7["Workstream 7: Execution Safeguards & Readiness<br/>• Test suite verification (259/259 pytest)<br/>• Historical held-out lock audit<br/>• Pre-execution readiness sign-off"]
    
    WS8["Workstream 8: Comparative Experiments<br/>• Single-pass unsealing of CivicEval-II<br/>• Stage A candidate generation recall<br/>• Stage B conditional ranking & decision metrics<br/>• Raw predictions & execution logs preservation"]
    
    WS9["Workstream 9: Statistical Analysis & Hypotheses<br/>• Hypotheses H1a, H1b, H2, H3, H4, H5, H6, H7<br/>• Holm-Bonferroni FWER adjustment (alpha=0.05)<br/>• Wilson/Clopper-Pearson CIs & power boundaries"]
    
    WS10["Workstream 10: Final Phase 7 Closure<br/>• 10 comprehensive research deliverables<br/>• Master research roadmap update & program closure"]

    WS1 --> WS2
    WS2 --> WS3
    WS3 --> WS4
    WS4 --> WS5
    WS5 --> WS6
    WS6 --> WS7
    WS7 --> WS8
    WS8 --> WS9
    WS9 --> WS10
```

---

## 3. Resource Requirements & Computing Environment

| Resource Dimension | Specification / Value | Verification & Reproducibility Safeguard |
| :--- | :--- | :--- |
| **Operating System** | Windows 11 Enterprise (64-bit) | Standardized path separators, UTF-8 file encoding |
| **Python Runtime** | Python 3.11.x (CPython) | Isolated virtual environment |
| **Core Libraries** | `torch`, `sentence-transformers`, `scikit-learn`, `rank_bm25`, `joblib`, `numpy`, `scipy`, `jsonschema` | Fixed package versions, pip freeze snapshot |
| **Deterministic Seed** | Global Seed: `42` (`torch.manual_seed(42)`, `np.random.seed(42)`) | Bitwise reproducible embeddings, rankings, and shuffles |
| **Embedding Model** | `sentence-transformers/all-MiniLM-L6-v2` (384-dimensional dense vectors) | Locally cached model snapshot, deterministic CPU inference |
| **Execution Harness** | Dedicated scripts in `ai-services/evaluation/scripts/` | Standalone modules, decoupled from production servers |
| **Dataset Storage** | `ai-services/evaluation/dataset/civic_eval_ii/` | Immutable JSON artifacts with SHA-256 checksums |
| **Reporting Directory**| `docs/research/phase-7/` | Comprehensive markdown deliverables withKaTeX formulas |

---

## 4. Repository Impact Assessment

To protect system integrity, repository modifications are strictly segregated:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                    REPOSITORY IMPACT ISOLATION                                   │
├───────────────────────────────────┬──────────────────────────────────────────────────────────────┤
│ Repository Directory              │ Permitted Action / Impact Status                             │
├───────────────────────────────────┼──────────────────────────────────────────────────────────────┤
│ `server/` (Node/Express backend)  │ STRICTLY FROZEN. Zero file modifications.                     │
│ `frontend/` (React client)        │ STRICTLY FROZEN. Zero file modifications.                     │
│ `ai-services/api/` (FastAPI)      │ STRICTLY FROZEN. Zero file modifications.                     │
│ `ai-services/evaluation/configs/` │ READ-ONLY. Contains frozen Stage 4 config & calibrator.      │
│ `ai-services/evaluation/dataset/` │ READ-ONLY for batches 01-12. Write allowed only in new        │
│                                   │ dedicated subfolder: `dataset/civic_eval_ii/`.               │
│ `ai-services/evaluation/scripts/` │ NEW RESEARCH SCRIPTS ONLY. Baselines & evaluation harnesses.  │
│ `docs/research/phase-7/`          │ ALL NEW DELIVERABLES WRITTEN HERE.                           │
│ `docs/research/`                  │ Master roadmap updated at Phase 7 closure.                   │
└───────────────────────────────────┴──────────────────────────────────────────────────────────────┘
```

---

## 5. Epistemic Invariants & Methodological Safeguards

1. **Epistemic Test Set Boundary:** The historical CivicEval-600 held-out partition ($N=240$) remains 100% frozen and unaccessed. No baseline algorithm may inspect, tune, or evaluate on historical held-out data.
2. **Double-Blind Baseline Development:** All nine baselines (B1–B9) are implemented, configured, and tuned strictly on Development data ($N=240$) and Calibration data ($N=120$). Ground-truth labels of `CivicEval-II` remain sealed until all baseline code and parameters are frozen.
3. **No Synthetic Oracle:** Candidate pools are generated through realistic spatial-temporal filtering ($d \le 500\text{m}, \Delta t \le 30\text{d}$) without accessing duplicate ground truth.
4. **Authentic Provenance:** All 160 natural municipal records preserve verifiable administrative identifiers, agency timestamps, coordinates, and raw intake categories from Chicago, San Francisco, and New York City open data portals.
5. **Pre-Registered Significance:** All statistical hypotheses, null/alternative pairs, confidence interval formulas, and Holm-Bonferroni correction rules are fixed prior to evaluation.

---

## 6. Execution Roadmap & Milestones

- **Milestone 1 (WS1):** Protocol Freeze & Final Consistency Lock (`docs/research/PHASE_7_EXPERIMENTAL_EXECUTION_PLAN.md`).
- **Milestone 2 (WS2 & WS3):** `CivicEval-II` Dataset Construction & 3-Annotator Adjudication ($N=240$).
- **Milestone 3 (WS4):** Integrity Validation, Leakage Audit, and Dataset Hashing.
- **Milestone 4 (WS5 & WS6):** Baseline Implementation (B1–B9), Development Tuning, and Configuration Freeze.
- **Milestone 5 (WS7):** Pre-Execution Test Suite & Safety Lock Verification.
- **Milestone 6 (WS8 & WS9):** Single-Pass Comparative Evaluation & Statistical Hypothesis Testing.
- **Milestone 7 (WS10):** Phase 7 Closure Package & Final Research Synthesis.

