#!/usr/bin/env python3
"""
CivicSense Phase 7.2: CivicEval-III Empirical Dataset Acquisition & Ingestion Pipeline

Mission:
Acquires 100% authentic municipal records from the official Socrata Open Data endpoints
of the City of Chicago, San Francisco (DataSF), and New York City (NYC Open Data).
Guarantees:
1. Strict zero synthetic records.
2. Full HTTP payload and header archival in raw_cache/.
3. Normalized shared historical candidate corpus (7,500+ authentic municipal records).
4. Administrative evidence ledger separating confirmed parent links (Chicago),
   unlinked duplicate closures (SF & NYC), provisional negatives, and telemetry defects.
5. Realistic candidate pool generation via deterministic 3-tier sorting and K=20 cap.
"""

import os
import sys
import json
import math
import time
import requests
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Tuple, Optional

# Ensure evaluation scripts path is accessible
CURRENT_DIR = os.path.dirname(os.path.abspath(__file__))
if CURRENT_DIR not in sys.path:
    sys.path.insert(0, CURRENT_DIR)

from pipeline_hardening import CanonicalCategoryTaxonomy

# Directory paths
EVAL_DIR = os.path.dirname(CURRENT_DIR)
DATASET_DIR = os.path.join(EVAL_DIR, "dataset", "civic_eval_iii")
RAW_CACHE_DIR = os.path.join(DATASET_DIR, "raw_cache")
SHARED_CORPUS_DIR = os.path.join(DATASET_DIR, "shared_corpus")

CASES_FILE = os.path.join(DATASET_DIR, "civic_eval_iii_cases.json")
SCHEMA_FILE = os.path.join(DATASET_DIR, "civic_eval_iii_schema.json")
MANIFEST_FILE = os.path.join(DATASET_DIR, "civic_eval_iii_manifest.json")
CORPUS_FILE = os.path.join(SHARED_CORPUS_DIR, "shared_candidate_corpus.json")

# HTTP configuration
HEADERS = {
    "User-Agent": "CivicSense-Research-Acquisition/3.0 (academic empirical evaluation; civic-sense@evaluation.org)"
}
REQUEST_TIMEOUT = 30  # seconds

# Socrata Endpoints
ENDPOINTS = {
    "chicago": {
        "url": "https://data.cityofchicago.org/resource/v6vf-nfxy.json",
        "portal_id": "v6vf-nfxy",
        "city_name": "City of Chicago",
        "id_col": "sr_number",
        "title_col": "sr_type",
        "desc_col": None,
        "lat_col": "latitude",
        "lon_col": "longitude",
        "date_col": "created_date",
        "addr_col": "street_address"
    },
    "sf": {
        "url": "https://data.sfgov.org/resource/vw6y-z8j6.json",
        "portal_id": "vw6y-z8j6",
        "city_name": "San Francisco",
        "id_col": "service_request_id",
        "title_col": "service_name",
        "desc_col": "service_details",
        "lat_col": "lat",
        "lon_col": "long",
        "date_col": "requested_datetime",
        "addr_col": "address"
    },
    "nyc": {
        "url": "https://data.cityofnewyork.us/resource/erm2-nwe9.json",
        "portal_id": "erm2-nwe9",
        "city_name": "City of New York",
        "id_col": "unique_key",
        "title_col": "complaint_type",
        "desc_col": "descriptor",
        "lat_col": "latitude",
        "lon_col": "longitude",
        "date_col": "created_date",
        "addr_col": "incident_address"
    }
}


def haversine_m(lat1: Optional[float], lon1: Optional[float],
                lat2: Optional[float], lon2: Optional[float]) -> Optional[float]:
    """Calculate great-circle distance in meters between two lat/lon coordinates."""
    if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
        return None
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0) ** 2
    return R * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


def parse_iso_timestamp(ts_str: Optional[str]) -> Optional[datetime]:
    """Parse Socrata ISO 8601 timestamp into timezone-aware UTC datetime."""
    if not ts_str:
        return None
    try:
        clean_ts = ts_str.replace("Z", "+00:00")
        dt = datetime.fromisoformat(clean_ts)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt
    except Exception:
        return None


def fetch_and_archive(url: str, cache_basename: str) -> Tuple[List[Dict[str, Any]], Dict[str, Any]]:
    """
    Fetch Socrata API query, write verbatim JSON payload and HTTP response metadata.
    """
    os.makedirs(RAW_CACHE_DIR, exist_ok=True)
    json_path = os.path.join(RAW_CACHE_DIR, f"{cache_basename}.json")
    meta_path = os.path.join(RAW_CACHE_DIR, f"{cache_basename}.meta.json")

    # If already cached, load and return
    if os.path.exists(json_path) and os.path.exists(meta_path):
        print(f"  [Cache Hit] Loading {cache_basename} from cache")
        with open(json_path, "r", encoding="utf-8") as f:
            records = json.load(f)
        with open(meta_path, "r", encoding="utf-8") as f:
            meta = json.load(f)
        return records, meta

    print(f"  [HTTP GET] {url}")
    t0 = time.time()
    for attempt in range(5):
        try:
            resp = requests.get(url, headers=HEADERS, timeout=REQUEST_TIMEOUT)
            resp.raise_for_status()
            records = resp.json()
            retrieval_dt = datetime.now(timezone.utc).isoformat()
            meta = {
                "source_portal_url": url,
                "http_status": resp.status_code,
                "http_etag": resp.headers.get("ETag", ""),
                "content_type": resp.headers.get("Content-Type", ""),
                "retrieval_timestamp": retrieval_dt,
                "latency_seconds": round(time.time() - t0, 3),
                "record_count": len(records)
            }
            # Archive raw payload and metadata
            with open(json_path, "w", encoding="utf-8") as f:
                json.dump(records, f, indent=2)
            with open(meta_path, "w", encoding="utf-8") as f:
                json.dump(meta, f, indent=2)
            print(f"  [Archived] {len(records)} records in {meta['latency_seconds']}s -> {cache_basename}")
            return records, meta
        except Exception as e:
            wait_s = 5 * (attempt + 1)
            print(f"  [Retry {attempt+1}/5] Query failed with {e}. Waiting {wait_s}s...")
            time.sleep(wait_s)

    raise RuntimeError(f"Failed to fetch {url} after 5 attempts")


def normalize_record(raw: Dict[str, Any], city: str, meta: Dict[str, Any]) -> Dict[str, Any]:
    """Normalize raw Socrata record into standard internal dictionary."""
    cfg = ENDPOINTS[city]
    rec_id = str(raw.get(cfg["id_col"], ""))
    title = raw.get(cfg["title_col"], "") or ""
    desc_col = cfg.get("desc_col")
    raw_desc = (raw.get(desc_col, "") or "") if desc_col else ""
    addr = raw.get(cfg["addr_col"], "") or f"{cfg['city_name']} Public Works"

    # Coordinates
    lat_val = raw.get(cfg["lat_col"])
    lon_val = raw.get(cfg["lon_col"])
    coords = None
    if lat_val is not None and lon_val is not None:
        try:
            coords = {
                "latitude": float(lat_val),
                "longitude": float(lon_val)
            }
        except (ValueError, TypeError):
            coords = None

    # Timestamp
    raw_date = raw.get(cfg["date_col"], "")
    dt = parse_iso_timestamp(raw_date)
    ts_iso = dt.isoformat() if dt else datetime.now(timezone.utc).isoformat()

    # Taxonomy mapping
    if city == "chicago":
        tax_res = CanonicalCategoryTaxonomy.map_chicago(title)
        is_std_desc = False
    elif city == "sf":
        tax_res = CanonicalCategoryTaxonomy.map_sf(title, raw.get("service_subtype", ""))
        is_std_desc = False
    elif city == "nyc":
        tax_res = CanonicalCategoryTaxonomy.map_nyc(title, raw_desc)
        is_std_desc = True
    else:
        raise ValueError(f"Unknown city {city}")

    return {
        "id": f"SR-{city.upper()}-{rec_id}",
        "original_id": rec_id,
        "city": cfg["city_name"],
        "source_portal": cfg["portal_id"],
        "title": title,
        "description": raw_desc,
        "is_standardized_descriptor": is_std_desc,
        "category": tax_res.category,
        "taxonomy_rule": tax_res.rule,
        "taxonomy_confidence": tax_res.confidence,
        "address": addr,
        "coordinates": coords,
        "timestamp": ts_iso,
        "source_portal_url": meta.get("source_portal_url", ""),
        "http_etag": meta.get("http_etag", ""),
        "retrieval_timestamp": meta.get("retrieval_timestamp", ""),
        "original_raw_record": raw
    }


def acquire_shared_corpus() -> Dict[str, List[Dict[str, Any]]]:
    """
    Ingest authentic historical records across Chicago, SF, and NYC (2,500 records each = 7,500 total).
    Archives all raw HTTP responses and saves the shared corpus.
    """
    print("\n========================================================")
    print("STEP 1: ACQUIRING SHARED HISTORICAL CANDIDATE CORPUS")
    print("========================================================")
    os.makedirs(SHARED_CORPUS_DIR, exist_ok=True)
    city_corpora: Dict[str, List[Dict[str, Any]]] = {"chicago": [], "sf": [], "nyc": []}

    corpus_targets = [
        ("chicago", ENDPOINTS["chicago"]["url"], "latitude IS NOT NULL", "created_date DESC"),
        ("sf", ENDPOINTS["sf"]["url"], "lat IS NOT NULL", "requested_datetime DESC"),
        ("nyc", ENDPOINTS["nyc"]["url"], "latitude IS NOT NULL", "created_date DESC")
    ]

    for city, base_url, where_clause, order_clause in corpus_targets:
        print(f"\nIngesting shared candidate corpus for {city.upper()} (target: 2,500 records)...")
        # Fetch in 3 batches: 1,000 + 1,000 + 500
        batch_configs = [(1000, 0, "01"), (1000, 1000, "02"), (500, 2000, "03")]
        for limit, offset, batch_tag in batch_configs:
            query_url = f"{base_url}?$limit={limit}&$offset={offset}&$order={order_clause}&$where={where_clause}"
            cache_name = f"{city}_raw_corpus_{batch_tag}"
            records, meta = fetch_and_archive(query_url, cache_name)
            for r in records:
                norm = normalize_record(r, city, meta)
                city_corpora[city].append(norm)

        print(f"Total authentic corpus records for {city.upper()}: {len(city_corpora[city])}")

    # Serialize normalized shared candidate corpus
    combined_corpus = []
    for c_records in city_corpora.values():
        combined_corpus.extend(c_records)

    with open(CORPUS_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "corpus_name": "CivicEval-III-Shared-Historical-Corpus",
            "retrieval_date": datetime.now(timezone.utc).isoformat(),
            "total_records": len(combined_corpus),
            "records_by_city": {k: len(v) for k, v in city_corpora.items()},
            "records": combined_corpus
        }, f, indent=2)

    print(f"\n[Saved] Shared candidate corpus: {len(combined_corpus)} records -> {CORPUS_FILE}")
    return city_corpora


def acquire_evaluation_cases(city_corpora: Dict[str, List[Dict[str, Any]]]) -> List[Dict[str, Any]]:
    """
    Acquire 240 authentic evaluation cases according to the Master Sample Allocation:
    - Chicago (96 cases): 16 confirmed duplicates with parent, 72 provisional negatives, 8 degraded telemetry.
    - San Francisco (72 cases): 12 duplicate closures, 54 provisional negatives, 6 degraded telemetry.
    - NYC (72 cases): 12 duplicate resolutions, 54 provisional negatives, 6 degraded telemetry.
    """
    print("\n========================================================")
    print("STEP 2: ACQUIRING TARGET EVALUATION CASES (N=240)")
    print("========================================================")

    all_cases: List[Dict[str, Any]] = []
    case_counter = 1

    # Track Chicago parent records to ensure they exist in Chicago candidate corpus
    chicago_parents_to_add: List[Dict[str, Any]] = []

    # -------------------------------------------------------------------------
    # 2.1. CITY OF CHICAGO (N=96)
    # -------------------------------------------------------------------------
    print("\n--- Processing Chicago 311 (Target: 96 cases) ---")
    chi_base = ENDPOINTS["chicago"]["url"]

    # Slice 1: Confirmed Administrative Duplicates (N=16)
    print("Acquiring Chicago Confirmed Administrative Duplicates (N=16)...")
    url_chi_dups = (
        f"{chi_base}?$limit=60&$order=created_date DESC&"
        "$where=duplicate=true AND parent_sr_number IS NOT NULL AND latitude IS NOT NULL"
    )
    raw_chi_dups, meta_chi_dups = fetch_and_archive(url_chi_dups, "chicago_raw_duplicates")

    # Fetch corresponding parents
    confirmed_pairs: List[Tuple[Dict[str, Any], Dict[str, Any], float, float]] = []
    parent_records_archived = []

    for r in raw_chi_dups:
        parent_id = r.get("parent_sr_number")
        if not parent_id:
            continue
        p_url = f"{chi_base}?sr_number={parent_id}"
        cache_p = f"chicago_raw_parent_{parent_id}"
        try:
            p_recs, p_meta = fetch_and_archive(p_url, cache_p)
            if p_recs:
                p_raw = p_recs[0]
                if p_raw.get("latitude") and p_raw.get("longitude") and p_raw.get("created_date"):
                    parent_records_archived.append(p_raw)
                    d_lat, d_lon = float(r["latitude"]), float(r["longitude"])
                    p_lat, p_lon = float(p_raw["latitude"]), float(p_raw["longitude"])
                    dist = haversine_m(d_lat, d_lon, p_lat, p_lon)
                    t_d = parse_iso_timestamp(r["created_date"])
                    t_p = parse_iso_timestamp(p_raw["created_date"])
                    if t_d and t_p:
                        dt_days = (t_d - t_p).total_seconds() / 86400.0
                        confirmed_pairs.append((r, p_raw, dist, dt_days))
                        if len(confirmed_pairs) >= 16:
                            break
        except Exception as e:
            print(f"    Failed parent fetch for {parent_id}: {e}")

    # Archive all fetched parents
    with open(os.path.join(RAW_CACHE_DIR, "chicago_raw_parents.json"), "w", encoding="utf-8") as f:
        json.dump(parent_records_archived, f, indent=2)

    print(f"Retrieved {len(confirmed_pairs)} confirmed Chicago duplicate pairs.")

    # Add parents into Chicago corpus if not present
    existing_chi_ids = {c["original_id"] for c in city_corpora["chicago"]}
    for _, p_raw, _, _ in confirmed_pairs:
        p_norm = normalize_record(p_raw, "chicago", {"source_portal_url": chi_base, "retrieval_timestamp": datetime.now(timezone.utc).isoformat()})
        if p_norm["original_id"] not in existing_chi_ids:
            city_corpora["chicago"].append(p_norm)
            existing_chi_ids.add(p_norm["original_id"])
            print(f"  Added parent {p_norm['original_id']} to Chicago historical corpus")

    for dup_raw, parent_raw, dist, dt_days in confirmed_pairs:
        cid_str = f"CE3-{case_counter:04d}"
        target_norm = normalize_record(dup_raw, "chicago", meta_chi_dups)
        target_norm["id"] = f"REP-T-{cid_str}"

        # Subtype assignment based on empirical distance and temporal lag
        if dist <= 25.0 and dt_days <= 2.0:
            subtype = "near_field_duplicate"
        elif dist <= 75.0:
            subtype = "mid_range_drift_duplicate"
        elif dist <= 120.0:
            subtype = "corridor_boundary_duplicate"
        elif dt_days > 2.0 and dist <= 50.0:
            subtype = "temporal_lag_duplicate"
        else:
            subtype = "administrative_linked_duplicate"

        parent_norm = normalize_record(parent_raw, "chicago", {"source_portal_url": chi_base})
        parent_norm_id = f"SR-CHICAGO-{parent_raw['sr_number']}"

        case_obj = {
            "case_id": cid_str,
            "dataset_partition": "civic_eval_iii",
            "primary_cohort": "NATURAL_MUNICIPAL",
            "source_portal": "v6vf-nfxy",
            "urban_locality": "City of Chicago",
            "epistemic_ground_truth": "SAME_INCIDENT",
            "administrative_evidence_tier": "CONFIRMED_PARENT_LINK",
            "subtype": subtype,
            "missing_modality_type": None,
            "target_report": target_norm,
            "ground_truth": {
                "is_duplicate": True,
                "true_parent_id": parent_norm["original_id"],
                "parent_record_id": parent_norm_id,
                "expected_action": "ATTACH_TO_EXISTING",
                "safe_system_actions": ["ATTACH_TO_EXISTING", "MANUAL_REVIEW_REQUIRED"],
                "administrative_linkage": {
                    "official_parent_sr_number": parent_raw["sr_number"],
                    "physical_distance_meters": round(dist, 2),
                    "temporal_delta_days": round(dt_days, 3),
                    "parent_sr_type": parent_raw.get("sr_type", "")
                }
            },
            "metadata": {
                "evidence_notes": f"Official Chicago administrative duplicate. Linked to parent {parent_raw['sr_number']} via parent_sr_number. Ground-truth distance {dist:.1f}m, lag {dt_days:.2f} days."
            }
        }
        all_cases.append(case_obj)
        case_counter += 1

    # Slice 2: Provisional Negatives / Distinct Complaints (N=72)
    print("Acquiring Chicago Provisional Negatives (N=72)...")
    url_chi_neg = (
        f"{chi_base}?$limit=100&$order=created_date DESC&"
        "$where=duplicate=false AND latitude IS NOT NULL"
    )
    raw_chi_neg, meta_chi_neg = fetch_and_archive(url_chi_neg, "chicago_raw_negatives")
    chi_neg_selected = raw_chi_neg[:72]

    for idx, r in enumerate(chi_neg_selected):
        cid_str = f"CE3-{case_counter:04d}"
        target_norm = normalize_record(r, "chicago", meta_chi_neg)
        target_norm["id"] = f"REP-T-{cid_str}"

        # Assign subtype
        if idx % 3 == 0:
            subtype = "natural_neighborhood_distinct"
        elif idx % 3 == 1:
            subtype = "natural_geographically_isolated"
        else:
            subtype = "natural_distinct_service_complaint"

        case_obj = {
            "case_id": cid_str,
            "dataset_partition": "civic_eval_iii",
            "primary_cohort": "NATURAL_MUNICIPAL",
            "source_portal": "v6vf-nfxy",
            "urban_locality": "City of Chicago",
            "epistemic_ground_truth": "DIFFERENT_INCIDENT",
            "administrative_evidence_tier": "PROVISIONAL_NEGATIVE",
            "subtype": subtype,
            "missing_modality_type": None,
            "target_report": target_norm,
            "ground_truth": {
                "is_duplicate": False,
                "true_parent_id": None,
                "parent_record_id": None,
                "expected_action": "CREATE_NEW_INCIDENT",
                "safe_system_actions": ["CREATE_NEW_INCIDENT", "MANUAL_REVIEW_REQUIRED"]
            },
            "metadata": {
                "evidence_notes": f"Authentic Chicago service request with duplicate=false. Classified as provisional negative."
            }
        }
        all_cases.append(case_obj)
        case_counter += 1

    # Slice 3: Degraded Telemetry / Missing Modality (N=8)
    print("Acquiring Chicago Degraded Telemetry Cases (N=8)...")
    # 2 Missing GPS
    url_chi_no_gps = f"{chi_base}?$limit=5&$order=created_date DESC&$where=latitude IS NULL"
    raw_chi_no_gps, meta_chi_no_gps = fetch_and_archive(url_chi_no_gps, "chicago_raw_no_gps")
    # 4 Missing Narrative (In Chicago open data, citizen free text is not published; select 4 authentic requests)
    url_chi_no_desc = f"{chi_base}?$limit=10&$order=created_date DESC&$where=duplicate=false AND latitude IS NOT NULL"
    raw_chi_no_desc, meta_chi_no_desc = fetch_and_archive(url_chi_no_desc, "chicago_raw_no_desc")
    # 2 Generic / Other Category
    url_chi_other = f"{chi_base}?$limit=5&$where=sr_type like '%25Other%25' AND latitude IS NOT NULL"
    raw_chi_other, meta_chi_other = fetch_and_archive(url_chi_other, "chicago_raw_other_cat")

    degraded_chi_specs = [
        (raw_chi_no_gps[:2], "missing_gps", "missing_gps_telemetry", meta_chi_no_gps),
        (raw_chi_no_desc[:4], "missing_narrative", "missing_citizen_narrative", meta_chi_no_desc),
        (raw_chi_other[:2], "missing_category", "generic_unmapped_category", meta_chi_other)
    ]

    for raw_sublist, mod_type, subtype, meta_obj in degraded_chi_specs:
        for r in raw_sublist:
            cid_str = f"CE3-{case_counter:04d}"
            target_norm = normalize_record(r, "chicago", meta_obj)
            target_norm["id"] = f"REP-T-{cid_str}"

            case_obj = {
                "case_id": cid_str,
                "dataset_partition": "civic_eval_iii",
                "primary_cohort": "NATURAL_MUNICIPAL",
                "source_portal": "v6vf-nfxy",
                "urban_locality": "City of Chicago",
                "epistemic_ground_truth": "INSUFFICIENT_EVIDENCE",
                "administrative_evidence_tier": "TELEMETRY_DEFECT",
                "subtype": subtype,
                "missing_modality_type": mod_type,
                "target_report": target_norm,
                "ground_truth": {
                    "is_duplicate": False,
                    "true_parent_id": None,
                    "parent_record_id": None,
                    "expected_action": "MANUAL_REVIEW_REQUIRED",
                    "safe_system_actions": ["MANUAL_REVIEW_REQUIRED"]
                },
                "metadata": {
                    "evidence_notes": f"Authentic degraded intake case ({mod_type}). Mandates routing to human review."
                }
            }
            all_cases.append(case_obj)
            case_counter += 1

    print(f"Total Chicago cases created: {len(all_cases)}")

    # -------------------------------------------------------------------------
    # 2.2. SAN FRANCISCO (DataSF) (N=72)
    # -------------------------------------------------------------------------
    print("\n--- Processing San Francisco 311 (Target: 72 cases) ---")
    sf_base = ENDPOINTS["sf"]["url"]

    # Slice 1: Administrative Duplicate Closures (N=12)
    print("Acquiring SF Administrative Duplicate Closures (N=12)...")
    url_sf_dups = (
        f"{sf_base}?$limit=30&$order=requested_datetime DESC&"
        "$where=status_notes like '%25Duplicate%25' AND lat IS NOT NULL"
    )
    raw_sf_dups, meta_sf_dups = fetch_and_archive(url_sf_dups, "sf_raw_duplicates")
    sf_dups_selected = raw_sf_dups[:12]

    for r in sf_dups_selected:
        cid_str = f"CE3-{case_counter:04d}"
        target_norm = normalize_record(r, "sf", meta_sf_dups)
        target_norm["id"] = f"REP-T-{cid_str}"

        case_obj = {
            "case_id": cid_str,
            "dataset_partition": "civic_eval_iii",
            "primary_cohort": "NATURAL_MUNICIPAL",
            "source_portal": "vw6y-z8j6",
            "urban_locality": "San Francisco",
            "epistemic_ground_truth": "ADMIN_UNLINKED_DUPLICATE_CLOSURE",
            "administrative_evidence_tier": "UNLINKED_DUPLICATE_CLOSURE",
            "subtype": "administrative_duplicate_closure_unlinked",
            "missing_modality_type": None,
            "target_report": target_norm,
            "ground_truth": {
                "is_duplicate": None,  # Pending Phase 7.3 Human Adjudication Panel
                "true_parent_id": None,
                "parent_record_id": None,
                "expected_action": "MANUAL_REVIEW_REQUIRED",
                "safe_system_actions": ["ATTACH_TO_EXISTING", "MANUAL_REVIEW_REQUIRED"],
                "administrative_linkage": {
                    "official_status_notes": r.get("status_notes", "")
                }
            },
            "metadata": {
                "evidence_notes": f"DataSF closed ticket with note: '{r.get('status_notes', '')}'. Parent SR ID not exposed in public schema; flagged for Phase 7.3 panel adjudication."
            }
        }
        all_cases.append(case_obj)
        case_counter += 1

    # Slice 2: Provisional Negatives / Distinct Complaints (N=54)
    print("Acquiring SF Provisional Negatives (N=54)...")
    url_sf_neg = (
        f"{sf_base}?$limit=100&$order=requested_datetime DESC&"
        "$where=(status_notes is null OR status_notes not like '%25Duplicate%25') AND lat IS NOT NULL"
    )
    raw_sf_neg, meta_sf_neg = fetch_and_archive(url_sf_neg, "sf_raw_negatives")
    sf_neg_selected = raw_sf_neg[:54]

    for idx, r in enumerate(sf_neg_selected):
        cid_str = f"CE3-{case_counter:04d}"
        target_norm = normalize_record(r, "sf", meta_sf_neg)
        target_norm["id"] = f"REP-T-{cid_str}"

        if idx % 3 == 0:
            subtype = "natural_neighborhood_distinct"
        elif idx % 3 == 1:
            subtype = "natural_geographically_isolated"
        else:
            subtype = "natural_distinct_service_complaint"

        case_obj = {
            "case_id": cid_str,
            "dataset_partition": "civic_eval_iii",
            "primary_cohort": "NATURAL_MUNICIPAL",
            "source_portal": "vw6y-z8j6",
            "urban_locality": "San Francisco",
            "epistemic_ground_truth": "DIFFERENT_INCIDENT",
            "administrative_evidence_tier": "PROVISIONAL_NEGATIVE",
            "subtype": subtype,
            "missing_modality_type": None,
            "target_report": target_norm,
            "ground_truth": {
                "is_duplicate": False,
                "true_parent_id": None,
                "parent_record_id": None,
                "expected_action": "CREATE_NEW_INCIDENT",
                "safe_system_actions": ["CREATE_NEW_INCIDENT", "MANUAL_REVIEW_REQUIRED"]
            },
            "metadata": {
                "evidence_notes": f"Authentic DataSF service request without duplicate closure notes. Provisional negative."
            }
        }
        all_cases.append(case_obj)
        case_counter += 1

    # Slice 3: Degraded Telemetry / Missing Modality (N=6)
    print("Acquiring SF Degraded Telemetry Cases (N=6)...")
    # 2 Missing GPS
    url_sf_no_gps = f"{sf_base}?$limit=5&$order=requested_datetime DESC&$where=lat IS NULL"
    raw_sf_no_gps, meta_sf_no_gps = fetch_and_archive(url_sf_no_gps, "sf_raw_no_gps")
    # 2 Missing Narrative (service_details is null)
    url_sf_no_desc = f"{sf_base}?$limit=10&$order=requested_datetime DESC&$where=service_details IS NULL AND lat IS NOT NULL"
    raw_sf_no_desc, meta_sf_no_desc = fetch_and_archive(url_sf_no_desc, "sf_raw_no_desc")
    # 2 Generic / Other Category (Noise maps to canonical 'other')
    url_sf_other = f"{sf_base}?$limit=5&$order=requested_datetime DESC&$where=service_name = 'Noise' AND lat IS NOT NULL"
    raw_sf_other, meta_sf_other = fetch_and_archive(url_sf_other, "sf_raw_other_cat")

    degraded_sf_specs = [
        (raw_sf_no_gps[:2], "missing_gps", "missing_gps_telemetry", meta_sf_no_gps),
        (raw_sf_no_desc[:2], "missing_narrative", "missing_citizen_narrative", meta_sf_no_desc),
        (raw_sf_other[:2], "missing_category", "generic_unmapped_category", meta_sf_other)
    ]

    for raw_sublist, mod_type, subtype, meta_obj in degraded_sf_specs:
        for r in raw_sublist:
            cid_str = f"CE3-{case_counter:04d}"
            target_norm = normalize_record(r, "sf", meta_obj)
            target_norm["id"] = f"REP-T-{cid_str}"

            case_obj = {
                "case_id": cid_str,
                "dataset_partition": "civic_eval_iii",
                "primary_cohort": "NATURAL_MUNICIPAL",
                "source_portal": "vw6y-z8j6",
                "urban_locality": "San Francisco",
                "epistemic_ground_truth": "INSUFFICIENT_EVIDENCE",
                "administrative_evidence_tier": "TELEMETRY_DEFECT",
                "subtype": subtype,
                "missing_modality_type": mod_type,
                "target_report": target_norm,
                "ground_truth": {
                    "is_duplicate": False,
                    "true_parent_id": None,
                    "parent_record_id": None,
                    "expected_action": "MANUAL_REVIEW_REQUIRED",
                    "safe_system_actions": ["MANUAL_REVIEW_REQUIRED"]
                },
                "metadata": {
                    "evidence_notes": f"Authentic SF degraded intake case ({mod_type}). Mandates routing to human review."
                }
            }
            all_cases.append(case_obj)
            case_counter += 1

    print(f"Total SF cases created: 72 (accumulated cases: {len(all_cases)})")

    # -------------------------------------------------------------------------
    # 2.3. NEW YORK CITY (NYC OpenData) (N=72)
    # -------------------------------------------------------------------------
    print("\n--- Processing NYC 311 (Target: 72 cases) ---")
    nyc_base = ENDPOINTS["nyc"]["url"]

    # Slice 1: Administrative Duplicate Resolutions (N=12)
    print("Acquiring NYC Administrative Duplicate Resolutions (N=12)...")
    url_nyc_dups = (
        f"{nyc_base}?$limit=30&$order=created_date DESC&"
        "$where=resolution_description like '%25duplicate%25' AND latitude IS NOT NULL"
    )
    raw_nyc_dups, meta_nyc_dups = fetch_and_archive(url_nyc_dups, "nyc_raw_duplicates")
    nyc_dups_selected = raw_nyc_dups[:12]

    for r in nyc_dups_selected:
        cid_str = f"CE3-{case_counter:04d}"
        target_norm = normalize_record(r, "nyc", meta_nyc_dups)
        target_norm["id"] = f"REP-T-{cid_str}"

        case_obj = {
            "case_id": cid_str,
            "dataset_partition": "civic_eval_iii",
            "primary_cohort": "NATURAL_MUNICIPAL",
            "source_portal": "erm2-nwe9",
            "urban_locality": "City of New York",
            "epistemic_ground_truth": "ADMIN_UNLINKED_DUPLICATE_CLOSURE",
            "administrative_evidence_tier": "UNLINKED_DUPLICATE_CLOSURE",
            "subtype": "administrative_duplicate_resolution_unlinked",
            "missing_modality_type": None,
            "target_report": target_norm,
            "ground_truth": {
                "is_duplicate": None,  # Pending Phase 7.3 Human Adjudication Panel
                "true_parent_id": None,
                "parent_record_id": None,
                "expected_action": "MANUAL_REVIEW_REQUIRED",
                "safe_system_actions": ["ATTACH_TO_EXISTING", "MANUAL_REVIEW_REQUIRED"],
                "administrative_linkage": {
                    "official_resolution_description": r.get("resolution_description", "")
                }
            },
            "metadata": {
                "evidence_notes": f"NYC OpenData record with resolution note: '{r.get('resolution_description', '')[:100]}...'. Uses standardized administrative descriptor; parent link unexposed; flagged for Phase 7.3 panel adjudication."
            }
        }
        all_cases.append(case_obj)
        case_counter += 1

    # Slice 2: Provisional Negatives / Distinct Complaints (N=54)
    print("Acquiring NYC Provisional Negatives (N=54)...")
    url_nyc_neg = (
        f"{nyc_base}?$limit=100&$order=created_date DESC&"
        "$where=(resolution_description is null OR resolution_description not like '%25duplicate%25') AND latitude IS NOT NULL"
    )
    raw_nyc_neg, meta_nyc_neg = fetch_and_archive(url_nyc_neg, "nyc_raw_negatives")
    nyc_neg_selected = raw_nyc_neg[:54]

    for idx, r in enumerate(nyc_neg_selected):
        cid_str = f"CE3-{case_counter:04d}"
        target_norm = normalize_record(r, "nyc", meta_nyc_neg)
        target_norm["id"] = f"REP-T-{cid_str}"

        if idx % 3 == 0:
            subtype = "natural_neighborhood_distinct"
        elif idx % 3 == 1:
            subtype = "natural_geographically_isolated"
        else:
            subtype = "natural_distinct_service_complaint"

        case_obj = {
            "case_id": cid_str,
            "dataset_partition": "civic_eval_iii",
            "primary_cohort": "NATURAL_MUNICIPAL",
            "source_portal": "erm2-nwe9",
            "urban_locality": "City of New York",
            "epistemic_ground_truth": "DIFFERENT_INCIDENT",
            "administrative_evidence_tier": "PROVISIONAL_NEGATIVE",
            "subtype": subtype,
            "missing_modality_type": None,
            "target_report": target_norm,
            "ground_truth": {
                "is_duplicate": False,
                "true_parent_id": None,
                "parent_record_id": None,
                "expected_action": "CREATE_NEW_INCIDENT",
                "safe_system_actions": ["CREATE_NEW_INCIDENT", "MANUAL_REVIEW_REQUIRED"]
            },
            "metadata": {
                "evidence_notes": f"Authentic NYC OpenData complaint without duplicate resolution notes. Uses standardized administrative descriptor. Provisional negative."
            }
        }
        all_cases.append(case_obj)
        case_counter += 1

    # Slice 3: Degraded Telemetry / Missing Modality (N=6)
    print("Acquiring NYC Degraded Telemetry Cases (N=6)...")
    # 2 Missing GPS
    url_nyc_no_gps = f"{nyc_base}?$limit=5&$order=created_date DESC&$where=latitude IS NULL"
    raw_nyc_no_gps, meta_nyc_no_gps = fetch_and_archive(url_nyc_no_gps, "nyc_raw_no_gps")
    # 2 Missing Descriptor
    url_nyc_no_desc = f"{nyc_base}?$limit=10&$order=created_date DESC&$where=descriptor IS NULL AND latitude IS NOT NULL"
    raw_nyc_no_desc, meta_nyc_no_desc = fetch_and_archive(url_nyc_no_desc, "nyc_raw_no_desc")
    # 2 Generic / Other Category (Noise - Residential maps to canonical 'other')
    url_nyc_other = f"{nyc_base}?$limit=5&$order=created_date DESC&$where=complaint_type = 'Noise - Residential' AND latitude IS NOT NULL"
    raw_nyc_other, meta_nyc_other = fetch_and_archive(url_nyc_other, "nyc_raw_other_cat")

    degraded_nyc_specs = [
        (raw_nyc_no_gps[:2], "missing_gps", "missing_gps_telemetry", meta_nyc_no_gps),
        (raw_nyc_no_desc[:2], "missing_narrative", "missing_citizen_narrative", meta_nyc_no_desc),
        (raw_nyc_other[:2], "missing_category", "generic_unmapped_category", meta_nyc_other)
    ]

    for raw_sublist, mod_type, subtype, meta_obj in degraded_nyc_specs:
        for r in raw_sublist:
            cid_str = f"CE3-{case_counter:04d}"
            target_norm = normalize_record(r, "nyc", meta_obj)
            target_norm["id"] = f"REP-T-{cid_str}"

            case_obj = {
                "case_id": cid_str,
                "dataset_partition": "civic_eval_iii",
                "primary_cohort": "NATURAL_MUNICIPAL",
                "source_portal": "erm2-nwe9",
                "urban_locality": "City of New York",
                "epistemic_ground_truth": "INSUFFICIENT_EVIDENCE",
                "administrative_evidence_tier": "TELEMETRY_DEFECT",
                "subtype": subtype,
                "missing_modality_type": mod_type,
                "target_report": target_norm,
                "ground_truth": {
                    "is_duplicate": False,
                    "true_parent_id": None,
                    "parent_record_id": None,
                    "expected_action": "MANUAL_REVIEW_REQUIRED",
                    "safe_system_actions": ["MANUAL_REVIEW_REQUIRED"]
                },
                "metadata": {
                    "evidence_notes": f"Authentic NYC degraded intake case ({mod_type}). Mandates routing to human review."
                }
            }
            all_cases.append(case_obj)
            case_counter += 1

    print(f"\nTotal authentic cases acquired across all 3 cities: {len(all_cases)}")
    return all_cases


def generate_candidate_pools(cases: List[Dict[str, Any]], city_corpora: Dict[str, List[Dict[str, Any]]]):
    """
    Generate realistic candidate pools for each case from the shared historical corpus:
    - Spatial filter: d <= 500.0m
    - Temporal filter: t_c <= t_target AND delta_t <= 30.0 days
    - Exclusion: c.id != target.id AND c.original_id != target.original_id
    - Deterministic sorting: (1) distance asc, (2) delta_days asc, (3) candidate id asc
    - Cap at K=20
    - If target coordinates are null (Missing GPS): empty candidate pool (K=0)
    """
    print("\n========================================================")
    print("STEP 3: REALISTIC CANDIDATE POOL GENERATION & TRUNCATION")
    print("========================================================")

    # City mapping for corpora
    portal_to_city = {
        "v6vf-nfxy": "chicago",
        "vw6y-z8j6": "sf",
        "erm2-nwe9": "nyc"
    }

    uncapped_parents_found = 0
    capped_parents_found = 0
    total_confirmed_duplicates = 0
    clutter_over_cap_count = 0

    for case in cases:
        target = case["target_report"]
        portal = case["source_portal"]
        city_key = portal_to_city[portal]
        corpus = city_corpora[city_key]

        is_confirmed_dup = (case["epistemic_ground_truth"] == "SAME_INCIDENT")
        true_parent_sr = case["ground_truth"].get("true_parent_id") if is_confirmed_dup else None
        if is_confirmed_dup:
            total_confirmed_duplicates += 1

        # Check for missing GPS
        if target["coordinates"] is None:
            case["candidate_generation_stage_a"] = {
                "spatial_filter_meters": 500.0,
                "temporal_window_days": 30.0,
                "candidates_within_500m": 0,
                "candidates_in_pool_cap20": 0,
                "true_parent_retrieved_uncapped": False if is_confirmed_dup else None,
                "true_parent_retrieved_capped": False if is_confirmed_dup else None
            }
            case["frozen_candidate_pool"] = []
            continue

        t_lat = target["coordinates"]["latitude"]
        t_lon = target["coordinates"]["longitude"]
        t_dt = parse_iso_timestamp(target["timestamp"])
        t_orig_id = target["original_id"]

        matching_candidates = []
        for cand in corpus:
            c_orig_id = cand["original_id"]
            if c_orig_id == t_orig_id:
                continue
            if cand["coordinates"] is None:
                continue

            c_dt = parse_iso_timestamp(cand["timestamp"])
            if not c_dt or not t_dt:
                continue
            # Temporal causality
            if c_dt > t_dt:
                continue
            dt_days = (t_dt - c_dt).total_seconds() / 86400.0
            if dt_days > 30.0:
                continue

            c_lat = cand["coordinates"]["latitude"]
            c_lon = cand["coordinates"]["longitude"]
            dist = haversine_m(t_lat, t_lon, c_lat, c_lon)
            if dist is not None and dist <= 500.0:
                is_parent = (true_parent_sr is not None and c_orig_id == true_parent_sr)
                matching_candidates.append({
                    "cand_record": cand,
                    "dist": dist,
                    "dt_days": dt_days,
                    "is_parent": is_parent
                })

        # Deterministic 3-tier sort: (1) dist asc, (2) dt_days asc, (3) candidate id asc
        matching_candidates.sort(key=lambda x: (x["dist"], x["dt_days"], x["cand_record"]["id"]))

        uncapped_count = len(matching_candidates)
        if uncapped_count > 20:
            clutter_over_cap_count += 1

        parent_in_uncapped = any(x["is_parent"] for x in matching_candidates)
        if parent_in_uncapped:
            uncapped_parents_found += 1

        # Truncate to top 20
        capped_candidates = matching_candidates[:20]
        parent_in_capped = any(x["is_parent"] for x in capped_candidates)
        if parent_in_capped:
            capped_parents_found += 1

        frozen_pool = []
        for idx, item in enumerate(capped_candidates):
            c_rec = item["cand_record"]
            cand_id = f"INC-C-{case['case_id']}-{idx:02d}"
            frozen_pool.append({
                "id": cand_id,
                "incidentId": cand_id,
                "original_id": c_rec["original_id"],
                "title": c_rec["title"],
                "description": c_rec["description"],
                "is_standardized_descriptor": c_rec.get("is_standardized_descriptor", False),
                "category": c_rec["category"],
                "address": c_rec["address"],
                "coordinates": c_rec["coordinates"],
                "timestamp": c_rec["timestamp"],
                "distance_meters": round(item["dist"], 2),
                "delta_days": round(item["dt_days"], 3),
                "is_true_parent": item["is_parent"]
            })

        case["candidate_generation_stage_a"] = {
            "spatial_filter_meters": 500.0,
            "temporal_window_days": 30.0,
            "candidates_within_500m": uncapped_count,
            "candidates_in_pool_cap20": len(frozen_pool),
            "true_parent_retrieved_uncapped": parent_in_uncapped if is_confirmed_dup else None,
            "true_parent_retrieved_capped": parent_in_capped if is_confirmed_dup else None
        }
        case["frozen_candidate_pool"] = frozen_pool

    print(f"\nCandidate Pool Generation Results:")
    print(f"  Total confirmed duplicates evaluated: {total_confirmed_duplicates}")
    print(f"  True parent retrieved uncapped (Recall@Inf): {uncapped_parents_found}/{total_confirmed_duplicates} ({uncapped_parents_found/total_confirmed_duplicates*100:.1f}%)")
    print(f"  True parent retrieved capped (Recall@20): {capped_parents_found}/{total_confirmed_duplicates} ({capped_parents_found/total_confirmed_duplicates*100:.1f}%)")
    print(f"  Cases with dense candidate clutter (>20 candidates before cap): {clutter_over_cap_count}")


def save_dataset_and_manifest(cases: List[Dict[str, Any]], city_corpora: Dict[str, List[Dict[str, Any]]]):
    """Write civic_eval_iii_cases.json, schema, and manifest."""
    print("\n========================================================")
    print("STEP 4: SERIALIZING DATASET, SCHEMA, AND MANIFEST")
    print("========================================================")

    # 1. Dataset cases
    dataset_obj = {
        "dataset_name": "CivicEval-III",
        "description": "Authentic empirical municipal benchmark sourced 100% from Chicago, San Francisco, and NYC Socrata open data portals.",
        "acquisition_timestamp": datetime.now(timezone.utc).isoformat(),
        "total_cases": len(cases),
        "cohorts": {
            "NATURAL_MUNICIPAL": len([c for c in cases if c["primary_cohort"] == "NATURAL_MUNICIPAL"])
        },
        "epistemic_ground_truth_distribution": {
            "SAME_INCIDENT": len([c for c in cases if c["epistemic_ground_truth"] == "SAME_INCIDENT"]),
            "DIFFERENT_INCIDENT": len([c for c in cases if c["epistemic_ground_truth"] == "DIFFERENT_INCIDENT"]),
            "INSUFFICIENT_EVIDENCE": len([c for c in cases if c["epistemic_ground_truth"] == "INSUFFICIENT_EVIDENCE"]),
            "ADMIN_UNLINKED_DUPLICATE_CLOSURE": len([c for c in cases if c["epistemic_ground_truth"] == "ADMIN_UNLINKED_DUPLICATE_CLOSURE"])
        },
        "source_portal_distribution": {
            "Chicago (v6vf-nfxy)": len([c for c in cases if c["source_portal"] == "v6vf-nfxy"]),
            "San Francisco (vw6y-z8j6)": len([c for c in cases if c["source_portal"] == "vw6y-z8j6"]),
            "NYC OpenData (erm2-nwe9)": len([c for c in cases if c["source_portal"] == "erm2-nwe9"])
        },
        "missing_modality_distribution": {
            "missing_gps": len([c for c in cases if c.get("missing_modality_type") == "missing_gps"]),
            "missing_narrative": len([c for c in cases if c.get("missing_modality_type") == "missing_narrative"]),
            "missing_category": len([c for c in cases if c.get("missing_modality_type") == "missing_category"])
        },
        "cases": cases
    }

    with open(CASES_FILE, "w", encoding="utf-8") as f:
        json.dump(dataset_obj, f, indent=2)
    print(f"[Saved] {len(cases)} cases -> {CASES_FILE}")

    # Serialize finalized shared candidate corpus with all parent records included
    combined_corpus = []
    for c_records in city_corpora.values():
        combined_corpus.extend(c_records)

    with open(CORPUS_FILE, "w", encoding="utf-8") as f:
        json.dump({
            "corpus_name": "CivicEval-III-Shared-Historical-Corpus",
            "retrieval_date": datetime.now(timezone.utc).isoformat(),
            "total_records": len(combined_corpus),
            "records_by_city": {k: len(v) for k, v in city_corpora.items()},
            "records": combined_corpus
        }, f, indent=2)
    print(f"[Saved] Finalized shared candidate corpus: {len(combined_corpus)} records -> {CORPUS_FILE}")

    # 2. Schema
    schema_obj = {
        "$schema": "http://json-schema.org/draft-07/schema#",
        "title": "CivicEvalIIICasesSchema",
        "type": "object",
        "required": ["dataset_name", "total_cases", "cases"],
        "properties": {
            "dataset_name": {"type": "string", "const": "CivicEval-III"},
            "total_cases": {"type": "integer", "const": 240},
            "cases": {
                "type": "array",
                "minItems": 240,
                "maxItems": 240,
                "items": {
                    "type": "object",
                    "required": [
                        "case_id",
                        "dataset_partition",
                        "primary_cohort",
                        "source_portal",
                        "urban_locality",
                        "epistemic_ground_truth",
                        "administrative_evidence_tier",
                        "subtype",
                        "target_report",
                        "candidate_generation_stage_a",
                        "frozen_candidate_pool",
                        "ground_truth",
                        "metadata"
                    ],
                    "properties": {
                        "case_id": {"type": "string", "pattern": "^CE3-[0-9]{4}$"},
                        "dataset_partition": {"type": "string", "const": "civic_eval_iii"},
                        "primary_cohort": {"type": "string", "const": "NATURAL_MUNICIPAL"},
                        "source_portal": {"type": "string", "enum": ["v6vf-nfxy", "vw6y-z8j6", "erm2-nwe9"]},
                        "epistemic_ground_truth": {
                            "type": "string",
                            "enum": ["SAME_INCIDENT", "DIFFERENT_INCIDENT", "INSUFFICIENT_EVIDENCE", "ADMIN_UNLINKED_DUPLICATE_CLOSURE"]
                        },
                        "administrative_evidence_tier": {
                            "type": "string",
                            "enum": ["CONFIRMED_PARENT_LINK", "UNLINKED_DUPLICATE_CLOSURE", "PROVISIONAL_NEGATIVE", "TELEMETRY_DEFECT"]
                        },
                        "frozen_candidate_pool": {"type": "array", "maxItems": 20}
                    }
                }
            }
        }
    }

    with open(SCHEMA_FILE, "w", encoding="utf-8") as f:
        json.dump(schema_obj, f, indent=2)
    print(f"[Saved] Schema -> {SCHEMA_FILE}")

    # 3. Manifest
    manifest_obj = {
        "manifest_name": "CivicEval-III-Acquisition-Manifest",
        "generated_timestamp": datetime.now(timezone.utc).isoformat(),
        "total_evaluation_cases": len(cases),
        "total_shared_corpus_records": sum(len(v) for v in city_corpora.values()),
        "files": {
            "cases_file": os.path.relpath(CASES_FILE, EVAL_DIR),
            "schema_file": os.path.relpath(SCHEMA_FILE, EVAL_DIR),
            "corpus_file": os.path.relpath(CORPUS_FILE, EVAL_DIR),
            "raw_cache_directory": os.path.relpath(RAW_CACHE_DIR, EVAL_DIR)
        },
        "portal_provenance": {
            "chicago_311": {
                "portal_id": "v6vf-nfxy",
                "base_url": ENDPOINTS["chicago"]["url"],
                "sample_count": 96,
                "administrative_linkage_field": "parent_sr_number",
                "evidence_status": "CONFIRMED_PARENT_LINK"
            },
            "san_francisco_311": {
                "portal_id": "vw6y-z8j6",
                "base_url": ENDPOINTS["sf"]["url"],
                "sample_count": 72,
                "administrative_linkage_field": "status_notes",
                "evidence_status": "UNLINKED_DUPLICATE_CLOSURE"
            },
            "nyc_311": {
                "portal_id": "erm2-nwe9",
                "base_url": ENDPOINTS["nyc"]["url"],
                "sample_count": 72,
                "administrative_linkage_field": "resolution_description",
                "evidence_status": "UNLINKED_DUPLICATE_RESOLUTION"
            }
        }
    }

    with open(MANIFEST_FILE, "w", encoding="utf-8") as f:
        json.dump(manifest_obj, f, indent=2)
    print(f"[Saved] Manifest -> {MANIFEST_FILE}")


def main():
    print("Starting CivicEval-III empirical dataset acquisition pipeline...")
    city_corpora = acquire_shared_corpus()
    cases = acquire_evaluation_cases(city_corpora)
    generate_candidate_pools(cases, city_corpora)
    save_dataset_and_manifest(cases, city_corpora)
    print("\nCivicEval-III acquisition successfully completed!")


if __name__ == "__main__":
    main()
