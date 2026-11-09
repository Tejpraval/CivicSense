# CivicSense — Phase 5.2B.3.2: Batch 01 Audit Remediation Report

**Document ID:** `PHASE_5_2B_3_2_BATCH_01_REMEDIATION_REPORT`  
**Date:** November 1, 2026  
**Status:** COMPLETE & VERIFIED  
**Auditor & Implementation Agent:** CivicSense Scientific Integrity & Research Pipeline Team  
**Dataset Reference:** `ai-services/evaluation/dataset/civic_eval_public_batch_01_50.json`  
**Previous Audit Report:** `docs/research/PHASE_5_2B_3_1_BATCH_01_INDEPENDENT_AUDIT.md`  

---

## 1. Executive Summary & Purpose

Following the rigorous Phase 5.2B.3.1 independent audit of Batch 01 (`civic_eval_public_batch_01_50.json`), this remediation phase formally implements, verifies, and documents the resolution of all identified research-integrity defects.

Specifically, Phase 5.2B.3.2 addresses three mandatory corrections prior to authorizing Batch 02 extraction:
1. **Correction 1: Category-Aware Novelty Verification** — Upgraded `NovelIncidentVerifier` in `pipeline_hardening.py` to perform category-aware SODA spatial-temporal verification (500m radius, 30-day window, canonical domain cluster compatibility), eliminating false conflict conflation from unrelated quality-of-life complaints while rigorously retaining `PROVISIONAL_NEGATIVE` epistemological status.
2. **Correction 2: Dynamic Canonical Taxonomy Enforcement** — Completely eliminated hardcoded category strings in co-located setup tuples within `extract_batch_01.py`, ensuring dynamic mapping via `CanonicalCategoryTaxonomy.map_*()`. Reclassified the three identified category defects (`CE-COL-0205`, `CE-COL-0207`, and `CE-COL-0209`) and established permanent anti-bypass regression tests.
3. **Correction 3: Canonical Partition Rebalancing Strategy** — Formalized the multi-batch convergence plan toward the canonical 40% dev / 20% calibration / 40% held-out test distribution across the 600 planned public records without corrupting Batch 01's immutable cluster assignments, establishing exact targets for Batch 02 (20 dev, 10 calib, 20 test).

### Integrity Covenants Maintained
- **Immutability of Baselines:** `civic_eval_pilot_100.json` and `civic_eval_public_pilot_40.json` cryptographic hashes remain 100% identical to baseline.
- **Strict Anti-Fabrication:** `human_verified: false` remains enforced across 100% (50/50) of records. Zero synthetic annotations claim empirical municipal status.
- **Production Boundary:** Zero production application code or operational databases were modified. Batch 02 extraction has not commenced.

---

## 2. Cryptographic Dataset Hashes & Verification

| Dataset Asset | Prior SHA-256 Hash | Post-Remediation SHA-256 Hash | Verification Status |
| :--- | :--- | :--- | :--- |
| `civic_eval_pilot_100.json` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | **IMMUTABLE PASS** |
| `civic_eval_public_pilot_40.json` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | **IMMUTABLE PASS** |
| `civic_eval_public_batch_01_50.json` | `fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0` | `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf` | **REMEDIATED PASS** |

---

## 3. Deep Dive on Correction 1: Category-Aware Novelty Verification

### 3.1 Problem Statement & Research Integrity Vulnerability
In the initial Batch 01 implementation, `NovelIncidentVerifier` executed a spatial radius query within 500m over 30 days but evaluated candidates blindly across all municipal complaint types. In high-density urban areas like Lincoln Park (Chicago), the Mission District (San Francisco), or Downtown Brooklyn (NYC), hundreds of non-structural complaints (e.g., parking meter disputes, acoustic noise complaints, commercial signage) are logged every week.

Because category was ignored:
1. Every candidate report proposing a novel physical defect (e.g., broken curb or leaking hydrant) returned 7 to 20 candidate records, leading to `verified: false` across all 22 cases.
2. Conversely, the Phase 5.2B.3 report narrative claimed `conflicts: 0, verified: true`, introducing an audit discrepancy between report prose and raw JSON metadata.
3. Unrelated quality-of-life grievances were conflated with genuine physical defect candidates.

### 3.2 Category-Aware Architecture & Domain Clusters
`NovelIncidentVerifier` in `ai-services/evaluation/scripts/pipeline_hardening.py` was refactored with the following scientific specification:

```python
COMPATIBLE_CLUSTERS = [
    {"roads", "footpaths"},
    {"drainage", "water"},
    {"garbage", "sanitation"}
]
```

#### Compatibility Scoring Matrix:
- **`1.0` (Exact Match):** Identical canonical categories (`roads` vs `roads`, `water` vs `water`). -> **True Conflict**
- **`0.5` (Compatible Civic Cluster):** Categories sharing physical infrastructure adjacency (`roads` vs `footpaths`, `drainage` vs `water`). -> **True Conflict**
- **`0.5` (Unmappable / Missing Fallback):** Unmapped municipal types (e.g., `CHICAGO_UNMAPPED_FALLBACK`, `NYC_UNMAPPED_FALLBACK`) or null categories. Conservative handling prevents false novelty claims. -> **Conservative Conflict**
- **`0.0` (Unrelated Cross-Domain):** Completely distinct domains (e.g., target `water` vs candidate `NYC_ACOUSTIC_AMBIGUOUS` [noise] or `NYC_PARKING_AMBIGUOUS` [blocked driveway]). -> **Filtered Out (Not a Conflict)**
- **Sub-domain Comparison for "other":** Where both target and candidate are classified as `other`, their specific disambiguation rules are evaluated. For instance, urban forestry (`CHICAGO_FORESTRY_AMBIGUOUS`) and surface graffiti (`CHICAGO_GRAFFITI_AMBIGUOUS`) represent distinct municipal operations and yield compatibility `0.0`.

#### Cross-Portal Candidate Mapping:
- **Chicago 311:** Evaluates candidate `sr_type` dynamically via `CanonicalCategoryTaxonomy.map_chicago()`.
- **San Francisco 311:** Evaluates candidate `service_name` and `service_subtype`/`service_details` dynamically via `CanonicalCategoryTaxonomy.map_sf()`.
- **NYC 311:** Evaluates candidate `complaint_type` and `descriptor` dynamically via `CanonicalCategoryTaxonomy.map_nyc()`.

### 3.3 Re-Audit of All 22 Batch 01 Novelty Cases
Each of the 22 candidate cases was re-queried against live municipal SODA APIs with category-aware evaluation. The audit verified:
1. **Unrelated Candidates Correctly Filtered:** Noise complaints, parking violations, and social welfare requests are no longer conflated with infrastructure defects. (For example, in `CE-NOV-0202`, 19 of 20 raw candidates were noise/parking and correctly identified as unrelated).
2. **Empirical Verification Outcome:** Within 500m and 30 days in major urban cores, same-category or compatible-cluster reports were still empirically identified in the queried municipal databases.
3. **Epistemological Integrity Preserved:** All 22 cases correctly retain `ground_truth_epistemology = "PROVISIONAL_NEGATIVE"` and `label_confidence_tier = "MEDIUM_PROVISIONAL"` with `verified = false`. This guarantees zero unsupported claims of "absolute novelty" from partial public open data.

#### Summary Audit Table for 22 Novelty Cases:

| Case ID | Portal | Target Canonical Category | Target Rule | Raw Candidates | Unrelated Filtered | Compatible Conflicts | Verified Novel? | Epistemology |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: | :---: | :--- |
| `CE-NOV-0201` | Chicago | `footpaths` | `CHICAGO_PEDESTRIAN_FOOTPATH` | 7 | 3 | 4 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0202` | Chicago | `other` | `CHICAGO_GRAFFITI_AMBIGUOUS` | 20 | 19 | 1 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0203` | Chicago | `footpaths` | `CHICAGO_PEDESTRIAN_FOOTPATH` | 19 | 5 | 14 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0204` | Chicago | `garbage` | `CHICAGO_SAN_REFUSE` | 19 | 9 | 10 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0205` | Chicago | `other` | `CHICAGO_GRAFFITI_AMBIGUOUS` | 19 | 12 | 7 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0206` | Chicago | `footpaths` | `CHICAGO_PEDESTRIAN_FOOTPATH` | 19 | 13 | 6 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0207` | Chicago | `garbage` | `CHICAGO_SAN_REFUSE` | 19 | 7 | 12 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0208` | Chicago | `other` | `CHICAGO_SNOW_AMBIGUOUS` | 19 | 13 | 6 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0209` | SF | `garbage` | `SF_CLEANING_REFUSE` | 20 | 2 | 18 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0210` | SF | `garbage` | `SF_CLEANING_REFUSE` | 19 | 2 | 17 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0211` | SF | `garbage` | `SF_CLEANING_REFUSE` | 19 | 5 | 14 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0212` | SF | `garbage` | `SF_CLEANING_REFUSE` | 19 | 1 | 18 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0213` | SF | `other` | `SF_GRAFFITI_AMBIGUOUS` | 19 | 13 | 6 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0214` | SF | `garbage` | `SF_CLEANING_REFUSE` | 19 | 2 | 17 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0215` | SF | `other` | `SF_UNMAPPED_FALLBACK` | 19 | 0 | 19 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0216` | NYC | `garbage` | `NYC_SANITATION_REFUSE` | 19 | 9 | 10 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0217` | NYC | `other` | `NYC_UNMAPPED_FALLBACK` | 20 | 0 | 20 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0218` | NYC | `garbage` | `NYC_SANITATION_REFUSE` | 19 | 12 | 7 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0219` | NYC | `garbage` | `NYC_SANITATION_REFUSE` | 19 | 11 | 8 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0220` | NYC | `other` | `NYC_ACOUSTIC_AMBIGUOUS` | 20 | 7 | 13 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0221` | NYC | `other` | `NYC_FORESTRY_AMBIGUOUS` | 20 | 7 | 13 | `False` | `PROVISIONAL_NEGATIVE` |
| `CE-NOV-0222` | NYC | `other` | `NYC_UNMAPPED_FALLBACK` | 19 | 0 | 19 | `False` | `PROVISIONAL_NEGATIVE` |

### 3.4 Unit Test Suite for Novelty Verification
Six dedicated unit tests were implemented in `ai-services/evaluation/tests/test_pipeline_hardening.py` covering all edge cases:
1. `test_category_aware_novelty_same_category_conflict`: Asserts identical category candidate within 500m/30d triggers conflict (`score=1.0`).
2. `test_category_aware_novelty_compatible_cluster_conflict`: Asserts compatible cluster candidate (drainage vs water) triggers conflict (`score=0.5`).
3. `test_category_aware_novelty_clearly_unrelated_category_passes`: Asserts unrelated candidates (noise and blocked driveway vs water) are ignored (`score=0.0`), allowing novelty verification to succeed.
4. `test_category_aware_novelty_missing_or_unmappable_category`: Asserts unknown/unmapped municipal candidates trigger conservative conflicts.
5. `test_category_aware_novelty_multiple_municipal_representations`: Asserts correct extraction and mapping across Chicago, SF, and NYC record schemas.
6. `test_category_aware_novelty_query_failure_handling`: Asserts graceful error handling and metadata recording when network or endpoint timeouts occur.

---

## 4. Deep Dive on Correction 2: Dynamic Canonical Taxonomy Enforcement

### 4.1 Identification of Defective Cases
The Phase 5.2B.3.1 audit discovered that three co-located orthogonal cases had their canonical category assigned via hardcoded string literals inside `extract_batch_01.py` setup tuples rather than invoking `CanonicalCategoryTaxonomy`:

1. **`CE-COL-0205` (SF 311 #13465447):**
   - Source Complaint: `service_name = "Graffiti Public Property"`.
   - Hardcoded Assignment: `"roads"`.
   - Correct Canonical Classification: `"other"` (`SF_GRAFFITI_AMBIGUOUS`).
2. **`CE-COL-0207` (NYC 311 #47258460):**
   - Source Complaint: `complaint_type = "Blocked Driveway"`.
   - Hardcoded Assignment: `"roads"`.
   - Correct Canonical Classification: `"other"` (`NYC_PARKING_AMBIGUOUS`).
3. **`CE-COL-0209` (NYC 311 #45541244):**
   - Source Complaint: `complaint_type = "Water System"`, `descriptor = "Hydrant Leaking"`.
   - Hardcoded Assignment: `"roads"`.
   - Correct Canonical Classification: `"water"` (`NYC_WATER_SUPPLY`).

### 4.2 Code Remediation
In `extract_batch_01.py`, setup tuples across all three jurisdictions were refactored to remove all category parameters (`t_cat` and `cand_cat`):

```python
# Refactored Chicago Co-located Tuple
chi_col_setups = [
    ("SR19-00024848", "Water On Street Complaint", "dev", "IC-CHI-NORTH-01", "Chicago - Lakeview / Lincoln Park (Ward 44)"),
    ("SR26-00273279", "Street Light Out Complaint", "calibration", "IC-CHI-WEST-01", "Chicago - Austin / West Side (Ward 29)"),
    ("SR26-00194353", "Pothole in Street Complaint", "held_out_test", "IC-CHI-SOUTH-01", "Chicago - Kenwood / Hyde Park (Ward 4)")
]

# Refactored San Francisco Co-located Tuple
sf_col_setups = [
    ("13379936", "dev", "IC-SFO-MISSION-01", "San Francisco - Mission (District 9)", "Sewers, Water & Flooding"),
    ("13465447", "calibration", "IC-SFO-RICHMOND-01", "San Francisco - Richmond (District 1)", "Street and Sidewalk Cleaning"),
    ("9688282", "held_out_test", "IC-SFO-NORTHBEACH-01", "San Francisco - North Beach / Waterfront (District 3)", "Streetlights")
]

# Refactored NYC Co-located Tuple
nyc_col_setups = [
    ("47258460", "dev", "IC-NYC-BK-01", "New York City - Brooklyn", "Water System"),
    ("48133035", "calibration", "IC-NYC-QN-01", "New York City - Queens", "Street Light Condition"),
    ("45541244", "held_out_test", "IC-NYC-MN-01", "New York City - Manhattan", "Sewer")
]
```

Within the extraction loops, both target categories and candidate categories are derived dynamically:
```python
t_tax = CanonicalCategoryTaxonomy.map_nyc(r.get("complaint_type"), r.get("descriptor"))
t_cat = t_tax.category

cand_tax = CanonicalCategoryTaxonomy.map_nyc(cand_comp)
cand_cat = cand_tax.category
```

### 4.3 Automated Anti-Bypass Regression Tests
Two automated regression tests were added to `ai-services/evaluation/tests/test_public_batch_01.py`:
- `test_batch_01_remediated_categories`: Asserts that `CE-COL-0205` is `"other"`, `CE-COL-0207` is `"other"`, and `CE-COL-0209` is `"water"` in both `target_report.category` and `ground_truth.expected_classification.category`.
- `test_co_located_dynamic_taxonomy_enforcement`: Iterates over all 9 co-located cases in Batch 01, independently invokes `CanonicalCategoryTaxonomy.map_*` on the raw `source_record_snapshot`, and asserts that the dataset category strictly matches the dynamic taxonomy output.

---

## 5. Deep Dive on Correction 3: Canonical Partition Rebalancing Strategy

### 5.1 Analysis of Batch 01 Partition Distribution
Batch 01 generated 50 records partitioned as:
- **Dev:** 17 records (34.0%)
- **Calibration:** 17 records (34.0%)
- **Held-Out Test:** 16 records (32.0%)

This split departed from the canonical 40% dev / 20% calibration / 40% held-out test split because Batch 01 prioritized **inter-municipal partition parity** across three newly integrated cities:
- Chicago (20 records): 7 dev, 7 calibration, 6 held-out test
- San Francisco (15 records): 5 dev, 5 calibration, 5 held-out test
- NYC (15 records): 5 dev, 5 calibration, 5 held-out test

This ensured that all three municipal endpoints had sufficient representation in every split for initial pipeline calibration without starving calibration in the first batch.

### 5.2 Principle of Batch Immutability
As established in scientific audit finding Defect 3, altering Batch 01 partition assignments post-hoc to satisfy an arbitrary single-batch ratio would break established spatial cluster covenants (`IC-CHI-NORTH-01`, `IC-SFO-MISSION-01`, etc.) and violate dataset reproducibility.

Instead, partition balance across the planned 600 public records is achieved via **compensatory quota targeting** in subsequent batches.

### 5.3 Batch 02 Rebalancing Targets
Batch 02 (50 records) will enforce the following rebalancing quotas:
- **Dev:** 20 records (40.0%)
- **Calibration:** 10 records (20.0%)
- **Held-Out Test:** 20 records (40.0%)

### 5.4 Cumulative Progression Across 600 Records
The table below illustrates the convergence trajectory from Batch 01 to the final 600-record public dataset:

| Batch Stage | Batch Size | Batch Dev | Batch Calib | Batch Test | Cumulative Total | Cumulative Dev (%) | Cumulative Calib (%) | Cumulative Test (%) |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| **Batch 01 (Actual)** | 50 | 17 | 17 | 16 | 50 | 17 (34.0%) | 17 (34.0%) | 16 (32.0%) |
| **Batch 02 (Target)** | 50 | 20 | 10 | 20 | 100 | 37 (37.0%) | 27 (27.0%) | 36 (36.0%) |
| **Batches 03–12 (Target)** | 500 | 203 | 93 | 204 | 600 | 240 (**40.0%**) | 120 (**20.0%**) | 240 (**40.0%**) |

*Batches 03 through 12 (10 batches) will average ~20.3 dev, ~9.3 calibration, and ~20.4 test records per batch, effortlessly converging to exactly 240 / 120 / 240 (40.0% / 20.0% / 40.0%).*

---

## 6. Full Verification & Regression Test Results

### 6.1 Evaluation Test Suite Execution
```
pytest CivicSense/ai-services/evaluation/tests/ -v
============================= test session starts =============================
platform win32 -- Python 3.13.7, pytest-8.3.2, pluggy-1.6.0
collected 54 items

test_pipeline_hardening.py ...........................                  [ 50%]
test_public_batch_01.py ...............                                 [ 77%]
test_public_ingestion.py ............                                   [100%]

============================= 54 passed in 9.60s ==============================
```

### 6.2 Core `ai-services` Regression Test Suite Execution
```
pytest CivicSense/ai-services/tests/ -q
........................................................................ [ 47%]
........................................................................ [ 95%]
.......                                                                  [100%]
151 passed in 57.01s
```

### 6.3 Geographic Isolation Metrics (Condition 3)
- **Batch 01 Internal:** Minimum cross-partition distance = `3047.02 m` (3.05 km) >= 2,000.0 m threshold (**PASS**).
- **Batch 01 + Pilot 40 Combined:** Minimum cross-partition distance = `2078.32 m` (2.08 km) >= 2,000.0 m threshold (**PASS**).
- **Batch 01 vs Pilot 100 Bipartite:** Minimum distance = `13,341.87 km` >= 2,000.0 m threshold (**PASS**).

### 6.4 Duplicate Evidence Ratio (Condition 2)
- Total duplicate cases: 6
- Confirmed municipal parent-child cases: 6
- Heuristic cases: 0
- Confirmed ratio: **100.0%** (exceeds >= 70% threshold) (**PASS**).

---

## 7. Operational Gate & Readiness Verdict

| Audit Remediation Gate Criteria | Required Standard | Status | Verification Reference |
| :--- | :--- | :---: | :--- |
| **Category-Aware Novelty Verifier** | Domain cluster compatibility, unrelated filtered | **PASS** | `NovelIncidentVerifier`, 6 unit tests |
| **Co-located Dynamic Taxonomy** | No string hardcoding, dynamic mapping | **PASS** | `CE-COL-0205, 0207, 0209` tests |
| **Partition Convergence Policy** | Documented cumulative plan (Batch 02: 20/10/20) | **PASS** | Section 5 of this report |
| **Epistemological Integrity** | 100% `human_verified: false`, `PROVISIONAL_NEGATIVE` | **PASS** | Schema & metadata validator |
| **Baseline Dataset Non-Regression** | Identical SHA-256 on Pilot 100 & Pilot 40 | **PASS** | Cryptographic verification |
| **Zero Production Impact** | No production code or db modified | **PASS** | Confirmed read-only boundary |

### Verdict: **AUTHORIZE PHASE 5.2B.4 (BATCH 02 EXTRACTION)**
All remediation requirements from Phase 5.2B.3.1 have been implemented, mathematically verified, and covered with automated regression tests. The evaluation pipeline is hardened and ready for Batch 02 extraction.

