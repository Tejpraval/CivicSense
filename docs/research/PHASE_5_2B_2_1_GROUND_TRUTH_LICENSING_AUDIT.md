# CivicSense Phase 5.2B.2.1 — Ground-Truth & Licensing Audit Report
**Controlled Public Dataset Ingestion Pilot (`civic_eval_public_pilot_40.json`)**  
**Author:** AI Research Engineering Team  
**Date:** 2026-11-01  
**Status:** COMPLETE — CONDITIONAL GO  

---

## 1. Executive Summary & Audit Mandate

### 1.1. Context & Purpose
In Phase 5.2B.2, CivicSense implemented a controlled public municipal grievance ingestion pipeline (`ai-services/evaluation/scripts/ingest_public_311.py`) and produced a 40-case pilot dataset (`civic_eval_public_pilot_40.json`) spanning Chicago 311, San Francisco 311, and NYC 311.

Before authorizing Phase 5.2B.3 (scaling the public corpus to ~600 records for the final CivicEval-1K benchmark), this Phase 5.2B.2.1 research audit conducts an evidence-based evaluation of:
1. **Duplicate-Label Integrity:** Verifying whether duplicate labels reflect empirical municipal truth or algorithmic heuristics.
2. **Novel-Incident Integrity:** Testing whether claims of incident novelty reflect true municipal absence or merely query-batch isolation.
3. **Ground-Truth Semantics:** Auditing epistemological confidence, provenance metadata, and verifying that `human_verified: false` is strictly preserved.
4. **Licensing & Legal Compliance:** Distinguishing verified open licenses, terms of use, and statutory public domain disclosures.
5. **Full-Extraction Pipeline Readiness:** Evaluating cross-partition geographic isolation across all coordinate-bearing entities (targets, candidates, incidents).

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                           PILOT DATASET HIGH-LEVEL AUDIT SUMMARY                                            |
+--------------------------+---------------------+-----------------------------+-----------------------+----------------------+
| Total Cases Audited      | Municipal Portals   | Ground-Truth Epistemology   | Minimum Cross-Part. D | Human Verified Status|
+--------------------------+---------------------+-----------------------------+-----------------------+----------------------+
| 40 Records               | Chicago 311 (15)    | Confirmed Municipal:  4     | Target-only: 2,333.3m | human_verified: false|
| (6 Modalities, 9 Clust.) | San Francisco (15)  | Empirical Defect:     3     | All coords:  2,078.3m | (100% of records,    |
|                          | NYC 311 (10)        | Provisional Heuristic: 17   | (0 conflicts < 2.0 km)|  0 false claims)     |
|                          |                     | Provisional Negative:  16   |                       |                      |
+--------------------------+---------------------+-----------------------------+-----------------------+----------------------+
```

---

## 2. Duplicate-Label Integrity Audit

The pilot contains 10 cases belonging to the `CLEAR_DUPLICATE` modality. A fundamental research risk in benchmark construction is treating spatial proximity as proof of physical identity without operational evidence.

### 2.1. The Empirical Divide: Chicago vs. San Francisco / NYC
Our audit reveals a profound epistemological distinction between the Chicago records and the San Francisco/NYC records:

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                          DUPLICATE MODALITY INTEGRITY BREAKDOWN                                             |
+-------------------+-------+----------------------------------+------------------------------+-------------------------------+
| Source Portal     | Count | Annotation Type                  | Empirical Evidence Nature    | Label Confidence Tier         |
+-------------------+-------+----------------------------------+------------------------------+-------------------------------+
| Chicago 311       | 4     | municipal_parent_child_record    | Operational parent link      | HIGH (CONFIRMED_MUNICIPAL)    |
|                   |       |                                  | (duplicate: true, parent_sr) | Verified identical defect     |
+-------------------+-------+----------------------------------+------------------------------+-------------------------------+
| San Francisco 311 | 4     | unverified_spatial_heuristic     | Synthesized candidate        | LOW_PROVISIONAL_UNVERIFIED    |
|                   |       |                                  | (~8.9m latitude jitter)      | Proximity does not prove id   |
+-------------------+-------+----------------------------------+------------------------------+-------------------------------+
| NYC 311           | 2     | unverified_spatial_heuristic     | Synthesized candidate        | LOW_PROVISIONAL_UNVERIFIED    |
|                   |       |                                  | (~11.1m latitude jitter)     | Proximity does not prove id   |
+-------------------+-------+----------------------------------+------------------------------+-------------------------------+
```

### 2.2. Detailed Inspection of Chicago Duplicate Cases
In all 4 Chicago duplicate cases (`CE-DUP-0101` through `CE-DUP-0104`), the ground truth is grounded in **empirical municipal dispatcher adjudication**:
- **`CE-DUP-0101`:** Child `SR19-01962746` carries `duplicate: true` and explicitly references parent `SR19-01690153`. Both records were retrieved via the Chicago SODA API at the exact same location (`508 W MELROSE ST`, $41.941458, -87.642324$).
- **`CE-DUP-0102`:** Child `SR21-00362053` carries `duplicate: true` and references parent `SR21-00340972` at `3746 N LEAVITT ST` ($41.950005, -87.683515$).
- **`CE-DUP-0103`:** Child `SR20-03330557` carries `duplicate: true` and references parent `SR20-03241840` at `5927 W HURON ST` ($41.888796, -87.773347$).
- **`CE-DUP-0104`:** Child `SR22-00425428` carries `duplicate: true` and references parent `SR22-00261435` at `1117 E 44TH ST` ($41.815250, -87.598501$).

**Integrity Finding:** Chicago duplicate labels are authentic municipal ground truth. Two real citizens independently reported the defect, and city personnel formally merged them.

### 2.3. Detailed Inspection of SF and NYC Duplicate Cases
In contrast, neither the San Francisco nor NYC open data schemas expose native parent-child duplicate relationship keys. To satisfy the pilot schema:
- In SF (`CE-DUP-0105`..`0108`), the script extracted a single public report and manufactured a candidate report by jittering latitude by $+0.00008^{\circ}$ (~8.9m) with a generic description template (`"Verified active report for {service_name} at {address}."`).
- In NYC (`CE-DUP-0109`, `CE-DUP-0110`), the script extracted a single public report and manufactured a candidate report by jittering latitude by $+0.00010^{\circ}$ (~11.1m).

**Scientific Concern:** Proximity alone is not proof of identity. Two pothole complaints 9 meters apart on the same street could be two distinct potholes. Furthermore, since the candidate was synthetically derived from the target report itself, treating this as an "empirical public duplicate pair" is scientifically invalid.

**Remediation Mandate for Phase 5.2B.3:**
1. The metadata annotation type `unverified_spatial_heuristic` correctly documents this limitation.
2. For the 600-case expansion, **Chicago 311 MUST be the primary provider of `CLEAR_DUPLICATE` records**, as it possesses empirical parent-child links.
3. If SF or NYC records are used for duplicate testing, they must be classified as **PROVISIONAL_HEURISTIC** / **SEMI_SYNTHETIC** and never reported as "certified public ground truth" without human panel verification.

---

## 3. Novel-Incident Integrity Audit

The pilot contains 16 `NOVEL_INCIDENT` cases (`CE-NOV-0101` through `CE-NOV-0116`):
- Chicago: 6 cases (`CE-NOV-0101`..`0106`)
- San Francisco: 6 cases (`CE-NOV-0107`..`0112`)
- NYC: 4 cases (`CE-NOV-0113`..`0116`)

### 3.1. Inspection of Novel Incident Rationale & Epistemology
In each case, the active context contains `active_incidents: []` and `nearby_reports: []`. The ground-truth rationale asserts:
> *"Isolated civic defect in Ward 44 with zero active incidents within 500m."* (or similar wording across districts).

### 3.2. Identification of Methodological Limitation
An audit of `ai-services/evaluation/scripts/ingest_public_311.py` and `raw_cache/` demonstrates that:
1. Records were pulled using small query batches (`$limit=4` or `$limit=6`).
2. The pipeline did **not** execute a spatial radial search (`within_circle(location, lat, lon, 500)`) against the full municipal database over a 30-day temporal window.
3. Therefore, the pipeline only verified that **no candidate existed in the small queried sample**, not that no candidate existed in the physical city or in the city's complete records.

**Epistemological Verdict:** In scientific benchmarks, *absence of evidence in a sample is not evidence of absence in reality*. These cases are novel *with respect to the isolated test context*, but claiming "zero active incidents within 500m in the city" is an unsubstantiated negative claim.

**Remediation Mandate for Phase 5.2B.3:**
1. The label confidence tier for all 16 cases is categorized as **LOW_PROVISIONAL_UNVERIFIED (PROVISIONAL_NEGATIVE)**.
2. In Phase 5.2B.3, the pipeline must implement a live SODA SoQL radial check (`$where=within_circle(location, lat, lon, 500) AND created_date between ...`) to verify that the target report is genuinely isolated within the city's active service request history.

---

## 4. Ground-Truth Semantics & Epistemological Taxonomy

To ensure scientific honesty and prevent data leakage or false benchmark authority, CivicSense defines a strict four-tier epistemological taxonomy:

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                          GROUND-TRUTH EPISTEMOLOGICAL TAXONOMY                                              |
+-------------------------+-------+--------------------------------------------+-----------------------+----------------------+
| Epistemological Tier    | Count | Description                                | Source Modalities     | Confidence Level     |
+-------------------------+-------+--------------------------------------------+-----------------------+----------------------+
| CONFIRMED_MUNICIPAL     | 4     | Derived directly from official municipal   | CLEAR_DUPLICATE       | HIGH                 |
|                         |       | intake and dispatcher parent-child links.  | (Chicago only)        | (Empirical)          |
+-------------------------+-------+--------------------------------------------+-----------------------+----------------------+
| EMPIRICAL_DEFECT        | 3     | Direct municipal observation of missing    | LOCATION_DEFECT       | HIGH                 |
|                         |       | spatial data (null coordinates).           | (All portals)         | (Empirical)          |
+-------------------------+-------+--------------------------------------------+-----------------------+----------------------+
| PROVISIONAL_HEURISTIC   | 17    | Synthesized spatial offset or category     | CLEAR_DUP (SF/NYC: 6) | MEDIUM to LOW        |
|                         |       | juxtaposition created by pipeline logic.   | AMB (5), COL (4),     | (Provisional)        |
|                         |       |                                            | GEO (2)               |                      |
+-------------------------+-------+--------------------------------------------+-----------------------+----------------------+
| PROVISIONAL_NEGATIVE    | 16    | Candidate absence inferred from bounded    | NOVEL_INCIDENT        | LOW                  |
|                         |       | query sample, not citywide verification.   | (All portals)         | (Provisional)        |
+-------------------------+-------+--------------------------------------------+-----------------------+----------------------+
```

### 4.1. Audit of `human_verified` Field
- **Total Cases Audited:** 40
- **`human_verified: true` Count:** 0 (0.0%)
- **`human_verified: false` Count:** 40 (100.0%)

**Integrity Finding:** The dataset strictly respects the research guideline. No provisional, heuristic, or municipal record is falsely claimed to be verified by an independent human panel.

---

## 5. Legal, Licensing & Attribution Audit

Each public dataset portal operates under distinct legal and statutory frameworks. The table below details the verified legal status of each source:

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                              LEGAL & LICENSING AUDIT SUMMARY                                                |
+------------------+-------+-----------------------------------+--------------------+------------------+----------------------+
| Source Portal    | Cases | Legal Licensing Framework         | API License Key    | SODA Endpoint    | Academic/Commercial  |
+------------------+-------+-----------------------------------+--------------------+------------------+----------------------+
| San Francisco    | 15    | Open Data Commons Public Domain   | License: PDDL v1.0 | /resource/       | Fully unrestricted   |
| 311              |       | Dedication and License (PDDL v1.0)| LicenseId: PDDL    | vw6y-z8j6.json   | worldwide dedication |
+------------------+-------+-----------------------------------+--------------------+------------------+----------------------+
| City of Chicago  | 15    | City of Chicago Data Portal       | License: See Terms | /resource/       | Permitted with       |
| 311              |       | Terms of Use (Open Factual Records| LicenseId:         | v6vf-nfxy.json   | mandatory attribution|
|                  |       | under Illinois FOIA)              | SEE_TERMS_OF_USE   |                  | to City of Chicago   |
+------------------+-------+-----------------------------------+--------------------+------------------+----------------------+
| New York City    | 10    | NYC Open Data Law (Local Law 11   | License: None      | /resource/       | Permitted under      |
| 311              |       | of 2012 / NYC Admin Code § 23-502)| LicenseId: None    | erm2-nwe9.json   | municipal statutory  |
|                  |       |                                   |                    |                  | public disclosure law|
+------------------+-------+-----------------------------------+--------------------+------------------+----------------------+
```

### 5.1. Source-Specific Legal Considerations
1. **San Francisco 311 (DataSF):** The cleanest legal regime. San Francisco formally dedicates its public 311 data to the public domain under PDDL v1.0. Derivative works, benchmarking, and redistribution are unconditionally permitted.
2. **Chicago 311:** Chicago does not use Creative Commons or PDDL labels, but its portal Terms of Use authorize unrestricted public use, research, and application development provided attribution is maintained and liability is disclaimed. Every Chicago case in CivicSense embeds `"attribution": "City of Chicago"` and `"publisher": "City of Chicago Department of Assets, Information and Services (AIS) / 311 City Services"`.
3. **NYC 311:** Socrata metadata for `erm2-nwe9` does not populate the `license` field (`None`). However, access and reuse are governed by the **New York City Open Data Law (Local Law 11 of 2012)** codified in NYC Administrative Code § 23-502, mandating that public agency data be made available without registration or licensing restrictions. Every NYC case embeds `"licence": "NYC Open Data Law (Local Law 11 of 2012 / NYC Admin Code § 23-502)"`.

**Provenance Preservation:** 100% of cases include the official SODA URL, original record ID (`sr_number`, `service_request_id`, or `unique_key`), query endpoint, and the complete raw municipal JSON snapshot.

---

## 6. Full-Extraction Readiness & Spatial Isolation Audit

A core requirement of CivicSense evaluation is **strict geographic partition isolation ($\ge 2.0\text{ km}$)** between evaluation splits (`dev`, `train`, `val`, `held_out_test`) to prevent spatial autocorrelation leakage.

### 6.1. Comprehensive Multi-Coordinate Isolation Audit
In the Phase 5.2B.2 pipeline script, `validate_geographic_isolation()` evaluated only `target_report.coordinates`. In this audit, we performed a full-context evaluation across **all 79 coordinate-bearing entities** in the dataset:
- 37 target reports with non-null coordinates
- 21 candidate reports in `nearby_reports`
- 21 active incidents in `active_incidents`

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                          CROSS-PARTITION DISTANCE AUDIT RESULTS                                             |
+--------------------------------------+-------------------------+-------------------+--------------------+-------------------+
| Audit Scope                          | Coordinate Points       | Minimum Distance  | Closest Pair       | Violations (<2km) |
+--------------------------------------+-------------------------+-------------------+--------------------+-------------------+
| Target Reports Only                  | 37 points               | 2,333.3 m         | SF D9 (dev) vs     | 0 (PASS)          |
|                                      |                         | (2.33 km)         | SF D3 (val)        |                   |
+--------------------------------------+-------------------------+-------------------+--------------------+-------------------+
| Full Context (Targets,               | 79 points               | 2,078.3 m         | CE-GEO-0102_rep    | 0 (PASS)          |
| Candidates, Incidents)               |                         | (2.08 km)         | (NYC dev) vs       |                   |
|                                      |                         |                   | CE-COL-0104_tgt    |                   |
|                                      |                         |                   | (NYC held_out_test)|                   |
+--------------------------------------+-------------------------+-------------------+--------------------+-------------------+
```

### 6.2. Critical Discovery: The Cross-Sector Leakage Hazard
Notice that while target-only separation was comfortable (2,333.3m), the full-context minimum separation narrowed to **2,078.3m** — just 78 meters above the mandatory 2.0 km safety threshold!

This occurred in `CE-GEO-0102` (`SAME_ISSUE_DIFFERENT_LOCATION`):
- The target report was located in Brooklyn (`IC-NYC-BK-01`, assigned to `dev`).
- The candidate report was intentionally placed in Manhattan across the river (`IC-NYC-MN-01`) to test distant sector filtering.
- However, Manhattan was assigned as the `held_out_test` partition!
- As a result, a candidate report belonging to a `dev` case was physically located just 2,078m from a target report belonging to a `held_out_test` case (`CE-COL-0104`).

**Pipeline Upgrade Requirement for Phase 5.2B.3:**
1. The partition isolation validator **MUST evaluate all coordinate-bearing entities** (`target_report`, `nearby_reports`, `active_incidents`), not just the target report.
2. In `SAME_ISSUE_DIFFERENT_LOCATION` and `AMBIGUOUS_SIMILARITY` generation, candidates placed in distant sectors must be explicitly validated against other partitions to ensure they do not trespass into an adjacent partition's 2 km buffer zone.
3. Violations must trigger an automatic rejection or sector reselection with explicit error logging; **silent label mutation or silent coordinate shifting is strictly prohibited**.

---

## 7. Machine-Readable Case Audit Table (All 40 Records)

Below is the complete case-level audit inventory, also saved as a machine-readable artifact at `ai-services/evaluation/dataset/civic_eval_public_pilot_40_audit.json`.

| Case ID | Modality | Part. | Cluster ID | Source Portal | Record ID | Annotation Type | Epistemology | Confidence | Human Ver. |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `CE-DUP-0101` | CLEAR_DUPLICATE | dev | IC-CHI-NORTH-01 | Chicago 311 | SR19-01962746 | municipal_parent_child_record | CONFIRMED_MUNICIPAL | HIGH | `false` |
| `CE-DUP-0102` | CLEAR_DUPLICATE | dev | IC-CHI-NORTH-01 | Chicago 311 | SR21-00362053 | municipal_parent_child_record | CONFIRMED_MUNICIPAL | HIGH | `false` |
| `CE-NOV-0101` | NOVEL_INCIDENT | dev | IC-CHI-NORTH-01 | Chicago 311 | SR18-00130565 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0102` | NOVEL_INCIDENT | dev | IC-CHI-NORTH-01 | Chicago 311 | SR18-00149952 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-COL-0101` | DIFFERENT_ISSUE_SAME_LOCATION | dev | IC-CHI-NORTH-01 | Chicago 311 | SR19-00024848 | co_located_orthogonal_query | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-AMB-0101` | AMBIGUOUS_SIMILARITY | dev | IC-CHI-NORTH-01 | Chicago 311 | SR19-00036242 | adjacent_corridor_candidate | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-DUP-0103` | CLEAR_DUPLICATE | train | IC-CHI-WEST-01 | Chicago 311 | SR20-03330557 | municipal_parent_child_record | CONFIRMED_MUNICIPAL | HIGH | `false` |
| `CE-NOV-0103` | NOVEL_INCIDENT | train | IC-CHI-WEST-01 | Chicago 311 | SR26-00226730 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0104` | NOVEL_INCIDENT | train | IC-CHI-WEST-01 | Chicago 311 | SR26-00262975 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-AMB-0102` | AMBIGUOUS_SIMILARITY | train | IC-CHI-WEST-01 | Chicago 311 | SR26-00268356 | adjacent_corridor_candidate | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-DUP-0104` | CLEAR_DUPLICATE | val | IC-CHI-SOUTH-01 | Chicago 311 | SR22-00425428 | municipal_parent_child_record | CONFIRMED_MUNICIPAL | HIGH | `false` |
| `CE-NOV-0105` | NOVEL_INCIDENT | val | IC-CHI-SOUTH-01 | Chicago 311 | SR22-01744788 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0106` | NOVEL_INCIDENT | val | IC-CHI-SOUTH-01 | Chicago 311 | SR26-00194353 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-GEO-0101` | SAME_ISSUE_DIFFERENT_LOCATION | val | IC-CHI-SOUTH-01 | Chicago 311 | SR26-00201687 | distant_sector_baseline | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-LOC-0101` | LOCATION_DEFECT | val | IC-CHI-SOUTH-01 | Chicago 311 | SR19-02132968 | null_coordinate_observation | EMPIRICAL_DEFECT | HIGH | `false` |
| `CE-DUP-0105` | CLEAR_DUPLICATE | dev | IC-SFO-MISSION-01 | San Francisco | 13437452 | unverified_spatial_heuristic | PROVISIONAL_HEURISTIC | LOW_PROVISIONAL | `false` |
| `CE-DUP-0106` | CLEAR_DUPLICATE | dev | IC-SFO-MISSION-01 | San Francisco | 13424370 | unverified_spatial_heuristic | PROVISIONAL_HEURISTIC | LOW_PROVISIONAL | `false` |
| `CE-NOV-0107` | NOVEL_INCIDENT | dev | IC-SFO-MISSION-01 | San Francisco | 9656922 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0108` | NOVEL_INCIDENT | dev | IC-SFO-MISSION-01 | San Francisco | 15211578 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-COL-0102` | DIFFERENT_ISSUE_SAME_LOCATION | dev | IC-SFO-MISSION-01 | San Francisco | 13379936 | co_located_orthogonal_query | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-AMB-0103` | AMBIGUOUS_SIMILARITY | dev | IC-SFO-MISSION-01 | San Francisco | 9697593 | adjacent_corridor_candidate | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-DUP-0107` | CLEAR_DUPLICATE | train | IC-SFO-RICHMOND-01 | San Francisco | 13461310 | unverified_spatial_heuristic | PROVISIONAL_HEURISTIC | LOW_PROVISIONAL | `false` |
| `CE-NOV-0109` | NOVEL_INCIDENT | train | IC-SFO-RICHMOND-01 | San Francisco | 13465447 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0110` | NOVEL_INCIDENT | train | IC-SFO-RICHMOND-01 | San Francisco | 15213679 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-AMB-0104` | AMBIGUOUS_SIMILARITY | train | IC-SFO-RICHMOND-01 | San Francisco | 13463329 | adjacent_corridor_candidate | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-DUP-0108` | CLEAR_DUPLICATE | val | IC-SFO-NORTHBEACH-01| San Francisco | 15214001 | unverified_spatial_heuristic | PROVISIONAL_HEURISTIC | LOW_PROVISIONAL | `false` |
| `CE-NOV-0111` | NOVEL_INCIDENT | val | IC-SFO-NORTHBEACH-01| San Francisco | 13446162 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0112` | NOVEL_INCIDENT | val | IC-SFO-NORTHBEACH-01| San Francisco | 13449267 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-COL-0103` | DIFFERENT_ISSUE_SAME_LOCATION | val | IC-SFO-NORTHBEACH-01| San Francisco | 9688282 | co_located_orthogonal_query | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-LOC-0102` | LOCATION_DEFECT | val | IC-SFO-NORTHBEACH-01| San Francisco | 101001172694 | null_coordinate_observation | EMPIRICAL_DEFECT | HIGH | `false` |
| `CE-DUP-0109` | CLEAR_DUPLICATE | dev | IC-NYC-BK-01 | NYC 311 | 47258460 | unverified_spatial_heuristic | PROVISIONAL_HEURISTIC | LOW_PROVISIONAL | `false` |
| `CE-NOV-0113` | NOVEL_INCIDENT | dev | IC-NYC-BK-01 | NYC 311 | 47248518 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-NOV-0114` | NOVEL_INCIDENT | dev | IC-NYC-BK-01 | NYC 311 | 47254171 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-GEO-0102` | SAME_ISSUE_DIFFERENT_LOCATION | dev | IC-NYC-BK-01 | NYC 311 | 47245872 | distant_sector_baseline | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-AMB-0105` | AMBIGUOUS_SIMILARITY | train | IC-NYC-QN-01 | NYC 311 | 47247610 | adjacent_corridor_candidate | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-NOV-0115` | NOVEL_INCIDENT | train | IC-NYC-QN-01 | NYC 311 | 47260556 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-DUP-0110` | CLEAR_DUPLICATE | held_out_test| IC-NYC-MN-01 | NYC 311 | 45541244 | unverified_spatial_heuristic | PROVISIONAL_HEURISTIC | LOW_PROVISIONAL | `false` |
| `CE-NOV-0116` | NOVEL_INCIDENT | held_out_test| IC-NYC-MN-01 | NYC 311 | 47516044 | isolated_spatial_query | PROVISIONAL_NEGATIVE | LOW_PROVISIONAL | `false` |
| `CE-COL-0104` | DIFFERENT_ISSUE_SAME_LOCATION | held_out_test| IC-NYC-MN-01 | NYC 311 | 50725871 | co_located_orthogonal_query | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL | `false` |
| `CE-LOC-0103` | LOCATION_DEFECT | held_out_test| IC-NYC-MN-01 | NYC 311 | 69177427 | null_coordinate_observation | EMPIRICAL_DEFECT | HIGH | `false` |

---

## 8. Unresolved Research Risks & Technical Vulnerabilities

1. **Heuristic Candidate Jitter in Duplicate Benchmarking:** 6 out of 10 duplicate cases rely on synthesized candidates (~10m offset). If evaluated against machine learning models, this creates a synthetic bias where models learn coordinate proximity rather than textual and physical duplicate indicators.
2. **Batch Query Novelty Overclaim:** 16 novel incident cases assert zero active incidents within 500m based on a 4-to-6 record query batch. Without an actual SODA radius query, some of these records may in fact have physical duplicates in the municipal database.
3. **Cross-Partition Buffer Proximity:** Distant sector candidates (e.g. `CE-GEO-0102`) came within 2,078m of another partition's target reports. Without global multi-coordinate isolation checks, scaling to 600 records will almost certainly cause buffer breaches.
4. **Ontological Asymmetry in Category Mapping:** Chicago uses departmental service request codes (`Tree Removal Inspection` $\to$ `other`), SF uses hierarchical service names (`Street and Sidewalk Cleaning` $\to$ `roads`), and NYC uses complaint types (`Damaged Tree` $\to$ `other`). Standardized cross-city taxonomy mapping must be formally locked before Phase 5.2B.3.

---

## 9. Formal Audit Verdict: CONDITIONAL GO

### 9.1. Verdict
**CONDITIONAL GO** for Phase 5.2B.3 (Public Dataset Full Extraction).

### 9.2. Exact Mandatory Conditions Prior to 600-Record Ingestion
Phase 5.2B.3 extraction is authorized **only** upon satisfying the following five conditions in the pipeline architecture:

1. **Mandatory SODA Radius Verification for Novel Incidents:**
   Every candidate record for `NOVEL_INCIDENT` must execute a live SODA SoQL check:
   `$where=within_circle(location, {lat}, {lon}, 500) AND created_date between '{t-30d}' and '{t}'`
   Extraction may only proceed if the portal returns zero conflicting records.
2. **Prioritization of Chicago for Duplicate Modalities:**
   For `CLEAR_DUPLICATE` cases, the pipeline must prioritize Chicago's native `duplicate: true` + `parent_sr_number` pairs. At least 70% of all public duplicate cases must possess confirmed municipal parent-child linkage.
3. **Multi-Coordinate Cross-Partition Validator:**
   `validate_geographic_isolation()` must be upgraded to inspect `target_report`, all `nearby_reports`, and all `active_incidents` across all partitions simultaneously. Any extraction producing a pairwise separation $< 2,000.0\text{ m}$ must be automatically rejected and logged.
4. **Preservation of Epistemological Metadata Tags:**
   The final schema for CivicEval-1K must retain the four-tier epistemological tags (`CONFIRMED_MUNICIPAL`, `EMPIRICAL_DEFECT`, `PROVISIONAL_HEURISTIC`, `PROVISIONAL_NEGATIVE`) so downstream evaluations can report disaggregated accuracy metrics.
5. **No Independent Human Verification Claims:**
   The pipeline must maintain `human_verified: false` across all public records until an independent, double-blind human panel adjudication protocol is formally executed.

---
*End of Phase 5.2B.2.1 Ground-Truth & Licensing Audit Report.*

