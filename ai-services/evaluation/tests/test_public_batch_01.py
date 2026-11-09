"""
CivicSense Phase 5.2B.3: Automated Test Suite for Batch 01 (50 Records)
Validates all scientific hardening criteria for the 50 real municipal grievance records:
1. JSON Schema Draft-07 compliance.
2. Exact case count (50) and unique case IDs (non-overlapping with Pilot 100 and Pilot 40).
3. Source distribution (Chicago: 20, SF: 15, NYC: 15).
4. Partition distribution across dev, calibration, and held_out_test.
5. Modality distribution across 5 public modalities.
6. Epistemological metadata integrity and anti-fabrication (human_verified: false across 100%).
7. Duplicate evidence ratio (>= 70% confirmed municipal parent-child linkage).
8. Novel incident live SODA spatial verification (500m / 30-day window) metadata completeness.
9. Canonical 7-category taxonomy compliance.
10. Full-context geographic isolation (>= 2000.0m) internally and combined with Pilot 40 & Pilot 100.
11. Baseline immutability / non-regression of Pilot 100 and Pilot 40.
"""

import os
import sys
import json
import hashlib
import pytest
import jsonschema
from collections import Counter

TEST_DIR = os.path.dirname(os.path.abspath(__file__))
EVAL_DIR = os.path.dirname(TEST_DIR)
SCRIPTS_DIR = os.path.join(EVAL_DIR, "scripts")
DATASET_DIR = os.path.join(EVAL_DIR, "dataset")

if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from pipeline_hardening import (
    FullContextGeographicValidator, DuplicateEvidenceAuditor,
    EpistemologicalMetadataEnforcer, CANONICAL_CATEGORIES,
    EPISTEMOLOGICAL_TIERS, CONFIDENCE_TIERS
)

BATCH_01_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_01_50.json")
SCHEMA_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_schema.json")
PILOT_40_PATH = os.path.join(DATASET_DIR, "civic_eval_public_pilot_40.json")
PILOT_100_PATH = os.path.join(DATASET_DIR, "civic_eval_pilot_100.json")

EXPECTED_100_HASH = "ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19"
EXPECTED_40_HASH = "fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9"


@pytest.fixture(scope="module")
def batch_01_data():
    assert os.path.exists(BATCH_01_PATH), f"Batch 01 dataset not found at {BATCH_01_PATH}"
    with open(BATCH_01_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def schema_data():
    assert os.path.exists(SCHEMA_PATH), f"Schema file not found at {SCHEMA_PATH}"
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


# ==============================================================================
# 1. SCHEMA & STRUCTURE VALIDATION
# ==============================================================================
def test_batch_01_json_schema(batch_01_data, schema_data):
    """Verifies that Batch 01 strictly conforms to Draft-07 JSON Schema."""
    jsonschema.validate(instance=batch_01_data, schema=schema_data)


def test_batch_01_case_count_and_uniqueness(batch_01_data):
    """Verifies exact case count of 50 and global uniqueness of case IDs."""
    cases = batch_01_data.get("cases", [])
    assert len(cases) == 50
    assert batch_01_data.get("case_count") == 50

    case_ids = [c["case_id"] for c in cases]
    assert len(case_ids) == len(set(case_ids)), "Duplicate case IDs found in Batch 01"

    # Verify ID range non-overlapping with Pilot 100 (0001-0100) and Pilot 40 (0101-0140)
    for cid in case_ids:
        num_part = int(cid.split("-")[-1])
        assert num_part >= 201, f"Case ID {cid} overlaps with Pilot 100 or Pilot 40 range"


# ==============================================================================
# 2. SOURCE & PARTITION DISTRIBUTION
# ==============================================================================
def test_batch_01_source_distribution(batch_01_data):
    """Verifies source quotas: Chicago: 20, SF: 15, NYC: 15."""
    dist = batch_01_data.get("source_distribution", {})
    assert dist.get("Chicago 311 (v6vf-nfxy)") == 20
    assert dist.get("San Francisco 311 (vw6y-z8j6)") == 15
    assert dist.get("NYC 311 (erm2-nwe9)") == 15

    cases = batch_01_data.get("cases", [])
    chicago_cases = [c for c in cases if "chicago" in c["metadata"]["query_endpoint"].lower() or c["metadata"]["portal_dataset_id"] == "v6vf-nfxy"]
    sf_cases = [c for c in cases if "sf.gov" in c["metadata"]["query_endpoint"].lower() or c["metadata"]["portal_dataset_id"] == "vw6y-z8j6"]
    nyc_cases = [c for c in cases if "cityofnewyork.us" in c["metadata"]["query_endpoint"].lower() or c["metadata"]["portal_dataset_id"] == "erm2-nwe9"]

    assert len(chicago_cases) == 20
    assert len(sf_cases) == 15
    assert len(nyc_cases) == 15


def test_batch_01_partition_distribution(batch_01_data):
    """Verifies partition split across dev, calibration, held_out_test."""
    cases = batch_01_data.get("cases", [])
    part_counts = Counter(c["dataset_partition"] for c in cases)
    assert part_counts["dev"] == 17
    assert part_counts["calibration"] == 17
    assert part_counts["held_out_test"] == 16
    assert sum(part_counts.values()) == 50


def test_batch_01_modality_distribution(batch_01_data):
    """Verifies modality breakdown: 6 duplicate, 22 novel, 9 co-located, 8 ambiguous, 5 null coords."""
    cases = batch_01_data.get("cases", [])
    mod_counts = Counter(c["modality_type"] for c in cases)
    assert mod_counts["CLEAR_DUPLICATE"] == 6
    assert mod_counts["NOVEL_INCIDENT"] == 22
    assert mod_counts["DIFFERENT_ISSUE_SAME_LOCATION"] == 9
    assert mod_counts["AMBIGUOUS_SIMILARITY"] == 8
    assert mod_counts["LOCATION_DEFECT"] == 5
    assert sum(mod_counts.values()) == 50


# ==============================================================================
# 3. EPISTEMOLOGICAL METADATA & ANTI-FABRICATION
# ==============================================================================
def test_batch_01_epistemological_tiers(batch_01_data):
    """Verifies 4-tier epistemology and enforces human_verified: false across 100%."""
    cases = batch_01_data.get("cases", [])
    epist_counts = Counter(c["metadata"]["ground_truth_epistemology"] for c in cases)
    assert epist_counts["CONFIRMED_MUNICIPAL"] == 6
    assert epist_counts["PROVISIONAL_NEGATIVE"] == 22
    assert epist_counts["PROVISIONAL_HEURISTIC"] == 17
    assert epist_counts["EMPIRICAL_DEFECT"] == 5

    # Enforce via validator
    res = EpistemologicalMetadataEnforcer.validate_all_cases(cases, strict_raise=True)
    assert res["is_valid"] is True
    assert res["error_count"] == 0

    # Explicit check on human_verified flag
    for c in cases:
        assert c["metadata"]["human_verified"] is False, f"Fabrication violation: {c['case_id']} has human_verified=True"


# ==============================================================================
# 4. DUPLICATE EVIDENCE RATIO (CONDITION 2)
# ==============================================================================
def test_batch_01_duplicate_evidence_ratio(batch_01_data):
    """Verifies that duplicate cases satisfy >= 70% confirmed municipal threshold (actual: 100%)."""
    cases = batch_01_data.get("cases", [])
    dup_res = DuplicateEvidenceAuditor.audit_duplicate_cases(cases, min_ratio=0.70, strict_raise=True)
    assert dup_res["status"] == "PASS"
    assert dup_res["total_duplicates"] == 6
    assert dup_res["confirmed_municipal_count"] == 6
    assert dup_res["confirmed_ratio"] == 1.0


# ==============================================================================
# 5. NOVEL INCIDENT SODA SPATIAL VERIFICATION (CONDITION 1)
# ==============================================================================
def test_batch_01_novelty_verification_metadata(batch_01_data):
    """Verifies that all 22 NOVEL_INCIDENT cases have complete SODA spatial verification metadata."""
    cases = batch_01_data.get("cases", [])
    novel_cases = [c for c in cases if c["modality_type"] == "NOVEL_INCIDENT"]
    assert len(novel_cases) == 22

    for c in novel_cases:
        meta = c["metadata"]
        assert meta["annotation_type"] in ["soda_spatial_novelty_query", "isolated_spatial_query"]
        assert meta["ground_truth_epistemology"] == "PROVISIONAL_NEGATIVE"

        v = meta.get("novelty_verification") or meta.get("source_record_snapshot", {}).get("spatial_novelty_verification")
        assert v is not None, f"Missing novelty verification in {c['case_id']}"
        assert v["radius_m"] == 500.0
        assert v["days_window"] == 30
        assert "soda_query_where" in v
        assert "query_url" in v
        assert "retrieval_timestamp" in v
        assert "target_category" in v
        assert "raw_candidates_count" in v
        assert "conflicting_records_count" in v
        assert "compatible_category_count" in v
        assert "unrelated_category_count" in v


# ==============================================================================
# 6. CANONICAL CATEGORY TAXONOMY & CO-LOCATED REGRESSION (CONDITION 5)
# ==============================================================================
def test_batch_01_canonical_categories(batch_01_data):
    """Verifies that all categories belong to the 7 canonical municipal categories."""
    cases = batch_01_data.get("cases", [])
    for c in cases:
        cat = c["target_report"]["category"]
        assert cat in CANONICAL_CATEGORIES, f"Non-canonical category {cat} in {c['case_id']}"
        assert c["ground_truth"]["expected_classification"]["category"] == cat


def test_batch_01_remediated_categories(batch_01_data):
    """Verifies remediation of defective categories in CE-COL-0205, CE-COL-0207, and CE-COL-0209."""
    cases_by_id = {c["case_id"]: c for c in batch_01_data.get("cases", [])}

    # CE-COL-0205: SF Graffiti -> 'other' (was 'roads')
    c205 = cases_by_id["CE-COL-0205"]
    assert c205["target_report"]["category"] == "other"
    assert c205["ground_truth"]["expected_classification"]["category"] == "other"

    # CE-COL-0207: NYC Blocked Driveway -> 'other' (was 'roads')
    c207 = cases_by_id["CE-COL-0207"]
    assert c207["target_report"]["category"] == "other"
    assert c207["ground_truth"]["expected_classification"]["category"] == "other"

    # CE-COL-0209: NYC Leaking Hydrant -> 'water' (was 'roads')
    c209 = cases_by_id["CE-COL-0209"]
    assert c209["target_report"]["category"] == "water"
    assert c209["ground_truth"]["expected_classification"]["category"] == "water"


def test_co_located_dynamic_taxonomy_enforcement(batch_01_data):
    """Verifies that all co-located cases dynamically derive their category from raw source records."""
    from pipeline_hardening import CanonicalCategoryTaxonomy
    cases = batch_01_data.get("cases", [])
    col_cases = [c for c in cases if c["modality_type"] == "DIFFERENT_ISSUE_SAME_LOCATION"]
    assert len(col_cases) == 9

    for c in col_cases:
        portal = c["metadata"]["portal_dataset_id"]
        raw = c["metadata"]["source_record_snapshot"]
        if portal == "v6vf-nfxy":
            expected = CanonicalCategoryTaxonomy.map_chicago(raw.get("sr_type")).category
        elif portal == "vw6y-z8j6":
            expected = CanonicalCategoryTaxonomy.map_sf(raw.get("service_name"), raw.get("service_subtype") or raw.get("service_details")).category
        elif portal == "erm2-nwe9":
            expected = CanonicalCategoryTaxonomy.map_nyc(raw.get("complaint_type"), raw.get("descriptor")).category
        else:
            pytest.fail(f"Unknown portal {portal}")

        actual = c["target_report"]["category"]
        assert actual == expected, f"Bypass detected in {c['case_id']}: expected {expected}, got {actual}"
        assert c["ground_truth"]["expected_classification"]["category"] == expected


# ==============================================================================
# 7. FULL-CONTEXT GEOGRAPHIC ISOLATION (CONDITION 3)
# ==============================================================================
def test_batch_01_internal_geographic_isolation(batch_01_data):
    """Verifies internal cross-partition minimum distance >= 2000.0m."""
    cases = batch_01_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        cases, min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


def test_batch_01_cross_benchmark_isolation_pilot_40(batch_01_data):
    """Verifies cross-partition isolation >= 2000.0m combined with Pilot 40."""
    with open(PILOT_40_PATH, "r", encoding="utf-8") as f:
        pilot_40_data = json.load(f)

    combined = batch_01_data.get("cases", []) + pilot_40_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


def test_batch_01_cross_benchmark_isolation_pilot_100(batch_01_data):
    """Verifies cross-partition isolation >= 2000.0m between Batch 01 and Pilot 100."""
    with open(PILOT_100_PATH, "r", encoding="utf-8") as f:
        pilot_100_data = json.load(f)

    is_valid, min_d, violations = FullContextGeographicValidator.validate_bipartite_isolation(
        batch_01_data.get("cases", []), pilot_100_data.get("cases", []),
        min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


# ==============================================================================
# 8. BASELINE DATASET IMMUTABILITY / NON-REGRESSION
# ==============================================================================
def test_baseline_dataset_hashes_unchanged():
    """Guarantees that Pilot 100 and Pilot 40 have not been modified or corrupted."""
    with open(PILOT_100_PATH, "rb") as f:
        actual_100 = hashlib.sha256(f.read()).hexdigest()
    assert actual_100 == EXPECTED_100_HASH, f"Pilot 100 modified! Expected {EXPECTED_100_HASH}, got {actual_100}"

    with open(PILOT_40_PATH, "rb") as f:
        actual_40 = hashlib.sha256(f.read()).hexdigest()
    assert actual_40 == EXPECTED_40_HASH, f"Pilot 40 modified! Expected {EXPECTED_40_HASH}, got {actual_40}"

