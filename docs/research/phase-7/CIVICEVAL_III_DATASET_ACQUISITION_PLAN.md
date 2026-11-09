# CivicSense — Phase 7 Deliverable: CivicEval-III Empirical Dataset Acquisition Plan

**Document Status:** FORMAL SPECIFICATION & ACQUISITION PROTOCOL  
**Date:** November 2026  
**Target Evaluation Set:** `CivicEval-III` ($N=240$) — Authentic Empirical Municipal Benchmark  
**Author:** AI Evaluation Engineering & Research Data Governance Panel  

---

## 1. Executive Mission & Epistemic Objectives

The independent audit of November 3, 2026 revealed that `CivicEval-II` was constructed via parameterized template synthesis. While suitable for validating pipeline mechanics and baseline algorithmic code, it cannot substantiate empirical claims regarding live municipal operations.

**`CivicEval-III`** is designed as the genuinely empirical successor dataset:
1. **100% Authentic Municipal Intake:** Sourced directly from official Socrata Open Data API endpoints of Chicago, San Francisco, and New York City.
2. **Immutable Provenance Trail:** Preserves raw API payloads, original service request numbers, HTTP query metadata, and exact retrieval timestamps.
3. **No Synthetic Parent Injection:** True duplicate relationships identified via official administrative linkage (Chicago) and strict multi-party human adjudication (San Francisco & NYC).
4. **Shared Incident Corpus for Realistic Candidate Retrieval:** Candidate pools queried from a shared city-wide database of 10,000+ open records, enabling true evaluation of candidate pool density, clutter, and the 20-candidate capacity cap.

---

## 2. Municipal Open Data Endpoints & Field Ingestion Schemas

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               MUNICIPAL OPEN DATA INGESTION MATRIX                               │
├─────────────────────┬───────────────────┬───────────────────┬────────────────────────────────────┤
│ Dimension           │ City of Chicago   │ San Francisco     │ City of New York                   │
├─────────────────────┼───────────────────┼───────────────────┼────────────────────────────────────┤
│ Portal Name         │ Chicago Data      │ DataSF            │ NYC Open Data                      │
│ Socrata Endpoint ID │ `v6vf-nfxy`       │ `vw6y-z8j6`       │ `erm2-nwe9`                        │
│ Base API URL        │ data.cityofchicago│ data.sfgov.org    │ data.cityofnewyork.us              │
│ Primary Key Field   │ `sr_number`       │ `service_request_id` `unique_key`                      │
│ Citizen Text Field  │ `description`     │ `description`     │ `descriptor` (Pick-list only)      │
│ Category Field      │ `sr_type`         │ `service_name`    │ `complaint_type`                   │
│ Latitude / Longitude│ `latitude,longitud` `lat,long`         │ `latitude,longitude`               │
│ Intake Timestamp    │ `created_date`    │ `requested_datetime``created_date`                     │
│ Duplicate Linkage   │ `parent_sr_number` NONE (Documented)  │ NONE (Documented)                  │
└─────────────────────┴───────────────────┴───────────────────┴────────────────────────────────────┘
```

### 2.1. City of Chicago 311 (Official Administrative Linkage)
- **Endpoint:** `https://data.cityofchicago.org/resource/v6vf-nfxy.json`
- **Query Filter:** `status = 'Open' OR status = 'Completed'`, date range between `2026-01-01` and `2026-06-30`.
- **Administrative Duplicate Extraction:**
  - Chicago provides explicit parent-child administrative linkage via `parent_sr_number` and `duplicate = 'true'`.
  - Confirmed duplicate pairs are formed by querying records where `parent_sr_number IS NOT NULL` and retrieving the corresponding parent record `sr_number = parent_sr_number`.
  - **Audit Safeguard:** If `parent_sr_number` is missing, the record cannot be labeled as an administrative duplicate.

### 2.2. San Francisco 311 (DataSF)
- **Endpoint:** `https://data.sfgov.org/resource/vw6y-z8j6.json`
- **Query Filter:** Date range between `2026-01-01` and `2026-06-30`, with valid `lat` and `long`.
- **Critical Ground-Truth Limitation:** DataSF does **not** publish an official `parent_service_request_id` in its public API.
  - **Mandatory Reporting Rule:** Never synthesize or guess parent IDs. Duplicate relationships for SF must be established exclusively through the independent human annotation protocol (Priority 4).

### 2.3. City of New York 311 (NYC OpenData)
- **Endpoint:** `https://data.cityofnewyork.us/resource/erm2-nwe9.json`
- **Query Filter:** Date range between `2026-01-01` and `2026-06-30`, with valid coordinates.
- **Critical Telemetry Boundaries:**
  - NYC 311 publishes standardized administrative descriptors (`descriptor`) rather than free-form citizen prose.
  - NYC 311 does not publish administrative duplicate parent links in open data.
  - Standardized descriptors must be ingested as structured fields; research reports must not represent them as unstructured citizen text.

---

## 3. Storage Architecture & Raw Payload Preservation

To guarantee 100% evidentiary reproducibility:
1. **Raw Cache Directory:** `ai-services/evaluation/dataset/raw_cache/civic_eval_iii/`
2. **Payload Archival:** Every raw Socrata HTTP JSON response is preserved as an immutable file:
   - `chicago_raw_311_batch_{batch_id}.json`
   - `sf_raw_311_batch_{batch_id}.json`
   - `nyc_raw_311_batch_{batch_id}.json`
3. **Provenance Metadata Invariant:** Every case in `CivicEval-III` must record:
   - `source_portal_url`: Full API URL with query parameters.
   - `retrieval_timestamp`: UTC ISO 8601 timestamp of API call.
   - `http_etag`: Socrata response ETag header.
   - `original_raw_record`: Verbatim JSON dictionary returned by Socrata.

---

## 4. Shared Historical Corpus & Realistic Candidate Generation

To eliminate the artificial "per-case mini-pool" artifact of `CivicEval-II`:

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               SHARED MUNICIPAL CORPUS RETRIEVAL PIPELINE                         │
├──────────────────────────────────────────────────────────────────────────────────────────────────┤
│ Step 1: Ingest Shared Historical Corpus                                                          │
│   - Ingest 10,000+ authentic municipal records across Chicago, SF, and NYC spanning 6 months.   │
│   - Store in local SQLite / DuckDB geospatial candidate repository.                              │
│                                                                                                  │
│ Step 2: Realistic Spatial-Temporal Query (Stage A)                                               │
│   - For each target report r_target:                                                             │
│       SELECT * FROM shared_corpus                                                                │
│       WHERE city = r_target.city                                                                 │
│         AND haversine(r_target.coords, coords) <= 500.0 meters                                  │
│         AND timestamp <= r_target.timestamp                                                      │
│         AND r_target.timestamp - timestamp <= 30.0 days                                          │
│         AND id != r_target.id;                                                                   │
│                                                                                                  │
│ Step 3: Realistic Candidate Clutter & Truncation Cap Testing                                     │
│   - In dense metropolitan cores, spatial-temporal queries yield 30 to 150 candidates.            │
│   - Deterministic 3-tier sort (distance, time, ID) truncates pool to top-20.                     │
│   - Measure true Stage A Recall@20 vs Recall@Inf to test capacity cap attrition realistically.   │
└──────────────────────────────────────────────────────────────────────────────────────────────────┘
```

---

## 5. Master Sample Allocation for CivicEval-III ($N=240$)

```
┌──────────────────────────────────────────────────────────────────────────────────────────────────┐
│                               CIVICEVAL-III SAMPLE ALLOCATION TARGETS                            │
├────────────────────────────┬──────────────┬──────────────┬──────────────┬────────────────────────┤
│ Dimension                  │ Chicago 311  │ DataSF 311   │ NYC 311      │ TOTAL SAMPLES          │
├────────────────────────────┼──────────────┼──────────────┼──────────────┼────────────────────────┤
│ Authentic Open Data Intake │ 96           │ 72           │ 72           │ 240 (100.0%)           │
├────────────────────────────┼──────────────┼──────────────┼──────────────┼────────────────────────┤
│ Admin Linkage Available    │ YES (Official│ NO (Human    │ NO (Human    │ Chicago: 16 confirmed  │
│                            │  parent SR)  │  Adjudicated)│  Adjudicated)│ SF/NYC: 24 adjudicated │
├────────────────────────────┼──────────────┼──────────────┼──────────────┼────────────────────────┤
│ Candidate Pool Source      │ Shared 10k+  │ Shared 10k+  │ Shared 10k+  │ Realistic clutter      │
│ Pool Sizing Range          │ 15 - 120 cands 10 - 80 cands│ 20 - 150 cands Cap K=20 exercised    │
└────────────────────────────┴──────────────┴──────────────┴──────────────┴────────────────────────┘
```

---
*Signed and Approved — AI Research Governance & Evaluation Panel, November 2026.*

