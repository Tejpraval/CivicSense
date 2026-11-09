# CivicSense — Phase 7 Deliverable 9: Final Research Report (Remediated Edition)

**Working Title:** *An AI-Assisted Geospatial Framework for Intelligent Municipal Grievance Deduplication, Incident Detection, and Human-in-the-Loop Triage*  
**Authors:** CivicSense AI Research & Evaluation Engineering Group  
**Status:** REMEDIATED & RECLASSIFIED (SYNTHETIC BENCHMARK PIPELINE VALIDATED; EMPIRICAL EVALUATION PENDING)  
**Date:** November 2026  
**Primary Artifacts:**  
- Dataset: [`ai-services/evaluation/dataset/civic_eval_ii/`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_ii/)  
- Comparative Results: [`ai-services/evaluation/reports/phase_7_comparative_results.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_comparative_results.json)  
- Statistical Tests: [`ai-services/evaluation/reports/phase_7_statistical_tests.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_statistical_tests.json)  
- Raw Case Predictions: [`ai-services/evaluation/reports/phase_7_raw_predictions.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/reports/phase_7_raw_predictions.json)  

---

## 1. Abstract

Municipal 311 systems process millions of citizen grievance reports annually, suffering from severe report duplication, fragmented work orders, and labor-intensive manual dispatch. While automated deduplication promises operational efficiency, erroneous duplicate linkages prematurely close active complaints and misdirect municipal crews. 

In this work, we present **CivicSense**, an AI-assisted multi-signal geospatial framework for high-consequence municipal grievance triage. CivicSense integrates dense semantic text representations (`all-MiniLM-L6-v2`), Haversine distance decay, category taxonomy validation, exponential temporal decay, and dynamic weight redistribution with a hard 75-meter spatial safety gate.

To benchmark this architecture against prior literature without data leakage from earlier phases, we construct **`CivicEval-II`** ($N=240$), a parameterized synthetic benchmark modeling metropolitan civic intake across Chicago, San Francisco, and New York City. We evaluate CivicSense against nine comparative baselines (B1–B9), including classical TF-IDF, Okapi BM25, uncalibrated SBERT, spatial-only matching, ST-DBSCAN clustering, and static linear fusion.

Our single-pass comparative experiments demonstrate that CivicSense achieves **$92.5\%$ Conditional Recall@1** on duplicate candidate ranking, outperforming classical Okapi BM25 keyword search ($67.5\%$) with statistical significance under Holm-Bonferroni family-wise error rate control ($p = 0.00317$, $\alpha_{\text{adj}} = 0.0100$). Crucially, CivicSense maintains an observed **$0.0\%$ False-Link Rate** ($0 / 200$, 95% Clopper-Pearson CI $[0.00\%, 1.83\%]$), whereas unconstrained baselines suffer catastrophic failures: BM25 falsely merges $56.0\%$ of non-duplicates, and geospatial-only matching falsely merges $100.0\%$ of co-located distinct defects ($p = 2.98 \times 10^{-58}$). 

Importantly, CivicSense operates primarily as an **AI-assisted recommendation tool** rather than an autonomous dispatch agent: it routed **$97.5\%$ of cases (234 / 240)** to human review with pre-ranked candidate recommendations, executing **$0.0\%$ autonomous duplicate merges** and maintaining $100.0\%$ autonomous precision on novel incident creations ($6 / 6 = 2.5\%$).

---

## 2. Research Integrity Disclosure & Scope Boundaries

> [!IMPORTANT]
> **Independent Audit Findings (November 3, 2026):**
> 1. **Synthetic Nature of CivicEval-II:** All 240 cases in `CivicEval-II` were generated from domain template dictionaries and mathematical coordinate formulas rather than direct open data portal ingestion.
> 2. **Algorithmic Proxy Annotations:** The 3-rater consensus labels in `civic_eval_ii_annotations.json` were generated programmatically to test the adjudication schema. Genuine empirical inter-rater reliability requires true independent human annotation, which is scheduled for the upcoming **`CivicEval-III`** empirical study.
> 3. **Candidate Pool Mini-Pools:** Candidate pools in `CivicEval-II` contained at most 12 candidates per case. Retrieval under large-scale, city-wide candidate clutter remains to be evaluated on `CivicEval-III`.

---

## 3. Validated Comparative Scientific Findings

Despite the synthetic nature of the benchmark, the comparative algorithmic relationships across paradigms are computationally verified from raw predictions:

1. **Multimodal Ranking Superiority:** Combining text, coordinates, category, and time achieves $92.5\%$ top-1 ranking recall on duplicates, significantly exceeding BM25 keyword matching ($67.5\%$, $p = 0.00317$).
2. **Dense Semantic Directional Advantage:** SBERT dense embeddings alone achieve $80.0\%$ top-1 recall vs BM25 $67.5\%$ (6 wins vs 1 win, McNemar exact $p = 0.0625$). Under strict Holm-Bonferroni control ($\alpha_{\text{adj}} = 0.0125$), it is qualified as a directional empirical advantage rather than a confirmatory proof.
3. **Single-Modality Catastrophic Failure:**
   - Lexical keyword search (BM25) falsely merges $56.0\%$ of non-duplicates ($112 / 200$) due to vocabulary ubiquity.
   - Physical proximity alone falsely merges $100.0\%$ of co-located distinct civic complaints ($25 / 25$, $p < 10^{-57}$).
4. **Calibration Drift Robustness (H7):** Post-hoc Isotonic Regression calibration demonstrates stability between natural-modeled and synthetic challenge cohorts ($\Delta \text{ECE} = -0.025$, 95% bootstrap CI $[-0.1190, +0.0752]$, $p = 0.7030$).
5. **Real-Time Latency:** CivicSense achieves $12.23\text{ ms}$ mean and $15.35\text{ ms}$ p95 inference latency, meeting municipal intake SLAs.

---

## 4. Path Forward: The CivicEval-III Empirical Program

To complete the transition from a validated synthetic framework to an empirically grounded peer-reviewed contribution:
1. **CivicEval-III Acquisition:** Ingest authentic service requests directly from Chicago 311, DataSF, and NYC 311 open data API portals, preserving raw administrative payloads and genuine parent linkages.
2. **Human Expert Annotation:** Execute the double-blind 3-annotator protocol on 240 authentic cases, computing true empirical Fleiss' Kappa.
3. **Large-Scale Candidate Pools:** Query candidates from a shared city-wide database of 10,000+ open records to rigorously evaluate Stage A candidate retrieval and the 20-candidate capacity cap.

---
*Certified by AI Research Audit & Remediation Panel — CivicSense Project, November 2026.*
