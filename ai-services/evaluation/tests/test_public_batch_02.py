"""
CivicSense Phase 5.2B.4: Automated Test Suite for Batch 02 (50 Records)
Validates all scientific hardening criteria for the 50 real municipal grievance records in Batch 02:
1. JSON Schema Draft-07 compliance.
2. Exact case count (50) and unique case IDs (0251-0272, non-overlapping with Batch 01, Pilot 40, and Pilot 100).
3. Source distribution (Chicago: 20, SF: 15, NYC: 15).
4. Mandatory partition distribution: 20 dev (40%), 10 calibration (20%), 20 held_out_test (40%).
5. Modality breakdown across 5 public modalities.
6. Epistemological metadata integrity and anti-fabrication (human_verified: false across 100%).
7. Duplicate evidence ratio (100% confirmed municipal parent-child linkage, >= 70% requirement).
8. Novel incident category-aware SODA spatial verification metadata completeness.
9. Canonical 7-category taxonomy compliance.
10. Dynamic taxonomy enforcement on all co-located cases.
11. Full-context geographic isolation (>= 2000.0m) internally, combined with Batch 01, combined with Pilot 40, and bipartite with Pilot 100.
12. Baseline immutability / non-regression of Batch 01, Pilot 40, and Pilot 100.
13. Cumulative benchmark partition distribution across Batch 01 + Batch 02 (100 cases).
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
    EpistemologicalMetadataEnforcer, CanonicalCategoryTaxonomy,
    CANONICAL_CATEGORIES, EPISTEMOLOGICAL_TIERS, CONFIDENCE_TIERS
)

BATCH_02_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_02_50.json")
SCHEMA_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_02_schema.json")
BATCH_01_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_01_50.json")
PILOT_40_PATH = os.path.join(DATASET_DIR, "civic_eval_public_pilot_40.json")
PILOT_100_PATH = os.path.join(DATASET_DIR, "civic_eval_pilot_100.json")

EXPECTED_BATCH_01_HASH = "cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf"
EXPECTED_PILOT_40_HASH = "fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9"
EXPECTED_PILOT_100_HASH = "ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19"


@pytest.fixture(scope="module")
def batch_02_data():
    assert os.path.exists(BATCH_02_PATH), f"Batch 02 dataset not found at {BATCH_02_PATH}"
    with open(BATCH_02_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def schema_data():
    assert os.path.exists(SCHEMA_PATH), f"Schema file not found at {SCHEMA_PATH}"
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


# ==============================================================================
# 1. SCHEMA & STRUCTURE VALIDATION
# ==============================================================================
def test_batch_02_json_schema(batch_02_data, schema_data):
    """Verifies that Batch 02 strictly conforms to Draft-07 JSON Schema."""
    jsonschema.validate(instance=batch_02_data, schema=schema_data)


def test_batch_02_case_count_and_uniqueness(batch_02_data):
    """Verifies exact case count of 50 and global uniqueness of case IDs."""
    cases = batch_02_data.get("cases", [])
    assert len(cases) == 50
    assert batch_02_data.get("case_count") == 50

    case_ids = [c["case_id"] for c in cases]
    assert len(case_ids) == len(set(case_ids)), "Duplicate case IDs found in Batch 02"

    # Verify ID range non-overlapping with Pilot 100 (0001-0100), Pilot 40 (0101-0140), and Batch 01 (0201-0222)
    for cid in case_ids:
        num_part = int(cid.split("-")[-1])
        assert num_part >= 251, f"Case ID {cid} overlaps with previous batch ranges"


# ==============================================================================
# 2. SOURCE & MANDATORY PARTITION DISTRIBUTION
# ==============================================================================
def test_batch_02_source_distribution(batch_02_data):
    """Verifies source quotas: Chicago: 20, SF: 15, NYC: 15."""
    dist = batch_02_data.get("source_distribution", {})
    assert dist.get("Chicago 311 (v6vf-nfxy)") == 20
    assert dist.get("San Francisco 311 (vw6y-z8j6)") == 15
    assert dist.get("NYC 311 (erm2-nwe9)") == 15

    cases = batch_02_data.get("cases", [])
    chicago_cases = [c for c in cases if c["metadata"]["portal_dataset_id"] == "v6vf-nfxy"]
    sf_cases = [c for c in cases if c["metadata"]["portal_dataset_id"] == "vw6y-z8j6"]
    nyc_cases = [c for c in cases if c["metadata"]["portal_dataset_id"] == "erm2-nwe9"]

    assert len(chicago_cases) == 20
    assert len(sf_cases) == 15
    assert len(nyc_cases) == 15


def test_batch_02_mandatory_partition_allocation(batch_02_data):
    """Verifies mandatory partition split: dev=20 (40%), calibration=10 (20%), held_out_test=20 (40%)."""
    cases = batch_02_data.get("cases", [])
    part_counts = Counter(c["dataset_partition"] for c in cases)
    assert part_counts["dev"] == 20, f"Expected 20 dev cases, got {part_counts['dev']}"
    assert part_counts["calibration"] == 10, f"Expected 10 calibration cases, got {part_counts['calibration']}"
    assert part_counts["held_out_test"] == 20, f"Expected 20 held_out_test cases, got {part_counts['held_out_test']}"
    assert sum(part_counts.values()) == 50


def test_batch_02_modality_distribution(batch_02_data):
    """Verifies modality breakdown: 6 duplicate, 22 novel, 9 co-located, 8 ambiguous, 5 null coords."""
    cases = batch_02_data.get("cases", [])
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
def test_batch_02_epistemological_tiers(batch_02_data):
    """Verifies 4-tier epistemology and enforces human_verified: false across 100%."""
    cases = batch_02_data.get("cases", [])
    epist_counts = Counter(c["metadata"]["ground_truth_epistemology"] for c in cases)
    assert epist_counts["CONFIRMED_MUNICIPAL"] == 6
    assert epist_counts["PROVISIONAL_NEGATIVE"] == 22
    assert epist_counts["PROVISIONAL_HEURISTIC"] == 17
    assert epist_counts["EMPIRICAL_DEFECT"] == 5

    res = EpistemologicalMetadataEnforcer.validate_all_cases(cases, strict_raise=True)
    assert res["is_valid"] is True
    assert res["error_count"] == 0

    for c in cases:
        assert c["metadata"]["human_verified"] is False, f"Fabrication violation: {c['case_id']} has human_verified=True"


# ==============================================================================
# 4. DUPLICATE EVIDENCE RATIO (CONDITION 2)
# ==============================================================================
def test_batch_02_duplicate_evidence_ratio(batch_02_data):
    """Verifies that duplicate cases satisfy >= 70% confirmed municipal threshold (actual: 100%)."""
    cases = batch_02_data.get("cases", [])
    dup_res = DuplicateEvidenceAuditor.audit_duplicate_cases(cases, min_ratio=0.70, strict_raise=True)
    assert dup_res["status"] == "PASS"
    assert dup_res["total_duplicates"] == 6
    assert dup_res["confirmed_municipal_count"] == 6
    assert dup_res["confirmed_ratio"] == 1.0


# ==============================================================================
# 5. NOVEL INCIDENT CATEGORY-AWARE VERIFICATION METADATA (CONDITION 1)
# ==============================================================================
def test_batch_02_novelty_verification_metadata(batch_02_data):
    """Verifies that all 22 NOVEL_INCIDENT cases have complete category-aware SODA spatial verification metadata."""
    cases = batch_02_data.get("cases", [])
    novel_cases = [c for c in cases if c["modality_type"] == "NOVEL_INCIDENT"]
    assert len(novel_cases) == 22

    for c in novel_cases:
        meta = c["metadata"]
        assert meta["annotation_type"] in ["soda_spatial_novelty_query", "isolated_spatial_query"]
        assert meta["ground_truth_epistemology"] == "PROVISIONAL_NEGATIVE"

        v = meta.get("novelty_verification")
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
# 6. CANONICAL CATEGORY TAXONOMY & DYNAMIC MAPPING (CONDITION 5)
# ==============================================================================
def test_batch_02_canonical_categories(batch_02_data):
    """Verifies that all categories belong to the 7 canonical municipal categories."""
    cases = batch_02_data.get("cases", [])
    for c in cases:
        cat = c["target_report"]["category"]
        assert cat in CANONICAL_CATEGORIES, f"Non-canonical category {cat} in {c['case_id']}"
        assert c["ground_truth"]["expected_classification"]["category"] == cat


def test_batch_02_co_located_dynamic_taxonomy_enforcement(batch_02_data):
    """Verifies that all 9 co-located cases dynamically derive their category from raw source records."""
    cases = batch_02_data.get("cases", [])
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
def test_batch_02_internal_geographic_isolation(batch_02_data):
    """Verifies internal cross-partition minimum distance >= 2000.0m."""
    cases = batch_02_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        cases, min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


def test_batch_02_cross_benchmark_isolation_batch_01(batch_02_data):
    """Verifies cross-partition isolation >= 2000.0m combined with Batch 01."""
    with open(BATCH_01_PATH, "r", encoding="utf-8") as f:
        b1_data = json.load(f)

    combined = batch_02_data.get("cases", []) + b1_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


def test_batch_02_cross_benchmark_isolation_pilot_40(batch_02_data):
    """Verifies cross-partition isolation >= 2000.0m combined with Pilot 40."""
    with open(PILOT_40_PATH, "r", encoding="utf-8") as f:
        p40_data = json.load(f)

    combined = batch_02_data.get("cases", []) + p40_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


def test_batch_02_cross_benchmark_isolation_pilot_100(batch_02_data):
    """Verifies cross-partition isolation >= 2000.0m between Batch 02 and Pilot 100."""
    with open(PILOT_100_PATH, "r", encoding="utf-8") as f:
        p100_data = json.load(f)

    is_valid, min_d, violations = FullContextGeographicValidator.validate_bipartite_isolation(
        batch_02_data.get("cases", []), p100_data.get("cases", []),
        min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert min_d >= 2000.0
    assert len(violations) == 0


# ==============================================================================
# 8. BASELINE DATASET IMMUTABILITY / NON-REGRESSION
# ==============================================================================
def test_all_baseline_dataset_hashes_unchanged():
    """Guarantees that Batch 01, Pilot 40, and Pilot 100 remain cryptographically immutable."""
    with open(BATCH_01_PATH, "rb") as f:
        actual_b1 = hashlib.sha256(f.read()).hexdigest()
    assert actual_b1 == EXPECTED_BATCH_01_HASH, f"Batch 01 modified! Expected {EXPECTED_BATCH_01_HASH}, got {actual_b1}"

    with open(PILOT_40_PATH, "rb") as f:
        actual_40 = hashlib.sha256(f.read()).hexdigest()
    assert actual_40 == EXPECTED_PILOT_40_HASH, f"Pilot 40 modified! Expected {EXPECTED_PILOT_40_HASH}, got {actual_40}"

    with open(PILOT_100_PATH, "rb") as f:
        actual_100 = hashlib.sha256(f.read()).hexdigest()
    assert actual_100 == EXPECTED_PILOT_100_HASH, f"Pilot 100 modified! Expected {EXPECTED_PILOT_100_HASH}, got {actual_100}"


# ==============================================================================
# 9. CUMULATIVE BENCHMARK PARTITION PROGRESSION
# ==============================================================================
def test_cumulative_benchmark_partition_progression(batch_02_data):
    """Verifies cumulative partition distribution across Batch 01 + Batch 02 (100 records)."""
    with open(BATCH_01_PATH, "r", encoding="utf-8") as f:
        b1_data = json.load(f)

    all_100_cases = b1_data.get("cases", []) + batch_02_data.get("cases", [])
    assert len(all_100_cases) == 100

    cum_parts = Counter(c["dataset_partition"] for c in all_100_cases)
    assert cum_parts["dev"] == 37        # 17 (B1) + 20 (B2) = 37 (37.0%)
    assert cum_parts["calibration"] == 27 # 17 (B1) + 10 (B2) = 27 (27.0%)
    assert cum_parts["held_out_test"] == 36 # 16 (B1) + 20 (B2) = 36 (36.0%)
    assert sum(cum_parts.values()) == 100

