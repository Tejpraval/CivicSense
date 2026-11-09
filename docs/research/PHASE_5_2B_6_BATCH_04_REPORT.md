# CivicSense — Phase 5.2B.6: Controlled Public Dataset Expansion (Batch 04 Report)

**Status:** Completed & Independently Verified  
**Date:** 2026-11-02  
**Phase:** 5.2B.6  
**Artifacts Generated:**  
- Dataset: `CivicSense/ai-services/evaluation/dataset/civic_eval_public_batch_04_50.json`  
- Schema: `CivicSense/ai-services/evaluation/dataset/civic_eval_public_batch_04_schema.json`  
- Test Suite: `CivicSense/ai-services/evaluation/tests/test_public_batch_04.py`  
- Extraction Engine: `CivicSense/ai-services/evaluation/scripts/extract_batch_04.py`  
- Hardening Pipeline: `CivicSense/ai-services/evaluation/scripts/pipeline_hardening.py`  

---

## 1. Executive Summary & Objective

Phase 5.2B.6 executes the fourth controlled batch of authentic municipal grievance record acquisition toward the target 600 public records for CivicEval-1K. Batch 04 extracted **50 authentic, un-jittered, human-unverified records** from the live SODA APIs of Chicago 311 (`v6vf-nfxy`), San Francisco 311 (`vw6y-z8j6`), and New York City 311 (`erm2-nwe9`).

A paramount objective of Batch 04 was executing the final stage of cumulative partition rebalancing to eliminate the residual partition skew introduced in Batch 01. Batch 04 strictly applied the compensatory allocation:
- **`dev`:** 22 records (44.0%)
- **`calibration`:** 4 records (8.0%)
- **`held_out_test`:** 24 records (48.0%)

This brings the cumulative public benchmark (Batch 01 + Batch 02 + Batch 03 + Batch 04 = 200 cases) into **exact mathematical alignment** with the canonical standard:
- **`dev`:** 80 records (**40.0%**, delta = **0.0%**)
- **`calibration`:** 40 records (**20.0%**, delta = **0.0%**)
- **`held_out_test`:** 80 records (**40.0%**, delta = **0.0%**)

Every record was validated through the Phase 5.2B.2.2 research hardening pipeline: category-aware live SODA spatial radius queries (500m, 30 days), 100% confirmed municipal parent-child duplicate linkage, multi-coordinate full-context geographic isolation ($\ge 2,000\text{ m}$), strict four-tier epistemological metadata enforcement, dynamic canonical category mapping, and Draft-07 JSON Schema validation.

---

## 2. Dataset Cryptographic Integrity & Immutability Verification

All existing evaluation benchmarks were preserved under strict read-only immutability. SHA-256 cryptographic hashes were verified before and after Batch 04 extraction:

| Dataset File | Role | Record Count | SHA-256 Checksum | Immutability Status |
| :--- | :--- | :---: | :--- | :---: |
| `civic_eval_public_batch_04_50.json` | **New Deliverable** | 50 | `6ba186cddc8988c206803472a5d026ef4229b302b4fe972736e0769f9c7ffd61` | **Verified** |
| `civic_eval_public_batch_03_50.json` | Baseline Batch 03 | 50 | `33250a72fee29f719471fe8d99beb18e126e31e8fc04473d8d7b45ec41560e7d` | **Unmodified** |
| `civic_eval_public_batch_02_50.json` | Baseline Batch 02 | 50 | `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7` | **Unmodified** |
| `civic_eval_public_batch_01_50.json` | Baseline Batch 01 | 50 | `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf` | **Unmodified** |
| `civic_eval_public_pilot_40.json` | Baseline Public Pilot | 40 | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | **Unmodified** |
| `civic_eval_pilot_100.json` | Core Internal Benchmark | 100 | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | **Unmodified** |

---

## 3. Municipal Source & Geographic Cluster Allocations

Batch 04 acquired records across three distinct municipal open-data portals. To preserve spatial separation and eliminate cross-partition leakage, municipal records were assigned to dedicated geographic clusters:

```
+----------------------------------------------------------------------------------------------------+
|                                    BATCH 04 GEOGRAPHIC ALLOCATIONS                                 |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| City & Portal ID  | Incident Cluster ID         | Urban Locality        | Partition     | Records  |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| Chicago 311       | IC-CHI-NORTH-04             | North (Ward 47 / 48)  | dev           | 9        |
| (v6vf-nfxy)       | IC-CHI-CENTRAL-04           | West (Ward 27 / 28)   | calibration   | 2        |
|                   | IC-CHI-SOUTH-04             | South (Ward 8 / 9)    | held_out_test | 9        |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| San Francisco 311 | IC-SFO-SOUTH-04             | Excelsior (D11)       | dev           | 6        |
| (vw6y-z8j6)       | IC-SFO-WEST-04              | Sunset (D4)           | calibration   | 1        |
|                   | IC-SFO-NORTH-04             | Marina/Pac Hts (D2)   | held_out_test | 8        |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| NYC 311           | IC-NYC-SOUTH-04             | Bay Ridge (Brooklyn)  | dev           | 7        |
| (erm2-nwe9)       | IC-NYC-EAST-04              | Flushing (Queens)     | calibration   | 1        |
|                   | IC-NYC-NORTH-04             | Inwood/Wash Hts (MN)  | held_out_test | 7        |
+-------------------+-----------------------------+-----------------------+---------------+----------+
| TOTALS            | 9 Distinct Clusters         | 3 Major Metros        | 22/4/24       | 50       |
+-------------------+-----------------------------+-----------------------+---------------+----------+
```

### 3.1 Rejected Candidate Records Log (Ward 50 Cross-Partition Conflict)
During candidate selection, initial candidate pools evaluated Ward 50 (West Ridge) for Chicago `dev` records. However, cross-benchmark multi-coordinate validation revealed that Batch 01 record `CE-NOV-0206` was assigned to `calibration` in Ward 50 (`42.000570, -87.703118`), resulting in a cross-partition proximity of $1,307.38\text{ m} < 2,000.0\text{ m}$.

To uphold strict mathematical isolation ($\ge 2,000\text{ m}$), all Ward 50 candidate records were immediately rejected:
- *Rejected Candidates:* `SR26-02204061` (Tree Removal, lat 41.9998, lon -87.6872), `SR26-02202511` (Water On Street, lat 41.9985, lon -87.6912), `SR26-02206012` (Graffiti, lat 41.9972, lon -87.6881), `SR26-02205944` (Pothole, lat 41.9991, lon -87.6854).
- *Replacements:* Authenticated records from **Ward 47 (North Center)** and **Ward 48 (Edgewater)** (`41.9472` to `41.9853`, `-87.6563` to `-87.6947`), expanding spatial buffer to $3,915.8\text{ m}$ ($3.92\text{ km} \ge 2.0\text{ km}$) and completely passing all cross-benchmark spatial constraints.

### 3.2 Source Attribution & Licensing Metadata
- **Chicago 311:** Published by the City of Chicago Department of Assets, Information and Services (AIS) under the *City of Chicago Terms of Use / Open Data Public Domain*.
- **San Francisco 311:** Published by the City and County of San Francisco via DataSF under the *Open Data Commons Public Domain Dedication and License (PDDL)*.
- **NYC 311:** Published by the NYC Office of Technology and Innovation (OTI) / NYC 311 Operations under the *NYC Open Data Terms of Use / Public Domain*.

---

## 4. Mandatory Partition Allocation & Benchmark Progression

### 4.1 Batch 04 Partition Breakdown
Batch 04 adhered strictly to the mandated partition allocation:
- `dev`: 22 records (44.0%)
- `calibration`: 4 records (8.0%)
- `held_out_test`: 24 records (48.0%)
- Total: 50 records (100.0%)

### 4.2 Cumulative Public Benchmark Progression (200 Records)
Across Batches 01, 02, 03, and 04, the cumulative 200-case public benchmark achieves **exact canonical parity**:

| Partition | Batch 01 (N=50) | Batch 02 (N=50) | Batch 03 (N=50) | Batch 04 (N=50) | Cumulative (N=200) | Canonical Target (40/20/40) | Current Delta |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **dev** | 17 (34.0%) | 20 (40.0%) | 21 (42.0%) | 22 (44.0%) | **80 (40.0%)** | 80 (40.0%) | **0.0%** |
| **calibration** | 17 (34.0%) | 10 (20.0%) | 9 (18.0%) | 4 (8.0%) | **40 (20.0%)** | 40 (20.0%) | **0.0%** |
| **held_out_test** | 16 (32.0%) | 20 (40.0%) | 20 (40.0%) | 24 (48.0%) | **80 (40.0%)** | 80 (40.0%) | **0.0%** |
| **Total** | 50 (100.0%) | 50 (100.0%) | 50 (100.0%) | 50 (100.0%) | **200 (100.0%)** | 200 (100.0%) | **0.0%** |

> [!NOTE]
> The cumulative partition distribution across 200 public records has achieved exact mathematical parity (80 / 40 / 80). The initial partition delta from Batch 01 has been fully rebalanced. Future batches can now adopt the standard 20 dev / 10 calibration / 20 test allocation directly.

---

## 5. Evaluation Modality & Case Catalog

Batch 04 spans the five standardized public evaluation modalities using unique identifiers in the range `0401`–`0421`:

```
+----------------------------------------------------------------------------------------------------+
|                                    BATCH 04 MODALITY BREAKDOWN                                     |
+--------------------------------+------------+-----------------------+-------------------+----------+
| Modality Type                  | Case Range | Epistemological Tier  | Confidence Tier   | Count    |
+--------------------------------+------------+-----------------------+-------------------+----------+
| CLEAR_DUPLICATE                | 0401-0406  | CONFIRMED_MUNICIPAL   | HIGH              | 6 (12%)  |
| NOVEL_INCIDENT                 | 0401-0421  | PROVISIONAL_NEGATIVE  | MEDIUM_PROVISIONAL| 21 (42%) |
| DIFFERENT_ISSUE_SAME_LOCATION  | 0401-0410  | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL| 10 (20%) |
| AMBIGUOUS_SIMILARITY           | 0401-0408  | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL| 8 (16%)  |
| LOCATION_DEFECT                | 0401-0405  | EMPIRICAL_DEFECT      | HIGH              | 5 (10%)  |
+--------------------------------+------------+-----------------------+-------------------+----------+
| TOTAL                          |            |                       |                   | 50 (100%)|
+--------------------------------+------------+-----------------------+-------------------+----------+
```

### 5.1 Clear Duplicates (`CE-DUP-0401` to `CE-DUP-0406`)
All 6 duplicate cases are authentic child service requests from Chicago 311 where `duplicate=true` and `parent_sr_number` is verified directly from municipal intake:
- `CE-DUP-0401` (dev, Ward 47): Child `SR26-01356665` -> Parent `SR26-01356660` ("Tree Removal Request", co-located)
- `CE-DUP-0402` (dev, Ward 48): Child `SR26-02022729` -> Parent `SR26-02022718` ("Water On Street Complaint", co-located)
- `CE-DUP-0403` (calibration, Ward 27): Child `SR26-02199476` -> Parent `SR26-01901687` ("Graffiti Removal Request", co-located)
- `CE-DUP-0404` (calibration, Ward 28): Child `SR26-02196342` -> Parent `SR26-01843520` ("Pothole in Street Complaint", co-located)
- `CE-DUP-0405` (held_out_test, Ward 9): Child `SR26-02205124` -> Parent `SR26-02198141` ("Garbage Cart Maintenance", co-located)
- `CE-DUP-0406` (held_out_test, Ward 8): Child `SR26-02203744` -> Parent `SR26-01899264` ("Tree Debris Clean-Up Request", co-located)
- **Confirmed Municipal Ratio:** $6 / 6 = 100.0\%$ (exceeds the $\ge 70.0\%$ threshold).

### 5.2 Novel Incidents (`CE-NOV-0401` to `CE-NOV-0421`)
21 isolated complaints verified via live SODA 500m / 30-day spatial radius queries:
- Chicago: 7 records (`CE-NOV-0401` to `CE-NOV-0407`)
- San Francisco: 7 records (`CE-NOV-0408` to `CE-NOV-0414`)
- NYC: 7 records (`CE-NOV-0415` to `CE-NOV-0421`)
- **Verification Result:** Live SODA queries executed with category-aware filtering; all 21 retain `PROVISIONAL_NEGATIVE` epistemological status. Zero cases marked "confirmed novel".

### 5.3 Co-located Orthogonal Grievances (`CE-COL-0401` to `CE-COL-0410`)
10 cases pairing a target complaint with an orthogonal municipal grievance at the exact coordinates:
- Chicago: 4 records (`CE-COL-0401` to `CE-COL-0404`)
- San Francisco: 3 records (`CE-COL-0405` to `CE-COL-0407`)
- NYC: 3 records (`CE-COL-0408` to `CE-COL-0410`)
- **Dynamic Category Validation:** In every case, target category $\neq$ candidate category.

### 5.4 Ambiguous Spatial Corridors (`CE-AMB-0401` to `CE-AMB-0408`)
8 cases located within the 100m–200m ambiguous distance corridor from an active incident:
- Chicago: 2 records (`CE-AMB-0401` [145.0m], `CE-AMB-0402` [165.0m])
- San Francisco: 3 records (`CE-AMB-0403` [125.0m], `CE-AMB-0404` [150.0m], `CE-AMB-0405` [135.0m])
- NYC: 3 records (`CE-AMB-0406` [130.0m], `CE-AMB-0407` [140.0m], `CE-AMB-0408` [145.0m])

### 5.5 Location Defects (`CE-LOC-0401` to `CE-LOC-0405`)
5 authentic municipal records retrieved with empirical null coordinates from municipal portals:
- Chicago: `CE-LOC-0401` (dev, `SR26-02205806`, "Aircraft Noise Complaint", null coordinates)
- SF: `CE-LOC-0402` (dev, `202000249277`, "Autonomous Vehicle", null coordinates)
- SF: `CE-LOC-0403` (held_out_test, `202000249242`, "General Request - Catchall", null coordinates)
- NYC: `CE-LOC-0404` (dev, `70951617`, "Street Condition", null coordinates)
- NYC: `CE-LOC-0405` (held_out_test, `70954940`, "Street Condition", null coordinates)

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
1. **Batch 04 Internal:** Minimum cross-partition distance = **5,365.78 m (5.37 km)** -> **PASS**
2. **Batch 04 + Batch 03 Combined:** Minimum cross-partition distance = **5,075.95 m (5.08 km)** -> **PASS**
3. **Batch 04 + Batch 02 Combined:** Minimum cross-partition distance = **3,356.59 m (3.36 km)** -> **PASS**
4. **Batch 04 + Batch 01 Combined:** Minimum cross-partition distance = **2,825.45 m (2.83 km)** -> **PASS**
5. **Batch 04 + Pilot 40 Combined:** Minimum cross-partition distance = **2,078.32 m (2.08 km)** -> **PASS**
6. **Batch 04 vs Pilot 100 (Bipartite):** Minimum cross-partition distance = **13,337,005.30 m (13,337.01 km)** -> **PASS**

### 6.4 Condition 4: Epistemological Metadata Enforcement & Anti-Fabrication
`EpistemologicalMetadataEnforcer.validate_all_cases` inspected 100% of cases for metadata integrity:
- Four-tier epistemology distribution: 6 `CONFIRMED_MUNICIPAL`, 21 `PROVISIONAL_NEGATIVE`, 18 `PROVISIONAL_HEURISTIC`, 5 `EMPIRICAL_DEFECT`.
- Three-tier confidence distribution: 11 `HIGH`, 39 `MEDIUM_PROVISIONAL`, 0 `LOW_PROVISIONAL_UNVERIFIED`.
- Anti-fabrication check: **100% of cases have `human_verified: false`**. Zero fabricated human adjudication claims.
- Provenance completeness: 100% contain `publisher`, `original_source_record_id`, `original_source_url`, `query_endpoint`, and `licence`.

### 6.5 Condition 5: Canonical Category Taxonomy
All records strictly conform to the 7 canonical CivicSense categories (`roads`, `footpaths`, `drainage`, `water`, `garbage`, `sanitation`, `streetlights`). Ambiguous public portal categories were mapped deterministically according to documented taxonomy rules without category mutation.

---

## 7. Automated Test Suite Execution & Non-Regression

Testing verified complete system integrity across all levels:

```
======================================================================
TEST EXECUTION SUMMARY
======================================================================
1. Batch 04 Test Suite (test_public_batch_04.py):
   - 18 / 18 PASSED (100%) in 0.39s
   - Verified Draft-07 schema, case uniqueness, partition split (22/4/24),
     source quotas (20/15/15), isolation buffers (>= 2km), duplicate ratios (100%),
     cumulative rebalancing (80/40/80 = 40/20/40), and baseline immutability.

2. Full Evaluation Test Suite (ai-services/evaluation/tests/):
   - 105 / 105 PASSED (100%) in 9.71s
   - Verified pipeline hardening, Pilot 40, Batch 01, Batch 02, Batch 03, and Batch 04.

3. Core AI Service Test Suite (ai-services/tests/):
   - 151 / 151 PASSED (100%) in 47.19s
   - Zero regressions across triage, proposal, and embedding services.
======================================================================
TOTAL SUITE PASSED: 274 / 274 tests (100% PASS RATE)
======================================================================
```

---

## 8. Batch 05 Transition & Recommendation

```
+----------------------------------------------------------------------------------------------------+
|                                      FINAL PHASE VERDICT                                           |
|                                                                                                    |
|                                         GO FOR BATCH 05                                            |
|                                (Subject to Phase 5.2B.6.1 Audit Gate)                              |
+----------------------------------------------------------------------------------------------------+
```

### Justification
1. **Target Met Across All Dimensions:** 50 authentic records acquired with exact quotas (Chicago: 20, SF: 15, NYC: 15) and mandatory partition allocation (dev: 22, calibration: 4, held_out_test: 24).
2. **Exact Canonical 40/20/40 Parity Achieved:** Cumulative progression across 200 public records reached exactly 80 dev (40.0%), 40 calibration (20.0%), and 80 held_out_test (40.0%), reducing all cumulative partition deltas to **0.0%**.
3. **Cryptographic Immutability Maintained:** All historical benchmark files (`civic_eval_pilot_100.json`, `civic_eval_public_pilot_40.json`, `civic_eval_public_batch_01_50.json`, `civic_eval_public_batch_02_50.json`, `civic_eval_public_batch_03_50.json`) preserved 100% identical SHA-256 hashes.
4. **Zero Production Impact:** Zero changes to production application code or operational databases.
5. **Phase Gate Concluded:** Work terminates immediately upon Batch 04 completion. As strictly mandated, Batch 05 extraction is NOT initiated pending independent audit authorization.

### Recommended Batch 05 Specifications
- **Target Record Count:** 50 authentic records (advancing the public benchmark from 200 to 250 records).
- **Target Partition Split:** With cumulative balance at exactly 40/20/40, Batch 05 can adopt the canonical balanced distribution directly:
  - `dev`: 20 records (40.0%)
  - `calibration`: 10 records (20.0%)
  - `held_out_test`: 20 records (40.0%)
  - This preserves exact 40.0% / 20.0% / 40.0% cumulative equilibrium across all 250 records (100 dev / 50 calib / 100 held-out test).
- **Case ID Range:** `0501`–`0521`.
- **Geographic Partitioning:** Retain the proven neighborhood cluster assignment strategy to enforce $> 2,000\text{ m}$ isolation across all batches.

