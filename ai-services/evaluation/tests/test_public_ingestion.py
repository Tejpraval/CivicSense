"""
Automated Ingestion and Integrity Test Suite for CivicSense Public 311 Pilot (40 Cases)
Verifies schema compliance, provenance preservation, canonical categories, duplicate linkages,
cross-partition geographic isolation (>= 2.0 km), and non-regression of CivicEval-100.
"""

import os
import json
import math
import pytest
import jsonschema

TEST_DIR = os.path.dirname(os.path.abspath(__file__))
EVAL_DIR = os.path.dirname(TEST_DIR)
DATASET_DIR = os.path.join(EVAL_DIR, "dataset")

PUBLIC_PILOT_PATH = os.path.join(DATASET_DIR, "civic_eval_public_pilot_40.json")
PUBLIC_SCHEMA_PATH = os.path.join(DATASET_DIR, "civic_eval_public_pilot_schema.json")
PILOT_100_PATH = os.path.join(DATASET_DIR, "civic_eval_pilot_100.json")

CANONICAL_CATEGORIES = {"roads", "garbage", "water", "streetlights", "drainage", "footpaths", "other"}

def haversine_m(lat1, lon1, lat2, lon2):
    if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
        return None
    R = 6371000.0
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0)**2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0)**2
    return R * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))

@pytest.fixture(scope="module")
def public_pilot_data():
    assert os.path.exists(PUBLIC_PILOT_PATH), f"Public pilot dataset not found at {PUBLIC_PILOT_PATH}"
    with open(PUBLIC_PILOT_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

@pytest.fixture(scope="module")
def public_schema():
    assert os.path.exists(PUBLIC_SCHEMA_PATH), f"Public schema not found at {PUBLIC_SCHEMA_PATH}"
    with open(PUBLIC_SCHEMA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)

def test_json_schema_compliance(public_pilot_data, public_schema):
    """Verifies that the entire 40-case dataset strictly complies with Draft-07 JSON Schema."""
    jsonschema.validate(instance=public_pilot_data, schema=public_schema)

def test_total_case_count_and_uniqueness(public_pilot_data):
    """Verifies exact case count of 40 and global case_id uniqueness."""
    cases = public_pilot_data.get("cases", [])
    assert len(cases) == 40
    assert public_pilot_data.get("case_count") == 40
    
    case_ids = [c["case_id"] for c in cases]
    assert len(case_ids) == len(set(case_ids)), "Duplicate case IDs detected!"

def test_source_distribution(public_pilot_data):
    """Verifies source breakdown: 15 Chicago, 15 SF, 10 NYC."""
    dist = public_pilot_data.get("source_distribution", {})
    assert dist.get("Chicago 311 (v6vf-nfxy)") == 15
    assert dist.get("San Francisco 311 (vw6y-z8j6)") == 15
    assert dist.get("NYC 311 (erm2-nwe9)") == 10

def test_partition_distribution(public_pilot_data):
    """Verifies partition distribution: 16 dev (40%), 10 calibration (25%), 14 held_out_test (35%)."""
    cases = public_pilot_data.get("cases", [])
    from collections import Counter
    part_counts = Counter(c["dataset_partition"] for c in cases)
    assert part_counts["dev"] == 16
    assert part_counts["calibration"] == 10
    assert part_counts["held_out_test"] == 14

def test_canonical_categories(public_pilot_data):
    """Verifies that all target reports, nearby reports, and ground truths use canonical categories."""
    cases = public_pilot_data.get("cases", [])
    for c in cases:
        cat = c["target_report"]["category"]
        assert cat in CANONICAL_CATEGORIES, f"Non-canonical target category '{cat}' in case {c['case_id']}"
        gt_cat = c["ground_truth"]["expected_classification"]["category"]
        assert gt_cat in CANONICAL_CATEGORIES, f"Non-canonical GT category '{gt_cat}' in case {c['case_id']}"
        for inc in c["active_context"]["active_incidents"]:
            assert inc["category"] in CANONICAL_CATEGORIES
        for rep in c["active_context"]["nearby_reports"]:
            assert rep["category"] in CANONICAL_CATEGORIES

def test_provenance_and_metadata_completeness(public_pilot_data):
    """Verifies that every record preserves original portal IDs, URLs, publishers, licences, and raw snapshots."""
    cases = public_pilot_data.get("cases", [])
    for c in cases:
        assert c["provenance"] == "public_dataset"
        meta = c["metadata"]
        assert meta["portal_dataset_id"] in {"v6vf-nfxy", "vw6y-z8j6", "erm2-nwe9"}
        assert meta["original_source_record_id"]
        assert meta["original_source_url"].startswith("http")
        assert meta["publisher"]
        assert meta["licence"]
        assert meta["attribution"]
        assert meta["source_record_snapshot"] and isinstance(meta["source_record_snapshot"], dict)

def test_no_fabricated_ground_truth(public_pilot_data):
    """Verifies that human_verified is strictly False for all records and zero model scores in GT."""
    cases = public_pilot_data.get("cases", [])
    for c in cases:
        assert c["metadata"]["human_verified"] is False
        gt = c["ground_truth"]
        assert "composite_score" not in gt
        assert "similarity_score" not in gt
        assert "model_score" not in gt

def test_geographic_partition_isolation_minimum_2km(public_pilot_data):
    """Verifies that every cross-partition pairwise coordinate distance is >= 2000.0 meters."""
    cases = public_pilot_data.get("cases", [])
    points = []
    for c in cases:
        coords = c["target_report"].get("coordinates")
        if coords and coords.get("latitude") is not None and coords.get("longitude") is not None:
            lat = float(coords["latitude"])
            lon = float(coords["longitude"])
            if lat != 0.0 or lon != 0.0:
                points.append({
                    "case_id": c["case_id"],
                    "partition": c["dataset_partition"],
                    "cluster": c["incident_cluster_id"],
                    "lat": lat,
                    "lon": lon
                })

    min_d = float("inf")
    conflicts = []
    for i in range(len(points)):
        for j in range(i + 1, len(points)):
            p1 = points[i]
            p2 = points[j]
            if p1["partition"] != p2["partition"]:
                d = haversine_m(p1["lat"], p1["lon"], p2["lat"], p2["lon"])
                if d is not None:
                    if d < min_d:
                        min_d = d
                    if d < 2000.0:
                        conflicts.append((p1["case_id"], p2["case_id"], round(d, 1)))

    assert len(conflicts) == 0, f"Geographic partition leak! {len(conflicts)} pairs < 2.0 km: {conflicts}"
    assert min_d >= 2000.0, f"Expected min cross-partition distance >= 2000m, got {min_d}m"

def test_cluster_partition_integrity(public_pilot_data):
    """Verifies that no cluster spans across multiple partitions."""
    cases = public_pilot_data.get("cases", [])
    from collections import defaultdict
    cluster_partitions = defaultdict(set)
    for c in cases:
        cluster_partitions[c["incident_cluster_id"]].add(c["dataset_partition"])
    for cluster, parts in cluster_partitions.items():
        assert len(parts) == 1, f"Cluster {cluster} spans multiple partitions: {parts}"

def test_duplicate_linkage_integrity(public_pilot_data):
    """Verifies that all CLEAR_DUPLICATE cases have valid active incident and nearby candidate."""
    cases = [c for c in public_pilot_data.get("cases", []) if c["modality_type"] == "CLEAR_DUPLICATE"]
    for c in cases:
        incidents = c["active_context"]["active_incidents"]
        nearby = c["active_context"]["nearby_reports"]
        assert len(incidents) >= 1, f"Missing active incident in duplicate case {c['case_id']}"
        assert len(nearby) >= 1, f"Missing nearby report candidate in duplicate case {c['case_id']}"
        assert c["ground_truth"]["target_incident_id"] == incidents[0]["id"]
        assert c["ground_truth"]["expected_proposals_created"] == 1
        assert c["ground_truth"]["expected_action_type"] == "link_report"

def test_location_defect_handling(public_pilot_data):
    """Verifies that LOCATION_DEFECT cases correctly carry null coordinates and route to manual review."""
    cases = [c for c in public_pilot_data.get("cases", []) if c["modality_type"] == "LOCATION_DEFECT"]
    assert len(cases) >= 3
    for c in cases:
        assert c["target_report"]["coordinates"] is None
        assert c["ground_truth"]["expected_triage_decision"] == "AMBIGUOUS"
        assert c["ground_truth"]["expected_persisted_triage_status"] == "manual_review_required"
        assert c["ground_truth"]["expected_proposals_created"] == 0

def test_civiceval_100_non_regression():
    """Verifies that CivicEval-100 dataset was NOT altered by this pilot ingestion."""
    assert os.path.exists(PILOT_100_PATH), f"CivicEval-100 not found at {PILOT_100_PATH}"
    with open(PILOT_100_PATH, "r", encoding="utf-8") as f:
        pilot_100 = json.load(f)
    assert len(pilot_100.get("cases", [])) == 100
    assert pilot_100.get("case_count") == 100
    from collections import Counter
    prov_counts = Counter(c["provenance"] for c in pilot_100["cases"])
    assert prov_counts["internal_evaluation_record"] == 85
    assert prov_counts["newly_generated_synthetic"] == 15

