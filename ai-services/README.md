# CivicSense — AI Services: Phase 2 Evaluation Framework

This directory contains the isolated, non-destructive AI evaluation framework for CivicSense. It benchmarks locally installed Ollama models on municipal complaint comprehension, category classification, priority assignment, and JSON schema compliance.

---

## 1. Architecture Overview

```
ai-services/
├── requirements.txt
├── README.md
└── evaluation/
    ├── __init__.py
    ├── config.py                      # Configuration, model targets, and category schemas
    ├── dataset/
    │   ├── __init__.py
    │   └── benchmark_cases.json       # 28 curated development benchmark cases
    ├── clients/
    │   ├── __init__.py
    │   └── ollama_client.py           # Robust Ollama HTTP REST client
    ├── prompts/
    │   ├── __init__.py
    │   └── classification_prompts.py  # Structured JSON prompt templates
    ├── evaluators/
    │   ├── __init__.py
    │   ├── metrics.py                 # Accuracy, Macro-F1, Precision/Recall, Schema & Latency metrics
    │   └── runner.py                  # Evaluation orchestrator and report generator
    ├── reports/                       # Generated Markdown and JSON comparison reports
    │   ├── latest_report.md
    │   └── latest_report.json
    └── run_evaluation.py              # Official CLI entry point
```

---

## 2. Official Execution Commands

### Prerequisites
* Python 3.10+
* Local Ollama instance running (`http://localhost:11434`)
* Target models pulled locally:
  * `ollama pull llama3.2:3b`
  * `ollama pull llama3:latest`
  * `ollama pull qwen2.5-coder:7b`

### Run from Repository Root

```powershell
# Quick smoke test (2 cases per model to verify pipeline)
python ai-services/evaluation/run_evaluation.py --smoke-test

# Full benchmark evaluation across all 3 models
python ai-services/evaluation/run_evaluation.py

# Evaluate a specific model
python ai-services/evaluation/run_evaluation.py --models llama3.2:3b

# Custom Ollama endpoint or custom dataset
python ai-services/evaluation/run_evaluation.py --endpoint http://localhost:11434 --dataset ai-services/evaluation/dataset/benchmark_cases.json
```

---

## 3. CivicSense Taxonomy

The evaluation prompt strictly enforces the canonical CivicSense categories verified from `frontend/src/constants/categories.js` and `server/src/middleware/validate.js`:

* **`roads`**: Potholes, damaged asphalt, missing speed bump markings, road resurfacing.
* **`garbage`**: Overflowing waste bins, roadside dumping, uncollected municipal waste.
* **`water`**: Burst pipelines, drinking water contamination, municipal supply failures.
* **`streetlights`**: Non-functioning light poles, dark streets, broken fixtures, bare wires on poles.
* **`drainage`**: Choked storm water nullahs, open/missing sewer manholes, sewage overflow.
* **`footpaths`**: Broken paving tiles, sidewalk vendor encroachments, dumped construction debris.
* **`other`** *(Evaluation fallback)*: Out-of-scope complaints (e.g. noise pollution, property tax queries) or underspecified complaints lacking municipal context.

Allowed priority levels: `low`, `medium`, `high`, `urgent`.

---

## 4. Benchmark Dataset & Labeling Guidelines

The development benchmark (`dataset/benchmark_cases.json`) contains **28 curated cases**:
* **Distribution by Category:** `drainage` (5), `roads` (4), `garbage` (4), `water` (4), `streetlights` (4), `footpaths` (4), `other` (3).
* **Distribution by Priority:** `low` (9), `high` (8), `medium` (6), `urgent` (5).
* **Composition:**
  * 15 clear baseline complaints.
  * 6 Indian English expressions (`khaddas`, `kachra`, `nullah`, `fused bulb`, etc.).
  * 3 safety-critical cautious cases (bare live wires, open manholes, bio-waste).
  * 1 composite/ambiguous case (road flooded due to choked drainage gutter).
  * 2 out-of-scope queries (noise complaint, property tax inquiry).
  * 1 noisy/vague complaint (*"very bad situation someone help it smells terrible"*).

---

## 5. Benchmark Limitations & Operational Notes

1. **Development Benchmark Scope:** The 28 cases provide clear directional comparison across edge cases, prompt adherence, and formatting. However, it is **not** a statistically exhaustive or demographically representative sample of all real-world municipal complaints.
2. **Preliminary Findings:** These results are preliminary development benchmarks. They should not be interpreted as definitive proof of production readiness.
3. **Hardware-Dependent Latency:** All reported latencies reflect the host machine's local CPU/GPU utilization during inference and will vary when deployed on dedicated cloud instances.
4. **Production Model Configuration:** Final model selection should balance category precision, priority calibration, memory footprint, and concurrency targets. The final configuration decision remains with the project team.
