# CivicSense — Phase 2: AI Model Evaluation Synopsis & Team Handover

**Project:** CivicSense (AI-Powered Civic Issue Intelligence & Resolution Platform)  
**Phase:** Phase 2 — AI Model Evaluation & Local Benchmark Framework  
**Branch:** `feature/ai-model-evaluation`  
**Authors:** Vignesh Billakanti & Antigravity Coding Agent  
**Date:** September 18, 2026  
**Status:** Completed, Verified, Audited, and Ready for Team Review / Phase 3 Handoff  

---

## 1. Executive Summary

Phase 2 established a **non-destructive, isolated, and reproducible AI evaluation framework** for the CivicSense project. The goal was to systematically benchmark locally running open-source Large Language Models via Ollama (`localhost:11434`) on municipal grievance understanding, category classification, priority assessment, and structured JSON generation before committing to a production AI architecture.

### Key Achievements:
* **Zero Disruption to Existing Code:** No production files in `frontend/` or `server/` were modified.
* **100% Local Inference:** No cloud AI APIs or paid services were used; inference ran entirely on local Ollama models.
* **Rigorous Benchmark:** Created a 28-case development benchmark covering all 6 CivicSense canonical categories, Indian English idioms (`khaddas`, `kachra`, `nullah`, `fused bulb`), life-safety edge cases (open manholes, live wires), and out-of-scope fallback queries.
* **Full Benchmark Completed:** Evaluated all 3 local models across 84 inferences with 100% JSON schema adherence.
* **Clear Performance Winner Identified:** Identified distinct trade-offs between `llama3.2:3b` (fastest, highest category accuracy at 96.4%) and `qwen2.5-coder:7b` (highest priority agreement at 75.0%).

---

## 2. Work Completed: Step-by-Step Trajectory

| Step | Focus Area | Action Taken |
| :--- | :--- | :--- |
| **1** | **Repository & Taxonomy Inspection** | Inspected `frontend/src/constants/categories.js` and `server/src/middleware/validate.js`. Confirmed the canonical 6 categories: `roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`. |
| **2** | **Ollama Model Verification** | Checked the local Ollama daemon via `/api/tags`. Confirmed exact availability of `llama3.2:3b`, `llama3:latest`, and `qwen2.5-coder:7b`. |
| **3** | **Framework Architecture** | Created the standalone `ai-services/` Python module with complete separation of concerns (`config`, `clients`, `prompts`, `dataset`, `evaluators`, `reports`). |
| **4** | **Benchmark Dataset Authoring** | Developed `benchmark_cases.json` with 28 detailed cases, ground-truth labels, explicit labeling rules (root cause precedence), and documentation of dataset limitations. |
| **5** | **Prompt & Client Engineering** | Implemented `classification_prompts.py` enforcing strict JSON output and `ollama_client.py` with health checks, timeout resilience, and token/latency capture. |
| **6** | **Evaluation Metrics Engine** | Implemented multi-class accuracy, per-category precision/recall/F1, Macro-F1, JSON validation, priority agreement, latency percentiles (mean, p95), and token throughput. |
| **7** | **Platform Compatibility** | Solved Windows console `cp1252` encoding constraints by configuring UTF-8 streams and ASCII status indicators (`[OK]`, `[DIFF]`). |
| **8** | **Smoke & Full Benchmark Runs** | Ran smoke tests and two full 84-inference benchmark runs. Generated automated Markdown and JSON comparative reports. |
| **9** | **Audit & Pre-Push Review** | Verified zero unintended file modifications, verified lack of credentials/secrets, and cleaned transient test files. |

---

## 3. Framework Architecture & File Structure

The entire Phase 2 framework is organized within `ai-services/`:

```
CivicSense/
├── PHASE_2_SYNOPSIS.md                <-- This team handover document
├── ai-services/
│   ├── README.md                      <-- User & CLI documentation
│   ├── requirements.txt               <-- Minimal dependencies (requests>=2.28.0)
│   └── evaluation/
│       ├── __init__.py
│       ├── config.py                  <-- Endpoints, target models, canonical categories
│       ├── run_evaluation.py          <-- Official CLI entry point
│       ├── dataset/
│       │   ├── __init__.py
│       │   └── benchmark_cases.json   <-- 28 development benchmark cases
│       ├── clients/
│       │   ├── __init__.py
│       │   └── ollama_client.py       <-- Resilient Ollama REST API client
│       ├── prompts/
│       │   ├── __init__.py
│       │   └── classification_prompts.py <-- Strict JSON prompts
│       ├── evaluators/
│       │   ├── __init__.py
│       │   ├── metrics.py             <-- Accuracy, Macro-F1, Precision/Recall, Throughput
│       │   └── runner.py              <-- Orchestrator & Markdown/JSON report builder
│       └── reports/
│           ├── latest_report.md       <-- Latest comparative markdown report
│           ├── latest_report.json     <-- Latest raw results & token counts
│           ├── evaluation_report_20260918_003157.md
│           └── evaluation_report_20260918_003157.json
```

---

## 4. CivicSense Taxonomy & Schema Rules

To ensure seamless integration with the backend in Phase 3, the evaluation framework adopted the exact taxonomy defined in the codebase:

### Canonical Categories (6 Database Categories)
1. **`roads`**: Potholes, craters, damaged asphalt, missing speed bump markings, peeling tar.
2. **`garbage`**: Overflowing dustbins, illegal roadside dumps, uncollected municipal waste.
3. **`water`**: Burst water mains, tap water contamination, piped municipal supply cuts, leaking taps.
4. **`streetlights`**: Burnt/fused bulbs, dark lanes, broken poles, hanging electrical wires.
5. **`drainage`**: Blocked storm water nullahs, missing/open sewer manholes, sewage backflow.
6. **`footpaths`**: Broken sidewalk tiles, unauthorized commercial vendor encroachment, dumped construction sand.

### Evaluation Fallback Category
* **`other`**: Used strictly in evaluation (and defensively in frontend `getCategoryById`) to capture out-of-scope complaints (e.g. noise pollution, property tax questions) or underspecified inputs without forcing a hallucinated category.

### Priority Levels
* `low`: Cosmetic or non-urgent preventive maintenance.
* `medium`: Inconvenience or standard road/waste issues.
* `high`: Severe disruption to daily living, health risks, or dark roads.
* `urgent`: Immediate danger to life or safety (exposed live wires, open sewer manholes, ruptured water mains).

---

## 5. Benchmark Dataset Breakdown (28 Cases)

The dataset in `benchmark_cases.json` is distributed across:
* **Categories:** `drainage` (5), `roads` (4), `garbage` (4), `water` (4), `streetlights` (4), `footpaths` (4), `other` (3)
* **Priorities:** `low` (9), `high` (8), `medium` (6), `urgent` (5)
* **Complexity Types:**
  * **Clear Baseline (15):** Straightforward complaints testing core category boundaries.
  * **Indian English Idioms (6):** Uses regional expressions like *khaddas* (potholes), *kachra* (garbage), *nullah* (drain canal), *fused light* (burnt bulb).
  * **Safety-Critical / Cautious (3):** Life-threatening scenarios requiring `urgent` prioritization (live 220V wires, missing manhole cover).
  * **Composite / Ambiguous (1):** Root-cause precedence (sewage water overflowing onto a road is categorized as `drainage`, not `roads`).
  * **Out-of-Scope (2):** Noise complaints and property tax inquiries mapped to `other`.
  * **Noisy / Underspecified (1):** *"Very bad situation someone send help it smells terrible"* mapped to `other`.

---

## 6. Model Evaluation Results & Comparison

Evaluated on the local host with consistent generation settings (`temperature=0.1`, `top_p=0.9`, `seed=42`, `stream=false`):

| Model | Parameter Size | Category Accuracy | Macro-F1 | JSON Schema Compliance | Priority Agreement | Mean Latency | p95 Latency | Completion Throughput |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`llama3.2:3b`** | 3.2B | **96.4%** (27/28) | **0.956** | **100.0%** | 53.6% (15/28) | **2958 ms** | **2967 ms** | **16.5 tok/s** |
| **`qwen2.5-coder:7b`** | 7.6B | **92.9%** (26/28) | **0.924** | **100.0%** | **75.0%** (21/28) | 3508 ms | 3549 ms | **13.5 tok/s** |
| **`llama3:latest`** | 8.0B | **89.3%** (25/28) | **0.884** | **100.0%** | 67.9% (19/28) | 3517 ms | 3503 ms | **14.5 tok/s** |

### Per-Category Performance Summary:
* **`llama3.2:3b`:** Achieved 100% precision and recall on `drainage`, `footpaths`, `roads`, `streetlights`, and `water`. Its single misclassification was `CASE-028` (noisy complaint *"smells terrible"* classified as `garbage` instead of `other`).
* **`qwen2.5-coder:7b`:** Strong performance across all infrastructure categories. Misclassified `CASE-020` (loose drain grating assigned to `footpaths`) and `CASE-028`.
* **`llama3:latest`:** Struggled on ambiguous cases: assigned an unpainted speed bump to `streetlights` (due to mention of darkness at night) and leaf sweepings to `footpaths`.

---

## 7. Key Findings & Trade-off Analysis for Team Lead

1. **Structured JSON Adherence is Solved:** All three models achieved a **100.0% valid JSON and schema compliance rate**. Low temperature (`0.1`) combined with schema-constrained system prompts completely eliminated markdown wrapping or malformed JSON errors.
2. **Speed & Resource Efficiency:** `llama3.2:3b` has a significant advantage in resource-constrained environments: it uses ~2GB VRAM/RAM, generates 16.5 tokens/sec, and finishes requests under 3 seconds on standard hardware.
3. **Classification vs. Priority Nuance:**
   * **`llama3.2:3b`** is the **best classifier** (96.4% accuracy), but has a conservative risk bias—it tends to escalate `medium` and `low` complaints to `high`.
   * **`qwen2.5-coder:7b`** is the **best calibrated priority assessor** (75.0% priority agreement), correctly distinguishing between critical emergencies and minor maintenance.

---

## 8. Pre-Existing Repository Issues Identified (Backend Note)

During the audit, the existing backend test suite (`server/tests/`) was inspected:
* **Issue 1:** Running `npm test` in `server/` fails because `supertest` is missing from `server/node_modules/`.
* **Issue 2:** In git commit `61ad1da` (*"chore: add node_modules dependencies for server"*), `server/src/models/User.js` and `server/src/models/Report.js` were referenced by controllers and middleware but were not committed to git.
* **Status:** In strict compliance with Phase 2 rules, **no backend files were altered**. This issue must be resolved by the backend team in a dedicated bugfix commit.

---

## 9. Next Steps for Phase 3 (Handoff to Next Developer)

When starting Phase 3 (AI Service Integration & FastAPI Backend):

1. **Select the Primary Model:**
   * **Recommendation A:** Use **`llama3.2:3b`** if running on low-resource infrastructure or single-GPU servers, and implement post-processing rule-based adjustments for priority.
   * **Recommendation B:** Use **`qwen2.5-coder:7b`** if higher GPU capacity is available and priority calibration is critical for automated dispatch.
2. **Build the FastAPI Service (`ai-services/api/`):**
   * Expose endpoints: `POST /api/v1/classify`, `POST /api/v1/summarize`, `POST /api/v1/similarity`.
   * Reuse `ollama_client.py` and `classification_prompts.py` directly from `ai-services/evaluation/`.
3. **Integrate with Node.js Backend:**
   * In `server/src/controllers/reportController.js`, make an HTTP call to the FastAPI service upon report creation to auto-suggest categories and priority levels.
4. **Expand Benchmark Dataset:**
   * Expand `benchmark_cases.json` from 28 cases to 100+ cases collected from actual citizen reporting pilots.

---

## 10. How to Run the Evaluation Framework

### Prerequisites
Ensure Ollama is running locally:
```bash
ollama list
# Should show llama3.2:3b, llama3:latest, qwen2.5-coder:7b
```

### CLI Commands (From Repository Root)
```powershell
# 1. Quick smoke test (verifies pipeline & connectivity in ~8 seconds)
python ai-services/evaluation/run_evaluation.py --smoke-test --smoke-count 1

# 2. Full benchmark evaluation across all 3 models (84 inferences)
python ai-services/evaluation/run_evaluation.py

# 3. Evaluate a single model
python ai-services/evaluation/run_evaluation.py --models llama3.2:3b

# 4. View latest report
# Open ai-services/evaluation/reports/latest_report.md
```

---

## 11. Final Sign-off

* **Phase 2 Status:** 100% Complete & Verified.
* **Git Hygiene:** Clean working tree. No untracked files outside `ai-services/` and `PHASE_2_SYNOPSIS.md`.
* **Ready for Push:** The branch `feature/ai-model-evaluation` is ready to be committed and pushed to GitHub.
