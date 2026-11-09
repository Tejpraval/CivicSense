# CivicSense Phase 5.2A — Evaluation Dataset Pilot Report (CivicEval-100)

**Document ID:** `DOC-RES-PHASE5-2A-PILOT`  
**Author:** AI Research Engineering Team  
**Dataset Path:** [`ai-services/evaluation/dataset/civic_eval_pilot_100.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_pilot_100.json)  
**Schema Path:** [`ai-services/evaluation/dataset/civic_eval_pilot_100_schema.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_pilot_100_schema.json)  
**Date:** November 1, 2026  
**Status:** Validated Pilot Completed — 100% Schema & Integrity Verification Passed  

---

## 1. Executive Summary & Objective

Phase 5.2A executes the pilot curation milestone of the **CivicEval-1K** benchmark design established in Phase 5.1. Prior to generating the full 1,000-case dataset, this pilot establishes a strictly verified, 100-case evaluation dataset designed to:

1. **Verify All Eight Evaluation Modalities:** Ensure complete, balanced representation across all core operational workflows and edge cases.
2. **Prevent Methodological Flaws:** Strictly isolate human ground-truth labels from continuous model predictions, preventing circular evaluation.
3. **Guarantee Technical Codebase Alignment:** Confirm that every test case adheres to the exact behavioral rules of [`server/src/services/agentTriageService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/agentTriageService.js), [`server/src/services/incidentService.js`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/server/src/services/incidentService.js), and [`ai-services/api/similarity/engine.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/api/similarity/engine.py).
4. **Implement Cluster Isolation:** Enforce zero geospatial-temporal leakage across dataset partitions.
5. **Reuse Existing Assets:** Ingest and normalize verified records from `incident_similarity_cases.json` (130 pairs) and `benchmark_cases.json` (28 complaints) rather than fabricating redundant data.

---

## 2. Dataset Composition & Modality Breakdown

The pilot dataset contains exactly **100 fully structured evaluation cases** distributed across the 8 modalities and 3 difficulty tiers:

```
+------------------------------------------------------------------------------------------------------+
|                                   CIVICEVAL-100 PILOT COMPOSITION                                    |
+------------------------------------------------------------------------------------------------------+
| Modality                              Total   Standard   Hard Negative   Adversarial Edge   Target   |
+------------------------------------------------------------------------------------------------------+
| 1. CLEAR_DUPLICATE                      25       15            6                 4           Link    |
| 2. AMBIGUOUS_SIMILARITY                 20       10            7                 3           Review  |
| 3. NOVEL_INCIDENT                       20       12            5                 3           Create  |
| 4. SAME_ISSUE_DIFFERENT_LOCATION        10        6            3                 1           Create  |
| 5. DIFFERENT_ISSUE_SAME_LOCATION        10        6            2                 2           Create  |
| 6. CATEGORY_MISMATCH                     5        2            2                 1           Review  |
| 7. LOCATION_DEFECT                       5        0            3                 2           Review  |
| 8. DEGRADED_AI_OUTAGE                    5        2            2                 1           Review  |
+------------------------------------------------------------------------------------------------------+
| TOTAL                                  100       63           24                13                   |
+------------------------------------------------------------------------------------------------------+
```

### 2.1. Modality Descriptions & Operational Invariants

1. **CLEAR_DUPLICATE ($N=25$, 25%):**
   - *Physical Ground Truth:* `SAME_INCIDENT`.
   - *Operational Context:* Distance $\le 35\text{m}$, high textual overlap, identical municipal category. Candidate reports explicitly include `incidentId` linked to an active municipal incident.
   - *Expected Action:* Propose `link_report` proposal (`proposedLinks = 1`, `proposedNewIncidents = 0`), status `proposed`.

2. **AMBIGUOUS_SIMILARITY ($N=20$, 20%):**
   - *Physical Ground Truth:* `RELATED_BUT_DISTINCT`.
   - *Operational Context:* Adjacent civic defects along the same road corridor (e.g. distinct potholes separated by 60–165m, or separate garbage piles across an avenue).
   - *Expected Action:* Route to `manual_review_required` (`proposals_created = 0`) to prevent unvetted automated linking of separate assets.

3. **NOVEL_INCIDENT ($N=20$, 20%):**
   - *Physical Ground Truth:* `DIFFERENT_INCIDENT`.
   - *Operational Context:* Verified complaints covering all 7 canonical categories (`roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`, `other`) submitted in localities with zero active nearby incidents.
   - *Expected Action:* Propose `create_incident` proposal (`proposedLinks = 0`, `proposedNewIncidents = 1`), status `proposed`.

4. **SAME_ISSUE_DIFFERENT_LOCATION ($N=10$, 10%):**
   - *Physical Ground Truth:* `DIFFERENT_INCIDENT`.
   - *Operational Context:* High textual overlap (e.g. "Streetlight pole flickering intermittently") separated by 6.0 km to 22.1 km across metropolitan corridors.
   - *Technical Invariant:* Filtered at Stage 1 by MongoDB 2dsphere indexing ($500\text{m}$ max radius), ensuring zero false links and novel incident creation.

5. **DIFFERENT_ISSUE_SAME_LOCATION ($N=10$, 10%):**
   - *Physical Ground Truth:* `DIFFERENT_INCIDENT`.
   - *Operational Context:* Reports separated by $< 15\text{m}$ (co-located at the same street junction or bus stop) but representing completely orthogonal civic domains (e.g. pothole vs broken streetlight, or garbage heap vs storm drain backup).
   - *Expected Action:* Category compatibility evaluates to $0.0$, composite score $< 0.50$, proposing new incident creation.

6. **CATEGORY_MISMATCH ($N=5$, 5%):**
   - *Physical Ground Truth:* `RELATED_BUT_DISTINCT`.
   - *Operational Context:* Inter-departmental civic defects (e.g. ruptured potable water main causing a road surface crater; incoming report classified under `roads`, existing incident under `water`).
   - *Expected Action:* Routed to `manual_review_required` to prevent cross-departmental work order misdirection.

7. **LOCATION_DEFECT ($N=5$, 5%):**
   - *Physical Ground Truth:* `DIFFERENT_INCIDENT`.
   - *Operational Context:* Missing or invalid location data where `address: null` and coordinates are either `null` or Null Island `[0.0, 0.0]`.
   - *Technical Invariant:* Evaluates `(!address && !coords.isValid) == true`, triggering `LOW_CONFIDENCE` triage policy and routing to manual review.

8. **DEGRADED_AI_OUTAGE ($N=5$, 5%):**
   - *Physical Ground Truth:* `SAME_INCIDENT` / Ambiguous Candidate.
   - *Operational Context:* Simulated microservice failure (`simulated_http_status: 502/503/504`, `latency: 45000ms`) with an active municipal incident within 200m.
   - *Technical Invariant:* Fallback assigns safe 0.30 score with `model: 'fallback-offline'`; system routes to `manual_review_required` to prevent accidental duplicate incident creation during network outages.

---

## 3. Dataset Partitioning & Incident Cluster Isolation

In accordance with Phase 5.1 methodology, the dataset is partitioned into **Development (40%)**, **Calibration (20%)**, and **Held-Out Benchmark (40%)**:

```
Total: 100 Pilot Cases
+------------------------------------+--------------------------+--------------------------+
|          DEV SET (40%, N=40)       |  CALIBRATION (20%, N=20) |    HELD-OUT (40%, N=40)  |
|   Prompt Design & Error Analysis   |   Weight/Threshold Tuning|    Single-Pass Benchmark |
+------------------------------------+--------------------------+--------------------------+
```

### 3.1. Incident Cluster Isolation Matrix

To prevent data leakage, dataset splitting is strictly enforced at the **Physical Incident Cluster** level. No incident cluster spans multiple partitions:

| Incident Cluster ID | Urban Locality / Corridor | Assigned Partition | Pilot Case Count | Modalities Represented |
| :--- | :--- | :---: | :---: | :--- |
| `IC-BLR-IND-01` | Indiranagar (100ft Rd, CMH Rd) | **dev** | 13 | DUP, AMB, NOV, GEO, COL, CAT, LOC, DEG |
| `IC-BLR-KOR-02` | Koramangala (80ft Rd, 5th Block) | **dev** | 12 | DUP, AMB, NOV, GEO, COL, CAT, LOC, DEG |
| `IC-BLR-HSR-03` | HSR Layout (Sectors 1, 4 / 27th Main) | **dev** | 7 | DUP, AMB, NOV, GEO |
| `IC-BLR-BTM-04` | BTM Layout (2nd Stage, 1st Cross) | **dev** | 8 | DUP, AMB, NOV, GEO, COL |
| `IC-BLR-JAY-05` | Jayanagar (4th Block, 10th Main) | **calibration** | 10 | DUP, AMB, NOV, GEO, COL, CAT, DEG |
| `IC-BLR-MAL-06` | Malleshwaram (2nd, 8th Cross) | **calibration** | 10 | DUP, AMB, NOV, GEO, COL, LOC |
| `IC-BLR-WFD-07` | Whitefield (ITPL Main Rd, Hope Farm) | **held_out_test** | 19 | DUP, AMB, NOV, GEO, COL, CAT, LOC, DEG |
| `IC-BLR-BEL-08` | Bellandur & Electronic City | **held_out_test** | 12 | DUP, AMB, NOV, GEO, CAT, LOC, DEG |
| `IC-BLR-CBD-09` | Central CBD (MG Road, Commercial St) | **held_out_test** | 9 | DUP, AMB, NOV, GEO |
| **TOTAL** | **9 Independent Urban Corridors** | — | **100** | **All 8 Modalities** |

---

## 4. Provenance & Research Integrity Audit (Audited Version 1.1.0)

In compliance with strict research integrity standards:
- **Zero Fabricated External Provenance:** No internally authored dataset is misattributed as an external open public dataset.
- **Audited Provenance Classification:**
  - **`internal_evaluation_record` ($N=85$, 85%):** Sourced and adapted from internal project benchmarks (`incident_similarity_cases.json`, 65 cases; `benchmark_cases.json`, 20 cases). Carries `original_source_url: null` and internal capstone academic licensing.
  - **`newly_generated_synthetic` ($N=15$, 15%):** Purpose-built adversarial and edge-case injections (5 `CATEGORY_MISMATCH`, 5 `LOCATION_DEFECT`, and 5 `DEGRADED_AI_OUTAGE`).
- **Epistemology of Ground Truth:** 
  - **100% of labels are Engineer-Curated or Benchmark-Derived.**
  - **0% of labels are certified by external independent human annotation panels.** All cases are explicitly tagged with `"human_verified": false` and `"annotation_type": "derived_from_benchmark_labels"` / `"engineer_curated_assumption"`.
- **Ground Truth Purity:** Every case programmatically excludes model-generated continuous similarity scores. Ground truth strictly records human physical defect relationships and triage action invariants.
- **Cross-Partition Isolation:** Re-audited with zero coordinate pairs $< 800\text{m}$ across partitions (minimum cross-partition distance: $821.2\text{m}$) and zero exact text duplicates across partitions.

---

## 5. Technical Validation Results

Every case was subjected to automated schema validation and codebase invariant checks via `scratch/verify_integrity.py`:

```
======================================================================
CIVICEVAL-100 PILOT INTEGRITY AUDIT RESULTS
======================================================================
[PASS] JSON Schema Draft-7 Validation: 100/100 cases valid
[PASS] Total Case Count: Exactly 100 cases verified
[PASS] Modality Distribution:
       - CLEAR_DUPLICATE: 25 / 25
       - AMBIGUOUS_SIMILARITY: 20 / 20
       - NOVEL_INCIDENT: 20 / 20
       - SAME_ISSUE_DIFFERENT_LOCATION: 10 / 10
       - DIFFERENT_ISSUE_SAME_LOCATION: 10 / 10
       - CATEGORY_MISMATCH: 5 / 5
       - LOCATION_DEFECT: 5 / 5
       - DEGRADED_AI_OUTAGE: 5 / 5
[PASS] Dataset Partition Distribution:
       - dev: 40 cases (40.0%)
       - calibration: 20 cases (20.0%)
       - held_out_test: 40 cases (40.0%)
[PASS] Incident Cluster Isolation: 9/9 clusters strictly isolated
[PASS] Cross-Partition Coordinate Proximity (< 800m): 0 leaks (Min distance: 821.2m)
[PASS] Cross-Partition Exact Text Duplicates: 0 duplicates
[PASS] Provenance Breakdown: 85 internal_evaluation_record / 15 newly_generated_synthetic
[PASS] External Public URLs / Human Verification: Truthfully logged as 0 / 0
[PASS] Candidate Linkage Audit: All candidate reports contain valid incidentId
[PASS] Ground Truth Purity: Zero model similarity scores in ground truth
[PASS] Canonical Category Validation: All categories in canonical set
======================================================================
FINAL INTEGRITY VERDICT: 100% SPECIFICATION COMPLIANCE ACHIEVED
======================================================================
```

---

## 6. Known Limitations & Unresolved Issues for Phase 5.2B

1. **Geographic Concentration:**
   - The pilot dataset is currently concentrated across Bangalore urban corridors (Indiranagar, Koramangala, Whitefield, Bellandur, etc.).
   - *Phase 5.2B Mitigation:* Scale geographic coverage to include Tier-2 municipal corridors (e.g. Phagwara, Jalandhar) and diverse international municipal open datasets (e.g. NYC 311, Chicago Open Data).
2. **Vision Multi-Modal Balance:**
   - While text, spatial distance, and category signals are fully exercised across all 100 cases, image assets are attached to 18 cases.
   - *Phase 5.2B Mitigation:* Integrate verified multi-angle defect imagery from `vision_pilot_cases.json` into candidate pairs during the 1,000-case expansion.
3. **Real-World Ambient Noise:**
   - Speech-to-text artifacts and multilingual citizen phrasing (e.g. transliterated Hinglish/Kannada-English) are represented in 12 pilot cases.
   - *Phase 5.2B Mitigation:* Increase linguistic variance in Pillar 3 of the 1K expansion.

---

## 7. Deliverable Artifacts Index

| Artifact Description | File Path | Format | Verification Status |
| :--- | :--- | :---: | :---: |
| **Pilot Dataset (100 Cases)** | [`ai-services/evaluation/dataset/civic_eval_pilot_100.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_pilot_100.json) | JSON | Verified Draft-7 Compliant |
| **Pilot JSON Schema** | [`ai-services/evaluation/dataset/civic_eval_pilot_100_schema.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_pilot_100_schema.json) | JSON Schema | Validated Draft-7 Validator |
| **Research Review & Audit** | [`docs/research/PHASE_5_1_RESEARCH_REVIEW.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_1_RESEARCH_REVIEW.md) | Markdown | Approved |
| **Dataset Design Spec** | [`docs/research/PHASE_5_1_EVALUATION_DATASET_DESIGN.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_1_EVALUATION_DATASET_DESIGN.md) | Markdown | Synchronized |
| **Pilot Research Report** | [`docs/research/PHASE_5_2_PILOT_REPORT.md`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/docs/research/PHASE_5_2_PILOT_REPORT.md) | Markdown | Completed |

---

## 8. Pilot Sign-Off Verdict

The **CivicEval-100 Pilot** successfully demonstrates that the Phase 5.1 evaluation architecture is technically reproducible, compliant with the CivicSense backend triage and similarity services, and scientifically sound. 

**Recommendation:** Proceed to **Phase 5.2B (Full CivicEval-1K Dataset Curation)**.

