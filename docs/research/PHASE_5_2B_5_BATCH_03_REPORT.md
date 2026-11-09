# CivicSense — Phase 5.2B.5: Controlled Public Dataset Expansion (Batch 03 Report)

**Status:** Completed & Independently Verified  
**Date:** 2026-11-02  
**Phase:** 5.2B.5  
**Artifacts Generated:**  
- Dataset: `CivicSense/ai-services/evaluation/dataset/civic_eval_public_batch_03_50.json`  
- Schema: `CivicSense/ai-services/evaluation/dataset/civic_eval_public_batch_03_schema.json`  
- Test Suite: `CivicSense/ai-services/evaluation/tests/test_public_batch_03.py`  
- Extraction Engine: `CivicSense/ai-services/evaluation/scripts/extract_batch_03.py`  
- Hardening Pipeline: `CivicSense/ai-services/evaluation/scripts/pipeline_hardening.py`  

---

## 1. Executive Summary & Objective

Phase 5.2B.5 executes the third controlled batch of authentic municipal grievance record acquisition toward the target 600 public records for CivicEval-1K. Batch 03 extracted **50 authentic, un-jittered, human-unverified records** from the live SODA APIs of Chicago 311 (`v6vf-nfxy`), San Francisco 311 (`vw6y-z8j6`), and New York City 311 (`erm2-nwe9`).

A critical objective of Batch 03 was executing targeted partition rebalancing to compensate for Batch 01's empirical partition imbalance (which had 17 dev, 17 calibration, 16 held-out test). Batch 03 strictly enforces the mandated allocation:
- **`dev`:** 21 records (42.0%)
- **`calibration`:** 9 records (18.0%)
- **`held_out_test`:** 20 records (40.0%)

This advances the cumulative public benchmark (Batch 01 + Batch 02 + Batch 03 = 150 cases) to:
- **`dev`:** 58 records (38.7%)
- **`calibration`:** 36 records (24.0%)
- **`held_out_test`:** 56 records (37.3%)

This achieves steady, deterministic mathematical convergence toward the canonical 40% dev / 20% calibration / 40% held-out test benchmark standard across the 150-record public corpus.

Every case was subjected to the full suite of Phase 5.2B.2.2 research hardening conditions: category-aware live SODA spatial radius queries (500m, 30 days), 100% confirmed municipal parent-child duplicate linkage, multi-coordinate full-context geographic isolation ($\ge 2,000\text{ m}$), strict four-tier epistemological metadata enforcement, dynamic canonical category mapping, and Draft-07 JSON Schema validation.

---

## 2. Dataset Cryptographic Integrity & Immutability Verification

All existing evaluation benchmarks were preserved under strict read-only immutability. SHA-256 hashes were computed before and after Batch 03 extraction:

| Dataset File | Role | Record Count | SHA-256 Checksum | Immutability Status |
| :--- | :--- | :---: | :--- | :---: |
| `civic_eval_public_batch_03_50.json` | **New Deliverable** | 50 | `33250a72fee29f719471fe8d99beb18e126e31e8fc04473d8d7b45ec41560e7d` | **Verified** |
| `civic_eval_public_batch_02_50.json` | Baseline Batch 02 | 50 | `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7` | **Unmodified** |
| `civic_eval_public_batch_01_50.json` | Baseline Batch 01 | 50 | `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf` | **Unmodified** |
| `civic_eval_public_pilot_40.json` | Baseline Public Pilot | 40 | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | **Unmodified** |
| `civic_eval_pilot_100.json` | Core Internal Benchmark | 100 | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | **Unmodified** |

---

## 3. Municipal Source & Geographic Cluster Allocations

Batch 03 acquired records across three distinct municipal open-data portals. To preserve spatial separation and eliminate intra-city cross-partition leakage, each municipal source was partitioned into geographically isolated neighborhood clusters:

```
+----------------------------------------------------------------------------------------------------+
|                                    BATCH 03 GEOGRAPHIC ALLOCATIONS                                 |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| City & Portal ID  | Incident Cluster ID         | Urban Locality        | Partition     | Records  |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| Chicago 311       | IC-CHI-NORTH-03             | North Side (Ward 40/47| dev           | 9        |
| (v6vf-nfxy)       | IC-CHI-CENTRAL-03           | West (Ward 27 / 28)   | calibration   | 3        |
|                   | IC-CHI-SOUTH-03             | South Side (Ward 8 / 9| held_out_test | 8        |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| San Francisco 311 | IC-SFO-SOUTH-03             | Excelsior (D11)       | dev           | 6        |
| (vw6y-z8j6)       | IC-SFO-WEST-03              | Sunset/Richmond (D1/4)| calibration   | 3        |
|                   | IC-SFO-NORTH-03             | Marina/Pac Heights(D2)| held_out_test | 6        |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| NYC 311           | IC-NYC-SOUTH-03             | Bay Ridge (Brooklyn)  | dev           | 6        |
| (erm2-nwe9)       | IC-NYC-EAST-03              | Flushing (Queens)     | calibration   | 3        |
|                   | IC-NYC-NORTH-03             | Inwood/Wash Hts (MN)  | held_out_test | 6        |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| TOTALS            | 9 Distinct Clusters         | 3 Major Metros        | 21/9/20       | 50       |
+-------------------+-----------------------------+-----------------------+---------------+----------+
```

### Source Attribution & Licensing Metadata
- **Chicago 311:** Published by the City of Chicago Department of Assets, Information and Services (AIS) under the *City of Chicago Terms of Use / Open Data Public Domain*.
- **San Francisco 311:** Published by the City and County of San Francisco via DataSF under the *Open Data Commons Public Domain Dedication and License (PDDL)*.
- **NYC 311:** Published by the NYC Office of Technology and Innovation (OTI) / NYC 311 Operations under the *NYC Open Data Terms of Use / Public Domain*.

---

## 4. Mandatory Partition Allocation & Benchmark Progression

### 4.1 Batch 03 Partition Breakdown
Batch 03 adhered strictly to the mandated partition allocation:
- `dev`: 21 records (42.0%)
- `calibration`: 9 records (18.0%)
- `held_out_test`: 20 records (40.0%)
- Total: 50 records (100.0%)

### 4.2 Cumulative Public Benchmark Progression (150 Records)
When combined across Batch 01, Batch 02, and Batch 03, the cumulative 150-case public benchmark exhibits continuous progress toward canonical parity:

| Partition | Batch 01 (N=50) | Batch 02 (N=50) | Batch 03 (N=50) | Cumulative (N=150) | Canonical Target (40/20/40) | Current Delta |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **dev** | 17 (34.0%) | 20 (40.0%) | 21 (42.0%) | **58 (38.7%)** | 60 (40.0%) | -1.3% |
| **calibration** | 17 (34.0%) | 10 (20.0%) | 9 (18.0%) | **36 (24.0%)** | 30 (20.0%) | +4.0% |
| **held_out_test** | 16 (32.0%) | 20 (40.0%) | 20 (40.0%) | **56 (37.3%)** | 60 (40.0%) | -2.7% |
| **Total** | 50 (100.0%) | 50 (100.0%) | 50 (100.0%) | **150 (100.0%)** | 150 (100.0%) | 0.0% |

> [!NOTE]
> The cumulative deviation from canonical 40/20/40 has dropped significantly:
> - Dev delta: from -6.0% (Batch 01) to -3.0% (Batch 02) to **-1.3%** (Batch 03).
> - Calibration delta: from +14.0% (Batch 01) to +7.0% (Batch 02) to **+4.0%** (Batch 03).
> - Held-out test delta: from -8.0% (Batch 01) to -4.0% (Batch 02) to **-2.7%** (Batch 03).

---

## 5. Evaluation Modality & Case Catalog

Batch 03 cases span the five public dataset evaluation modalities, utilizing unique non-overlapping case identifiers in the range `0301`–`0321`:

```
+----------------------------------------------------------------------------------------------------+
|                                    BATCH 03 MODALITY BREAKDOWN                                     |
+--------------------------------+------------+-----------------------+-------------------+----------+
| Modality Type                  | Case Range | Epistemological Tier  | Confidence Tier   | Count    |
+--------------------------------+------------+-----------------------+-------------------+----------+
| CLEAR_DUPLICATE                | 0301-0306  | CONFIRMED_MUNICIPAL   | HIGH              | 6 (12%)  |
| NOVEL_INCIDENT                 | 0301-0321  | PROVISIONAL_NEGATIVE  | MEDIUM_PROVISIONAL| 21 (42%) |
| DIFFERENT_ISSUE_SAME_LOCATION  | 0301-0310  | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL| 10 (20%) |
| AMBIGUOUS_SIMILARITY           | 0301-0308  | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL| 8 (16%)  |
| LOCATION_DEFECT                | 0301-0305  | EMPIRICAL_DEFECT      | HIGH              | 5 (10%)  |
+--------------------------------+------------+-----------------------+-------------------+----------+
| TOTAL                          |            |                       |                   | 50 (100%)|
+--------------------------------+------------+-----------------------+-------------------+----------+
```

### 5.1 Clear Duplicates (`CE-DUP-0301` to `CE-DUP-0306`)
All 6 duplicate cases are authentic child service requests from Chicago 311 where `duplicate=true` and `parent_sr_number` is verified directly from municipal intake:
- `CE-DUP-0301` (dev, Ward 47): Child `SR26-02193085` -> Parent `SR26-02193074` ("Water On Street Complaint", co-located)
- `CE-DUP-0302` (dev, Ward 47): Child `SR26-02205607` -> Parent `SR26-02205443` ("Yard Waste Pick-Up Request", co-located)
- `CE-DUP-0303` (calibration, Ward 27): Child `SR26-02199476` -> Parent `SR26-01901687` ("Graffiti Removal Request", co-located)
- `CE-DUP-0304` (calibration, Ward 28): Child `SR26-02196342` -> Parent `SR26-01843520` ("Pothole in Street Complaint", co-located)
- `CE-DUP-0305` (held_out_test, Ward 9): Child `SR26-02205124` -> Parent `SR26-02198141` ("Garbage Cart Maintenance", co-located)
- `CE-DUP-0306` (held_out_test, Ward 8): Child `SR26-02203744` -> Parent `SR26-01899264` ("Tree Debris Clean-Up Request", co-located)
- **Confirmed Municipal Ratio:** $6 / 6 = 100.0\%$ (exceeds the $\ge 70.0\%$ threshold).

### 5.2 Novel Incidents (`CE-NOV-0301` to `CE-NOV-0321`)
21 isolated complaints verified via live SODA 500m / 30-day spatial radius queries:
- Chicago: 7 records (`CE-NOV-0301` to `CE-NOV-0307`)
- San Francisco: 7 records (`CE-NOV-0308` to `CE-NOV-0314`)
- NYC: 7 records (`CE-NOV-0315` to `CE-NOV-0321`)
- **Verification Result:** Live SODA queries executed with category-aware filtering; all 21 retain `PROVISIONAL_NEGATIVE` epistemological status.

### 5.3 Co-located Orthogonal Grievances (`CE-COL-0301` to `CE-COL-0310`)
10 cases pairing a target complaint with an orthogonal municipal grievance at the exact coordinates:
- Chicago: 4 records (`CE-COL-0301` to `CE-COL-0304`)
- San Francisco: 3 records (`CE-COL-0305` to `CE-COL-0307`)
- NYC: 3 records (`CE-COL-0308` to `CE-COL-0310`)
- **Dynamic Category Validation:** In every case, target category $\neq$ candidate category.

### 5.4 Ambiguous Spatial Corridors (`CE-AMB-0301` to `CE-AMB-0308`)
8 cases located within the 100m–200m ambiguous distance corridor from an active incident:
- Chicago: 2 records (`CE-AMB-0301`, `CE-AMB-0302`)
- San Francisco: 3 records (`CE-AMB-0303` to `CE-AMB-0305`)
- NYC: 3 records (`CE-AMB-0306` to `CE-AMB-0308`)

### 5.5 Location Defects (`CE-LOC-0301` to `CE-LOC-0305`)
5 authentic municipal records retrieved with empirical null coordinates from municipal portals:
- Chicago: `CE-LOC-0301` (dev, `SR26-02205806`, "Aircraft Noise Complaint", null coordinates)
- SF: `CE-LOC-0302` (dev, `202000249277`, "Autonomous Vehicle", null coordinates)
- SF: `CE-LOC-0303` (held_out_test, `202000249242`, "General Request - Catchall", null coordinates)
- NYC: `CE-LOC-0304` (dev, `70951617`, "Street Condition", null coordinates)
- NYC: `CE-LOC-0305` (held_out_test, `70954940`, "Street Condition", null coordinates)

---

## 6. Scientific Hardening & Verification Results

### 6.1 Condition 1: Category-Aware Live SODA Novelty Verification
All 21 novel incident records executed live SODA spatial radius queries ($R = 500\text{ m}$, $T = 30\text{ days}$) with category-aware compatibility filtering. All 21 queries executed against live endpoints with complete query URLs, HTTP retrieval metadata, and zero unhandled exceptions. In accordance with epistemology guidelines, no novel record was marked "confirmed novel"; all 21 cases retain `PROVISIONAL_NEGATIVE`.

### 6.2 Condition 2: Duplicate Evidence Prioritization
`DuplicateEvidenceAuditor.audit_duplicate_cases` audited all 6 duplicate cases:
- Total duplicate cases: 6
- Confirmed municipal parent-child cases: 6
- Heuristic candidate pairs: 0
- Confirmed ratio: **100.0%** (mandate $\ge 70.0\%$)
- Invalid heuristic claims: **0** (Status: **PASS**)

### 6.3 Condition 3: Full-Context Multi-Coordinate Geographic Isolation
The full-context geographic validator evaluated every coordinate across `target_report`, `nearby_reports`, and `active_incidents` using the Haversine great-circle formula:

$$d = 2R \arcsin\left(\sqrt{\sin^2\left(\frac{\Delta \phi}{2}\right) + \cos(\phi_1)\cos(\phi_2)\sin^2\left(\frac{\Delta \lambda}{2}\right)}\right)$$

Results across all evaluation scopes:
1. **Batch 03 Internal:** Minimum cross-partition distance = **5,394.91 m (5.39 km)** -> **PASS**
2. **Batch 03 + Batch 02 Combined:** Minimum cross-partition distance = **3,356.59 m (3.36 km)** -> **PASS**
3. **Batch 03 + Batch 01 Combined:** Minimum cross-partition distance = **2,903.39 m (2.90 km)** -> **PASS**
4. **Batch 03 + Pilot 40 Combined:** Minimum cross-partition distance = **2,078.32 m (2.08 km)** -> **PASS**
5. **Batch 03 vs Pilot 100 (Bipartite):** Minimum cross-partition distance = **13,336,618.89 m (13,336.62 km)** -> **PASS**

### 6.4 Condition 4: Epistemological Metadata Enforcement & Anti-Fabrication
`EpistemologicalMetadataEnforcer.validate_all_cases` inspected 100% of cases for metadata integrity:
- Four-tier epistemology distribution: 6 `CONFIRMED_MUNICIPAL`, 21 `PROVISIONAL_NEGATIVE`, 18 `PROVISIONAL_HEURISTIC`, 5 `EMPIRICAL_DEFECT`.
- Three-tier confidence distribution: 11 `HIGH`, 39 `MEDIUM_PROVISIONAL`, 0 `LOW_PROVISIONAL_UNVERIFIED`.
- Anti-fabrication check: **100% of cases have `human_verified: false`**. Zero fabricated human adjudication claims.
- Provenance completeness: 100% contain `publisher`, `original_source_record_id`, `original_source_url`, `query_endpoint`, and `licence`.

### 6.5 Condition 5: Canonical Category Taxonomy
All records strictly conform to the 7 canonical CivicSense categories (`roads`, `footpaths`, `drainage`, `water`, `garbage`, `sanitation`, `streetlights`). Ambiguous public portal categories (e.g. graffiti, tree debris, vacant lot, parking) were mapped deterministically according to documented taxonomy rules without category mutation.

---

## 7. Automated Test Suite Execution & Non-Regression

Testing verified complete system integrity across all levels:

```
======================================================================
TEST EXECUTION SUMMARY
======================================================================
1. Batch 03 Test Suite (test_public_batch_03.py):
   - 17 / 17 PASSED (100%) in 0.37s
   - Verified schema compliance, case uniqueness, partition split (21/9/20),
     source quotas, isolation buffers, duplicate ratios, and baseline immutability.

2. Full Evaluation Test Suite (ai-services/evaluation/tests/):
   - 87 / 87 PASSED (100%) in 9.62s
   - Verified pipeline hardening, Pilot 40, Batch 01, Batch 02, and Batch 03.

3. Core AI Service Test Suite (ai-services/tests/):
   - 151 / 151 PASSED (100%) in 71.28s
   - Zero regressions across triage, proposal, and embedding services.
======================================================================
```

---

## 8. Batch 04 Transition & Recommendation

```
+----------------------------------------------------------------------------------------------------+
|                                      FINAL PHASE VERDICT                                           |
|                                                                                                    |
|                                         GO FOR BATCH 04                                            |
|                                (Subject to Phase 5.2B.5.1 Audit Gate)                              |
+----------------------------------------------------------------------------------------------------+
```

### Justification
1. **Target Met Across All Dimensions:** 50 authentic records acquired with exact quotas (Chicago: 20, SF: 15, NYC: 15) and mandatory partition allocation (dev: 21, calibration: 9, held_out_test: 20).
2. **Cumulative Rebalancing Validated:** Cumulative progression across 150 public records reached 58 dev (38.7%), 36 calibration (24.0%), and 56 held_out_test (37.3%), cutting deviation from canonical 40/20/40 to under 4%.
3. **Immutability Maintained:** All historical benchmark files (`civic_eval_pilot_100.json`, `civic_eval_public_pilot_40.json`, `civic_eval_public_batch_01_50.json`, `civic_eval_public_batch_02_50.json`) maintained 100% identical SHA-256 hashes.
4. **Zero Production Impact:** Zero changes to production application code or operational databases.
5. **Phase Gate Concluded:** Work terminates immediately upon Batch 03 completion. As required, Batch 04 extraction is strictly NOT initiated pending independent audit authorization.

### Recommended Batch 04 Specifications
- **Target Record Count:** 50 authentic records (advancing the public benchmark from 150 to 200 records).
- **Target Partition Split:** 22 dev (44.0%), 4 calibration (8.0%), 24 held_out_test (48.0%), bringing cumulative distribution to 80 dev (40.0%), 40 calibration (20.0%), 80 held_out_test (40.0%) across 200 public records.
- **Case ID Range:** `0351`–`0372` (or `0401`–`0422`).
- **Cluster Selection:** Retain North (dev), Central/West (calibration), and South (held-out test) geographic partitioning to maintain $> 2,000\text{ m}$ isolation across all batches.

