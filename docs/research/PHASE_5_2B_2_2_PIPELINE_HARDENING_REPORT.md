# CivicSense Phase 5.2B.2.2 — Research Pipeline Hardening Report
**Implementation of Mandatory Scientific Conditions from Ground-Truth Audit**  
**Author:** AI Research Engineering Team  
**Date:** 2026-11-01  
**Status:** COMPLETE — AUTHORIZED FOR PHASE 5.2B.3  

---

## 1. Executive Summary & Hardening Objectives

In Phase 5.2B.2.1, CivicSense conducted an evidence-based ground-truth and licensing audit of the 40-case public dataset pilot (`civic_eval_public_pilot_40.json`), issuing a **CONDITIONAL GO** verdict. The audit identified five critical research vulnerabilities:
1. *Unverified Novelty Claims:* Negative assertions ("zero active incidents within 500m") inferred from small query batches rather than full-database spatial queries.
2. *Empirical vs. Synthetic Duplicate Disparity:* 60% of duplicate cases relied on synthesized ~10m coordinate jitter without municipal linkage.
3. *Cross-Partition Buffer Proximity:* Cross-sector candidate reports narrowed partition isolation to 2,078m, exposing spatial leakage risk.
4. *Epistemological Tag Standardization:* Risk of ungrounded human verification claims and conflation of heuristics with empirical facts.
5. *Ontological Forcing:* Substring keyword matching forcing municipal complaints into inappropriate categories (e.g., parking near hydrants into `water`, sidewalk graffiti into `footpaths`).

Phase 5.2B.2.2 has hardened the research pipeline to eliminate every vulnerability. We implemented a dedicated scientific hardening engine (`ai-services/evaluation/scripts/pipeline_hardening.py`), integrated it into `ingest_public_311.py`, and validated it with a 21-test unit/integration test suite (`test_pipeline_hardening.py`). All 33 evaluation tests and 151 core AI-service regression tests pass with 100% success. Existing datasets (`civic_eval_pilot_100.json` and `civic_eval_public_pilot_40.json`) remain strictly untouched and bit-identical.

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                           PIPELINE HARDENING IMPLEMENTATION SUMMARY                                         |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| Audit Condition          | Hardened Engine Module              | Enforced Policy / Constraint      | Test Suite Status      |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| 1. Novelty Verification  | NovelIncidentVerifier               | Live/Mock SODA within_circle(500m)| 4 Tests (100% PASS)    |
|                          |                                     | over 30-day window; self-exclusion|                        |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| 2. Duplicate Evidence    | DuplicateEvidenceAuditor            | Chicago parent-child >= 70%;      | 3 Tests (100% PASS)    |
|                          |                                     | SF/NYC heuristics kept provisional|                        |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| 3. Geographic Isolation  | FullContextGeographicValidator      | Target + Candidate + Incident     | 4 Tests (100% PASS)    |
|                          |                                     | cross-partition >= 2,000m buffer  |                        |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| 4. Epistemological Meta  | EpistemologicalMetadataEnforcer     | 4-Tier Epistemology; human_verif. | 4 Tests (100% PASS)    |
|                          |                                     | anti-fabrication guard            |                        |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| 5. Category Taxonomy     | CanonicalCategoryTaxonomy           | 7 Canonical Categories; documented| 5 Tests (100% PASS)    |
|                          |                                     | ambiguity; regex word boundaries  |                        |
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
| 6. Non-Regression        | SHA-256 Hash Guard                  | Pilot 100 & Pilot 40 unaltered;   | 1 Test  (100% PASS)    |
|                          |                                     | 151 core AI tests passing         | (12 Legacy Ingestion P)|
+--------------------------+-------------------------------------+-----------------------------------+------------------------+
```

---

## 2. Condition 1: SODA Spatial Radius Verification for Novel Incidents

### 2.1. The Technical Vulnerability
In the pilot, `NOVEL_INCIDENT` cases claimed "zero active incidents within 500m", but were selected from small `$limit=4-6` queries. An absence of candidates in a tiny sample does not prove absence in the real municipality.

### 2.2. Hardened Architecture: `NovelIncidentVerifier`
`NovelIncidentVerifier` implements portal-specific SODA SoQL queries that interrogate the city's open data repository within a 500-meter radius over the 30 days preceding the complaint:

```
Portal SODA Query Specification:
- Chicago 311:
  $where = within_circle(location, {lat}, {lon}, 500.0) AND created_date between '{t-30d}' and '{t}'
- San Francisco 311:
  $where = within_circle(point, {lat}, {lon}, 500.0) AND requested_datetime between '{t-30d}' and '{t}'
- New York City 311:
  $where = within_circle(location, {lat}, {lon}, 500.0) AND created_date between '{t-30d}' and '{t}'
```

### 2.3. Operational Rules & Metadata
1. **Self-Exclusion:** The query results automatically exclude the target record itself by matching `sr_number`, `service_request_id`, or `unique_key`.
2. **Rejection Policy:** If any conflicting municipal complaints exist within the 500m / 30-day window, `NovelIncidentVerifier.verify_novelty(strict_raise=True)` raises `NoveltyVerificationError`. The case **cannot** be labeled `NOVEL_INCIDENT`.
3. **Audit Trail Persistence:** Verified cases carry complete query parameters in `metadata.novelty_verification`:
   ```json
   {
     "verified": true,
     "portal": "Chicago 311",
     "radius_m": 500.0,
     "days_window": 30,
     "window_start": "2020-08-16T12:00:00",
     "window_end": "2020-09-15T12:00:00",
     "soda_query_where": "within_circle(location, 41.941400, -87.642300, 500.0) AND created_date between '2020-08-16T12:00:00' and '2020-09-15T12:00:00'",
     "query_url": "https://data.cityofchicago.org/resource/v6vf-nfxy.json?$where=...",
     "retrieval_timestamp": "2026-11-01T17:35:00Z",
     "conflicting_records_count": 0,
     "conflicting_record_ids": []
   }
   ```

---

## 3. Condition 2: Duplicate Evidence Prioritization & Auditing

### 3.1. The Technical Vulnerability
In San Francisco and NYC open datasets, native parent-child duplicate relationship keys are not exposed. Generating duplicate benchmarks solely by jittering coordinates by 10 meters teaches AI models spatial proximity heuristics rather than true semantic duplicate recognition.

### 3.2. Hardened Architecture: `DuplicateEvidenceAuditor`
1. **Prioritization of Chicago 311:** Chicago provides verified municipal parent-child links (`duplicate: true`, `parent_sr_number`). These records represent authentic dual citizen reporting adjudicated by municipal dispatchers.
2. **Mandatory 70% Municipal Threshold:** For Phase 5.2B.3 full extraction, `DuplicateEvidenceAuditor.audit_duplicate_cases(min_ratio=0.70)` enforces that at least 70% of all public `CLEAR_DUPLICATE` records have verified `municipal_parent_child_record` provenance. Batches falling below 70% are rejected with `DuplicateEvidenceRatioError`.
3. **Provisional Status for Heuristics:** Any synthesized candidate pairs from SF or NYC must be explicitly designated:
   - `annotation_type`: `"unverified_spatial_heuristic"`
   - `ground_truth_epistemology`: `"PROVISIONAL_HEURISTIC"`
   - `label_confidence_tier`: `"LOW_PROVISIONAL_UNVERIFIED"`
4. **Anti-Fabrication Check:** If a heuristic duplicate case attempts to claim "official duplicate" in its rationale or set `label_confidence_tier: "HIGH"`, the auditor immediately rejects the batch.

---

## 4. Condition 3: Full-Context Geographic Isolation Enforcement

### 4.1. The Technical Vulnerability
Previous isolation checks evaluated only `target_report.coordinates`. In cases with active context (such as candidate reports or active incidents placed in distant sectors), coordinate entities could fall within 2.0 km of another partition, introducing spatial autocorrelation leakage.

### 4.2. Hardened Architecture: `FullContextGeographicValidator`
`FullContextGeographicValidator` inspects **all coordinate-bearing entities** in the dataset:
1. `target_report.coordinates`
2. `active_context.nearby_reports[].coordinates`
3. `active_context.active_incidents[].coordinates`

### 4.3. Spatial Integrity Policy
- **Minimum Cross-Partition Buffer:** Pairwise Haversine distance between any two coordinate entities in different partitions (`dev`, `calibration`, `held_out_test`) must be $\ge 2,000.0\text{ m}$.
- **Strict Non-Mutation Policy:** The validator **never silently shifts coordinates** or mutates partition labels. Any violation triggers immediate logging and raises `GeographicIsolationViolationError` detailing:
  - Conflicting entity IDs and types (`target_report`, `nearby_report`, `active_incident`)
  - Case IDs and partition assignments
  - Exact geographic coordinates
  - Exact calculated distance in meters
- **Audit Verification:** In `civic_eval_public_pilot_40.json`, evaluating all 79 coordinate entities yielded zero conflicts, with a minimum observed distance of **2,078.32 m** (NYC `dev` candidate vs. NYC `held_out_test` target).

---

## 5. Condition 4: Epistemological Metadata & Anti-Fabrication Enforcement

### 5.1. The Technical Vulnerability
Without machine-enforced schema validation, datasets risk conflating provisional synthetic data with empirical municipal facts, or falsely claiming human verification.

### 5.2. Hardened Architecture: `EpistemologicalMetadataEnforcer`
1. **Four-Tier Epistemological Taxonomy:** Every record is strictly validated against the canonical set:
   - `CONFIRMED_MUNICIPAL`: Official municipal parent-child linkage.
   - `EMPIRICAL_DEFECT`: Direct municipal observation of missing data (e.g., null GPS coordinates).
   - `PROVISIONAL_HEURISTIC`: Algorithmic coordinate jitter or category pairing.
   - `PROVISIONAL_NEGATIVE`: Absence of matches verified within specified radius/time window.
2. **Anti-Fabrication Guard (`FabricatedHumanVerificationError`):**  
   If a case sets `human_verified: true`, the enforcer demands an independent `human_adjudication_record` containing `verified_by`, `adjudication_timestamp`, and `inter_rater_agreement`. Any unadjudicated claim of human verification is rejected.
3. **Provenance Completeness:** Confirms presence of `publisher`, `original_source_record_id`, `original_source_url`, `query_endpoint`, and `licence`.

---

## 6. Condition 5: Canonical Seven-Category Municipal Taxonomy

### 6.1. The Technical Vulnerability & Substring Collision Bug
In naive keyword matching:
- A search for `'tree'` matches `'street'` (e.g. `'Street Defects'` in SF was misclassified as forestry).
- `'Blocked Hydrant'` in an NYC `Illegal Parking` complaint was forced into `water`.
- `'Graffiti on Sidewalk'` in SF was forced into `footpaths`.

### 6.2. Hardened Architecture: `CanonicalCategoryTaxonomy`
`CanonicalCategoryTaxonomy` provides formal, deterministic mappings for Chicago, SF, and NYC to CivicSense's 7 canonical categories (`roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`, `other`), returning a structured `TaxonomyMappingResult`.

```
+-----------------------------------------------------------------------------------------------------------------------------+
|                                         CANONICAL TAXONOMY & AMBIGUITY DOCUMENTATION                                        |
+-------------------+----------------------------+--------------------+--------------+----------------------------------------+
| Municipal Portal  | Municipal Complaint Type   | Canonical Category | Ambiguous?   | Documented Ambiguity Rationale         |
+-------------------+----------------------------+--------------------+--------------+----------------------------------------+
| Chicago 311       | Pothole in Street          | roads              | False        | Direct structural roadway defect       |
| Chicago 311       | Garbage Cart Maintenance   | garbage            | False        | Direct municipal refuse collection     |
| Chicago 311       | Water On Street Complaint  | water              | False        | Municipal water supply leak            |
| Chicago 311       | Street Light Out           | streetlights       | False        | Roadway lighting utility               |
| Chicago 311       | Sewer Cleaning Inspection  | drainage           | False        | Subsurface drainage & catch basins     |
| Chicago 311       | Sidewalk Inspection/Repair | footpaths          | False        | Pedestrian infrastructure              |
| Chicago 311       | Tree Removal Inspection    | other              | True         | Forestry obstruction; botanical defect |
| Chicago 311       | Graffiti Removal Request   | other              | True         | Surface defacement abatement           |
+-------------------+----------------------------+--------------------+--------------+----------------------------------------+
| San Francisco 311 | Street Defects (Pothole)   | roads              | False        | Direct pavement failure                |
| San Francisco 311 | Street Cleaning (Bulky)    | garbage            | False        | Solid waste refuse                     |
| San Francisco 311 | Encampments / Homeless     | other              | True         | Social welfare; obstruction secondary  |
| San Francisco 311 | Graffiti on Sidewalk       | other              | True         | Surface defacement, not broken concrete|
| San Francisco 311 | Fallen / Damaged Tree      | other              | True         | Urban forestry maintenance             |
+-------------------+----------------------------+--------------------+--------------+----------------------------------------+
| NYC 311           | Street Condition (Pothole) | roads              | False        | Roadway pavement failure               |
| NYC 311           | Sanitation Condition       | garbage            | False        | Refuse and cleanliness                 |
| NYC 311           | Illegal Parking (Hydrant)  | other              | True         | Parking regulation; NOT water utility  |
| NYC 311           | Damaged / Overgrown Tree   | other              | True         | Parks & Recreation forestry            |
| NYC 311           | Residential / Street Noise | other              | True         | Acoustic quality of life complaint     |
+-------------------+----------------------------+--------------------+--------------+----------------------------------------+
```

### 6.3. Regex Word-Boundary Protection
All keyword searches use regex word boundaries (`re.search(r'\btree(s)?\b', text)`), guaranteeing that `'street'` never triggers `'tree'`.

---

## 7. Test Suite Execution & Non-Regression Audit

### 7.1. Pipeline Hardening Test Suite (`test_pipeline_hardening.py`)
A comprehensive 21-test suite was implemented to test all positive and negative conditions:

```
CivicSense/ai-services/evaluation/tests/test_pipeline_hardening.py
- Condition 1 (Novelty):
  * test_build_soda_query_all_portals                       PASSED
  * test_novelty_verification_positive                      PASSED
  * test_novelty_verification_negative_conflicts            PASSED
  * test_novelty_verification_excludes_target_id            PASSED
- Condition 2 (Duplicates):
  * test_duplicate_audit_positive_above_70_percent          PASSED
  * test_duplicate_audit_negative_below_70_percent          PASSED
  * test_duplicate_audit_rejects_heuristic_claiming_official PASSED
- Condition 3 (Isolation):
  * test_full_context_isolation_positive_public_pilot       PASSED
  * test_full_context_isolation_negative_candidate_leakage   PASSED
  * test_full_context_isolation_negative_incident_leakage    PASSED
  * test_full_context_isolation_no_silent_mutation          PASSED
- Condition 4 (Epistemology):
  * test_epistemological_metadata_all_40_pilot_cases        PASSED
  * test_anti_fabrication_rejects_unadjudicated_human_verified PASSED
  * test_adjudicated_human_verified_passes                  PASSED
  * test_epistemological_metadata_rejects_invalid_tier      PASSED
- Condition 5 (Taxonomy):
  * test_canonical_taxonomy_all_7_categories                PASSED
  * test_taxonomy_ambiguity_forestry_trees                  PASSED
  * test_taxonomy_ambiguity_graffiti                        PASSED
  * test_taxonomy_ambiguity_encampments                     PASSED
  * test_taxonomy_ambiguity_parking_hydrant                 PASSED
- Condition 6 (Non-Regression):
  * test_civiceval_100_and_public_pilot_40_unmodified       PASSED

Result: 21 passed in 0.18s
```

### 7.2. Full Evaluation Suite Status
Running both `test_pipeline_hardening.py` and `test_public_ingestion.py` yields **33 passed in 0.31s**.

### 7.3. Core System Non-Regression Status
Running the complete AI services test suite (`ai-services/tests/`):
- **151 tests collected, 151 passed in 136.99s.** Zero failures.

### 7.4. Dataset Immutability Verification (SHA-256 Hashes)
- `civic_eval_pilot_100.json`:  
  `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` (100% MATCH — UNMODIFIED)
- `civic_eval_public_pilot_40.json`:  
  `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` (100% MATCH — UNMODIFIED)

---

## 8. Final Verdict for Phase 5.2B.3 (Full Public Extraction)

### **VERDICT: FULL GO**

The pipeline hardening requirements established in Phase 5.2B.2.1 have been fully designed, implemented, and scientifically verified:
1. SODA spatial radius queries ($500\text{ m}$ / $30\text{ days}$) are implemented with automatic rejection of conflicting cases and metadata tracking.
2. Chicago municipal parent-child duplicate prioritization ($\ge 70\%$) is mathematically enforced; heuristics are strictly labeled provisional.
3. Multi-coordinate geographic isolation ($\ge 2,000.0\text{ m}$) checks targets, candidate reports, and active incidents across partitions without silent mutation.
4. Four-tier epistemology and anti-fabrication guards prevent false ground-truth claims.
5. Canonical 7-category taxonomy with word-boundary regex and documented ambiguity prevents unsupported municipal forcing.

The research engineering pipeline is formally authorized to proceed to **Phase 5.2B.3 (Extraction of the ~600-record public municipal grievance corpus for CivicEval-1K)**.

---
*End of Phase 5.2B.2.2 Research Pipeline Hardening Report.*

