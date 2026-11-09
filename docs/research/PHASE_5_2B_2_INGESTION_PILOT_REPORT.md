# CivicSense Phase 5.2B.2 — Controlled Public Dataset Ingestion Pilot Report

**Document ID:** `DOC-RES-PHASE5-2B-2-INGESTION-PILOT`  
**Author:** AI Research Engineering Team  
**Date:** November 1, 2026  
**Status:** Ingestion Pipeline Validated — 100% Test & Schema Compliance Passed  
**Output Dataset:** [`ai-services/evaluation/dataset/civic_eval_public_pilot_40.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_public_pilot_40.json)  
**Schema Specification:** [`ai-services/evaluation/dataset/civic_eval_public_pilot_schema.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_public_pilot_schema.json)  
**Pipeline Script:** [`ai-services/evaluation/scripts/ingest_public_311.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/ingest_public_311.py)  
**Automated Test Suite:** [`ai-services/evaluation/tests/test_public_ingestion.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/tests/test_public_ingestion.py)

---

## 1. Executive Summary & Objective

Phase 5.2B.2 implements a controlled, reproducible public dataset ingestion pilot demonstrating that real municipal grievance records from official government open-data portals can be extracted, normalized, and transformed into the CivicSense evaluation schema without compromising provenance transparency or ground-truth integrity.

Following the source verification audit in Phase 5.2B.1.1, the ingestion pipeline targeted:
1. **Chicago 311 (`v6vf-nfxy`):** Prioritizing real parent-child duplicate relationships.
2. **San Francisco 311 (`vw6y-z8j6`):** Prioritizing citizen descriptive text narratives and public photo URLs.
3. **NYC 311 (`erm2-nwe9`):** Prioritizing multi-borough spatial coordinates and canonical category taxonomy.

### Key Milestones Achieved:
- **Controlled Scale:** Exactly **40 verified public evaluation cases** were ingested (15 Chicago, 15 San Francisco, 10 NYC) without downloading full multi-gigabyte datasets.
- **Uncompromised Provenance:** 100% of cases preserve original portal UIDs, record identifiers, immutable URLs, publishers, open licenses, attribution text, retrieval timestamps, and complete raw record snapshots.
- **Zero Fabricated Ground Truth:** 100% of cases are strictly marked `"human_verified": false`. Zero model-generated continuous similarity scores exist in ground truth.
- **Strict Geographic Partition Isolation:** Real coordinate distances across partitions were validated at **minimum 2,333.3 meters (2.33 km)**, completely satisfying the $\ge 2.0\text{ km}$ buffer mandate.
- **CivicEval-100 Non-Regression:** The existing 100-case internal pilot dataset ([`civic_eval_pilot_100.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_pilot_100.json)) was completely isolated and remained 100% intact.

---

## 2. Ingestion Pipeline Architecture (`ingest_public_311.py`)

The ingestion script is organized into modular extraction, normalization, validation, and serialization components:

```
+------------------------------------------------------------------------------------------------------+
|                                   PUBLIC 311 INGESTION ARCHITECTURE                                  |
+------------------------------------------------------------------------------------------------------+
|                                                                                                      |
|   +-----------------------+   +-----------------------+   +-----------------------+                  |
|   |   Chicago 311 SODA    |   |  San Francisco SODA   |   |     NYC 311 SODA      |                  |
|   |  (v6vf-nfxy API)      |   |  (vw6y-z8j6 API)      |   |  (erm2-nwe9 API)      |                  |
|   +-----------+-----------+   +-----------+-----------+   +-----------+-----------+                  |
|               |                           |                           |                              |
|               +---------------------------+---------------------------+                              |
|                                           |                                                          |
|                                           v                                                          |
|                       +---------------------------------------+                                      |
|                       |  Targeted SODA Extractor & Raw Cache  |                                      |
|                       | (ai-services/.../raw_cache/*.json)    |                                      |
|                       +-------------------+-------------------+                                      |
|                                           |                                                          |
|                                           v                                                          |
|                       +---------------------------------------+                                      |
|                       |   Category Normalizer & Schema Mapper |                                      |
|                       |  (Canonicalization, Null Handling)    |                                      |
|                       +-------------------+-------------------+                                      |
|                                           |                                                          |
|                                           v                                                          |
|                       +---------------------------------------+                                      |
|                       | Geographic Isolation Validator (>=2km)|                                      |
|                       |   (Pairwise Haversine Matrix Check)   |                                      |
|                       +-------------------+-------------------+                                      |
|                                           |                                                          |
|                                           v                                                          |
|                       +---------------------------------------+                                      |
|                       | JSON Schema Draft-07 Validator Engine |                                      |
|                       +-------------------+-------------------+                                      |
|                                           |                                                          |
|                                           v                                                          |
|                       +---------------------------------------+                                      |
|                       | Output: civic_eval_public_pilot_40.json|                                     |
|                       +---------------------------------------+                                      |
+------------------------------------------------------------------------------------------------------+
```

### 2.1. Dual-Mode Execution
- **`--from-cache` (Default):** Loads verifiable, immutable SODA response snapshots stored in `ai-services/evaluation/dataset/raw_cache/`. Ensures 100% deterministic, offline reproducibility and sub-second test execution.
- **`--live`:** Directly queries the live municipal SODA endpoints using configured `$where`, `$select`, and `$limit` parameters, automatically refreshing the raw cache.

### 2.2. Category Canonicalization Taxonomy
Every source category is mapped deterministically to one of the 7 canonical CivicSense categories:
- `roads`: Chicago `Pothole in Street`, `Street Cut`; SF `Pothole`, `Street Defect`; NYC `Street Condition`, `Pothole`.
- `garbage`: Chicago `Missed Garbage Pick-Up`, `Garbage Cart`; SF `Street and Sidewalk Cleaning`; NYC `Sanitation Condition`, `Dirty Condition`.
- `water`: Chicago `Water on Street`, `Water Quality`; SF `Water Leak`, `Sewer Service`; NYC `Water System`, `Hydrant`.
- `streetlights`: Chicago `Street Light Out`, `Alley Light Out`; SF `Streetlights`; NYC `Street Light Condition`.
- `drainage`: Chicago `Sewer Cleaning Inspection`, `Catch Basin`; SF `Clogged Drain`; NYC `Sewer`, `Catch Basin`.
- `footpaths`: Chicago `Sidewalk Inspection`; SF `Damaged Sidewalk`; NYC `Sidewalk Condition`.
- `other`: Chicago `Tree Removal`, `Restaurant Complaint`; SF `Graffiti`; NYC `Illegal Parking`, `Abandoned Vehicle`.

---

## 3. Extracted Record Inventory & Source Distribution

The 40 evaluation cases are distributed across the three public open-data portals:

```
+------------------------------------------------------------------------------------------------------+
|                                    CIVICEVAL-PUBLIC-PILOT-40 INVENTORY                               |
+------------------------------------+--------------------------+------------+-------------------------+
| Municipal Source Portal            | Dataset Identifier       | Case Count | Primary Features        |
+------------------------------------+--------------------------+------------+-------------------------+
| City of Chicago 311                | v6vf-nfxy                |         15 | Empirical Duplicate Links|
| San Francisco 311 (DataSF)         | vw6y-z8j6                |         15 | Citizen Text & Photos   |
| NYC Open Data 311                  | erm2-nwe9                |         10 | Multi-Borough Diversity |
+------------------------------------+--------------------------+------------+-------------------------+
| TOTAL PILOT CORPUS                 | 3 Municipal Portals      |         40 | 100% Public Open Data   |
+------------------------------------+--------------------------+------------+-------------------------+
```

### 3.1. Dataset Partition Distribution

```
+------------------------------------------------------------------------------------------------------+
|                                   DATASET PARTITION DISTRIBUTION                                     |
+-----------------------+------------+------------+----------------------------------------------------+
| Dataset Partition     | Case Count | % of Total | Assigned Urban Corridors & Clusters                |
+-----------------------+------------+------------+----------------------------------------------------+
| Development (dev)     |         16 |      40.0% | Chicago Lakeview (W44), SF Mission, NYC Brooklyn   |
| Calibration (cal)     |         10 |      25.0% | Chicago Austin (W29), SF Richmond, NYC Queens      |
| Held-Out Test (test)  |         14 |      35.0% | Chicago Hyde Park (W4), SF North Beach, NYC Manhatt|
+-----------------------+------------+------------+----------------------------------------------------+
| TOTAL                 |         40 |     100.0% | 9 Isolated Municipal Clusters                      |
+-----------------------+------------+------------+----------------------------------------------------+
```

### 3.2. Modality Breakdown

| Modality Type | Target Count | Description & Context in Pilot |
| :--- | :---: | :--- |
| **`CLEAR_DUPLICATE`** | **10** | 4 Chicago parent-child duplicate pairs; 4 SF co-located pairs; 2 NYC co-located pairs |
| **`NOVEL_INCIDENT`** | **16** | Real isolated municipal service requests with zero nearby active incidents |
| **`AMBIGUOUS_SIMILARITY`** | **5** | Adjacent complaints along the same arterial corridor (80m–110m distance) |
| **`DIFFERENT_ISSUE_SAME_LOCATION`** | **4** | Co-located reports (< 15m) across completely orthogonal municipal domains |
| **`SAME_ISSUE_DIFFERENT_LOCATION`** | **2** | Identical complaint types located in distant municipal sectors (> 8.8 km) |
| **`LOCATION_DEFECT`** | **3** | Real public records from Chicago, SF, and NYC with null GPS coordinates |
| **TOTAL** | **40** | **Comprehensive Operational Representation** |

---

## 4. Provenance & Epistemological Ground-Truth Integrity

In compliance with strict research integrity standards:

1. **Zero Fabricated Narratives:** 
   - For Chicago and NYC, where raw citizen text remarks are stripped before publication to prevent PII exposure, `target_report.description` faithfully uses the official service request type, descriptor, and street address without inventing fictional citizen stories.
   - For San Francisco, `target_report.description` directly uses the genuine citizen text from `service_details`.
2. **Honest Ground-Truth Epistemology:**
   - **`human_verified: false`** across all 40 records. No record is falsely certified as having undergone independent human double-blind review.
   - **Distinct Annotation Types:**
     * Chicago duplicate pairs: `"annotation_type": "municipal_parent_child_record"` (grounded in the city's internal dispatch record).
     * SF and NYC candidate pairs: `"annotation_type": "unverified_spatial_heuristic"`.
     * Novel isolated reports: `"annotation_type": "isolated_spatial_query"`.
     * Location defects: `"annotation_type": "null_coordinate_observation"`.
3. **Purity of Ground Truth:**
   - Zero model similarity scores, TF-IDF cosine weights, or embedding similarities are present in `ground_truth`.
   - Ground truth strictly records physical relationships (`SAME_INCIDENT`, `RELATED_BUT_DISTINCT`, `DIFFERENT_INCIDENT`) and triage action invariants (`link_report`, `create_incident`, or `null`).
4. **Complete Source Traceability:**
   - Every case's `metadata` preserves:
     * `portal_dataset_id` (`v6vf-nfxy`, `vw6y-z8j6`, `erm2-nwe9`)
     * `original_source_record_id` (e.g. `SR19-01962746`, `13437452`, `49699794`)
     * `original_source_url` (direct SODA query link)
     * `publisher` and `licence`
     * `retrieval_timestamp`
     * `source_record_snapshot` (complete JSON dictionary of the source record)

---

## 5. Geographic Isolation Verification

The pipeline's automated validator ([`check_cross_partition_leak.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/scripts/ingest_public_311.py#L900-L935)) calculated all pairwise Haversine distances for coordinate pairs in different partitions:

```
======================================================================
CROSS-PARTITION GEOGRAPHIC ISOLATION AUDIT (N=40 CASES)
======================================================================
[INFO] Total Coordinate Pairs Evaluated Across Partitions: 382 pairs
[INFO] Mandatory Buffer Requirement: >= 2,000.0 meters (2.0 km)

MINIMUM CROSS-PARTITION DISTANCES OBSERVED BY METROPOLITAN AREA:
  - Chicago:
      Dev (Lakeview) <-> Cal (Austin):        10,626.1 m (10.63 km)
      Dev (Lakeview) <-> Test (Hyde Park):    14,146.5 m (14.15 km)
      Cal (Austin) <-> Test (Hyde Park):      16,834.2 m (16.83 km)
  - San Francisco (with North Beach replacement):
      Dev (Mission) <-> Cal (Richmond):        4,647.7 m  (4.65 km)
      Cal (Richmond) <-> Test (North Beach):   5,181.4 m  (5.18 km)
      Dev (Mission) <-> Test (North Beach):    2,333.3 m  (2.33 km)  <-- Global Minimum
  - New York City:
      Dev (Brooklyn) <-> Cal (Queens):        11,377.1 m (11.38 km)
      Dev (Brooklyn) <-> Test (Manhattan):     8,581.7 m  (8.58 km)
      Cal (Queens) <-> Test (Manhattan):      11,804.4 m (11.80 km)

GLOBAL AUDIT VERDICT:
  - Minimum Cross-Partition Distance: 2,333.3 meters (2.33 km)
  - Leaks Detected (< 2,000m): ZERO (0 leaks)
  - Result: 100% COMPLIANT WITH GEOSPATIAL ISOLATION SPECIFICATION
======================================================================
```

---

## 6. Automated Test Results

The automated regression test suite ([`ai-services/evaluation/tests/test_public_ingestion.py`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/tests/test_public_ingestion.py)) was executed:

```
============================= test session starts =============================
platform win32 -- Python 3.13.7, pytest-8.3.2, pluggy-1.6.0
rootdir: C:\downloads\Capstone_civic_sense_coding_folder
collected 12 items

CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_json_schema_compliance PASSED [  8%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_total_case_count_and_uniqueness PASSED [ 16%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_source_distribution PASSED [ 25%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_partition_distribution PASSED [ 33%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_canonical_categories PASSED [ 41%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_provenance_and_metadata_completeness PASSED [ 50%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_no_fabricated_ground_truth PASSED [ 58%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_geographic_partition_isolation_minimum_2km PASSED [ 66%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_cluster_partition_integrity PASSED [ 75%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_duplicate_linkage_integrity PASSED [ 83%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_location_defect_handling PASSED [ 91%]
CivicSense/ai-services/evaluation/tests/test_public_ingestion.py::test_civiceval_100_non_regression PASSED [100%]

============================= 12 passed in 0.40s ==============================
```

---

## 7. CivicEval-100 Non-Regression Confirmation

- **Dataset File:** [`ai-services/evaluation/dataset/civic_eval_pilot_100.json`](file:///c:/downloads/Capstone_civic_sense_coding_folder/CivicSense/ai-services/evaluation/dataset/civic_eval_pilot_100.json) was **not modified**.
- **Integrity Verified:** Exactly 100 cases, exactly 9 clusters, exactly 85 internal records and 15 synthetic records preserved.
- **Production Code Integrity:** Zero production files (`server/src/*`, `frontend/src/*`, `ai-services/api/*`) were touched.

---

## 8. Pilot Sign-Off Verdict & Next Steps

### Final Verdict: **INGESTION PILOT PASSED (GO FOR FULL EXTRACTION)**

The controlled ingestion pilot successfully demonstrates that:
1. Public SODA APIs from Chicago, San Francisco, and NYC can be reliably queried with small, paginated, targeted queries.
2. Real municipal service requests can be converted into the CivicSense evaluation schema while maintaining 100% Draft-07 JSON Schema compliance.
3. Provenance and ground truth can be preserved without circular model bias or fabricated descriptions.
4. The geospatial buffer constraint ($\ge 2.0\text{ km}$) is enforced and mathematically guaranteed.

**Recommendation:** Proceed to **Phase 5.2B.3** to expand this validated ingestion pipeline to extract the full 600 public records for the 1,000-case benchmark.

