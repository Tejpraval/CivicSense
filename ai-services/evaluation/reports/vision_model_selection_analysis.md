# CivicSense Phase 4A — Milestone 4.3: Vision Model Selection Analysis Report

**Evaluation Date**: 2026-09-22  
**Branch**: `feature/vision-ai-evaluation`  
**Dataset**: 50 Real Civic Issues Pilot Dataset (`vision_pilot_cases.json`)  
**Hardware Environment**: NVIDIA GeForce RTX 4060 Laptop GPU (8,188 MiB VRAM), 16 GB RAM  
**Serving Engine**: Ollama v0.34.2  

---

## 1. Executive Summary & Recommendation

Across the three candidate Vision-Language Models evaluated under standardized conditions:
1. **`llava:7b` is RECOMMENDED as the Primary Production Candidate**:
   - Achieved highest **Category Macro-F1 of 0.8159** and **Relevance F1 of 0.9000** (Recall: 92.3%).
   - Demonstrates strong physical attribute extraction (4.29 attributes/case).
   - Safe operating memory footprint: **6.17 GB peak VRAM** on an 8 GB GPU, preserving **~1.79 GB of safety headroom**.
   - Single failure case was an operational token truncation (`num_predict=512`), which is resolved by configuring `num_predict=768`.
2. **`qwen2.5vl:7b` is DESIGNATED as the Fallback Candidate**:
   - Demonstrated 100% structured JSON and schema reliability (50/50 cases).
   - Strong image usability assessment (82.0%).
   - However, suffers from severe false-negative conservatism (55.0% recall on relevance, Category F1 of 0.5853, collapsing on streetlights with 0.25 F1).
   - Operates with dangerous VRAM margin (**7.83 GB / 8.19 GB**, only 126 MiB free headroom on 8 GB GPUs).
3. **`qwen2.5vl:3b` is DISQUALIFIED**:
   - 48/50 cases failed under standardized full-resolution image context.
   - Attention-sink token repetition collapse (`@` token 31) triggered Ollama GBNF grammar truncation resulting in empty response bodies.

---

## 2. Benchmark Evidence Table

| Metric / Dimension | `qwen2.5vl:3b` | `qwen2.5vl:7b` | `llava:7b` |
| :--- | :--- | :--- | :--- |
| **Model Tag** | `qwen2.5vl:3b` | `qwen2.5vl:7b` | `llava:7b` |
| **Ollama Digest ID** | `fb90415cde1e` | `5ced39dfa4ba` | `8dd30f6b0cb1` |
| **On-Disk Size** | 1.9 GB | 6.0 GB | 4.7 GB |
| **In-Memory Ollama Footprint** | 3.2 GB | 5.5 GB | 4.7 GB |
| **Cases Attempted** | 50 / 50 | 50 / 50 | 50 / 50 |
| **Successful Inferences** | 2 / 50 (4.0%) | **50 / 50 (100.0%)** | 49 / 50 (98.0%) |
| **Technical Failures** | 48 / 50 (96.0%) | **0 / 50 (0.0%)** | 1 / 50 (2.0%) |
| **Failure Classification** | GBNF parser abort / token repetition | None | Token budget truncation (`num_predict=512`) |
| **Valid JSON Rate (Overall)** | 4.0% | **100.0%** | 98.0% (100.0% of completed) |
| **Schema Conformance (Overall)** | 4.0% | **100.0%** | 98.0% (100.0% of completed) |
| **Relevance Accuracy** | 4.0% | 64.0% | **83.7%** |
| **Relevance Precision** | 100.0% *(on 2 cases)* | **100.0%** | 87.8% |
| **Relevance Recall** | 4.0% | 55.0% | **92.3%** |
| **Relevance F1** | 0.0769 | 0.7097 | **0.9000** |
| **Category Macro-F1** | 0.0381 | 0.5853 | **0.8159** |
| **Category Accuracy** | 4.0% | 58.0% | **81.6%** |
| **Contradiction Precision** | 0.0000 | 25.0% | **35.7%** |
| **Contradiction Recall** | 0.0000 | **66.7%** | 62.5% |
| **Contradiction F1** | 0.0000 | 0.3636 | **0.4545** |
| **Usability Accuracy** | 4.0% | **82.0%** | 51.0% |
| **Avg Attributes Extracted** | 0.06 | 3.36 | **4.29** |
| **P50 Latency** | 3,450.5 ms *(early abort)* | **11,211.3 ms** | 11,510.3 ms |
| **P90 Latency** | 4,680.1 ms *(early abort)* | **12,219.9 ms** | 12,702.1 ms |
| **P95 Latency** | 5,165.9 ms *(early abort)* | **12,919.5 ms** | 13,940.4 ms |
| **Mean Latency** | 3,794.0 ms *(early abort)* | **11,244.2 ms** | 11,637.6 ms |
| **Total Benchmark Runtime** | 189.70 s (~3.16 min) | **562.21 s (~9.37 min)** | 583.14 s (~9.72 min) |
| **Peak VRAM Used** | ~5.3 GB | 7.83 GB | **6.17 GB** |
| **VRAM Safety Margin (8 GB GPU)** | ~2.9 GB | **~126 MiB (Critical)** | **~1.79 GB (Safe)** |
| **GPU Compute Offload** | 100% GPU | 100% GPU | 100% GPU |

---

## 3. Detailed Per-Category Breakdown

| Category | Ground Truth Count | `qwen2.5vl:7b` F1 | `llava:7b` F1 | `llava:7b` Precision | `llava:7b` Recall |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **`garbage`** | 6 | 0.9091 | **1.0000** | 1.0000 | 1.0000 |
| **`footpaths`** | 6 | 0.6000 | **0.9091** | 1.0000 | 0.8333 |
| **`roads`** | 9 | 0.5556 | **0.8571** | 0.7500 | 1.0000 |
| **`streetlights`** | 7 | 0.2500 | **0.8571** | 0.7500 | 1.0000 |
| **`water`** | 7 | 0.6000 | **0.8571** | 0.8571 | 0.8571 |
| **`drainage`** | 7 | 0.6667 | **0.7692** | 0.8333 | 0.7143 |
| **`other`** | 8 | **0.5161** | 0.4615 | 0.6000 | 0.3750 |
| **Macro Average** | **50** | **0.5853** | **0.8159** | — | — |

---

## 4. CivicSense Architectural Alignment

In the CivicSense platform architecture:
- Vision AI operates strictly as an evidentiary perception assistant.
- It supplies:
  - Factual visual scene descriptions
  - Evidence relevance assessment
  - Observable issue and defect extraction
  - Physical attribute tagging
  - Image quality and usability flags
  - Report text vs image contradiction detection
- It must **NEVER**:
  - Determine report priority
  - Automatically route tickets to authorities
  - Override citizen-selected category
  - Approve or reject citizen submissions
  - Make automated closed-loop decisions without human review

`llava:7b` aligns with this design by providing high-recall visual detection (92.3%), ensuring civic hazards are brought to the attention of municipal officers rather than silenced by false-negative conservatism.

---

## 5. Suggested Production Configuration

```python
PRODUCTION_VISION_CONFIG = {
    "model": "llava:7b",
    "format": "json",
    "options": {
        "temperature": 0.1,
        "top_p": 0.9,
        "seed": 42,
        "num_predict": 768,         # 768 tokens accommodates verbose descriptions without budget exhaustion
        "stop": ["}\n\n", "```"],
    },
    "timeout": 45.0,
}
```

---

## 6. Raw Benchmark Artifacts Reference

- **3B Benchmark Report**: `ai-services/evaluation/reports/vis-eval-20260922-042641_qwen2.5vl_3b.json`
- **7B Benchmark Report**: `ai-services/evaluation/reports/vis-eval-20260922-050624_qwen2.5vl_7b.json`
- **LLaVA 7B Benchmark Report**: `ai-services/evaluation/reports/vis-eval-20260922-052911_llava_7b.json`
- **3B Diagnostic Report**: `ai-services/evaluation/reports/diagnostic_m4_2a_results.json`
- **Dataset Ground Truth**: `ai-services/evaluation/dataset/vision_pilot_cases.json`
- **Asset Provenance**: `ai-services/evaluation/dataset/IMAGE_PROVENANCE.md`
