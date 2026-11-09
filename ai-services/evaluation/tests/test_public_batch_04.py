"""
CivicSense Phase 5.2B.6: Automated Test Suite for Batch 04 (50 Records)
Validates all scientific hardening criteria for the 50 real municipal grievance records in Batch 04:
1. JSON Schema Draft-07 compliance.
2. Exact case count (50) and unique case IDs (0401-0424, non-overlapping with prior batches).
3. Source distribution (Chicago: 20, SF: 15, NYC: 15).
4. Mandatory partition distribution: 22 dev, 4 calibration, 24 held_out_test.
5. Modality breakdown across 5 public modalities.
6. Epistemological metadata integrity and anti-fabrication (human_verified: false across 100%).
7. Duplicate evidence ratio (100% confirmed municipal parent-child linkage, >= 70% requirement).
8. Novel incident category-aware SODA spatial verification metadata completeness.
9. Canonical 7-category taxonomy compliance.
10. Dynamic taxonomy enforcement on all co-located cases.
11. Full-context geographic isolation (>= 2000.0m) internally, combined with Batch 03, Batch 02, Batch 01, Pilot 40, and Pilot 100.
12. Baseline immutability / non-regression of Batch 03, Batch 02, Batch 01, Pilot 40, and Pilot 100.
13. Cumulative benchmark partition distribution across Batch 01 + Batch 02 + Batch 03 + Batch 04 (200 cases: 80 dev, 40 calibration, 80 held_out_test).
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

BATCH_04_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_04_50.json")
SCHEMA_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_04_schema.json")
BATCH_03_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_03_50.json")
BATCH_02_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_02_50.json")
BATCH_01_PATH = os.path.join(DATASET_DIR, "civic_eval_public_batch_01_50.json")
PILOT_40_PATH = os.path.join(DATASET_DIR, "civic_eval_public_pilot_40.json")
PILOT_100_PATH = os.path.join(DATASET_DIR, "civic_eval_pilot_100.json")

EXPECTED_BATCH_03_HASH = "33250a72fee29f719471fe8d99beb18e126e31e8fc04473d8d7b45ec41560e7d"
EXPECTED_BATCH_02_HASH = "a61820f4084d70c917fbbb7e93309b46f47b665842f75cef306c4effeed7dec7"
EXPECTED_BATCH_01_HASH = "cbf2742bdef6bf9642bf8c172fbb4ce280838d216365473ab7e2f65cba2101cf"
EXPECTED_PILOT_40_HASH = "fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9"
EXPECTED_PILOT_100_HASH = "ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19"


@pytest.fixture(scope="module")
def batch_04_data():
    assert os.path.exists(BATCH_04_PATH), f"Batch 04 dataset not found at {BATCH_04_PATH}"
    with open(BATCH_04_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


@pytest.fixture(scope="module")
def schema_data():
    assert os.path.exists(SCHEMA_PATH), f"Schema file not found at {SCHEMA_PATH}"
    with open(SCHEMA_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


# ==============================================================================
# 1. SCHEMA & STRUCTURE VALIDATION
# ==============================================================================
def test_batch_04_json_schema(batch_04_data, schema_data):
    """Verifies that Batch 04 strictly conforms to Draft-07 JSON Schema."""
    jsonschema.validate(instance=batch_04_data, schema=schema_data)


def test_batch_04_case_count_and_uniqueness(batch_04_data):
    """Verifies exact case count of 50 and global uniqueness of case IDs."""
    cases = batch_04_data.get("cases", [])
    assert len(cases) == 50
    assert batch_04_data.get("case_count") == 50

    case_ids = [c["case_id"] for c in cases]
    assert len(case_ids) == len(set(case_ids)), "Duplicate case IDs found in Batch 04"

    for cid in case_ids:
        num_part = int(cid.split("-")[-1])
        assert num_part >= 401, f"Case ID {cid} overlaps with previous batch ranges"


# ==============================================================================
# 2. SOURCE & MANDATORY PARTITION DISTRIBUTION
# ==============================================================================
def test_batch_04_source_distribution(batch_04_data):
    """Verifies source quotas: Chicago: 20, SF: 15, NYC: 15."""
    dist = batch_04_data.get("source_distribution", {})
    assert dist.get("Chicago 311 (v6vf-nfxy)") == 20
    assert dist.get("San Francisco 311 (vw6y-z8j6)") == 15
    assert dist.get("NYC 311 (erm2-nwe9)") == 15

    cases = batch_04_data.get("cases", [])
    chicago_cases = [c for c in cases if c["metadata"]["portal_dataset_id"] == "v6vf-nfxy"]
    sf_cases = [c for c in cases if c["metadata"]["portal_dataset_id"] == "vw6y-z8j6"]
    nyc_cases = [c for c in cases if c["metadata"]["portal_dataset_id"] == "erm2-nwe9"]

    assert len(chicago_cases) == 20
    assert len(sf_cases) == 15
    assert len(nyc_cases) == 15


def test_batch_04_mandatory_partition_allocation(batch_04_data):
    """Verifies mandatory partition split: dev=22, calibration=4, held_out_test=24."""
    cases = batch_04_data.get("cases", [])
    part_counts = Counter(c["dataset_partition"] for c in cases)
    assert part_counts["dev"] == 22, f"Expected 22 dev cases, got {part_counts['dev']}"
    assert part_counts["calibration"] == 4, f"Expected 4 calibration cases, got {part_counts['calibration']}"
    assert part_counts["held_out_test"] == 24, f"Expected 24 held_out_test cases, got {part_counts['held_out_test']}"
    assert sum(part_counts.values()) == 50


def test_batch_04_modality_distribution(batch_04_data):
    """Verifies modality breakdown: 6 duplicate, 21 novel, 10 co-located, 8 ambiguous, 5 null coords."""
    cases = batch_04_data.get("cases", [])
    mod_counts = Counter(c["modality_type"] for c in cases)
    assert mod_counts["CLEAR_DUPLICATE"] == 6
    assert mod_counts["NOVEL_INCIDENT"] == 21
    assert mod_counts["DIFFERENT_ISSUE_SAME_LOCATION"] == 10
    assert mod_counts["AMBIGUOUS_SIMILARITY"] == 8
    assert mod_counts["LOCATION_DEFECT"] == 5
    assert sum(mod_counts.values()) == 50


# ==============================================================================
# 3. EPISTEMOLOGICAL METADATA & ANTI-FABRICATION
# ==============================================================================
def test_batch_04_epistemological_tiers(batch_04_data):
    """Verifies 4-tier epistemology and enforces human_verified: false across 100%."""
    cases = batch_04_data.get("cases", [])
    epist_counts = Counter(c["metadata"]["ground_truth_epistemology"] for c in cases)
    assert epist_counts["CONFIRMED_MUNICIPAL"] == 6
    assert epist_counts["PROVISIONAL_NEGATIVE"] == 21
    assert epist_counts["PROVISIONAL_HEURISTIC"] == 18
    assert epist_counts["EMPIRICAL_DEFECT"] == 5

    res = EpistemologicalMetadataEnforcer.validate_all_cases(cases, strict_raise=True)
    assert res["is_valid"] is True
    assert res["error_count"] == 0

    for c in cases:
        assert c["metadata"]["human_verified"] is False, f"Fabrication violation: {c['case_id']} has human_verified=True"


# ==============================================================================
# 4. DUPLICATE & NOVELTY AUDIT
# ==============================================================================
def test_batch_04_duplicate_evidence_ratio(batch_04_data):
    """Verifies that duplicate cases have 100% confirmed municipal parent-child linkage."""
    cases = batch_04_data.get("cases", [])
    dup_res = DuplicateEvidenceAuditor.audit_duplicate_cases(cases, min_ratio=0.70, strict_raise=True)
    assert dup_res["status"] == "PASS"
    assert dup_res["confirmed_ratio"] >= 0.70
    assert dup_res["confirmed_municipal_count"] == 6
    assert len(dup_res["invalid_claims"]) == 0


def test_batch_04_novelty_verification_metadata(batch_04_data):
    """Verifies that all 21 NOVEL_INCIDENT cases have complete live SODA verification metadata."""
    cases = batch_04_data.get("cases", [])
    novel_cases = [c for c in cases if c["modality_type"] == "NOVEL_INCIDENT"]
    assert len(novel_cases) == 21

    for c in novel_cases:
        meta = c["metadata"]
        assert meta["ground_truth_epistemology"] == "PROVISIONAL_NEGATIVE"
        assert meta["label_confidence_tier"] == "MEDIUM_PROVISIONAL"
        v_meta = meta.get("novelty_verification")
        assert v_meta is not None
        assert v_meta.get("radius_m") == 500.0
        assert v_meta.get("days_window") == 30
        assert v_meta.get("query_url") is not None
        assert "retrieval_timestamp" in v_meta


# ==============================================================================
# 5. CANONICAL CATEGORY TAXONOMY
# ==============================================================================
def test_batch_04_canonical_categories(batch_04_data):
    """Verifies that all cases use categories strictly from the canonical set."""
    cases = batch_04_data.get("cases", [])
    for c in cases:
        target_cat = c["target_report"]["category"]
        gt_cat = c["ground_truth"]["expected_classification"]["category"]
        assert target_cat in CANONICAL_CATEGORIES
        assert gt_cat in CANONICAL_CATEGORIES
        assert target_cat == gt_cat


def test_batch_04_co_located_dynamic_taxonomy_enforcement(batch_04_data):
    """Verifies that co-located cases map both target and candidate via dynamic taxonomy."""
    cases = batch_04_data.get("cases", [])
    col_cases = [c for c in cases if c["modality_type"] == "DIFFERENT_ISSUE_SAME_LOCATION"]
    assert len(col_cases) == 10

    for c in col_cases:
        t_cat = c["target_report"]["category"]
        cand_cat = c["active_context"]["active_incidents"][0]["category"]
        assert t_cat != cand_cat, f"Co-located case {c['case_id']} has identical categories {t_cat}"
        assert c["ground_truth"]["physical_relationship"] == "DIFFERENT_INCIDENT"
        assert c["ground_truth"]["expected_proposals_created"] == 1


# ==============================================================================
# 6. FULL-CONTEXT GEOGRAPHIC ISOLATION (>= 2,000m)
# ==============================================================================
def test_batch_04_internal_geographic_isolation(batch_04_data):
    """Verifies that all cross-partition pairs in Batch 04 are >= 2,000m apart."""
    cases = batch_04_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        cases, min_distance_m=2000.0, strict_raise=False
    )
    assert is_valid is True, f"Internal isolation violated: {violations}"
    assert min_d >= 2000.0


def test_batch_04_cross_benchmark_isolation_batch_03(batch_04_data):
    """Verifies that Batch 04 combined with Batch 03 maintains >= 2,000m isolation."""
    assert os.path.exists(BATCH_03_PATH)
    with open(BATCH_03_PATH, "r", encoding="utf-8") as f:
        b3_data = json.load(f)

    combined = batch_04_data.get("cases", []) + b3_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=False
    )
    assert is_valid is True, f"Batch 04 + Batch 03 isolation violated: {violations}"
    assert min_d >= 2000.0


def test_batch_04_cross_benchmark_isolation_batch_02(batch_04_data):
    """Verifies that Batch 04 combined with Batch 02 maintains >= 2,000m isolation."""
    assert os.path.exists(BATCH_02_PATH)
    with open(BATCH_02_PATH, "r", encoding="utf-8") as f:
        b2_data = json.load(f)

    combined = batch_04_data.get("cases", []) + b2_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=False
    )
    assert is_valid is True, f"Batch 04 + Batch 02 isolation violated: {violations}"
    assert min_d >= 2000.0


def test_batch_04_cross_benchmark_isolation_batch_01(batch_04_data):
    """Verifies that Batch 04 combined with Batch 01 maintains >= 2,000m isolation."""
    assert os.path.exists(BATCH_01_PATH)
    with open(BATCH_01_PATH, "r", encoding="utf-8") as f:
        b1_data = json.load(f)

    combined = batch_04_data.get("cases", []) + b1_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=False
    )
    assert is_valid is True, f"Batch 04 + Batch 01 isolation violated: {violations}"
    assert min_d >= 2000.0


def test_batch_04_cross_benchmark_isolation_pilot_40(batch_04_data):
    """Verifies that Batch 04 combined with Pilot 40 maintains >= 2,000m isolation."""
    assert os.path.exists(PILOT_40_PATH)
    with open(PILOT_40_PATH, "r", encoding="utf-8") as f:
        p40_data = json.load(f)

    combined = batch_04_data.get("cases", []) + p40_data.get("cases", [])
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        combined, min_distance_m=2000.0, strict_raise=False
    )
    assert is_valid is True, f"Batch 04 + Pilot 40 isolation violated: {violations}"
    assert min_d >= 2000.0


def test_batch_04_cross_benchmark_isolation_pilot_100(batch_04_data):
    """Verifies bipartite isolation between Batch 04 and Pilot 100."""
    assert os.path.exists(PILOT_100_PATH)
    with open(PILOT_100_PATH, "r", encoding="utf-8") as f:
        p100_data = json.load(f)

    is_valid, min_d, violations = FullContextGeographicValidator.validate_bipartite_isolation(
        batch_04_data.get("cases", []), p100_data.get("cases", []),
        min_distance_m=2000.0, strict_raise=False
    )
    assert is_valid is True
    assert min_d >= 2000.0


# ==============================================================================
# 7. BASELINE IMMUTABILITY & CUMULATIVE REBALANCING
# ==============================================================================
def test_all_baseline_dataset_hashes_unchanged():
    """Verifies that baseline datasets maintain strictly unchanged SHA-256 hashes."""
    for path, expected_hash, name in [
        (BATCH_03_PATH, EXPECTED_BATCH_03_HASH, "Batch 03"),
        (BATCH_02_PATH, EXPECTED_BATCH_02_HASH, "Batch 02"),
        (BATCH_01_PATH, EXPECTED_BATCH_01_HASH, "Batch 01"),
        (PILOT_40_PATH, EXPECTED_PILOT_40_HASH, "Pilot 40"),
        (PILOT_100_PATH, EXPECTED_PILOT_100_HASH, "Pilot 100")
    ]:
        assert os.path.exists(path), f"{name} file not found at {path}"
        with open(path, "rb") as f:
            computed_hash = hashlib.sha256(f.read()).hexdigest()
        assert computed_hash == expected_hash, f"Immutability violation for {name}! Hash changed to {computed_hash}"


def test_cumulative_benchmark_partition_progression(batch_04_data):
    """Verifies cumulative benchmark progression across Batch 01 + Batch 02 + Batch 03 + Batch 04 (200 cases: 80 dev, 40 calibration, 80 held_out_test)."""
    with open(BATCH_01_PATH, "r", encoding="utf-8") as f:
        b1_cases = json.load(f)["cases"]
    with open(BATCH_02_PATH, "r", encoding="utf-8") as f:
        b2_cases = json.load(f)["cases"]
    with open(BATCH_03_PATH, "r", encoding="utf-8") as f:
        b3_cases = json.load(f)["cases"]

    b4_cases = batch_04_data.get("cases", [])
    total_cases = b1_cases + b2_cases + b3_cases + b4_cases
    assert len(total_cases) == 200

    cum_parts = Counter(c["dataset_partition"] for c in total_cases)
    assert cum_parts["dev"] == 80, f"Expected 80 cumulative dev cases, got {cum_parts['dev']}"
    assert cum_parts["calibration"] == 40, f"Expected 40 cumulative calibration cases, got {cum_parts['calibration']}"
    assert cum_parts["held_out_test"] == 80, f"Expected 80 cumulative held_out_test cases, got {cum_parts['held_out_test']}"

