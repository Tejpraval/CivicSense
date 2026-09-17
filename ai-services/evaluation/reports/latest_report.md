# CivicSense — Phase 2: AI Model Evaluation Report

**Execution Timestamp:** `2026-09-18T00:31:57.763893`  
**Ollama Endpoint:** `http://localhost:11434`  
**Dataset Cases Evaluated:** `28`  
**Mode:** `Full Benchmark`  

## 1. Executive Summary & Model Comparison

| Model | Param Size | Cat. Accuracy | Macro-F1 | Schema Valid | Priority Agree | Mean Latency | p95 Latency |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **`llama3.2:3b`** | 3.2B | 96.4% | 0.956 | 100.0% | 53.6% | 2958 ms | 2967 ms |
| **`llama3:latest`** | 8.0B | 89.3% | 0.884 | 100.0% | 67.9% | 3517 ms | 3503 ms |
| **`qwen2.5-coder:7b`** | 7.6B | 92.9% | 0.924 | 100.0% | 75.0% | 3508 ms | 3549 ms |

---

## 2. Detailed Performance by Model

### Model: `llama3.2:3b`

- **API Requests:** 28 successful / 0 failed
- **Valid JSON Rate:** 100.0% (28/28)
- **Schema Compliance Rate:** 100.0% (28/28)
- **Category Accuracy:** 96.4% (27/28)
- **Macro-F1 Score:** 0.9556
- **Priority Agreement:** 53.6% (15/28)

#### Per-Category Classification Breakdown

| Category | Support | True Positives | False Positives | False Negatives | Precision | Recall | F1-Score |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `drainage` | 5 | 5 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `footpaths` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `garbage` | 4 | 4 | 1 | 0 | 0.800 | 1.000 | 0.889 |
| `other` | 3 | 2 | 0 | 1 | 1.000 | 0.667 | 0.800 |
| `roads` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `streetlights` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `water` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |

#### Notable Misclassifications

| Case ID | Expected | Predicted | Excerpt |
| :--- | :--- | :--- | :--- |
| `CASE-028` | `other` | `garbage` | Very bad situation here someone please send help immediately it smells terrible. |

---

### Model: `llama3:latest`

- **API Requests:** 28 successful / 0 failed
- **Valid JSON Rate:** 100.0% (28/28)
- **Schema Compliance Rate:** 100.0% (28/28)
- **Category Accuracy:** 89.3% (25/28)
- **Macro-F1 Score:** 0.8836
- **Priority Agreement:** 67.9% (19/28)

#### Per-Category Classification Breakdown

| Category | Support | True Positives | False Positives | False Negatives | Precision | Recall | F1-Score |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `drainage` | 5 | 5 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `footpaths` | 4 | 4 | 1 | 0 | 0.800 | 1.000 | 0.889 |
| `garbage` | 4 | 3 | 1 | 1 | 0.750 | 0.750 | 0.750 |
| `other` | 3 | 2 | 0 | 1 | 1.000 | 0.667 | 0.800 |
| `roads` | 4 | 3 | 0 | 1 | 1.000 | 0.750 | 0.857 |
| `streetlights` | 4 | 4 | 1 | 0 | 0.800 | 1.000 | 0.889 |
| `water` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |

#### Notable Misclassifications

| Case ID | Expected | Predicted | Excerpt |
| :--- | :--- | :--- | :--- |
| `CASE-003` | `roads` | `streetlights` | The speed breaker in front of the colony entrance is unpainted and not visible a... |
| `CASE-008` | `garbage` | `footpaths` | Leaf sweepings left in dry heaps along tree line. Might catch fire if someone th... |
| `CASE-028` | `other` | `garbage` | Very bad situation here someone please send help immediately it smells terrible. |

---

### Model: `qwen2.5-coder:7b`

- **API Requests:** 28 successful / 0 failed
- **Valid JSON Rate:** 100.0% (28/28)
- **Schema Compliance Rate:** 100.0% (28/28)
- **Category Accuracy:** 92.9% (26/28)
- **Macro-F1 Score:** 0.9238
- **Priority Agreement:** 75.0% (21/28)

#### Per-Category Classification Breakdown

| Category | Support | True Positives | False Positives | False Negatives | Precision | Recall | F1-Score |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `drainage` | 5 | 4 | 0 | 1 | 1.000 | 0.800 | 0.889 |
| `footpaths` | 4 | 4 | 1 | 0 | 0.800 | 1.000 | 0.889 |
| `garbage` | 4 | 4 | 1 | 0 | 0.800 | 1.000 | 0.889 |
| `other` | 3 | 2 | 0 | 1 | 1.000 | 0.667 | 0.800 |
| `roads` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `streetlights` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |
| `water` | 4 | 4 | 0 | 0 | 1.000 | 1.000 | 1.000 |

#### Notable Misclassifications

| Case ID | Expected | Predicted | Excerpt |
| :--- | :--- | :--- | :--- |
| `CASE-020` | `drainage` | `footpaths` | Drain grating near corner kerb is loose and clatters loudly whenever vehicles dr... |
| `CASE-028` | `other` | `garbage` | Very bad situation here someone please send help immediately it smells terrible. |

---

## 3. Latency & Resource Utilization

| Model | Min Latency | Median Latency | Mean Latency | p95 Latency | Completion Throughput |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `llama3.2:3b` | 2550 ms | 2763 ms | 2958 ms | 2967 ms | 16.5 tok/s |
| `llama3:latest` | 3052 ms | 3253 ms | 3517 ms | 3503 ms | 14.5 tok/s |
| `qwen2.5-coder:7b` | 3055 ms | 3203 ms | 3508 ms | 3549 ms | 13.5 tok/s |

## 4. Benchmark Limitations & Context

1. **Sample Size:** This benchmark contains a targeted development set (28 cases) designed to test category coverage, Indian English idioms, and edge cases. While sufficient for comparative model differentiation, it is not a statistically exhaustive evaluation.
2. **Local Hardware Dependency:** Inferences were executed locally on the host machine. Absolute latency values reflect host CPU/GPU utilization and may vary across production server environments.
3. **Non-destructive Evaluation:** No production models, server controllers, or database records were modified during this benchmark.
4. **Production Selection Caution:** Model selection for production should balance accuracy against memory footprint and latency targets under concurrent user loads.
