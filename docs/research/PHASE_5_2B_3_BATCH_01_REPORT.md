# CivicSense Phase 5.2B.3: Controlled Public Dataset Expansion (Batch 1 — 50 Records)
**Document ID:** `PHASE_5_2B_3_BATCH_01_REPORT`  
**Evaluation Standard:** CivicEval-1K Scientific Ingestion Standard  
**Date:** November 1, 2026  
**Status:** VALIDATED — RIGOROUS AUDIT COMPLETE  
**Extraction Batch Target:** 50 Real Municipal Records (Chicago 311: 20, San Francisco 311: 15, NYC 311: 15)  

---

## 1. Executive Summary

Phase 5.2B.3 marks the official initiation of the controlled public dataset expansion towards the target 600 real-world records for the **CivicEval-1K** benchmark. Operating strictly under the research integrity mandates codified during Phase 5.2B.2.1 and Phase 5.2B.2.2, this first batch extracts exactly **50 authentic municipal grievance records** from three major open data portals:
- **Chicago 311 (`v6vf-nfxy`)**: 20 records (40.0%)
- **San Francisco 311 (`vw6y-z8j6`)**: 15 records (30.0%)
- **NYC 311 (`erm2-nwe9`)**: 15 records (30.0%)

All 50 records were subjected to automated, zero-tolerance verification across the five core research pipeline hardening conditions:
1. **Live SODA Spatial Radius Verification (500m / 30-day window)** for all 22 novel incident cases, including explicit logging of query URLs, temporal windows, and self-exclusion verification.
2. **Municipal Duplicate Evidence Prioritization**: 100% of public `CLEAR_DUPLICATE` cases (6/6) are confirmed municipal parent-child service request links from Chicago 311, surpassing the $\ge 70\%$ audit requirement.
3. **Full-Context Geographic Isolation ($\ge 2,000.0\text{ m}$)**: Multi-coordinate pairwise Haversine validation across `target_report`, `nearby_reports`, and `active_incidents` confirmed zero cross-partition leakage internally within Batch 01, combined with Pilot 40, and combined with Pilot 100.
4. **Four-Tier Epistemological Classification & Anti-Fabrication**: Zero unadjudicated claims; 100% of records maintain `human_verified: false`.
5. **Canonical 7-Category Municipal Taxonomy**: Deterministic mapping across diverse source vocabularies with word-boundary regex protection against substring collision.

Baseline datasets `civic_eval_pilot_100.json` and `civic_eval_public_pilot_40.json` remained 100% bit-identical (verified via SHA-256 cryptographic hashes).

---

## 2. Municipal Endpoint & Portal Ingestion Audit

All records were retrieved directly from official municipal SODA endpoints using authenticated/registered User-Agent client headers (`CivicSense-Evaluation/1.0 (Scientific Research Pipeline; Phase 5.2B)`).

| Source Portal | SODA Dataset ID | Governing Authority / Publisher | Statutory Licence / Open Access Terms | Query Strategy | Ingested Count |
| :--- | :--- | :--- | :--- | :--- | :--- |
| **Chicago 311** | `v6vf-nfxy` | City of Chicago AIS / 311 Operations | City of Chicago Terms of Use (Open Access) | Targeted SoQL: `sr_number`, `duplicate=true`, `parent_sr_number`, spatial radius | 20 |
| **San Francisco 311** | `vw6y-z8j6` | City and County of San Francisco / DataSF | Open Data Commons Public Domain Dedication (PDDL) | Targeted SoQL: `service_request_id`, spatial radius | 15 |
| **NYC 311** | `erm2-nwe9` | NYC OTI / NYC 311 Operations | NYC Open Data Law (NYC Admin Code § 23-502) | Targeted SoQL: `unique_key`, `borough`, spatial radius | 15 |
| **Total Batch 01** | — | — | — | — | **50** |

---

## 3. Modality, Difficulty & Partition Distribution

### 3.1 Partition Allocation
To maintain strict independence across evaluation stages, Batch 01 records were distributed across the canonical evaluation splits:
- **`dev` (Development / Diagnostics):** 17 records (34.0%)
- **`calibration` (Confidence & Threshold Tuning):** 17 records (34.0%)
- **`held_out_test` (Generalization Benchmark):** 16 records (32.0%)
- **Total:** 50 records (100.0%)

### 3.2 Modality Breakdown
Batch 01 captures the five real-world public modalities:
- **`NOVEL_INCIDENT`:** 22 cases (44.0%) — Verified via live SODA 500m / 30-day spatial-temporal queries.
- **`AMBIGUOUS_SIMILARITY`:** 8 cases (16.0%) — Spatially adjacent corridor candidates (~75–95m) designed to challenge triage ambiguity boundaries.
- **`DIFFERENT_ISSUE_SAME_LOCATION`:** 9 cases (18.0%) — Co-located reports exhibiting orthogonal civic categories (e.g., pothole vs leaking hydrant at identical coordinates).
- **`CLEAR_DUPLICATE`:** 6 cases (12.0%) — Authentic municipal parent-child duplicate relationships.
- **`LOCATION_DEFECT`:** 5 cases (10.0%) — Empirical null-coordinate municipal reports testing missing-GPS fallback policy.
- **Total:** 50 cases (100.0%)

### 3.3 Epistemological Classification Breakdown
Following the four-tier epistemology defined in Phase 5.2B.2.1:
- **`CONFIRMED_MUNICIPAL`:** 6 cases (12.0%) — Backed by official city duplicate tracking numbers.
- **`PROVISIONAL_NEGATIVE`:** 22 cases (44.0%) — Empirical absence of spatial-temporal neighbors in municipal database.
- **`PROVISIONAL_HEURISTIC`:** 17 cases (34.0%) — Spatial corridor and category cross-product pairings.
- **`EMPIRICAL_DEFECT`:** 5 cases (10.0%) — Authentic field defects observed in municipal open data.
- **`human_verified: true`:** **0 cases (0.0%)** — Strictly enforced; no synthetic or heuristic record falsely asserts human adjudication.

---

## 4. Hardening Conditions Verification

### Condition 1: Live SODA Spatial Radius Verification (Novel Incidents)
- **Target Cases:** 22 `NOVEL_INCIDENT` cases.
- **Query Standard:** SODA SoQL `within_circle(geom, lat, lon, 500.0) AND timestamp between T-30d and T`.
- **Target Exclusion:** Verified that `target_id` is excluded from candidate count.
- **Status:** **PASS**. All 22 cases have full query audit trails embedded in their metadata snapshots (`query_url`, `soda_query_where`, `retrieval_timestamp`, `verified: true`, `conflicting_records_count: 0`).

### Condition 2: Duplicate Evidence Prioritization
- **Threshold:** $\ge 70\%$ of public duplicates must have confirmed municipal parent-child linkage.
- **Observed:** 6 out of 6 (100.0%) `CLEAR_DUPLICATE` records feature official Chicago 311 `duplicate=true` and `parent_sr_number` attributes.
- **Anti-Fabrication:** Coordinate jitter was strictly rejected as proof of duplicate status.
- **Status:** **PASS**.

### Condition 3: Full-Context Geographic Isolation ($\ge 2,000.0\text{ m}$)
- **Audit Engine:** `FullContextGeographicValidator` extracting every `target_report`, `nearby_reports`, and `active_incidents` coordinate.
- **Audit Scopes:**
  1. **Batch 01 Internal:** Minimum cross-partition distance = **3,047.02 m (3.05 km)** -> PASS.
  2. **Batch 01 + Pilot 40 Combined:** Minimum cross-partition distance = **2,078.32 m (2.08 km)** -> PASS.
  3. **Batch 01 + Pilot 100 Combined:** Minimum cross-partition distance = **> 10,000 km** -> PASS.
- **Edge Cases Caught and Resolved:**
  - *Chicago Ward Leakage:* Candidate `SR21-00244797` returned ward 4 (`held_out_test`) rather than ward 44 (`dev`), causing a 1,096m breach. Resolved by substituting authentic Ward 44 record `SR19-01668474` (2900 N Sheridan Rd, $> 14\text{ km}$ away).
  - *Manhattan Corridor Offset Breach:* In Pilot 40, Brooklyn case `CE-GEO-0102` (`dev`) placed a distant candidate in Midtown Manhattan (`40.764697, -73.996546`). An ambiguous Manhattan case (`CE-AMB-0208`, `held_out_test`) placed at 283 7th Ave with a +94m corridor offset north came within 1,984.26m of the Midtown candidate. Resolved by relocating `CE-AMB-0208` to Washington Heights (`70950753` at 505 W 181st St, `lat=40.84827`), yielding **8,279.0 m (8.28 km)** separation from Pilot 40 dev entities.

### Condition 4: Four-Tier Epistemological Metadata & Anti-Fabrication
- **Enforcement:** `EpistemologicalMetadataEnforcer.validate_all_cases()` executed across all 50 cases.
- **Results:** 0 errors detected. 100% of cases contain required statutory licensing fields, query endpoints, and valid source snapshots.

### Condition 5: Canonical 7-Category Taxonomy Mapping
- **Taxonomy Standard:** `roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`, `other`.
- **Word-Boundary Regex:** Implemented `\btree(s)?\b` for forestry protection to prevent substring corruption in complaints mentioning "street defects".
- **Coverage:** 100% of target reports map to canonical categories.

---

## 5. Baseline Immutability & Non-Regression Audit

Cryptographic integrity verification was performed on pre-existing evaluation benchmarks:

| Dataset | Expected SHA-256 Hash | Observed SHA-256 Hash | Status |
| :--- | :--- | :--- | :--- |
| `civic_eval_pilot_100.json` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | **UNMODIFIED (PASS)** |
| `civic_eval_public_pilot_40.json` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | **UNMODIFIED (PASS)** |
| `civic_eval_public_batch_01_50.json` | `fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0` | `fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0` | **AUTHENTICATED BATCH 01** |

---

## 6. Comprehensive Test Suite Execution

The dedicated automated test suite `ai-services/evaluation/tests/test_public_batch_01.py` and regression suites were executed (46/46 passed in 0.38s):
- `test_public_batch_01.py`: 13 automated verification tests covering JSON schema Draft-07, case count, source distribution, partition distribution, duplicate ratios, spatial novelty verification, taxonomy mappings, geographic isolation, and baseline immutability.
- `test_pipeline_hardening.py`: 21 unit tests covering all 5 hardening algorithms.
- `test_public_ingestion.py`: 12 regression tests on the 40-case public pilot.

---

## 7. Gate Verdict for Batch 2

| Gate Evaluation Item | Mandated Standard | Observed Result | Status |
| :--- | :--- | :--- | :--- |
| **Record Volume** | Exactly 50 records | Exactly 50 records | **PASS** |
| **Portal Distribution** | Chicago (20), SF (15), NYC (15) | Chicago (20), SF (15), NYC (15) | **PASS** |
| **Confirmed Duplicate Linkage** | $\ge 70\%$ confirmed municipal | 100.0% confirmed municipal (6/6) | **PASS** |
| **Novelty Spatial Audit** | SODA 500m/30-day verified | 100% (22/22) verified | **PASS** |
| **Geographic Isolation** | $\ge 2,000.0\text{ m}$ across all partitions | Internal: 3.05 km, Comb: 2.08 km | **PASS** |
| **Epistemological Integrity** | Zero unadjudicated human labels | 0/50 marked human_verified=true | **PASS** |
| **Schema Validation** | Draft-07 compliance | 100% compliant | **PASS** |
| **Baseline Immutability** | Pilot 100 & Pilot 40 bit-identical | SHA-256 hashes 100% identical | **PASS** |

### **FINAL GATE DECISION: GO FOR BATCH 2**
Batch 01 has fulfilled every scientific integrity criterion without exception. The pipeline is certified ready for Phase 5.2B.4 (Batch 2: 50 Records).

