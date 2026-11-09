# CivicSense Phase 5.2B.1 — Public Dataset Acquisition Plan (CivicEval-1K)

**Document ID:** `DOC-RES-PHASE5-2B-1-ACQUISITION`  
**Author:** AI Research Engineering Team  
**Date:** November 1, 2026  
**Status:** Approved Research Proposal — Ready for Implementation  
**Target Milestone:** CivicEval-1K Benchmark Dataset (1,000 Verified Municipal Grievance Cases)

---

## 1. Executive Summary & Research Objectives

The CivicEval-100 pilot successfully demonstrated multi-signal similarity evaluation, agentic triage routing, and zero-leakage geographic cluster isolation. However, the Phase 5.2A.1 integrity audit established that the pilot's 100 cases relied entirely on internal project evaluation records ($N=85$) and synthetic edge-case injections ($N=15$), with **zero external public records** and **zero independently human-verified labels**.

To establish CivicSense as an academically rigorous and scientifically defensible benchmark, **CivicEval-1K** must integrate verified public municipal open datasets. 

This document delivers a comprehensive acquisition plan to scale the benchmark from 100 to 1,000 cases while enforcing:
1. **Verifiable Provenance:** Every public record must originate from an official government open-data portal with an immutable URL, persistent record identifier, and documented open license.
2. **Schema & Modality Fidelity:** Public source fields must map cleanly into the CivicSense evaluation schema across all 8 operational modalities.
3. **Epistemological Integrity:** Model predictions must never be substituted for ground truth. Empirical public duplicate links (e.g. Chicago's parent service requests) and double-blind human annotation panels must establish ground truth.
4. **Physical Cluster Isolation:** Dataset partitioning (**40% Dev / 20% Calibration / 40% Held-Out Test**) must be enforced at the municipal ward/neighborhood cluster level with zero geospatial or semantic leakage.

---

## 2. Municipal Open-Data Portal Evaluation & Candidate Analysis

We evaluated five prominent municipal grievance open-data portals against the technical requirements of the CivicSense evaluation pipeline:
- **Spatial Signal ($w_{\text{geo}} = 0.30$):** High-precision WGS84 coordinates (Latitude/Longitude).
- **Textual Signal ($w_{\text{text}} = 0.35$):** Rich citizen complaint descriptions or detailed complaint notes for TF-IDF / Gemini semantic embeddings.
- **Categorical Signal ($w_{\text{cat}} = 0.15$):** Canonical municipal grievance categories (`roads`, `garbage`, `water`, `streetlights`, `drainage`, `footpaths`, `other`).
- **Temporal Signal ($w_{\text{time}} = 0.10$):** Millisecond- or second-precision submission timestamps.
- **Vision Signal ($w_{\text{vision}} = 0.10$):** Publicly accessible photographic evidence URLs.
- **Duplicate Ground Truth:** Empirical parent-child incident linkages.

### 2.1. Candidate Portals In-Depth Review

#### 1. Chicago 311 Service Requests (City of Chicago Data Portal)
- **Dataset Title:** 311 Service Requests
- **Dataset UID:** `v6vf-nfxy`
- **Webpage:** [https://data.cityofchicago.org/Service-Requests/311-Service-Requests/v6vf-nfxy](https://data.cityofchicago.org/Service-Requests/311-Service-Requests/v6vf-nfxy)
- **API Endpoint:** `https://data.cityofchicago.org/resource/v6vf-nfxy.json`
- **SODA API Docs:** `https://dev.socrata.com/foundry/data.cityofchicago.org/v6vf-nfxy`
- **Publisher:** City of Chicago, Department of Assets, Information and Services (AIS) / 311 City Services
- **Licence & Reuse Terms:** City of Chicago Terms of Use (Public access, attribution requested, disclaims warranties, open for public research and commercial reuse).
- **Date Coverage:** December 18, 2018 to Present (continuous daily updates).
- **Geographic Coverage:** City of Chicago, Illinois (50 Wards, 77 Community Areas; approx. lat 41.64 to 42.02, lon -87.94 to -87.52).
- **Record Volume:** ~9,500,000+ records.
- **Key Fields:** `sr_number`, `sr_type`, `sr_short_code`, `created_date`, `closed_date`, `status`, `owner_department`, `street_address`, `city`, `state`, `zip_code`, `duplicate` (Boolean), `parent_sr_number` (String), `ward`, `community_area`, `latitude`, `longitude`, `location`.
- **Strengths:** 
  - **Empirical Ground-Truth Linkage:** Chicago uniquely records `DUPLICATE` (boolean) and `PARENT_SR_NUMBER` (string referencing original service request ID). This provides real-world, municipal-staff-adjudicated duplicate links without circular AI model dependencies.
  - Robust spatial coordinates with ward and community area metadata.
- **Limitations:** 
  - Free-text citizen descriptions are withheld from open publication to prevent PII leakage; complaints are categorized via granular `sr_type` (e.g. *Pothole in Street Complaint*, *Street Light 1 Out Complaint*, *Graffiti Removal Request*).
  - No direct media/photo URLs in the open dataset.

#### 2. San Francisco 311 Cases (DataSF)
- **Dataset Title:** 311 Cases
- **Dataset UID:** `vw6y-z8j6`
- **Webpage:** [https://data.sfgov.org/City-Infrastructure/311-Cases/vw6y-z8j6](https://data.sfgov.org/City-Infrastructure/311-Cases/vw6y-z8j6)
- **API Endpoint:** `https://data.sf.gov/resource/vw6y-z8j6.json`
- **SODA API Docs:** `https://dev.socrata.com/foundry/data.sfgov.org/vw6y-z8j6`
- **Publisher:** City and County of San Francisco, SF311 Customer Service Center
- **Licence & Reuse Terms:** Open Data Commons Public Domain Dedication and License (PDDL v1.0) / DataSF Open Data Policy. Unrestricted free public, academic, and commercial reuse.
- **Date Coverage:** July 1, 2008 to Present (continuous daily updates).
- **Geographic Coverage:** City and County of San Francisco, California (Supervisorial Districts 1–11; approx. lat 37.70 to 37.83, lon -122.52 to -122.35).
- **Record Volume:** ~6,200,000+ records.
- **Key Fields:** `service_request_id`, `requested_datetime`, `closed_date`, `updated_datetime`, `status_description`, `agency_responsible`, `service_name`, `service_subtype`, `service_details` (Text description), `address`, `neighborhood`, `police_district`, `supervisor_district`, `lat`, `long`, `media_url` (Public photo URL).
- **Strengths:**
  - **Citizen Narrative Available:** The `service_details` field provides real citizen/operator descriptive narratives describing physical civic defects.
  - **Multi-Modal Vision Support:** The `media_url` field provides direct HTTP links to citizen-uploaded defect photographs (hosted on public storage).
  - Complies with the international **Open311 GeoReport v2** standard.
- **Limitations:**
  - Occasional PII redaction tokens (`[REDACTED]`) in text fields.
  - Does not feature an explicit `parent_sr_number` field; candidate duplicates must be clustered spatially ($\le 35\text{m}$) and temporally ($\le 24\text{h}$) and confirmed via human review.

#### 3. NYC 311 Service Requests (NYC Open Data)
- **Dataset Title:** 311 Service Requests from 2020 to Present
- **Dataset UID:** `erm2-nwe9` (Historical 2010–2019: `nanw-dwwb`)
- **Webpage:** [https://data.cityofnewyork.us/Social-Services/311-Service-Requests-from-2020-to-Present/erm2-nwe9](https://data.cityofnewyork.us/Social-Services/311-Service-Requests-from-2020-to-Present/erm2-nwe9)
- **API Endpoint:** `https://data.cityofnewyork.us/resource/erm2-nwe9.json`
- **SODA API Docs:** `https://dev.socrata.com/foundry/data.cityofnewyork.us/erm2-nwe9`
- **Publisher:** NYC Office of Technology and Innovation (OTI) / NYC 311
- **Licence & Reuse Terms:** NYC Open Data Law (Local Law 11 of 2012, NYC Admin Code § 23-502) / NYC.gov Terms of Use. Free public access without restrictions; source attribution required upon republication.
- **Date Coverage:** January 1, 2020 to Present (historical archive back to 2010).
- **Geographic Coverage:** City of New York (5 Boroughs: Manhattan, Brooklyn, Queens, Bronx, Staten Island; approx. lat 40.49 to 40.91, lon -74.25 to -73.70).
- **Record Volume:** 15,000,000+ records in `erm2-nwe9` (40,000,000+ records all-time).
- **Key Fields:** `unique_key`, `created_date`, `closed_date`, `agency`, `agency_name`, `complaint_type`, `descriptor`, `location_type`, `incident_address`, `street_name`, `borough`, `city`, `incident_zip`, `latitude`, `longitude`, `location`, `status`, `resolution_description`.
- **Strengths:**
  - Massive scale, high geographic diversity across distinct urban boroughs.
  - Standardized hierarchical defect taxonomy (`complaint_type` and `descriptor`).
- **Limitations:**
  - Unfiltered raw citizen narrative remarks are strictly redacted and withheld from the public feed for privacy/PII reasons.
  - No direct media or photo URLs.

#### 4. Boston 311 Service Requests (Analyze Boston)
- **Dataset Title:** 311 Service Requests
- **Source Portal:** Analyze Boston (`data.boston.gov`)
- **API Endpoint:** CKAN Datastore API (`https://data.boston.gov/api/3/action/datastore_search`)
- **Publisher:** City of Boston, Department of Innovation and Technology (DoIT)
- **Licence & Reuse Terms:** City of Boston Open Data Policy (Public Domain / Free public access).
- **Date Coverage:** 2011 to Present.
- **Geographic Coverage:** City of Boston, Massachusetts.
- **Record Volume:** ~2,000,000+ records.
- **Key Fields:** `case_id`, `open_date`, `case_topic`, `service_name`, `assigned_department`, `case_status`, `closure_reason`, `closure_comments`, `full_address`, `neighborhood`, `latitude`, `longitude`, `submitted_photo`, `closed_photo`.
- **Strengths:** Direct `submitted_photo` and `closed_photo` links.
- **Limitations:** CKAN API query performance is less versatile than Socrata SoQL; lacks raw citizen text description (provides only `service_name` and city worker `closure_comments`).

#### 5. Bangalore Municipal Grievances (OpenCity.in / BBMP Sahaaya)
- **Dataset Title:** BBMP Grievances Data (Yearly datasets 2020–2025)
- **Source Portal:** OpenCity.in CKAN Portal (`data.opencity.in/dataset/bbmp-grievances-data`)
- **Publisher:** DataMeet / OpenCity.in Community Mirror
- **Licence & Reuse Terms:** Creative Commons Attribution (CC-BY 4.0).
- **Date Coverage:** 2020 to June 2025.
- **Geographic Coverage:** Bruhat Bengaluru Mahanagara Palike (BBMP), Bangalore, Karnataka (198 Wards).
- **Record Volume:** ~350,000+ records.
- **Key Fields:** `Complaint ID`, `Category`, `Sub Category`, `Grievance Date`, `Ward Name`, `Grievance Status`, `Staff Remarks`, `Staff Name`.
- **Strengths:** Represents Indian metropolitan governance context directly matching CivicSense's Bangalore pilot corridors.
- **Critical Limitations:** 
  - **Zero GPS Coordinates:** Contains only `Ward Name`, with no latitude/longitude.
  - Cannot evaluate Haversine distance decay ($S_{\text{geo}} = \max(0, 1 - d/200\text{m})$) or MongoDB `$nearSphere` geospatial queries.
  - Can only serve as regional domain context, not as spatial evaluation cases.

---

## 3. Public Municipal Open-Data Comparison Matrix

```
+----------------------------------------------------------------------------------------------------------------------------------------+
|                                           MUNICIPAL OPEN-DATA PORTAL COMPARISON MATRIX                                                 |
+------------------------------------+--------------------------+---------------------+-------------------+-----------------+------------+
| Feature / Dimension                | Chicago 311 (v6vf-nfxy)  | SF 311 (vw6y-z8j6)  | NYC 311 (erm2-nwe9) | Boston 311     | BBMP Sahaaya|
+------------------------------------+--------------------------+---------------------+-------------------+-----------------+------------+
| Portal Host                        | data.cityofchicago.org   | data.sf.gov         | data.cityofnewyork| data.boston.gov | opencity.in|
| API Framework                      | Socrata SODA (SoQL)      | Socrata SODA (SoQL) | Socrata SODA      | CKAN Datastore  | CKAN / CSV |
| Legal License                      | City Terms (Open Access) | PDDL v1.0 / CC0     | NYC Open Data Law | Public Domain   | CC-BY 4.0  |
| Record Count                       | 9.5M+                    | 6.2M+               | 15M+ (40M+ total) | 2.0M+           | 350K+      |
| Lat/Long Precision                 | High (WGS84 6 decimals)  | High (WGS84)        | High (WGS84)      | High (WGS84)    | NONE (0)   |
| Address / Ward Data                | Yes (Street, Ward)       | Yes (Street, Dist.) | Yes (Borough, Zip)| Yes (Neighb.)   | Ward Only  |
| Raw Citizen Text Description       | Standardized sr_type     | YES (service_details| Standardized desc.| Worker notes    | Staff notes|
| Multi-Modal Photo URLs             | None                     | YES (media_url)     | None              | YES (photo url) | None       |
| Empirical Duplicate Linkage        | YES (parent_sr_number)   | Inferred (distance) | Inferred (dist.)  | Inferred (dist.)| None       |
| CivicSense Schema Suitability      | EXCELLENT (Duplicate GT) | EXCELLENT (Text/Img)| HIGH (Volume/Geo) | MODERATE (Photos| POOR (No Geo|
+------------------------------------+--------------------------+---------------------+-------------------+-----------------+------------+
```

---

## 4. Schema Mapping to CivicSense Evaluation Specification

Each ingested public record maps into the strict `civic_eval_pilot_100_schema.json` contract:

### 4.1. Field-Level Transformation Rules

```
+-----------------------------------+-----------------------------+-----------------------------+-----------------------------+
| CivicSense Target Field           | Chicago 311 Mapping         | San Francisco 311 Mapping   | NYC 311 Mapping             |
+-----------------------------------+-----------------------------+-----------------------------+-----------------------------+
| case_id                           | "CE-PUB-ORD-" + sr_number   | "CE-PUB-SFO-" + request_id  | "CE-PUB-NYC-" + unique_key  |
| provenance                        | "public_dataset"            | "public_dataset"            | "public_dataset"            |
| metadata.original_source_url      | Endpoint + ?sr_number=...   | Endpoint + ?request_id=...  | Endpoint + ?unique_key=...  |
| metadata.licence                  | "City of Chicago Terms"     | "PDDL v1.0"                 | "NYC Open Data Law"         |
| metadata.portal_dataset_id        | "v6vf-nfxy"                 | "vw6y-z8j6"                 | "erm2-nwe9"                 |
| target_report.title               | sr_type                     | service_name + " - " + sub  | complaint_type              |
| target_report.description         | sr_type + " reported at "   | service_details (real text) | descriptor + " reported at "|
|                                   | + street_address            |                             | + incident_address          |
| target_report.category            | Canonicalized (see Sec 4.2) | Canonicalized (see Sec 4.2) | Canonicalized (see Sec 4.2) |
| target_report.location.address    | street_address              | address                     | incident_address            |
| target_report.location.coords     | [longitude, latitude]       | [long, lat]                 | [longitude, latitude]       |
| target_report.location.ward       | "Ward " + ward              | neighborhood                | borough                     |
| target_report.media_urls          | []                          | [media_url] (if present)    | []                          |
| target_report.submittedAt         | created_date                | requested_datetime          | created_date                |
| active_context.candidates[].id    | parent_sr_number (or nearby)| nearby service_request_id   | nearby unique_key           |
+-----------------------------------+-----------------------------+-----------------------------+-----------------------------+
```

### 4.2. Category Canonicalization Taxonomy

Every external municipal complaint category must normalize into CivicSense's 7 canonical categories:

1. **`roads`**:
   - Chicago: `Pothole in Street Complaint`, `Street Cut Complaint`, `Alley Pothole`
   - SF: `Street and Sidewalk Maintenance`, `Pothole`, `Curb Defect`
   - NYC: `Street Condition`, `Pothole`, `Highway Condition`
2. **`garbage`**:
   - Chicago: `Garbage Cart Maintenance`, `Fly Dumping Complaint`, `Sanitation Code Violation`
   - SF: `Litter Receptacles`, `Illegal Postings`, `Garbage and Refuse`
   - NYC: `Sanitation Condition`, `Dirty Condition`, `Missed Collection`
3. **`water`**:
   - Chicago: `Water on Street Complaint`, `Fire Hydrant Complaint`, `Water Quality`
   - SF: `Water Leak`, `Sewer Service`, `Hydrant Defect`
   - NYC: `Water System`, `Hydrant`, `Water Quality`
4. **`streetlights`**:
   - Chicago: `Street Light 1/All Out Complaint`, `Alley Light Out`, `Traffic Signal Out`
   - SF: `Streetlights`, `Traffic Signals`, `Lighting Maintenance`
   - NYC: `Street Light Condition`, `Traffic Signal Condition`
5. **`drainage`**:
   - Chicago: `Sewer Cleaning Inspection`, `Water in Basement`, `Catch Basin Blocked`
   - SF: `Clogged Drain`, `Catch Basin`, `Storm Drain Backup`
   - NYC: `Sewer`, `Catch Basin Clogged`, `Storm Water`
6. **`footpaths`**:
   - Chicago: `Sidewalk Inspection`, `Cracked Sidewalk`, `Curb Damage`
   - SF: `Damaged Sidewalk`, `Sidewalk Obstruction`, `Curb Defect`
   - NYC: `Sidewalk Condition`, `Broken Sidewalk`
7. **`other`**:
   - Non-canonical civic issues (e.g. `Graffiti Removal`, `Tree Trim`, `Abandoned Vehicle`, `Rodent Bite`).

---

## 5. Modality Derivability Analysis: Real vs. Synthetic vs. Annotated

Not all eight modalities can or should be derived purely from raw public database dumps. Scientific rigor demands establishing clear boundaries between empirical extraction, controlled synthetic injection, and human double-blind adjudication:

```
+-------------------------------------------------------------------------------------------------------------------------------+
|                                         EVALUATION MODALITY DERIVATION SPECTRUM                                               |
+----------------------------------+-----------------------------+------------------------------+-------------------------------+
| Modality                         | Empirical Public Source     | Controlled Synthetic Injection| Ground-Truth Determination    |
+----------------------------------+-----------------------------+------------------------------+-------------------------------+
| 1. CLEAR_DUPLICATE               | Real Chicago parent-child SR| None (Real citizen pairs)    | Public parent linkage + Panel |
| 2. AMBIGUOUS_SIMILARITY          | Real same-street complaints | None (Empirical corridors)   | Human Double-Blind Adjudication|
| 3. NOVEL_INCIDENT                | Real isolated complaints    | None (Zero nearby active SR) | Public temporal/spatial filter|
| 4. SAME_ISSUE_DIFFERENT_LOCATION | Real distant complaints     | Distance pairing (>5km)      | Deterministic Spatial Calc    |
| 5. DIFFERENT_ISSUE_SAME_LOCATION | Real co-located complaints  | Category orthogonal pairing  | Deterministic Category Cross  |
| 6. CATEGORY_MISMATCH             | Real multi-agency incidents | Jurisdictional boundary trap | Human Expert Adjudication     |
| 7. LOCATION_DEFECT               | Real missing/null coords    | Null Island [0,0] injection  | Specification Invariant       |
| 8. DEGRADED_AI_OUTAGE            | Real candidate pair context | Microservice 502/timeout sim | System Policy Invariant       |
+----------------------------------+-----------------------------+------------------------------+-------------------------------+
```

### Detailed Modality Derivation Breakdown:

1. **`CLEAR_DUPLICATE` ($N=250$, 25%):**
   - *Source:* Derived directly from Chicago 311 records where `duplicate == true` and `parent_sr_number` is populated, cross-referenced with the parent record where $d \le 35\text{m}$ and $\Delta t \le 48\text{h}$. Also extracted from San Francisco 311 where two distinct reports of the same category are co-located ($d \le 25\text{m}$) within 12 hours.
   - *Ground Truth:* Verified by human annotation panel to confirm physical duplicate identity.
2. **`AMBIGUOUS_SIMILARITY` ($N=200$, 20%):**
   - *Source:* Derived from real public records submitted along the same arterial corridor (e.g. Michigan Avenue in Chicago, Mission Street in SF) separated by $50\text{m} \le d \le 165\text{m}$ within the same 72-hour window.
   - *Ground Truth:* Verified by human panel as physically distinct assets requiring `manual_review_required`.
3. **`NOVEL_INCIDENT` ($N=200$, 20%):**
   - *Source:* Real municipal complaints queried such that no other service request of any category exists within a $500\text{m}$ radius and a 14-day temporal window.
   - *Ground Truth:* Deterministically verified as isolated; expected decision is `create_incident`.
4. **`SAME_ISSUE_DIFFERENT_LOCATION` ($N=100$, 10%):**
   - *Source:* Real municipal complaints sharing identical defect subcategories (e.g. *Street Light Out*) but located in distant municipal sectors ($d > 5.0\text{ km}$, e.g. North Side vs South Side).
   - *Ground Truth:* Deterministically evaluated as novel incident creation via 2dsphere indexing cutoff.
5. **`DIFFERENT_ISSUE_SAME_LOCATION` ($N=100$, 10%):**
   - *Source:* Real municipal complaints co-located at the same street address or intersection ($d \le 15\text{m}$) but representing completely orthogonal municipal departments (e.g. *Pothole* vs *Graffiti Removal*).
   - *Ground Truth:* Category compatibility score evaluates to $0.0$; expected action is `create_incident`.
6. **`CATEGORY_MISMATCH` ($N=50$, 5%):**
   - *Source:* Sampled from inter-departmental transfers (e.g. Water Management referring a cave-in to Transportation) and controlled boundary pairings.
   - *Ground Truth:* Requires `manual_review_required` to prevent departmental work order misdirection.
7. **`LOCATION_DEFECT` ($N=50$, 5%):**
   - *Source:* Public portals contain ~1.5% records with missing coordinates or generic "Citywide" coordinates. Augmented with controlled Null Island `[0.0, 0.0]` inputs to test system resilience.
   - *Ground Truth:* Low-confidence policy triggers `manual_review_required`.
8. **`DEGRADED_AI_OUTAGE` ($N=50$, 5%):**
   - *Source:* Static public datasets do not log AI microservice failures. This modality is **strictly an operational infrastructure test**. It uses real public candidate pairs and overlays simulated `HTTP 502/503/504` and `45000ms` timeout states.
   - *Ground Truth:* Fallback score $0.30$ routes to `manual_review_required`.

---

## 6. Proposed CivicEval-1K Dataset Composition & Structure

To ensure maximum representativeness while maintaining strict data provenance integrity, the 1,000 cases are structured across three distinct pillars:

```
+------------------------------------------------------------------------------------------------------+
|                                    CIVICEVAL-1K THREE-PILLAR ARCHITECTURE                            |
+------------------------------------------------------------------------------------------------------+
| Pillar                                       Target Count   % Total   Data Provenance Classification |
+------------------------------------------------------------------------------------------------------+
| Pillar 1: Verified Public Open-Data Portals           600     60.0%   public_dataset                 |
|   - Chicago 311 (v6vf-nfxy): 250 cases                                                               |
|   - San Francisco 311 (vw6y-z8j6): 250 cases                                                         |
|   - NYC 311 (erm2-nwe9): 100 cases                                                                   |
| Pillar 2: Audited Internal & Benchmark Records        250     25.0%   internal_evaluation_record     |
|   - Retained CivicEval-100 Audited Cases: 85 cases                                                   |
|   - Calibrated Baseline Expansion: 165 cases                                                         |
| Pillar 3: Controlled Synthetic / Stress Injections    150     15.0%   newly_generated_synthetic      |
|   - Degraded AI Outage Scenarios: 50 cases                                                           |
|   - Location & Coordinate Defects: 50 cases                                                          |
|   - Multi-Agency Category Mismatches: 50 cases                                                       |
+------------------------------------------------------------------------------------------------------+
| TOTAL BENCHMARK CORPUS                              1,000    100.0%   Fully Audited Multi-Pillar     |
+------------------------------------------------------------------------------------------------------+
```

### 6.1. Modality and Difficulty Tier Distribution (N=1,000)

```
+------------------------------------------------------------------------------------------------------+
|                                   CIVICEVAL-1K MODALITY & DIFFICULTY MATRIX                          |
+--------------------------------------+-------+----------+---------------+------------------+---------+
| Modality                             | Total | Standard | Hard Negative | Adversarial Edge | Target  |
+--------------------------------------+-------+----------+---------------+------------------+---------+
| 1. CLEAR_DUPLICATE                   |   250 |      150 |            60 |               40 | Link    |
| 2. AMBIGUOUS_SIMILARITY              |   200 |      100 |            70 |               30 | Review  |
| 3. NOVEL_INCIDENT                    |   200 |      120 |            50 |               30 | Create  |
| 4. SAME_ISSUE_DIFFERENT_LOCATION     |   100 |       60 |            30 |               10 | Create  |
| 5. DIFFERENT_ISSUE_SAME_LOCATION     |   100 |       60 |            20 |               20 | Create  |
| 6. CATEGORY_MISMATCH                 |    50 |       20 |            20 |               10 | Review  |
| 7. LOCATION_DEFECT                   |    50 |        0 |            30 |               20 | Review  |
| 8. DEGRADED_AI_OUTAGE                |    50 |       20 |            20 |               10 | Review  |
+--------------------------------------+-------+----------+---------------+------------------+---------+
| TOTAL                                | 1,000 |      530 |           300 |              170 |         |
+--------------------------------------+-------+----------+---------------+------------------+---------+
```

---

## 7. Geospatial Partitioning & Incident Cluster Isolation Plan

In accordance with Phase 5.1 methodological mandates, **no incident cluster may span across partitions**. 

The dataset is partitioned into:
- **Development Set (40%, $N=400$):** Used for prompt refinement, error analysis, and feature calibration.
- **Calibration Set (20%, $N=200$):** Used for threshold tuning, weight optimization ($w_{\text{text}}, w_{\text{geo}}$, etc.), and ROC/PR analysis.
- **Held-Out Test Benchmark (40%, $N=400$):** Locked, single-pass evaluation set for unpolluted generalization testing.

### 7.1. Geographic Corridor Partitioning Matrix

To guarantee zero cross-partition leakage ($> 2.0\text{ km}$ physical buffer between partition clusters), distinct municipal sectors are assigned exclusively to single partitions:

```
+------------------------------------------------------------------------------------------------------+
|                               GEOGRAPHIC PARTITION CLUSTERING MATRIX (1,000 CASES)                   |
+------------------+-----------------------------+--------------------------+--------------------------+
| Metropolitan Area| Development Set (40%, N=400)| Calibration Set (20%,200)| Held-Out Test (40%, N=400|
+------------------+-----------------------------+--------------------------+--------------------------+
| Chicago, IL      | Cluster IC-CHI-NORTH-01     | Cluster IC-CHI-WEST-02   | Cluster IC-CHI-SOUTH-03  |
| (Pillar 1)       | Lakeview, Lincoln Park      | Austin, Logan Square     | Hyde Park, Loop, Bronze  |
|                  | (N=100 cases)               | (N=50 cases)             | (N=100 cases)            |
+------------------+-----------------------------+--------------------------+--------------------------+
| San Francisco, CA| Cluster IC-SFO-CENTRAL-01   | Cluster IC-SFO-WEST-02   | Cluster IC-SFO-EAST-03   |
| (Pillar 1)       | Mission, Castro, Noe Valley | Richmond, Sunset         | SoMa, Tenderloin, FiDi   |
|                  | (N=100 cases)               | (N=50 cases)             | (N=100 cases)            |
+------------------+-----------------------------+--------------------------+--------------------------+
| New York City, NY| Cluster IC-NYC-BK-01        | Cluster IC-NYC-QN-02     | Cluster IC-NYC-MN-BX-03  |
| (Pillar 1)       | Brooklyn (Kings County)     | Queens (Queens County)   | Manhattan & Bronx        |
|                  | (N=40 cases)                | (N=20 cases)             | (N=40 cases)             |
+------------------+-----------------------------+--------------------------+--------------------------+
| Bangalore, India | Clusters IC-BLR-01..04      | Clusters IC-BLR-05..06   | Clusters IC-BLR-07..09   |
| (Pillars 2 & 3)  | Indiranagar, Koramangala,   | Jayanagar, Malleshwaram  | Whitefield, Bellandur,   |
|                  | HSR Layout, BTM Layout      |                          | Central CBD              |
|                  | (N=160 cases)               | (N=80 cases)             | (N=160 cases)            |
+------------------+-----------------------------+--------------------------+--------------------------+
| TOTAL CASES      | 400 Cases (40.0%)           | 200 Cases (20.0%)        | 400 Cases (40.0%)        |
+------------------+-----------------------------+--------------------------+--------------------------+
```

---

## 8. Stratified Human Ground-Truth Annotation Protocol

To advance from engineer-curated assumptions to formally certified empirical ground truth, CivicEval-1K incorporates a **Two-Stage Stratified Double-Blind Annotation Protocol**:

### 8.1. Protocol Workflow
1. **Stratified Sampling:** A 25% stratified random sample ($N=250$) across all 8 modalities is drawn across the 1,000 cases.
2. **Model Masking:** All AI similarity composite scores, component scores, tier assignments, and agent triage proposals are **completely stripped** from the reviewer interface.
3. **Independent Double-Blind Review:**
   - **Annotator A (Municipal Systems Specialist):** Independently assesses target complaint vs. active candidates and assigns:
     - Physical Incident Relationship (`SAME_INCIDENT`, `RELATED_BUT_DISTINCT`, `DIFFERENT_INCIDENT`).
     - Triage Action (`link_report`, `create_incident`, `manual_review_required`).
   - **Annotator B (GIS & Urban Infrastructure Specialist):** Independently evaluates the exact same records under the same adjudication guidelines.
4. **Inter-Annotator Agreement (Cohen's $\kappa$):**
   - The statistical inter-annotator agreement coefficient $\kappa$ is calculated.
   - **Acceptance Threshold:** $\kappa \ge 0.85$ (substantial to near-perfect agreement).
5. **Adjudication of Disagreements:** Discrepancies are adjudicated by a senior third reviewer.
6. **Ground-Truth Certification:** Cases passing this double-blind protocol are tagged with `"human_verified": true` and `"annotation_type": "double_blind_human_panel"`. Unsampled cases remain transparently labeled as `"human_verified": false` and `"annotation_type": "derived_from_public_linkage"` or `"engineer_curated_assumption"`.

---

## 9. Phased Acquisition Roadmap

```
+------------------------------------------------------------------------------------------------------+
|                                   CIVICEVAL-1K ACQUISITION TIMELINE                                  |
+-----------+-----------------------------------------------+------------------------------------------+
| Phase     | Scope / Milestones                            | Deliverable Artifacts                    |
+-----------+-----------------------------------------------+------------------------------------------+
| Phase 5.2B.1| Public Dataset Acquisition Research (Current) | PHASE_5_2B_1_PUBLIC_DATASET_ACQUISITION_ |
|           |                                               | PLAN.md                                  |
+-----------+-----------------------------------------------+------------------------------------------+
| Phase 5.2B.2| Automated Public Ingestion Scripts & SoQL     | ai-services/evaluation/scripts/ingest_   |
|           | Query Extractors (Chicago, SF, NYC)           | public_311.py                            |
+-----------+-----------------------------------------------+------------------------------------------+
| Phase 5.2B.3| Category Normalization, Spatial Buffering,    | ai-services/evaluation/dataset/          |
|           | Cluster Isolation, and Schema Validation      | civic_eval_1k_raw.json                   |
+-----------+-----------------------------------------------+------------------------------------------+
| Phase 5.2B.4| Double-Blind Human Annotation Panel (N=250)   | docs/research/                           |
|           | and Cohen's Kappa Statistical Certification   | PHASE_5_2B_ANNOTATION_REPORT.md          |
+-----------+-----------------------------------------------+------------------------------------------+
| Phase 5.2B.5| Final Integrity Audit & Benchmark Release     | ai-services/evaluation/dataset/          |
|           |                                               | civic_eval_1k.json (Version 2.0.0)       |
+-----------+-----------------------------------------------+------------------------------------------+
```

---

## 10. Audit Recommendation & Verdict

### Final Verdict: **CONDITIONAL GO**

#### Evidence Supporting CONDITIONAL GO:
1. **Proven Public Access & Real Duplicate Ground Truth:** Chicago 311 (`v6vf-nfxy`) provides an accessible, high-volume open API containing real parent-child duplicate links (`duplicate == true` and `parent_sr_number`). This completely solves the research gap of acquiring non-circular, empirical duplicate ground truth.
2. **Proven Multi-Modal & Text Capabilities:** San Francisco 311 (`vw6y-z8j6`) provides genuine citizen-authored descriptive text (`service_details`) and accessible defect photos (`media_url`) under an unrestricted PDDL/CC0 public domain license.
3. **Robust Scalability:** Together, Chicago, San Francisco, and NYC provide over 30 million public records, enabling the selection of 600 pristine, non-leaking public cases without artificial data inflation.
4. **Preservation of Modality Realism:** The acquisition strategy honestly accounts for modalities that cannot be extracted from static database dumps (e.g. AI microservice outages) and isolates them into controlled scenario injections.

#### Mandatory Conditions Prior to Ingestion (Phase 5.2B.2):
- **Condition 1 (Automated Geographic Isolation):** Embed the automated geospatial proximity validator (`check_cross_partition_leak.py`) directly into the ingestion pipeline, asserting $\ge 2.0\text{ km}$ minimum separation across all cross-partition pairs.
- **Condition 2 (Canonical Category Alignment):** Strictly enforce canonical category mappings through an automated validator prior to case generation.
- **Condition 3 (Immutable Provenance Logging):** Enforce schema validation requiring every public record to include its exact API query URL, portal dataset UID, and open license name.
- **Condition 4 (Double-Blind Protocol):** Do not tag any case as `"human_verified": true` until the two-stage double-blind adjudication panel achieves Cohen's $\kappa \ge 0.85$.

