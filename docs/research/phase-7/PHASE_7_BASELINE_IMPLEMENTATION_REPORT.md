# CivicSense — Phase 7 Deliverable 3: Baseline Implementation & Tuning Report

**Document Status:** FROZEN & SEALED  
**Date:** November 2026  
**Implementation Source:** [`ai-services/evaluation/scripts/run_phase_7_baselines.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/run_phase_7_baselines.py)  
**Tuning Report Path:** [`ai-services/evaluation/reports/phase_7_dev_tuning_report.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_dev_tuning_report.json)  

---

## 1. Unified Interface Contract

To ensure strict experimental equivalence and prevent data leaks, all nine comparative baselines (B1–B9) and the CivicSense complete system (CS) were implemented under a common abstract interface:

```python
class BaseTriageModel(ABC):
    def __init__(self, model_id: str, name: str):
        self.model_id = model_id
        self.name = name

    @abstractmethod
    def predict(
        self,
        target_report: Dict[str, Any],
        candidate_pool: List[Dict[str, Any]]
    ) -> Dict[str, Any]:
        """
        Returns:
            - decision: 'ATTACH_TO_EXISTING' | 'MANUAL_REVIEW_REQUIRED' | 'CREATE_NEW_INCIDENT'
            - top_candidate_id: str or None
            - score: float [0.0, 1.0]
            - latency_ms: float
        """
        pass
```

Every model receives identical frozen candidate arrays ($\mathcal{C}_{\text{pool}}, K \le 20$) pre-computed by the operational spatial-temporal filter. No model is permitted to query the underlying database or ground-truth labels dynamically.

---

## 2. Baseline Model Specifications & Mathematical Formulations

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               MASTER COMPARATIVE BASELINE TAXONOMY                               │
├──────┬────────────────────────────────┬───────────────────────────────┬──────────────────────────┤
│ ID   │ Model Name                     │ Representation / Architecture │ Primary Parameters       │
├──────┼────────────────────────────────┼───────────────────────────────┼──────────────────────────┤
│ B1   │ Classical TF-IDF + Cosine      │ Sparse n-gram TF-IDF (1, 2)   │ tau_a = 0.55, tau_r = 0.3│
│ B2   │ Okapi BM25 Lexical             │ Inverted Index BM25 (Robertson)│ k1 = 1.5, b = 0.75       │
│ B3   │ Uncalibrated SBERT Bi-Encoder  │ Dense 384d `all-MiniLM-L6-v2`  │ cutoffs = [0.75, 0.50]   │
│ B4   │ Semantic-Only Ablation         │ Dense SBERT (Distance Ignored)│ d_max = infinity         │
│ B5   │ Geospatial-Only Ablation       │ Haversine Proximity (No Text) │ [25m attach, 75m review] │
│ B6   │ ST-DBSCAN Clustering           │ Density Reachability (Ester)  │ eps1 = 50m, eps2 = 7 days│
│ B7   │ Static Weighted Fusion         │ Fixed Linear Weights (No Redist) text=0.35, geo=0.30...  │
│ B8   │ Multimodal w/o 75m Gate        │ CivicSense without 75m Ceiling│ spatial gate disabled    │
│ B9   │ Status-Quo Human Review        │ 100% Manual Review Reference  │ zero automated triage    │
│ CS   │ CivicSense Complete System     │ Dynamic Weight Redistribution │ 75m gate, calibrated prob│
└──────┴────────────────────────────────┴───────────────────────────────┴──────────────────────────┘
```

### 2.1. B1: Classical TF-IDF + Cosine Similarity
- **Representation:** Sparse term frequency-inverse document frequency vectors with sublinear TF scaling: $\text{tf-idf}(t, d) = (1 + \log \text{tf}) \times \log \frac{1 + N}{1 + \text{df}} + 1$.
- **N-gram Range:** Unigrams and bigrams $(1, 2)$ fitted strictly on the $N=240$ Development partition.
- **Decision Policy:** If $\cos(\mathbf{q}, \mathbf{d}) \ge \tau_a = 0.55 \implies \text{ATTACH}$; if $\ge \tau_r = 0.30 \implies \text{REVIEW}$; else $\text{CREATE}$.

### 2.2. B2: Pure Okapi BM25 Lexical Search (Robertson et al., 1995)
- **Score Equation:**
  $$\text{BM25}(D, Q) = \sum_{q \in Q} \text{IDF}(q) \cdot \frac{f(q, D) \cdot (k_1 + 1)}{f(q, D) + k_1 \cdot \left(1 - b + b \cdot \frac{|D|}{\text{avgdl}}\right)}$$
- **Hyperparameters:** $k_1 = 1.5$ (term saturation), $b = 0.75$ (length normalization), vocabulary fitted on Development partition.
- **Decision Policy:** Min-max normalized scores mapped to $\tau_a = 0.65, \tau_r = 0.35$.

### 2.3. B3: Uncalibrated SBERT Dense Bi-Encoder
- **Architecture:** Pretrained `all-MiniLM-L6-v2` (6-layer, 384-dimensional dense Transformer bi-encoder, mean pooling).
- **Text Similarity:** Pairwise cosine similarity $\cos(\mathbf{e}_t, \mathbf{e}_c)$.
- **Decision Policy:** $\text{ATTACH}$ if $\cos \ge 0.75$ and $d \le 75.0\text{m}$; $\text{REVIEW}$ if $\cos \ge 0.50$; else $\text{CREATE}$.

### 2.4. B4: Semantic-Only Ablation (Spatial & Temporal Gating Disabled)
- **Architecture:** Identical to B3 SBERT dense bi-encoder, but **completely disables geospatial and temporal filters** ($d_{\max} = \infty, \Delta t = \infty$).
- **Purpose:** Hypothesizes that semantic similarity alone is insufficient to prevent cross-city false linkages.

### 2.5. B5: Geospatial-Only Ablation (Semantic & Category Signals Disabled)
- **Architecture:** Triage based exclusively on physical Haversine distance:
  $$s_{\text{geo}} = \max\left(0, 1 - \frac{d}{75.0}\right)$$
- **Decision Policy:** $d \le 25.0\text{m} \implies \text{ATTACH}$; $25.0\text{m} < d \le 75.0\text{m} \implies \text{REVIEW}$; $d > 75.0\text{m} \implies \text{CREATE}$.
- **Purpose:** Tests whether physical proximity alone falsely merges co-located distinct complaints (e.g. pothole vs streetlight).

### 2.6. B6: ST-DBSCAN Spatiotemporal Clustering (Birant & Kut, 2007)
- **Parameters:** Spatial neighborhood radius $\varepsilon_1 = 50.0\text{m}$, temporal neighborhood window $\varepsilon_2 = 7.0\text{ days}$.
- **Decision Policy:** Core cluster point ($d \le \varepsilon_1, \Delta t \le \varepsilon_2$) routes to $\text{ATTACH}$; boundary point ($d \le 1.5\varepsilon_1, \Delta t \le 1.5\varepsilon_2$) routes to $\text{REVIEW}$; noise routes to $\text{CREATE}$.
- **Purpose:** Evaluates whether density reachability produces transitive corridor chaining errors along arterial avenues.

### 2.7. B7: Static Weighted Fusion (Dynamic Redistribution Disabled)
- **Architecture:** Fixed linear combination:
  $$S_{\text{static}} = 0.35 s_{\text{text}} + 0.30 s_{\text{geo}} + 0.15 s_{\text{cat}} + 0.10 s_{\text{time}}$$
- **Missing Telemetry Handling:** If a modality is absent (e.g. missing coordinates), its component score evaluates to $0.0$, without renormalizing remaining weights.
- **Purpose:** Tests whether dynamic weight redistribution is necessary under degraded sensor intake (H5).

### 2.8. B8: Multimodal Fusion w/o 75m Distance Gate
- **Architecture:** Full multi-signal scoring (text, space, category, time, dynamic redistribution), but **removes the hard 75m physical cutoff**.
- **Purpose:** Evaluates whether composite scoring without an explicit distance gate creates false linkages at distances between $76\text{m}$ and $120\text{m}$ (H6).

### 2.9. B9: Human-Review Status Quo Reference
- **Architecture:** Pure manual dispatch reference. 100% of incoming tickets are routed to `MANUAL_REVIEW_REQUIRED`. Autonomous decision rate = $0.0\%$, False Link Rate = $0.0\%$.

### 2.10. CS: CivicSense Complete System (Production Architecture)
- **Architecture:** Full multimodal fusion combining:
  1. Dense SBERT semantic embeddings with LRU caching.
  2. Haversine distance decay with Null Island $[0,0]$ rejection.
  3. Dynamic weight redistribution across available signals.
  4. Hard 75m physical distance safety gate.
  5. Category compatibility validation ($s_{\text{cat}} \ge 0.50$).
  6. Calibrated post-hoc selective classification probability.

---

## 3. Development Partition Tuning & Calibrator Freezing

In accordance with strict double-blind evaluation protocols:
1. **TF-IDF & BM25 Tuning:** Vocabulary and document frequencies were fitted exclusively on Partition 1 (Development, $N=240$). No text from `CivicEval-II` was observed during vocabulary construction.
2. **Calibrator Freezing:** The Isotonic Regression calibrator (`frozen_isotonic_calibrator.joblib`, SHA-256 `e2d1e4da...`) was pre-fitted on Partition 2 (Calibration, $N=120$) and held immutable.
3. **Execution Manifest:** Baseline configurations and hyperparameters were serialized to `phase_7_dev_tuning_report.json` prior to evaluating `CivicEval-II`.

---
*Signed and Certified by AI Evaluation Engineering Team — CivicSense Project, November 2026.*

