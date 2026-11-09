# CivicSense — Phase 7 Deliverable 5: Comparative Experiment Results (Remediated Edition)

**Document Status:** REMEDIATED & RECLASSIFIED  
**Date:** November 2026  
**Evaluation Set:** `CivicEval-II` ($N=240$) — Parameterized Synthetic Benchmark  
**Results Artifact Path:** [`ai-services/evaluation/reports/phase_7_comparative_results.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_comparative_results.json)  
**Raw Case Predictions:** [`ai-services/evaluation/reports/phase_7_raw_predictions.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_raw_predictions.json)  

---

## 1. Master Comparative Performance Matrix

```
┌────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────┐
│                              CIVICSENSE PHASE 7 COMPARATIVE RESULTS MATRIX (CivicEval-II, N=240)                       │
├────┬─────────────────────────────┬─────────────┬───────────┬──────────┬────────────┬───────────┬──────────┬────────────┤
│ ID │ Model Name                  │ FLR (95% CI)│ Recall@1  │ Recall@1 │ Action Acc │ Auto Rate │ Auto Prec│ Latency p95│
│    │                             │ [N=200]     │ Cond [40] │ E2E [40] │ [N=240]    │ [N=240]   │          │ (ms)       │
├────┼─────────────────────────────┼─────────────┼───────────┼──────────┼────────────┼───────────┼──────────┼────────────┤
│ B1 │ Classical TF-IDF + Cosine   │ 29.5% [24%] │ 70.0%     │ 70.0%    │ 70.0%      │ 86.3%     │ 67.2%    │ 0.8 ms     │
│ B2 │ Okapi BM25 Lexical Search   │ 56.0% [49%] │ 67.5%     │ 67.5%    │ 53.3%      │ 100.0%    │ 53.3%    │ 0.1 ms     │
│ B3 │ Uncalibrated SBERT Bi-Enc   │ 0.0% [1.9%] │ 80.0%     │ 80.0%    │ 83.3%      │ 68.3%     │ 91.5%    │ 31.5 ms    │
│ B4 │ Semantic-Only Ablation      │ 0.0% [1.9%] │ 80.0%     │ 80.0%    │ 83.3%      │ 68.3%     │ 91.5%    │ 31.7 ms    │
│ B5 │ Geospatial-Only Ablation    │ 20.0% [15%] │ 100.0%    │ 100.0%   │ 76.7%      │ 75.0%     │ 77.8%    │ 0.01 ms    │
│ B6 │ ST-DBSCAN Clustering        │ 25.0% [20%] │ 100.0%    │ 100.0%   │ 76.7%      │ 97.5%     │ 78.6%    │ 0.01 ms    │
│ B7 │ Static Weighted Fusion      │ 0.0% [1.9%] │ 100.0%    │ 100.0%   │ 84.2%      │ 75.8%     │ 98.9%    │ 108.0 ms   │
│ B8 │ Multimodal w/o 75m Gate     │ 0.0% [1.9%] │ 92.5%     │ 92.5%    │ 83.3%      │ 42.9%     │ 100.0%   │ 16.3 ms    │
│ B9 │ Status-Quo Human Review     │ 0.0% [1.9%] │ N/A       │ N/A      │ 83.3%      │ 0.0%      │ 100.0%   │ 0.0 ms     │
│ CS │ CivicSense Complete System  │ 0.0% [1.9%] │ 92.5%     │ 92.5%    │ 83.3%      │ 2.5%      │ 100.0%   │ 15.4 ms    │
└────┴─────────────────────────────┴─────────────┴───────────┴──────────┴────────────┴───────────┴──────────┴────────────┘
```

---

## 2. Decoupling Ranking Retrieval from Autonomous Triage Decisions

A critical finding of the independent audit is the distinction between **Candidate Ranking (Information Retrieval)** and **Autonomous Decision Policy (Municipal Triage)**:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                                 DECISION ROUTING DISTRIBUTIONS (N=240)                           │
├────┬─────────────────────────────┬────────────────────┬─────────────────────┬────────────────────┤
│ ID │ Model Name                  │ ATTACH_TO_EXISTING │ MANUAL_REVIEW_REQ   │ CREATE_NEW_INCIDENT│
├────┼─────────────────────────────┼────────────────────┼─────────────────────┼────────────────────┤
│ B1 │ Classical TF-IDF + Cosine   │ 86 (35.8%)         │ 33 (13.8%)          │ 121 (50.4%)        │
│ B2 │ Okapi BM25 Lexical Search   │ 152 (63.3%)        │ 0 (0.0%)            │ 88 (36.7%)         │
│ B3 │ Uncalibrated SBERT Bi-Enc   │ 0 (0.0%)           │ 76 (31.7%)          │ 164 (68.3%)        │
│ B4 │ Semantic-Only Ablation      │ 0 (0.0%)           │ 76 (31.7%)          │ 164 (68.3%)        │
│ B5 │ Geospatial-Only Ablation    │ 64 (26.7%)         │ 60 (25.0%)          │ 116 (48.3%)        │
│ B6 │ ST-DBSCAN Clustering        │ 84 (35.0%)         │ 6 (2.5%)            │ 150 (62.5%)        │
│ B7 │ Static Weighted Fusion      │ 2 (0.8%)           │ 58 (24.2%)          │ 180 (75.0%)        │
│ B8 │ Multimodal w/o 75m Gate     │ 0 (0.0%)           │ 137 (57.1%)         │ 103 (42.9%)        │
│ B9 │ Status-Quo Human Review     │ 0 (0.0%)           │ 240 (100.0%)        │ 0 (0.0%)           │
│ CS │ CivicSense Complete System  │ 0 (0.0%)           │ 234 (97.5%)         │ 6 (2.5%)           │
└────┴─────────────────────────────┴────────────────────┴─────────────────────┴────────────────────┘
```

### 2.1. The CivicSense 2.5% Autonomous Rate Explained
- **Conditional Recall@1 (92.5%):** In 37 out of 40 duplicate cases, CivicSense correctly placed the true parent at Rank 1 of the candidate pool. This demonstrates superior ranking capability over Okapi BM25 ($67.5\%$).
- **Autonomous Duplicate Attachment (0.0%):** Because `SimilarityEngine` defaulted to `backend="tfidf"` weights during evaluation, composite similarity scores on true duplicates peaked at $0.6830$ (mean $0.6107$), falling short of the $0.75$ threshold required for autonomous merging.
- **Triage Reality:** CivicSense executed **zero autonomous duplicate merges (`ATTACH_TO_EXISTING = 0`)**. All 40 duplicates were routed to `MANUAL_REVIEW_REQUIRED`.
- **Autonomous Precision (100.0%):** CivicSense made exactly 6 autonomous decisions across all 240 cases, all 6 being `CREATE_NEW_INCIDENT` on non-duplicate cases where novel creation is an acceptable safe action ($6 / 6 = 100.0\%$).
- **Scientific Takeaway:** CivicSense operates as a **human recommendation assistant**, deferring $97.5\%$ of decisions to human dispatchers with pre-ranked candidate recommendations, rather than an autonomous dispatch agent.

---

## 3. Stage A Candidate Generation Scope Limitations

- In `CivicEval-II`, candidate pools were synthesized on a per-case basis with 9 to 14 candidates.
- The maximum pool size was **12 candidates**; no pool ever reached the 20-candidate capacity limit.
- Therefore, the reported candidate-generation recall of $\text{Recall@20}_{\text{gen}} = 100.00\%$ is an artifact of this synthetic per-case generator, not a validation of retrieval under realistic city-wide candidate density.

---
*Certified by AI Research Audit & Remediation Panel — CivicSense Project, November 2026.*
