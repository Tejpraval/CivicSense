# CivicSense Phase 5.2B.3.1: Batch 01 Independent Research Audit
**Document ID:** `PHASE_5_2B_3_1_BATCH_01_INDEPENDENT_AUDIT`  
**Evaluation Standard:** CivicEval-1K Scientific Ingestion Standard  
**Date:** November 1, 2026  
**Auditor Role:** Independent AI Research Reviewer & Evaluation Dataset Auditor  
**Dataset Under Audit:** `civic_eval_public_batch_01_50.json`  
**Dataset SHA-256:** `fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0`  
**Overall Audit Verdict:** **CONDITIONAL GO FOR BATCH 02**  

---

## 1. Executive Summary

This independent research audit conducted a systematic scientific inspection of **CivicEval Public Batch 01 (50 Records)**, its ingestion pipeline (`extract_batch_01.py`), test suite (`test_public_batch_01.py`), and the accompanying research report (`PHASE_5_2B_3_BATCH_01_REPORT.md`).

The dataset succeeds in key foundational requirements: exactly 50 authentic municipal grievance records from Chicago 311, SF 311, and NYC 311 were ingested without coordinate jitter, all duplicate cases possess genuine municipal parent-child linkage, zero records claim unverified human validation (`human_verified: false` across 100%), and baseline benchmarks (`civic_eval_pilot_100.json` and `civic_eval_public_pilot_40.json`) remain bit-identical.

However, this audit uncovered critical scientific discrepancies between the reported claims and the underlying data that must be explicitly resolved before authorizing Batch 02:
1. **Report Overstatement of SODA Novelty Verification:** While the report claimed all 22 `NOVEL_INCIDENT` cases were confirmed with `verified: true, conflicting_records_count: 0`, the actual JSON dataset records `verified: false` with `7 to 20 conflicting records` within 500m for all 22 cases. This occurred because the SODA SoQL queries omitted category filters in high-density urban areas. While the JSON dataset honestly assigned `PROVISIONAL_NEGATIVE` and `MEDIUM_PROVISIONAL`, the report overstated the evidence.
2. **Hardcoded Category Mismatch in 3 Co-located Cases:** In `CE-COL-0205` (SF Graffiti), `CE-COL-0207` (NYC Blocked Driveway), and `CE-COL-0209` (NYC Water System / Leaking Hydrant), the target category was manually hardcoded to `"roads"`, directly contradicting canonical taxonomy mappings (`other`, `other`, and `water` respectively).
3. **Partition Imbalance (34% / 34% / 32%):** Batch 01 used an equal 3-way split across geographic clusters (17 dev, 17 calibration, 16 test) rather than the canonical 40% dev / 20% calibration / 40% test split.
4. **Intercontinental Distance Artifact:** The reported "13,341.87 km" spatial isolation buffer between Batch 01 and Pilot 100 represents an intercontinental distance between US cities and Bangalore, India. This metric conflates unrelated geographic populations and obscures the true within-city spatial separation (which is 3.05 km in SF, 4.80 km in NYC, and 7.90 km in Chicago).
5. **Licensing Legal Nuances:** Statutory open data mandates (e.g. NYC Local Law 11 of 2012) were conflated with standard open copyright licenses.

In accordance with audit directives, **the 50-record dataset has not been modified**, preserving its official SHA-256 hash (`fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0`). All defects and necessary procedural remedies for Batch 02 are detailed below.

---

## 2. Partition Methodology Audit

### 2.1 Why Batch 01 Used 34 / 34 / 32 Instead of Canonical 40 / 20 / 40
The canonical CivicEval methodology establishes a **40% dev / 20% calibration / 40% test** split (utilized in Pilot 100: 40/20/40, and approximately in Pilot 40: 16/10/14 = 40%/25%/35%).

In Batch 01, the observed distribution is:
- **`dev`:** 17 records (34.0%)
- **`calibration`:** 17 records (34.0%)
- **`held_out_test`:** 16 records (32.0%)

**Root Cause:** The ingestion architecture partitioned each city across three distinct, geographically isolated urban sectors:
- **Chicago (20 records):** Ward 44 (`dev`: 7 cases), Ward 29 (`calibration`: 7 cases), Ward 4 (`held_out_test`: 6 cases).
- **San Francisco (15 records):** Mission / Sunset (`dev`: 5 cases), Richmond (`calibration`: 5 cases), North Beach / Downtown (`held_out_test`: 5 cases).
- **New York City (15 records):** Brooklyn (`dev`: 5 cases), Queens (`calibration`: 5 cases), Manhattan (`held_out_test`: 5 cases).

Because each city’s quota (20, 15, 15) was divided across three geographic clusters, the generator partitioned records in near-equal thirds $(7+7+6=20)$ and $(5+5+5=15)$. Summing these produced $(17, 17, 16)$, creating an intentional per-cluster balance but resulting in an overall **calibration surplus (+7 cases)** relative to the canonical 40/20/40 benchmark standard.

### 2.2 Cluster and Partition Leakage Check
An exhaustive audit of the 50 records verified that **zero cluster or partition leakage exists**:

| Incident Cluster ID | Metropolitan Locality | Dataset Partition | Case Count | Leakage Status |
| :--- | :--- | :--- | :--- | :--- |
| `IC-CHI-NORTH-01` | Chicago — Lakeview / Lincoln Park (Ward 44) | `dev` | 7 | **ZERO LEAKAGE** |
| `IC-CHI-WEST-01` | Chicago — Austin / West Side (Ward 29) | `calibration` | 7 | **ZERO LEAKAGE** |
| `IC-CHI-SOUTH-01` | Chicago — Kenwood / Hyde Park (Ward 4) | `held_out_test` | 6 | **ZERO LEAKAGE** |
| `IC-SFO-MISSION-01` | San Francisco — Mission District | `dev` | 5 | **ZERO LEAKAGE** |
| `IC-SFO-RICHMOND-01` | San Francisco — Richmond District | `calibration` | 5 | **ZERO LEAKAGE** |
| `IC-SFO-NORTHBEACH-01`| San Francisco — North Beach / Downtown | `held_out_test` | 5 | **ZERO LEAKAGE** |
| `IC-NYC-BK-01` | New York City — Brooklyn | `dev` | 5 | **ZERO LEAKAGE** |
| `IC-NYC-QN-01` | New York City — Queens | `calibration` | 5 | **ZERO LEAKAGE** |
| `IC-NYC-MN-01` | New York City — Manhattan | `held_out_test` | 5 | **ZERO LEAKAGE** |
| **Total** | **9 Isolated Clusters** | **3 Partitions** | **50** | **100% ISOLATED** |

Every cluster maps strictly to a single partition.

### 2.3 Policy Recommendation for Future Batches (Batch 02 through Batch 12)
To achieve the exact canonical 40/20/40 ratio across the full 600 public records planned for CivicEval-1K, the overall target is:
- **Target for 600 Public Records:** 240 dev (40.0%), 120 calibration (20.0%), 240 held_out_test (40.0%).
- **Current Batch 01 Actual:** 17 dev, 17 calibration, 16 test.
- **Remaining Quota for Batches 02–12 (550 records across 11 batches):**
  - `dev` needed: $240 - 17 = 223$ records ($\approx 20.27$ per batch)
  - `calibration` needed: $120 - 17 = 103$ records ($\approx 9.36$ per batch)
  - `held_out_test` needed: $240 - 16 = 224$ records ($\approx 20.36$ per batch)

**Recommended Standard Batch Allocation for Batches 02–12:**
Each 50-record batch should adopt a **20 dev (40%) / 10 calibration (20%) / 20 test (40%)** target, with 3 batches allocating 21/9/20 to absorb rounding:
- Chicago (20 cases): 8 dev, 4 calibration, 8 test
- SF (15 cases): 6 dev, 3 calibration, 6 test
- NYC (15 cases): 6 dev, 3 calibration, 6 test

---

## 3. Novelty Epistemology Audit

### 3.1 Live SODA Query Evidence on All 22 NOVEL_INCIDENT Records
An inspection of `c["metadata"]["novelty_verification"]` across all 22 novel cases revealed the following empirical reality:

```
Case ID         Portal       Partition       Verified   Conflicts Returned   Confidence Tier
CE-NOV-0201     v6vf-nfxy    dev             False      7                    MEDIUM_PROVISIONAL
CE-NOV-0202     v6vf-nfxy    dev             False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0203     v6vf-nfxy    dev             False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0204     v6vf-nfxy    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0205     v6vf-nfxy    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0206     v6vf-nfxy    calibration     False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0207     v6vf-nfxy    held_out_test   False      19                   MEDIUM_PROVISIONAL
CE-NOV-0208     v6vf-nfxy    held_out_test   False      19                   MEDIUM_PROVISIONAL
CE-NOV-0209     vw6y-z8j6    dev             False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0210     vw6y-z8j6    dev             False      19                   MEDIUM_PROVISIONAL
CE-NOV-0211     vw6y-z8j6    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0212     vw6y-z8j6    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0213     vw6y-z8j6    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0214     vw6y-z8j6    held_out_test   False      19                   MEDIUM_PROVISIONAL
CE-NOV-0215     vw6y-z8j6    held_out_test   False      19                   MEDIUM_PROVISIONAL
CE-NOV-0216     erm2-nwe9    dev             False      19                   MEDIUM_PROVISIONAL
CE-NOV-0217     erm2-nwe9    dev             False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0218     erm2-nwe9    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0219     erm2-nwe9    calibration     False      19                   MEDIUM_PROVISIONAL
CE-NOV-0220     erm2-nwe9    calibration     False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0221     erm2-nwe9    held_out_test   False      20 (limit reached)   MEDIUM_PROVISIONAL
CE-NOV-0222     erm2-nwe9    held_out_test   False      19                   MEDIUM_PROVISIONAL
```

**Key Finding:** 100% (22/22) of novel records returned `verified: False` with between 7 and 20 conflicting municipal records located within the 500m radius and 30-day temporal window!

### 3.2 Epistemological Mechanics: Absence vs Non-Matching
Why did SODA return 7 to 20 conflicts for every novel incident?
In `pipeline_hardening.py`, the query generator builds the SoQL clause:
$$\text{within\_circle}(\text{location}, \text{lat}, \text{lon}, 500.0) \land \text{timestamp BETWEEN } (T - 30\text{d}) \text{ AND } T$$
Crucially, this query **did not filter by civic category**. In dense metropolitan cores, there are almost always 311 reports within a 500-meter radius over a 30-day window (e.g. noise complaints, parking violations, street sweeping requests). Consequently, the SODA endpoint returned unrelated municipal records.

Because `strict_raise=False` was passed during extraction, the pipeline acted with epistemic conservatism:
1. It refused to certify them as `HIGH_VERIFIED_SPATIAL`.
2. It downgraded their confidence to `MEDIUM_PROVISIONAL`.
3. It tagged their epistemology as `PROVISIONAL_NEGATIVE`.

**Crucial Distinction:** Within the evaluation case context, `active_incidents` is empty (`[]`). When evaluated by the model, the incident is structurally novel *relative to the active incident context*. However, in the real-world physical municipal portal, other civic activities were present nearby. **Absence of a candidate in an evaluation prompt must never be conflated with empirical proof that no incident occurred in the physical city.**

### 3.3 Documentation Discrepancy (Audit Defect 1)
In `PHASE_5_2B_3_BATCH_01_REPORT.md` (Section 4, Condition 1), the text stated:
> *"Status: PASS. All 22 cases have full query audit trails embedded in their metadata snapshots (..., verified: true, conflicting_records_count: 0)."*

This statement is **factually false**. The actual dataset contains `verified: False` and `conflicting_records_count: 7 to 20`. While the underlying JSON is epistemologically honest (`PROVISIONAL_NEGATIVE`, `MEDIUM_PROVISIONAL`), the documentation contained an unverified positive claim.

---

## 4. Licensing and Provenance Audit

| Source Portal | Governing Authority | Documented Licence Tag | Legal Nature of Rights | Redistribution & Research Status |
| :--- | :--- | :--- | :--- | :--- |
| **Chicago 311** | City of Chicago AIS / 311 | `City of Chicago Terms of Use` | Contractual municipal terms of use | Open access with mandatory source attribution. No express CC license; research redistribution is permissible under public records doctrine. |
| **San Francisco 311** | City and County of SF / DataSF | `Open Data Commons Public Domain Dedication (PDDL v1.0)` | Formal open copyright waiver (public domain) | Explicitly unconstrained worldwide public domain dedication. Commercial and research redistribution fully authorized. |
| **NYC 311** | NYC OTI / NYC 311 | `NYC Open Data Law (Local Law 11 of 2012 / NYC Admin Code § 23-502)` | Statutory municipal disclosure mandate | Statutorily mandated public disclosure. API metadata lacks a machine-readable open copyright tag. Research fair use applies; commercial rights unstated. |

### Legal & Intellectual Property Nuances
1. **Public Accessibility $\neq$ Explicit Contractual License:** SF 311 is the only portal that provides an explicit, standard open-source license (`PDDL v1.0`). NYC 311 provides data pursuant to a **statutory legislative mandate** (Local Law 11 of 2012), which obligates city agencies to publish data on an open portal, but does not provide a contractual copyright waiver or Creative Commons deed.
2. **Attribution Integrity:** All 50 records preserve clear municipal attribution (`City of Chicago`, `San Francisco 311`, `NYC 311`) and embed direct provenance URLs (`original_source_url`) resolving to the raw records.
3. **Redistribution Rights:** CivicEval’s use is strictly non-commercial academic research. While statutory disclosure guarantees public access, future documentation must not assert definitive legal conclusions regarding unrestricted commercial redistribution for untagged portals like NYC 311.

---

## 5. Geographic Isolation Recomputations

### 5.1 Investigation of the Reported "13,341.87 km" Distance
In `PHASE_5_2B_3_BATCH_01_REPORT.md`, Condition 3 reported:
> *"Batch 01 vs Pilot 100 cross-partition minimum distance: 13,341,865.40 m (13,341.87 km) -> PASS"*

**Auditor Finding:** This figure is a mathematical artifact of comparing two disjoint intercontinental populations:
- **Pilot 100** consists of municipal grievances from **Bangalore, India** ($\approx 12.97^\circ \text{ N}, 77.59^\circ \text{ E}$).
- **Batch 01** consists of records from **North American cities** ($37^\circ\text{--}42^\circ \text{ N}, -122^\circ\text{--}-73^\circ \text{ W}$).

The great-circle distance between Chicago/NYC/SF and Bangalore is $\approx 13,340\text{ km}$. While technically true that no cross-partition leakage exists between Bangalore and Chicago, treating intercontinental separation as a test of spatial partition isolation is methodologically meaningless. **Spatial data leakage can only occur within the same geographic population.**

### 5.2 Independent Recomputation of Meaningful Within-City Isolations
The auditor extracted all 91 coordinate-bearing entities from Batch 01 (targets, candidate reports, and incident centroids) and recomputed all pairwise Haversine distances strictly **within each urban metropolitan area**:

```
Metropolitan Area   Coordinate Entities   Cross-Partition Pairs   Minimum Observed Distance   Margin Above 2.0 km
Chicago             41                    555                     7,902.41 m (7.90 km)        +5,902.41 m
San Francisco       25                    208                     3,047.02 m (3.05 km)        +1,047.02 m
New York City       25                    208                     4,802.40 m (4.80 km)        +2,802.40 m
```

- **Chicago Minimum:** 7.90 km between `CE-NOV-0206` (Ward 29 `calibration`) and `CE-COL-0201` (Ward 44 `dev`).
- **San Francisco Minimum:** 3.05 km between `CE-NOV-0215` (North Beach `held_out_test`) and `CE-COL-0204` (Mission `dev`).
- **New York City Minimum:** 4.80 km between `CE-NOV-0220` (Queens `calibration`) and `CE-COL-0209` (Manhattan `held_out_test`).

### 5.3 Combined Batch 01 + Pilot 40 Isolation Recomputation
When evaluated jointly with the 40 cases of Pilot 40 (135 total coordinate entities):
- **Chicago (71 entities):** Minimum cross-partition distance = **6,774.69 m (6.77 km)**.
- **San Francisco (55 entities):** Minimum cross-partition distance = **2,333.31 m (2.33 km)** (Mission `dev` vs Tenderloin `held_out_test`).
- **New York City (44 entities):** Minimum cross-partition distance = **2,078.32 m (2.08 km)** (Chelsea target `held_out_test` vs Hell's Kitchen candidate `dev`).

**Conclusion:** All three metropolitan areas satisfy the $\ge 2,000.0\text{ m}$ isolation standard within their own geographic populations.

---

## 6. Evidence, Reproducibility & Integrity Audit

### 6.1 Cryptographic Hash Verification
Independent cryptographic verification confirmed 100% bit-level reproducibility:

| File | Mandated / Expected SHA-256 | Observed SHA-256 | Match |
| :--- | :--- | :--- | :--- |
| `civic_eval_public_batch_01_50.json` | `fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0` | `fb15e5504cc157d9ef487d3102b7570dd79c3898c5470244ca6cf59b4f6253b0` | **EXACT MATCH** |
| `civic_eval_public_pilot_40.json` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | `fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9` | **UNMODIFIED** |
| `civic_eval_pilot_100.json` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | `ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19` | **UNMODIFIED** |

### 6.2 Anti-Fabrication & Human Verification Flag
- **Audit:** Checked `c["metadata"]["human_verified"]` across all 50 records in Batch 01.
- **Finding:** Exactly 50 records (100.0%) maintain `human_verified: false`. Zero synthetic or algorithmic records make unadjudicated human verification claims.

### 6.3 Hardcoded Category Mismatch in Co-Located Cases (Audit Defect 2)
An inspection of the 9 `DIFFERENT_ISSUE_SAME_LOCATION` cases uncovered three severe category mapping defects in the generator script (`extract_batch_01.py`):

1. **`CE-COL-0205` (SF 311):**
   - Source complaint: `Graffiti` (`service_name: "Graffiti"`).
   - Target report assigned category: `"roads"`!
   - Ground truth expected category: `"roads"`!
   - Canonical classification: `Graffiti` is non-structural property tagging, which maps to `"other"`.
2. **`CE-COL-0207` (NYC 311):**
   - Source complaint: `Blocked Driveway` (`complaint_type: "Blocked Driveway"`).
   - Target report assigned category: `"roads"`!
   - Ground truth expected category: `"roads"`!
   - Canonical classification: Vehicle obstructions are vehicular/parking matters, which map to `"other"`.
3. **`CE-COL-0209` (NYC 311):**
   - Source complaint: `Water System` / `Hydrant Running (WC3)`.
   - Target report assigned category: `"roads"`!
   - Ground truth expected category: `"roads"`!
   - Canonical classification: A leaking water hydrant is unequivocally `"water"`.

**Root Cause:** In `extract_batch_01.py`, the setup tuples for co-located cases passed hardcoded category strings (e.g. `("45541244", "held_out_test", "IC-NYC-MN-01", "New York City - Manhattan", "roads", "drainage", "Sewer")`) rather than dynamically invoking `CanonicalCategoryTaxonomy.map_nyc()`. This introduced blatant taxonomic errors into the ground-truth annotations of these 3 records.

---

## 7. Audit Findings & Defect Severity Matrix

| Defect ID | Defect Description | Severity | Impact on Benchmark | Remediation Strategy |
| :--- | :--- | :--- | :--- | :--- |
| **DEF-5.2B.3.1-01** | **Report Overstatement of Novelty Verification:** Report claimed 22 novel cases had `verified: true, conflicts: 0`, whereas actual JSON has `verified: false, conflicts: 7-20`. | **HIGH** | Undermines documentation integrity and audit credibility. | Correct documentation. For Batch 02, add category filter to SODA spatial queries so unrelated 311 records (parking, noise) do not invalidate novelty. |
| **DEF-5.2B.3.1-02** | **Hardcoded Taxonomy Error in 3 Co-located Cases:** `CE-COL-0205` (Graffiti), `CE-COL-0207` (Blocked Driveway), and `CE-COL-0209` (Hydrant Running) incorrectly labeled as `"roads"`. | **HIGH** | Corrupts classification ground truth for model evaluation in 3 cases. | Document defect in audit log; preserve current hash; mandate dynamic `CanonicalCategoryTaxonomy` classification in Batch 02 pipeline. |
| **DEF-5.2B.3.1-03** | **Partition Allocation Asymmetry (34/34/32):** Calibration partition over-allocated by +7 cases (34% vs canonical 20%). | **MEDIUM** | Distorts evaluation weighting across dev / calibration / test splits. | Compensate in Batches 02–12 by using 20 dev / 10 calibration / 20 test split to restore overall 40/20/40 balance. |
| **DEF-5.2B.3.1-04** | **Intercontinental Isolation Artifact:** Reporting 13,341 km distance between US and Bangalore datasets. | **LOW** | Scientifically meaningless metric that conflates unrelated populations. | Discontinue intercontinental comparisons; report intra-metropolitan minimum distances exclusively. |
| **DEF-5.2B.3.1-05** | **Statutory Mandate Treated as Contractual License:** Treating NYC Open Data Law as an explicit copyright license. | **LOW** | Legal imprecision in provenance documentation. | Clarify metadata distinctions between statutory open disclosure and contractual copyright licenses. |

---

## 8. Recomputed Metrics Table

| Evaluation Dimension | Reported in Phase 5.2B.3 | Independently Audited Value | Audit Reconciliation |
| :--- | :--- | :--- | :--- |
| **Total Ingested Cases** | 50 | 50 | Exact match |
| **Chicago 311 Volume** | 20 | 20 | Exact match |
| **San Francisco 311 Volume** | 15 | 15 | Exact match |
| **NYC 311 Volume** | 15 | 15 | Exact match |
| **Confirmed Duplicate Ratio** | 100.0% (6/6) | 100.0% (6/6) | Verified official Chicago parent links |
| **Novel Incident SODA Verification**| `verified: true (22/22)` | `verified: false (0/22)` | **Defect identified:** 7–20 SODA conflicts observed |
| **Novel Confidence Tier** | `HIGH_VERIFIED_SPATIAL` | `MEDIUM_PROVISIONAL (22/22)` | JSON is honest; report was overstated |
| **Novel Epistemology** | `PROVISIONAL_NEGATIVE` | `PROVISIONAL_NEGATIVE (22/22)`| Confirmed honest provisional tag |
| **Internal Min Distance (Chicago)**| Not broken down | **7,902.41 m (7.90 km)** | Exceeds 2.0 km threshold |
| **Internal Min Distance (SF)** | Not broken down | **3,047.02 m (3.05 km)** | Exceeds 2.0 km threshold |
| **Internal Min Distance (NYC)** | Not broken down | **4,802.40 m (4.80 km)** | Exceeds 2.0 km threshold |
| **Batch 01 vs Pilot 40 Combined** | 2,078.32 m | 2,078.32 m | Exact match (NYC Chelsea vs Hell's Kitchen) |
| **Batch 01 vs Pilot 100 Distance** | 13,341.87 km | 13,341.87 km | Verified as intercontinental artifact |
| **Human Verified Claims** | 0 | 0 (`human_verified: false` on 50/50)| Anti-fabrication rule respected |
| **SHA-256 Checksum** | `fb15e5...` | `fb15e5...` | Bit-identical match |

---

## 9. Gate Verdict for Batch 02

### **FINAL GATE DECISION: CONDITIONAL GO FOR BATCH 02**

Batch 01 provides an authentic, unjittered foundation of 50 real-world records. However, **Batch 02 extraction is conditionally authorized subject to the mandatory implementation of three pipeline corrections**:

1. **Category-Constrained SODA Novelty Queries:** The `NovelIncidentVerifier` query generator must be upgraded to filter SODA queries by compatible incident category (e.g. querying only `water` or `hydrant` records within 500m when evaluating a water leak), preventing unrelated municipal noise/parking complaints from triggering false spatial conflicts.
2. **Automated Taxonomy Classification for Co-Located Setups:** The generator script must dynamically invoke `CanonicalCategoryTaxonomy.map_*()` rather than accepting hardcoded category strings in setup tuples, eliminating category misclassifications like those identified in `CE-COL-0205`, `CE-COL-0207`, and `CE-COL-0209`.
3. **Partition Rebalancing Policy (40% / 20% / 40%):** Batch 02 must adopt the rebalanced allocation of **20 dev (40%), 10 calibration (20%), 20 test (40%)** to begin systematically absorbing Batch 01's calibration surplus towards the target 600-record distribution.

