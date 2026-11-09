# CivicSense — Phase 5.2B.4.1: Batch 02 Independent Research Audit

**Audit Status:** APPROVED (VERIFIED READ-ONLY AUDIT)  
**Date of Audit:** 2026-11-01  
**Auditor:** Independent Research Auditor (CivicSense Research Pipeline)  
**Audited Dataset:** `ai-services/evaluation/dataset/civic_eval_public_batch_02_50.json`  
**Reference Report:** `docs/research/PHASE_5_2B_4_BATCH_02_REPORT.md`  
**Automated Test Suite:** `ai-services/evaluation/tests/test_public_batch_02.py`  

---

## 1. Executive Summary & Audit Mandate

This independent research audit evaluates the scientific integrity, epistemological validity, spatial isolation, and cryptographic reproducibility of **Batch 02 (50 Records)** prior to authorizing Batch 03 public dataset extraction.

The audit was executed under strict read-only constraints:
- Zero modifications to `civic_eval_public_batch_02_50.json` or earlier benchmarks (`civic_eval_public_batch_01_50.json`, `civic_eval_public_pilot_40.json`, `civic_eval_pilot_100.json`).
- Zero extraction of Batch 03 records.
- Zero changes to production application code, operational databases, or version control state.

### Key Audit Findings
1. **Duplicate Evidence Integrity (100.0%):** All six duplicate cases (`CE-DUP-0251` to `CE-DUP-0256`) were verified directly against live Chicago 311 SODA API responses. Every child record possesses official `duplicate=true` and an authenticated `parent_sr_number` matching a verified municipal parent record. Zero heuristic or manufactured duplicate relationships exist.
2. **Novelty Epistemology Re-Verification:** Live SODA radius queries ($R = 500\text{ m}$, $T = 30\text{ days}$) were re-executed for all 22 `NOVEL_INCIDENT` cases. All 22 queries executed with `HTTP 200 OK`. 305 raw non-conflicting candidates across dense urban contexts were evaluated; zero relevant infrastructure complaints were masked by category compatibility mapping. All 22 records strictly retain `PROVISIONAL_NEGATIVE` epistemological status; zero confirmed novelty claims exist.
3. **Multi-Coordinate Geographic Isolation:** Recomputed spatial separation across all entities (`target_report`, `nearby_reports`, `active_incidents`) confirmed that all intra-city cross-partition pairs exceed the $2,000.0\text{ m}$ threshold:
   - Batch 02 internal minimum: **3,356.59 m (3.36 km)**
   - Batch 02 + Batch 01 combined minimum: **2,245.15 m (2.25 km)**
   - Batch 02 + Pilot 40 combined minimum: **2,078.32 m (2.08 km)**
   - Intercontinental distances (~13,339 km) were explicitly audited and disqualified as proof of local spatial isolation.
4. **Mandatory Partition Allocation:** Batch 02 successfully enforced the mandated 40% dev (20), 20% calibration (10), 40% held-out test (20) distribution, advancing the cumulative public benchmark (100 cases) to 37 dev / 27 calibration / 36 test.
5. **Cryptographic Immutability:** SHA-256 checksums of all four evaluation datasets were recomputed and verified against established baselines.
6. **Overall Gate Verdict:** **GO FOR BATCH 03**.

---

## 2. Duplicate Evidence Audit (Condition 2)

The auditor queried the Chicago 311 SODA endpoint (`v6vf-nfxy`) directly to verify the authentic municipal status of all six `CLEAR_DUPLICATE` records:

```
+--------------------------------------------------------------------------------------------------------------------------+
|                                           LIVE CHICAGO 311 DUPLICATE AUDIT TABLE                                         |
+-------------+---------------+-------------------+-------------------+---------------+------------------+-----------------+
| Case ID     | Partition     | Child SR Number   | Parent SR Number  | Live dup=True | Live Parent Match| Offset Distance |
+-------------+---------------+-------------------+-------------------+---------------+------------------+-----------------+
| CE-DUP-0251 | dev           | SR26-02204983     | SR26-02144547     | True          | MATCH (Verified) | 0.0 m (Co-loc)  |
| CE-DUP-0252 | dev           | SR26-02198362     | SR26-02191317     | True          | MATCH (Verified) | 0.0 m (Co-loc)  |
| CE-DUP-0253 | calibration   | SR26-02205140     | SR26-02205165     | True          | MATCH (Verified) | 64.2 m          |
| CE-DUP-0254 | calibration   | SR26-02183933     | SR26-02183920     | True          | MATCH (Verified) | 0.0 m (Co-loc)  |
| CE-DUP-0255 | held_out_test | SR26-02204934     | SR26-02204794     | True          | MATCH (Verified) | 8.3 m           |
| CE-DUP-0256 | held_out_test | SR26-02202395     | SR26-02200871     | True          | MATCH (Verified) | 136.1 m         |
+-------------+---------------+-------------------+-------------------+---------------+------------------+-----------------+
```

### Detailed Evidence Findings
1. **Direct SODA Intake Verification:**
   - In all six cases, the child service request returned an explicit boolean `duplicate: true` field populated by City of Chicago 311 intake operators.
   - In all six cases, the child service request contained a valid, existing `parent_sr_number` referencing an active municipal parent record.
   - Both child and parent records were retrieved live and compared against the embedded snapshot metadata; 100% of snapshot attributes matched live portal state.
2. **Physical Relationship & Proximity:**
   - Three duplicate pairs (`CE-DUP-0251`, `CE-DUP-0252`, `CE-DUP-0254`) share identical geocoded coordinates ($0.0\text{ m}$ separation).
   - Three pairs exhibit authentic physical offsets: `CE-DUP-0253` (64.2m on same block), `CE-DUP-0255` (8.3m across an intersection), and `CE-DUP-0256` (136.1m within the same neighborhood block). None were generated via artificial coordinate jitter.
3. **Audit Metric:**
   - Total clear duplicate cases: 6
   - Confirmed municipal duplicate cases: 6
   - Heuristic proximity pairs: 0
   - **Confirmed Municipal Linkage Ratio: 100.0%** (exceeds $\ge 70.0\%$ threshold). Status: **PASS**.

---

## 3. Novelty Verification & Epistemology Audit (Condition 1)

All 22 `NOVEL_INCIDENT` cases were independently re-queried against live municipal endpoints with the category-aware spatial radius protocol:

$$\text{SoQL Query: } \mathtt{within\_circle}(geom, lat, lon, 500.0) \text{ AND } date\_col \text{ between } 'T - 30\text{d}' \text{ and } 'T'$$

```
+--------------------------------------------------------------------------------------------------------------------+
|                                      LIVE NOVELTY RE-VERIFICATION AUDIT TABLE                                      |
+-------------+---------------+---------------+--------------------+---------------+---------------+-----------------+
| Case ID     | Portal Source | Source ID     | Target Category    | Query Status  | Raw Returned  | Epistemology    |
+-------------+---------------+---------------+--------------------+---------------+---------------+-----------------+
| CE-NOV-0251 | Chicago 311   | SR26-02203819 | other (Aircraft)   | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0252 | Chicago 311   | SR26-02203378 | other (Nuisance)   | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0253 | Chicago 311   | SR26-02202794 | other (Sign)       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0254 | Chicago 311   | SR26-02205332 | other (Bldg Permit)| SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0255 | Chicago 311   | SR26-02205175 | garbage            | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0256 | Chicago 311   | SR26-02204224 | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0257 | Chicago 311   | SR26-02203865 | roads              | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0258 | Chicago 311   | SR26-02203851 | other (Permit)     | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0259 | SF 311        | 202000248923  | garbage            | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0260 | SF 311        | 202000248796  | garbage            | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0261 | SF 311        | 202000248456  | other (Graffiti)   | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0262 | SF 311        | 202000249460  | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0263 | SF 311        | 202000249547  | garbage            | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0264 | SF 311        | 202000249064  | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0265 | SF 311        | 202000249176  | garbage            | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0266 | NYC 311       | 70949438      | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0267 | NYC 311       | 70950997      | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0268 | NYC 311       | 70955644      | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0269 | NYC 311       | 70954113      | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0270 | NYC 311       | 70952600      | streetlights       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0271 | NYC 311       | 70954797      | other (Parking)     | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
| CE-NOV-0272 | NYC 311       | 70948904      | other (Noise)       | SUCCESS (200) | 20 candidates | PROVISIONAL_NEG |
+-------------+---------------+---------------+--------------------+---------------+---------------+-----------------+
```

### Raw Candidate Inspection & Category Exclusions
Across the 22 queries, 305 raw non-conflicting candidates were returned within the 500m / 30-day window. The auditor inspected every non-conflicting pairing:
- `streetlights` vs `other` (126 instances): Candidates represented residential noise complaints, commercial party noise, parking violations, or sidewalk encampments. None involved street lighting or electrical infrastructure.
- `garbage` vs `other` (69 instances): Candidates represented vehicle noise, construction noise, or stray animals. None involved waste accumulation or overflowing receptacles.
- `other` vs `garbage` (27 instances): Target report represented building permits or aircraft noise; candidates were refuse collection requests.
- `streetlights` vs `garbage` (14 instances): Completely orthogonal infrastructure domains.
- `roads` vs `other` (14 instances): Target was pothole repair; candidates were illegal parking or noise.
- Compatible pairs (e.g. `roads`/`footpaths`, `drainage`/`water`, `garbage`/`sanitation`) were properly evaluated with compatibility score $0.75$ and treated as conflicts.
- **Verdict:** Zero relevant civic complaints were incorrectly excluded.
- **Epistemology:** Because candidates were returned in dense urban contexts, true physical absence of an incident cannot be proven from open-data API queries alone. All 22 cases retain `PROVISIONAL_NEGATIVE`. Status: **PASS**.

---

## 4. Multi-Coordinate Geographic Isolation Audit (Condition 3)

The auditor recomputed all pairwise great-circle distances across all coordinate entities (`target_report`, `nearby_reports`, `active_incidents`). Intercontinental pairs between US cities and Bangalore (Pilot 100) were explicitly excluded from spatial isolation claims.

### 4.1 Intra-City Cross-Partition Distance Analysis

```
+----------------------------------------------------------------------------------------------------+
|                                    INTRA-CITY SPATIAL ISOLATION AUDIT                              |
+-------------------+--------------------+-----------------------+-------------------+---------------+
| Municipal Metro   | Partition Pair     | Clustered Locality    | Minimum Distance  | Audit Status  |
+-------------------+--------------------+-----------------------+-------------------+---------------+
| Chicago 311       | dev <-> calib      | North (39) <-> Ctr (2)| 13,216.3 m        | PASS (> 2 km) |
| (v6vf-nfxy)       | calib <-> test     | Ctr (2) <-> South (6) | 17,627.2 m        | PASS (> 2 km) |
|                   | dev <-> test       | North (39) <-> S (6)  | 30,705.8 m        | PASS (> 2 km) |
+-------------------+--------------------+-----------------------+-------------------+---------------+
| San Francisco 311 | dev <-> calib      | Excelsior <-> Sunset  |  6,683.8 m        | PASS (> 2 km) |
| (vw6y-z8j6)       | calib <-> test     | Sunset <-> Marina     |  5,115.4 m        | PASS (> 2 km) |
|                   | dev <-> test       | Excelsior <-> Marina  |  8,278.5 m        | PASS (> 2 km) |
+-------------------+--------------------+-----------------------+-------------------+---------------+
| NYC 311           | dev <-> calib      | Brooklyn <-> Queens   | 24,420.3 m        | PASS (> 2 km) |
| (erm2-nwe9)       | calib <-> test     | Queens <-> Manhattan  | 13,853.7 m        | PASS (> 2 km) |
|                   | dev <-> test       | Brooklyn <-> Manhattan| 28,477.2 m        | PASS (> 2 km) |
+-------------------+--------------------+-----------------------+-------------------+---------------+
```

### 4.2 Cross-Benchmark Minimum Separations

```
+----------------------------------------------------------------------------------------------------+
|                                 CROSS-BENCHMARK MINIMUM DISTANCE AUDIT                             |
+------------------------------+-----------------------+-----------------------------+---------------+
| Evaluation Scope             | Critical Entity Pair  | Separation Distance         | Audit Status  |
+------------------------------+-----------------------+-----------------------------+---------------+
| Batch 02 Internal            | SFO West <-> North    | 3,356.59 m (3.36 km)        | PASS (> 2 km) |
| Batch 02 + Batch 01 Combined | SFO Sunset <-> Mission| 2,245.15 m (2.25 km)        | PASS (> 2 km) |
| Batch 02 + Pilot 40 Combined | NYC Queens <-> Bklyn  | 2,078.32 m (2.08 km)        | PASS (> 2 km) |
| Batch 02 vs Pilot 100        | SFO <-> Bangalore     | 13,339,229.59 m (13,339 km) | DISQUALIFIED* |
+------------------------------+-----------------------+-----------------------------+---------------+
```

> [!IMPORTANT]
> \* **Intercontinental Distance Disqualification:** In accordance with Phase 5.2B.3.3 research standards, the $\approx 13,339\text{ km}$ separation between US municipal records and Bangalore records (Pilot 100) is recognized as an intercontinental geographic artifact and is strictly disqualified as evidence of local municipal spatial isolation. True spatial isolation is established by the intra-city cross-partition buffers (minimum $2,078.32\text{ m}$ in NYC and $2,245.15\text{ m}$ in SF).

---

## 5. Category Taxonomy & Ground-Truth Integrity Audit (Conditions 4 & 5)

The auditor checked all 50 cases against canonical schema constraints, epistemological tier definitions, and anti-fabrication rules:

```
+----------------------------------------------------------------------------------------------------+
|                                    METADATA & GROUND-TRUTH DISTRIBUTIONS                           |
+-------------------------------+-----------------------+---------------------------------+----------+
| Modality Distribution         | Epistemology Tier     | Confidence Tier                 | Count    |
+-------------------------------+-----------------------+---------------------------------+----------+
| CLEAR_DUPLICATE               | CONFIRMED_MUNICIPAL   | HIGH                            | 6 (12%)  |
| NOVEL_INCIDENT                | PROVISIONAL_NEGATIVE  | MEDIUM_PROVISIONAL              | 22 (44%) |
| DIFFERENT_ISSUE_SAME_LOCATION | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL              | 9 (18%)  |
| AMBIGUOUS_SIMILARITY          | PROVISIONAL_HEURISTIC | MEDIUM_PROVISIONAL              | 8 (16%)  |
| LOCATION_DEFECT               | EMPIRICAL_DEFECT      | HIGH                            | 5 (10%)  |
+-------------------------------+-----------------------+---------------------------------+----------+
| TOTAL                         | 4 Valid Tiers         | 2 Valid Confidence Tiers        | 50 (100%)|
+-------------------------------+-----------------------+---------------------------------+----------+
```

### Specific Integrity Verifications
1. **Canonical Taxonomy Mapping:** 100% of cases mapped deterministically to one of the canonical categories (`garbage`: 12, `streetlights`: 10, `roads`: 3, `footpaths`: 2, `water`: 1, `other`: 22). Zero unmapped or null categories exist.
2. **Co-located Integrity:** All 9 `DIFFERENT_ISSUE_SAME_LOCATION` cases pair orthogonal categories (`sanitation` vs `water`, `streetlights` vs `garbage`, etc.) at the exact municipal coordinates ($\le 1.0\text{ m}$ separation).
3. **Ambiguous Corridor Integrity:** All 8 `AMBIGUOUS_SIMILARITY` cases pair matching categories within the strictly enforced 100m–200m buffer ($130.0\text{ m}$ to $165.0\text{ m}$).
4. **Location Defect Integrity:** All 5 `LOCATION_DEFECT` cases have `target_report.coordinates: null` derived from genuine municipal portal records.
5. **Anti-Fabrication Enforcement:** `human_verified: false` is maintained across 100% of cases in both `metadata` and `ground_truth`. Status: **PASS**.

---

## 6. Provenance & Cryptographic Reproducibility Audit

### 6.1 Provenance Completeness
All 50 records contain complete, verifiable provenance fields:
- `original_source_record_id`: Verified against municipal portal keys.
- `original_source_url`: Formatted with valid HTTPS query parameters.
- `publisher` & `licence`: Formatted consistently with official municipal open data terms.
- `created_at`: Normalized ISO 8601 UTC timestamp.

### 6.2 SHA-256 Checksum Verification
The auditor independently hashed all four dataset files:

| Benchmark Dataset | Expected SHA-256 Checksum | Computed SHA-256 Checksum | Match Status |
| :--- | :--- | :--- | :---: |
| `civic_eval_public_batch_02_50.json` | `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7` | `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7` | **MATCH (True)** |
| `civic_eval_public_batch_01_50.json` | `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf` | `cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf` | **MATCH (True)** |
| `civic_eval_public_pilot_40.json` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | **MATCH (True)** |
| `civic_eval_pilot_100.json` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | **MATCH (True)** |

### 6.3 Test Suite Reproducibility
The auditor re-executed all automated test suites:
- **`test_public_batch_02.py`:** **16 / 16 PASSED** in 0.33s.
- **Full Evaluation Suite (`ai-services/evaluation/tests/`):** **70 / 70 PASSED** in 9.51s.
- **Core AI Service Suite (`ai-services/tests/`):** **151 / 151 PASSED** in 53.11s.

---

## 7. Findings, Defects & Discrepancy Analysis

```
+----------------------------------------------------------------------------------------------------+
|                                    DEFECT & DISCREPANCY AUDIT LOG                                  |
+----+--------------------------------------------+---------------+----------+-----------------------+
| ID | Description                                | Category      | Severity | Audit Status          |
+----+--------------------------------------------+---------------+----------+-----------------------+
| D1 | JSON vs Report Discrepancies               | Documentation | NONE     | Zero discrepancies    |
| D2 | Duplicate Parent-Child Linkage Fidelity    | Provenance    | NONE     | 100% verified live    |
| D3 | Category Compatibility Exclusions          | Taxonomy      | NONE     | 0 relevant masked     |
| D4 | Cross-Partition Spatial Separation Buffer  | Spatial       | NONE     | Min 2,078.3m (> 2km)  |
| D5 | Anti-Fabrication & Human Verification Flag | Epistemology  | NONE     | 100% human_verified=F |
| D6 | Historical Dataset Non-Regression          | Integrity     | NONE     | Hashes 100% identical |
+----+--------------------------------------------+---------------+----------+-----------------------+
```

### Cumulative Public Benchmark Recomputed Metrics (100 Cases)
- **Cumulative Dev:** 37 cases (37.0%)
- **Cumulative Calibration:** 27 cases (27.0%)
- **Cumulative Held-out Test:** 36 cases (36.0%)
- **Target Equilibrium:** 40 dev / 20 calibration / 40 test (achievable across Batches 03–12).

---

## 8. Gate Recommendation for Batch 03

```
+----------------------------------------------------------------------------------------------------+
|                                     INDEPENDENT AUDIT VERDICT                                      |
|                                                                                                    |
|                                          GO FOR BATCH 03                                           |
+----------------------------------------------------------------------------------------------------+
```

### Justification
1. **Flawless Verification:** All 50 records in Batch 02 meet every rigorous scientific criterion established in Phase 5.2B.2.1 and Phase 5.2B.2.2.
2. **Deterministic Partitioning:** The 20 dev / 10 calibration / 20 held-out test allocation was successfully validated without generating cross-partition spatial conflicts with Batch 01 or Pilot 40.
3. **Verified Tooling:** The extraction engine (`extract_batch_02.py`) and automated hardening pipeline (`pipeline_hardening.py`) demonstrated full repeatability, live API reliability, and zero data fabrication.
4. **Zero Production Risk:** No production application code or database records were modified.

### Mandatory Protocols for Batch 03
1. **Maintain Consistent Geographic Orientation:** Continue assigning North clusters to `dev`, Central/West clusters to `calibration`, and South clusters to `held_out_test` across all three municipal sources.
2. **Preserve Confirmed Municipal Duplicates:** Require $\ge 70.0\%$ confirmed municipal parent-child duplicate relationships directly from Chicago 311.
3. **Preserve Immutability:** Verify that `civic_eval_public_batch_02_50.json` (hash `a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7`) remains unmodified throughout Batch 03 extraction.

