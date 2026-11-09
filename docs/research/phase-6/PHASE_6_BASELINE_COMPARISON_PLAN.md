# CivicSense — Phase 6: Baseline Comparison Plan
## Experimental Protocol & Design for Comparative Evaluation (Claim-Validated Edition)

**Document Status:** Complete & Scientifically Audited Experimental Specification  
**Date:** November 2026 (Audited & Reconciled)  
**Analyst Role:** Senior Academic Research Analyst  
**Research Working Title:** *"An AI-Assisted Geospatial Framework for Intelligent Municipal Grievance Deduplication, Incident Detection, and Human-in-the-Loop Triage"*  
**Repository Working Directory:** `CivicSense/docs/research/phase-6/`

---

## 1. Overview & Experimental Principles

To publish a high-impact research paper in top-tier venues (such as *ACM SIGSPATIAL*, *ACM KDD*, *IEEE TKDE*, or *Computers, Environment and Urban Systems*), CivicSense cannot simply report internal metrics on CivicEval-600. It must be quantitatively benchmarked against **standard, established academic baselines** spanning classical information retrieval, modern dense sentence embeddings, density-based spatial clustering, and ablation variants of its own pipeline.

### Core Protocol Constraints:
1. **Strict Freeze During Phase 6:** **No new experiments are executed during Phase 6.** The locked held-out partition (`held_out_test`, $N=240$), frozen calibrator (`calibrator.pkl`), and production code remain 100% frozen.
2. **Dedicated Evaluation Harness:** Future baseline experiments must run on a dedicated comparison test harness (`run_baseline_comparison.py`), evaluating all models under identical split definitions, pre-registered optimization objectives, and scoring rules.
3. **Methodological Comparability:** All baselines must map their predictions to the standardized 3-class decision space (`ATTACH_TO_EXISTING`, `ESCALATE_TO_REVIEW`, `CREATE_NEW_INCIDENT`) using identical evaluation partitions:
   - *Hyperparameter Optimization Partition:* Development Split ($N=240$)
   - *Final Single-Pass Evaluation Partition:* Locked Held-Out Split ($N=240$)
4. **Standardized Evaluation Metrics:** All baselines must report identical metrics:
   - 3-Class Accuracy (%)
   - Macro-F1 Score
   - Candidate Retrieval Recall@1 (%)
   - Duplicate Recall (%)
   - False-Link Rate (FLR, %)
   - Autonomous Decision Precision (%)
   - Manual Review Rate (%)
   - P95 Latency (ms)

---

## 2. The Nine Proposed Research Baselines

```mermaid
flowchart TD
    subgraph Baselines ["The 9 Comparative Baselines"]
        B1["B1: Lexical TF-IDF + Cosine"]
        B2["B2: Probabilistic Okapi BM25"]
        B3["B3: SBERT (Uncalibrated Cosine)"]
        B4["B4: Semantic-Only Matching (Ablation)"]
        B5["B5: Geospatial-Only Matching (Ablation)"]
        B6["B6: Spatio-Temporal DBSCAN (ST-DBSCAN)"]
        B7["B7: Fixed Weighted Fusion (Static Weights)"]
        B8["B8: Multimodal Fusion w/o 75m Distance Gate"]
        B9["B9: Zero-Automation Human-Review Baseline"]
    end

    subgraph Proposed ["CivicSense Complete Framework"]
        CS["CivicSense Implemented Pipeline:<br/>Multi-modal + Dynamic Weights + 75m Gate + Isotonic Transformation"]
    end

    Baselines -->|Methodologically Comparable Evaluation| CS
```

---

### Baseline 1: Classical Lexical Matching (TF-IDF + Cosine Similarity)
- **Why It Is Relevant:** TF-IDF represents the historical industry standard for ticket classification and duplicate bug report detection (Zhang et al. 2023). It establishes whether contextual deep neural representations are actually necessary or if simple n-gram term frequencies suffice.
- **Input Features:** Cleaned citizen complaint text description only.
- **Output Decision Mapping:** Top-1 candidate cosine similarity $s_{\text{tfidf}} \in [0, 1]$.
  $$\text{Action} = \begin{cases} \text{ATTACH\_TO\_EXISTING} & \text{if } s_{\text{tfidf}} \ge \tau_{\text{attach}} \\ \text{ESCALATE\_TO\_REVIEW} & \text{if } \tau_{\text{review}} \le s_{\text{tfidf}} < \tau_{\text{attach}} \\ \text{CREATE\_NEW\_INCIDENT} & \text{if } s_{\text{tfidf}} < \tau_{\text{review}} \end{cases}$$
- **Tuning Protocol:** Grid-search thresholds $\tau_{\text{attach}}, \tau_{\text{review}} \in [0.1, 0.9]$ on Development ($N=240$) to maximize Macro-F1 subject to $\text{FLR} \le 0.50\%$.
- **What It Measures:** Pure lexical term overlap without semantic comprehension or geospatial grounding.
- **Implementation Status:** Not implemented in production; requires building `TfidfDuplicateDetector` via `scikit-learn` in the comparison harness.

---

### Baseline 2: Probabilistic Lexical Retrieval (Okapi BM25)
- **Why It Is Relevant:** Robertson & Zaragoza (2009) established BM25 as one of the most durable and competitive information retrieval baselines. Literature shows BM25 often outperforms zero-shot neural embeddings when specific named entities, physical landmarks, or street names are present.
- **Input Features:** Cleaned citizen complaint text description only.
- **Output Decision Mapping:** BM25 score against candidate pool, normalized via min-max scaling to $[0, 1]$, mapped to 3-class actions via Development-tuned thresholds.
- **Tuning Protocol:** Standard BM25 parameters ($k_1 = 1.5, b = 0.75$); score cutoffs tuned on Development ($N=240$) to maximize Macro-F1.
- **What It Measures:** Document length-normalized probabilistic lexical term saturation.
- **Implementation Status:** Not implemented in production; requires integrating `rank_bm25` in the comparison harness.

---

### Baseline 3: Uncalibrated SentenceTransformer (SBERT Cosine Baseline)
- **Why It Is Relevant:** Reimers & Gurevych (2019) demonstrated that SBERT embeddings provide state-of-the-art semantic textual similarity. Many modern civic tech prototypes directly apply SBERT with a hard heuristic threshold (e.g., $s > 0.70$) without probability calibration.
- **Input Features:** Cleaned citizen complaint text description only.
- **Output Decision Mapping:** Raw cosine similarity $s_{\text{text}} = \cos(\mathbf{e}_q, \mathbf{e}_k)$ using `all-MiniLM-L6-v2`, mapped to 3-class actions via raw cutoffs ($\tau_{\text{attach}} = 0.75, \tau_{\text{review}} = 0.50$).
- **Tuning Protocol:** Evaluated with fixed heuristic cutoffs ($0.75 / 0.50$) to directly isolate the empirical impact of post-hoc calibration.
- **What It Measures:** Raw semantic similarity performance without isotonic calibration, isolating the specific empirical contribution of post-hoc calibration.
- **Implementation Status:** Supported; can be executed via an ablation flag in `evaluate_public_benchmark.py`.

---

### Baseline 4: Unimodal Ablation A — Semantic-Only Matching
- **Why It Is Relevant:** Evaluates system performance when geographic coordinates, timestamps, and categories are completely removed, relying exclusively on calibrated text similarity.
- **Input Features:** Cleaned citizen complaint text description only ($w_{\text{text}} = 1.0, w_{\text{geo}} = 0.0, w_{\text{cat}} = 0.0, w_{\text{time}} = 0.0$).
- **Output Decision Mapping:** 3-class decision routing based on calibrated text score.
- **What It Measures:** Quantifies the precise false-positive penalty incurred when municipal tickets are linked purely by text descriptions (e.g., how many unrelated potholes in different neighborhoods are erroneously merged).
- **Implementation Status:** Supported via configuration weights in evaluation harness.

---

### Baseline 5: Unimodal Ablation B — Geospatial-Only Matching
- **Why It Is Relevant:** Evaluates system performance when text descriptions are discarded and reports are linked purely by spatial proximity ($s = s_{\text{geo}}$).
- **Input Features:** GPS coordinates only ($w_{\text{geo}} = 1.0, w_{\text{text}} = 0.0$).
- **Output Decision Mapping:** 3-class decision routing based on Haversine distance score.
- **What It Measures:** Quantifies the false-link risk of pure spatial co-location (e.g., a pothole and a streetlight outage occurring at the same intersection).
- **Implementation Status:** Supported via configuration weights in evaluation harness.

---

### Baseline 6: Spatial Density Clustering (ST-DBSCAN)
- **Why It Is Relevant:** Birant & Kut (2007) and Ester et al. (1996) represent the dominant spatial clustering paradigm in urban informatics literature.
- **Input Features:** Coordinates, timestamps, and canonical categories.
- **Output Decision Mapping:** Density-connected cluster assignment. Points within the same cluster are mapped to `ATTACH_TO_EXISTING` (linked to the oldest report in cluster); noise points are mapped to `CREATE_NEW_INCIDENT`.
- **Tuning Protocol:** Spatial radius $\epsilon_1 \in [25\text{m}, 100\text{m}]$ and temporal window $\epsilon_2 \in [1\text{d}, 14\text{d}]$ tuned on Development ($N=240$) to minimize cluster impurity.
- **What It Measures:** Batch-level density reachability clustering, specifically measuring the prevalence of the corridor chaining problem along continuous streets.
- **Implementation Status:** Not implemented in production; requires building an `ST-DBSCAN` pipeline in the comparison harness.

---

### Baseline 7: Fixed Weighted Multimodal Fusion (Static Baseline)
- **Why It Is Relevant:** Standard multimodal systems use static fusion weights ($w = [0.55, 0.25, 0.15, 0.05]$) without dynamic weight redistribution.
- **Input Features:** Full multimodal feature vector (text, coordinates, category, timestamp).
- **Output Decision Mapping:** Composite score computed with static weights; missing modalities set to $0.0$ without normalizing surviving weights.
- **What It Measures:** The failure mode of static weights when citizen reports have missing telemetry (e.g., missing GPS coordinates).
- **Implementation Status:** Supported by disabling `redistribute_weights_if_missing()` in a dedicated comparison harness.

---

### Baseline 8: Multimodal Fusion Without Distance Safety Gate
- **Why It Is Relevant:** Isolates the exact contribution of the conservative $75.0\text{m}$ distance safety ceiling. The model uses full multimodal fusion and dynamic weights, but omits the step-function distance cutoff.
- **Input Features:** Full multimodal feature vector.
- **Output Decision Mapping:** Same composite scoring and calibration, but `duplicateMaxDistanceMeters` set to $\infty$.
- **What It Measures:** The exact increase in false-link rate along urban corridors (e.g., whether `CE-AMB-0202` at $89.0\text{m}$ is auto-linked).
- **Implementation Status:** Supported by setting distance ceiling to $\infty$ in comparison configuration.

---

### Baseline 9: Zero-Automation / Human-Review-Only Baseline
- **Why It Is Relevant:** Represents current standard operating procedure in municipal call centers: 100% of incoming tickets are manually inspected and dispatched by human caseworkers.
- **Input Features:** Raw citizen reports.
- **Output Decision Mapping:** 100% of tickets routed to `ESCALATE_TO_REVIEW`.
- **What It Measures:** The theoretical upper-bound baseline for administrative triage workload (100% review rate, 0% automated links, 0% automated false links).
- **Epistemic Qualification on Labor Savings:**
  - In earlier drafts, Baseline 9 was used to claim quantified "municipal labor savings."
  - **Correction:** We possess no empirical time-motion study or caseworker interaction data. Reviewing AI-generated action proposals may introduce cognitive friction or automation bias (Alon-Barkat & Busuioc 2023).
  - Therefore, Baseline 9 must be framed as an **administrative reference baseline measuring decision delegation volume ($56.67\%$ autonomous resolution rate)**, NOT an empirical claim of quantified municipal cost savings.

---

## 3. Comparative Evaluation Protocol Specification

When authorized in a future experimental phase, the comparison experiments must adhere to the following specification table:

| Baseline ID | Model / Algorithm | Input Modalities | Optimization Split | Evaluation Split | Primary Evaluated Capability |
| :---: | :--- | :--- | :---: | :---: | :--- |
| **B1** | TF-IDF + Cosine | Text description only | Development ($N=240$) | Held-Out ($N=240$) | Tests necessity of dense contextual embeddings |
| **B2** | Okapi BM25 | Text description only | Development ($N=240$) | Held-Out ($N=240$) | Tests probabilistic term frequency matching |
| **B3** | SBERT (Uncalibrated) | Text description only | Zero-shot ($\tau = 0.75$) | Held-Out ($N=240$) | Isolates empirical effect of post-hoc calibration |
| **B4** | Semantic-Only Matching | Text description only | Development ($N=240$) | Held-Out ($N=240$) | Measures spatial false-positive penalty |
| **B5** | Geospatial-Only Matching | GPS Coordinates only | Development ($N=240$) | Held-Out ($N=240$) | Measures categorical false-positive penalty |
| **B6** | ST-DBSCAN Clustering | Space + Time + Category | Development ($N=240$) | Held-Out ($N=240$) | Evaluates corridor chaining vs. candidate pooling |
| **B7** | Fixed Weighted Fusion | Text + Space + Time + Cat | Static weights | Held-Out ($N=240$) | Tests degradation under missing telemetry |
| **B8** | Fusion w/o 75m Distance Gate | Text + Space + Time + Cat | Development ($N=240$) | Held-Out ($N=240$) | Quantifies corridor false-link elimination |
| **B9** | Human-Review-Only Baseline | 100% Human Triage | N/A (Standard practice) | Held-Out ($N=240$) | Administrative reference for decision volume |
| **Proposed** | **CivicSense Complete System** | **Text + Space + Time + Cat** | **Frozen Stage 3.3** | **Held-Out ($N=240$)** | **Complete safety-constrained framework** |

---

## 4. Pre-Registered Hypotheses for Future Benchmark Trials

Based on literature findings, we pre-register our scientific hypotheses regarding baseline behavior:

$$\begin{aligned}
\text{FLR}(\text{B4: Semantic-Only}) &\gg \text{FLR}(\text{CivicSense}) \quad &&\text{[Text alone falsely merges co-occurring issues across town]} \\
\text{FLR}(\text{B5: Geo-Only}) &\gg \text{FLR}(\text{CivicSense}) \quad &&\text{[Space alone falsely merges different issues at same corner]} \\
\text{FLR}(\text{B8: No Distance Gate}) &> \text{FLR}(\text{CivicSense}) \quad &&\text{[Corridor probes at } 80\text{m}-165\text{m}\text{ will be falsely auto-linked]} \\
\text{Recall}(\text{B7: Static Weights}) &< \text{Recall}(\text{CivicSense}) \quad &&\text{[Missing telemetry suppresses un-normalized composite scores]} \\
\text{Latency}(\text{B6: ST-DBSCAN}) &\gg \text{Latency}(\text{CivicSense}) \quad &&\text{[Batch density reachability scales poorly vs. candidate pooling]}
\end{aligned}$$
