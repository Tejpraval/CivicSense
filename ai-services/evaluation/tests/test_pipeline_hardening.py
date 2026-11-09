"""
CivicSense Phase 5.2B.2.2: Hardened Research Pipeline Test Suite
Verifies the five mandatory conditions from Phase 5.2B.2.1 Ground-Truth & Licensing Audit:
1. SODA Spatial Radius Verification (500m / 30-day window) for Novel Incidents.
2. Duplicate Evidence Prioritization (Chicago parent-child >= 70% requirement).
3. Full-Context Geographic Isolation Enforcement (Target, Candidate, Incident across partitions >= 2000m).
4. Four-Tier Epistemological Metadata & Anti-Fabrication Enforcement.
5. Canonical Seven-Category Municipal Taxonomy Mapping & Ambiguity Documentation.
6. Dataset Non-Regression (CivicEval-100 and CivicEval-40 unchanged).
"""

import os
import sys
import json
import copy
import hashlib
import pytest

TEST_DIR = os.path.dirname(os.path.abspath(__file__))
EVAL_DIR = os.path.dirname(TEST_DIR)
SCRIPTS_DIR = os.path.join(EVAL_DIR, "scripts")
DATASET_DIR = os.path.join(EVAL_DIR, "dataset")

if SCRIPTS_DIR not in sys.path:
    sys.path.insert(0, SCRIPTS_DIR)

from pipeline_hardening import (
    NovelIncidentVerifier, NoveltyVerificationError,
    DuplicateEvidenceAuditor, DuplicateEvidenceRatioError,
    FullContextGeographicValidator, GeographicIsolationViolationError,
    EpistemologicalMetadataEnforcer, EpistemologicalMetadataError, FabricatedHumanVerificationError,
    CanonicalCategoryTaxonomy, CANONICAL_CATEGORIES, EPISTEMOLOGICAL_TIERS, CONFIDENCE_TIERS
)

PUBLIC_PILOT_PATH = os.path.join(DATASET_DIR, "civic_eval_public_pilot_40.json")
PILOT_100_PATH = os.path.join(DATASET_DIR, "civic_eval_pilot_100.json")

EXPECTED_100_HASH = "ded93bf211eac4d45d778df8c788cc17fa162c25623352e20217ebb142bf9c19"
EXPECTED_40_HASH = "fa86e79820026437771a39d1b470e8b1e1b43b4f4960bb7f25634c96f4e4f1d9"


@pytest.fixture(scope="module")
def public_pilot_data():
    with open(PUBLIC_PILOT_PATH, "r", encoding="utf-8") as f:
        return json.load(f)


# ==============================================================================
# 1. NOVEL INCIDENT VERIFICATION TESTS
# ==============================================================================
def test_build_soda_query_all_portals():
    """Verify SODA query construction for Chicago, SF, and NYC with 500m radius and 30d window."""
    # Chicago
    q_url, where, s_str, e_str = NovelIncidentVerifier.build_soda_query(
        "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z", radius_m=500.0, days_window=30
    )
    assert "within_circle(location, 41.941400, -87.642300, 500.0)" in where
    assert "created_date between '2020-08-16T12:00:00' and '2020-09-15T12:00:00'" in where
    assert "data.cityofchicago.org" in q_url

    # SF
    q_url, where, s_str, e_str = NovelIncidentVerifier.build_soda_query(
        "San Francisco 311", 37.7599, -122.4148, "2020-05-31T08:00:00Z", radius_m=500.0, days_window=30
    )
    assert "within_circle(point, 37.759900, -122.414800, 500.0)" in where
    assert "requested_datetime between '2020-05-01T08:00:00' and '2020-05-31T08:00:00'" in where
    assert "data.sf.gov" in q_url

    # NYC
    q_url, where, s_str, e_str = NovelIncidentVerifier.build_soda_query(
        "NYC 311", 40.6782, -73.9442, "2020-01-31T10:00:00Z", radius_m=500.0, days_window=30
    )
    assert "within_circle(location, 40.678200, -73.944200, 500.0)" in where
    assert "created_date between '2020-01-01T10:00:00' and '2020-01-31T10:00:00'" in where
    assert "data.cityofnewyork.us" in q_url


def test_novelty_verification_positive():
    """Positive test: 0 conflicting records returned -> novelty verified."""
    mock_fetch = lambda url: []  # 0 records
    res = NovelIncidentVerifier.verify_novelty(
        "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
        target_id="SR-TGT-001", radius_m=500.0, days_window=30,
        fetch_fn=mock_fetch, strict_raise=True
    )
    assert res["verified"] is True
    assert res["conflicting_records_count"] == 0
    assert "retrieval_timestamp" in res
    assert res["radius_m"] == 500.0
    assert res["days_window"] == 30


def test_novelty_verification_negative_conflicts():
    """Negative test: conflicting records returned -> raises NoveltyVerificationError."""
    mock_fetch = lambda url: [
        {"sr_number": "SR-CONFLICT-01", "created_date": "2020-09-01T10:00:00"},
        {"sr_number": "SR-CONFLICT-02", "created_date": "2020-09-05T14:30:00"}
    ]
    with pytest.raises(NoveltyVerificationError) as exc_info:
        NovelIncidentVerifier.verify_novelty(
            "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
            target_id="SR-TGT-001", radius_m=500.0, days_window=30,
            fetch_fn=mock_fetch, strict_raise=True
        )
    assert "Novelty verification FAILED" in str(exc_info.value)
    assert "Found 2 conflicting records" in str(exc_info.value)


def test_novelty_verification_excludes_target_id():
    """Verify that the target record itself is not counted as a conflicting record."""
    mock_fetch = lambda url: [
        {"sr_number": "SR-TGT-001", "created_date": "2020-09-15T12:00:00"}
    ]
    res = NovelIncidentVerifier.verify_novelty(
        "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
        target_id="SR-TGT-001", radius_m=500.0, days_window=30,
        fetch_fn=mock_fetch, strict_raise=True
    )
    assert res["verified"] is True
    assert res["conflicting_records_count"] == 0


def test_category_aware_novelty_same_category_conflict():
    """Test 1: Same category nearby complaint -> conflict detected, not novel."""
    mock_fetch = lambda url: [
        {"sr_number": "SR-CONF-01", "sr_type": "Water On Street Complaint", "created_date": "2020-09-10T10:00:00"}
    ]
    res = NovelIncidentVerifier.verify_novelty(
        "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
        target_id="SR-TGT-001", target_category="water", radius_m=500.0, days_window=30,
        fetch_fn=mock_fetch, strict_raise=False
    )
    assert res["verified"] is False
    assert res["conflicting_records_count"] == 1
    assert res["compatible_category_count"] == 1
    assert res["unrelated_category_count"] == 0
    assert res["conflicting_records_summary"][0]["relationship"] == "EXACT_CATEGORY_MATCH"


def test_category_aware_novelty_compatible_cluster_conflict():
    """Test 2: Compatible category nearby complaint (drainage vs water) -> conflict detected, not novel."""
    mock_fetch = lambda url: [
        {"sr_number": "SR-DRAIN-01", "sr_type": "Sewer Cleaning Inspection Request", "created_date": "2020-09-10T10:00:00"}
    ]
    res = NovelIncidentVerifier.verify_novelty(
        "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
        target_id="SR-TGT-001", target_category="water", radius_m=500.0, days_window=30,
        fetch_fn=mock_fetch, strict_raise=False
    )
    assert res["verified"] is False
    assert res["conflicting_records_count"] == 1
    assert res["compatible_category_count"] == 1
    assert res["unrelated_category_count"] == 0
    assert res["conflicting_records_summary"][0]["relationship"] == "COMPATIBLE_DOMAIN_CLUSTER"


def test_category_aware_novelty_clearly_unrelated_category_passes():
    """Test 3: Clearly unrelated category nearby complaints (noise, parking vs water) -> ignored, novel verified!"""
    mock_fetch = lambda url: [
        {"unique_key": "NYC-NOISE-01", "complaint_type": "Noise - Residential", "descriptor": "Loud Music/Party", "created_date": "2020-09-10T10:00:00"},
        {"unique_key": "NYC-PARK-01", "complaint_type": "Blocked Driveway", "descriptor": "No Access", "created_date": "2020-09-12T11:00:00"}
    ]
    res = NovelIncidentVerifier.verify_novelty(
        "NYC 311", 40.6782, -73.9442, "2020-09-15T12:00:00Z",
        target_id="NYC-TGT-001", target_category="water", radius_m=500.0, days_window=30,
        fetch_fn=mock_fetch, strict_raise=True
    )
    assert res["verified"] is True
    assert res["conflicting_records_count"] == 0
    assert res["raw_candidates_count"] == 2
    assert res["unrelated_category_count"] == 2
    assert res["compatible_category_count"] == 0


def test_category_aware_novelty_missing_or_unmappable_category():
    """Test 4: Missing or unmappable category -> conservative conflict detected, not verified."""
    mock_fetch = lambda url: [
        {"unique_key": "NYC-UNMAPPED-01", "complaint_type": "Z_Unknown_Fictional_Inquiry", "descriptor": "None", "created_date": "2020-09-10T10:00:00"}
    ]
    res = NovelIncidentVerifier.verify_novelty(
        "NYC 311", 40.6782, -73.9442, "2020-09-15T12:00:00Z",
        target_id="NYC-TGT-001", target_category="roads", radius_m=500.0, days_window=30,
        fetch_fn=mock_fetch, strict_raise=False
    )
    assert res["verified"] is False
    assert res["conflicting_records_count"] == 1
    assert res["unmappable_category_count"] == 1
    assert res["conflicting_records_summary"][0]["relationship"] == "UNMAPPABLE_CONSERVATIVE_CONFLICT"


def test_category_aware_novelty_multiple_municipal_representations():
    """Test 5: Validates candidate mapping across Chicago, SF, and NYC municipal formats."""
    # Chicago
    chi_rec = {"sr_type": "Pothole in Street Complaint"}
    chi_tax = NovelIncidentVerifier.map_candidate_record("Chicago 311", chi_rec)
    assert chi_tax.category == "roads"

    # SF
    sf_rec = {"service_name": "Street and Sidewalk Cleaning", "service_subtype": "Bulky Items"}
    sf_tax = NovelIncidentVerifier.map_candidate_record("San Francisco 311", sf_rec)
    assert sf_tax.category == "garbage"

    # NYC
    nyc_rec = {"complaint_type": "Water System", "descriptor": "Hydrant Leaking"}
    nyc_tax = NovelIncidentVerifier.map_candidate_record("NYC 311", nyc_rec)
    assert nyc_tax.category == "water"

    # Compatibility cross-checks
    score, rel = NovelIncidentVerifier.evaluate_category_compatibility("roads", chi_tax.category)
    assert score == 1.0 and rel == "EXACT_CATEGORY_MATCH"

    score, rel = NovelIncidentVerifier.evaluate_category_compatibility("footpaths", chi_tax.category)
    assert score == 0.5 and rel == "COMPATIBLE_DOMAIN_CLUSTER"

    score, rel = NovelIncidentVerifier.evaluate_category_compatibility("water", chi_tax.category)
    assert score == 0.0 and rel == "UNRELATED_CROSS_DOMAIN"


def test_category_aware_novelty_query_failure_handling():
    """Test 6: Query failure or incomplete response handled gracefully without unhandled crashes."""
    import urllib.error
    mock_failing_fetch = lambda url: (_ for _ in ()).throw(urllib.error.URLError("Simulated connection timeout"))

    # When strict_raise is False, returns structured failure object
    res = NovelIncidentVerifier.verify_novelty(
        "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
        target_id="SR-TGT-001", target_category="water", radius_m=500.0, days_window=30,
        fetch_fn=mock_failing_fetch, strict_raise=False
    )
    assert res["verified"] is False
    assert res["query_status"] == "FAILED"
    assert "Simulated connection timeout" in res["query_error"]

    # When strict_raise is True, raises NoveltyVerificationError
    with pytest.raises(NoveltyVerificationError) as exc_info:
        NovelIncidentVerifier.verify_novelty(
            "Chicago 311", 41.9414, -87.6423, "2020-09-15T12:00:00Z",
            target_id="SR-TGT-001", target_category="water", radius_m=500.0, days_window=30,
            fetch_fn=mock_failing_fetch, strict_raise=True
        )
    assert "Novelty verification query FAILED" in str(exc_info.value)


# ==============================================================================
# 2. DUPLICATE EVIDENCE AUDITING TESTS
# ==============================================================================
def test_duplicate_audit_positive_above_70_percent():
    """Positive test: >= 70% confirmed municipal duplicate links passes audit."""
    cases = []
    # 8 confirmed municipal
    for i in range(8):
        cases.append({
            "case_id": f"CE-DUP-CHI-{i}",
            "modality_type": "CLEAR_DUPLICATE",
            "metadata": {
                "annotation_type": "municipal_parent_child_record",
                "label_confidence_tier": "HIGH",
                "source_record_snapshot": {"duplicate": True, "parent_sr_number": f"SR-PARENT-{i}"}
            },
            "ground_truth": {"rationale": "Official duplicate link."}
        })
    # 2 provisional heuristic
    for i in range(2):
        cases.append({
            "case_id": f"CE-DUP-SF-{i}",
            "modality_type": "CLEAR_DUPLICATE",
            "metadata": {
                "annotation_type": "unverified_spatial_heuristic",
                "label_confidence_tier": "LOW_PROVISIONAL_UNVERIFIED",
                "source_record_snapshot": {}
            },
            "ground_truth": {"rationale": "Provisional spatial heuristic ~10m offset."}
        })

    res = DuplicateEvidenceAuditor.audit_duplicate_cases(cases, min_ratio=0.70, strict_raise=True)
    assert res["status"] == "PASS"
    assert res["confirmed_ratio"] == 0.80
    assert res["confirmed_municipal_count"] == 8


def test_duplicate_audit_negative_below_70_percent():
    """Negative test: < 70% confirmed municipal duplicate links fails with DuplicateEvidenceRatioError."""
    cases = []
    # 3 confirmed municipal
    for i in range(3):
        cases.append({
            "case_id": f"CE-DUP-CHI-{i}",
            "modality_type": "CLEAR_DUPLICATE",
            "metadata": {
                "annotation_type": "municipal_parent_child_record",
                "label_confidence_tier": "HIGH",
                "source_record_snapshot": {"duplicate": True, "parent_sr_number": f"SR-PARENT-{i}"}
            },
            "ground_truth": {"rationale": "Official duplicate link."}
        })
    # 7 provisional heuristic
    for i in range(7):
        cases.append({
            "case_id": f"CE-DUP-SF-{i}",
            "modality_type": "CLEAR_DUPLICATE",
            "metadata": {
                "annotation_type": "unverified_spatial_heuristic",
                "label_confidence_tier": "LOW_PROVISIONAL_UNVERIFIED",
                "source_record_snapshot": {}
            },
            "ground_truth": {"rationale": "Provisional spatial heuristic."}
        })

    with pytest.raises(DuplicateEvidenceRatioError) as exc_info:
        DuplicateEvidenceAuditor.audit_duplicate_cases(cases, min_ratio=0.70, strict_raise=True)
    assert "Confirmed municipal ratio is 30.0%" in str(exc_info.value)


def test_duplicate_audit_rejects_heuristic_claiming_official():
    """Negative test: Heuristic duplicate claiming 'official duplicate' or HIGH confidence is rejected."""
    cases = [{
        "case_id": "CE-DUP-FAKE-01",
        "modality_type": "CLEAR_DUPLICATE",
        "metadata": {
            "annotation_type": "unverified_spatial_heuristic",
            "label_confidence_tier": "HIGH",  # Violates rule: heuristics cannot be HIGH confidence
            "source_record_snapshot": {}
        },
        "ground_truth": {"rationale": "Official duplicate link empirically confirmed."}  # Violates rule
    }]
    with pytest.raises(DuplicateEvidenceRatioError) as exc_info:
        DuplicateEvidenceAuditor.audit_duplicate_cases(cases, min_ratio=0.0, strict_raise=True)
    assert "Invalid heuristic claims detected" in str(exc_info.value)


# ==============================================================================
# 3. FULL-CONTEXT GEOGRAPHIC ISOLATION TESTS (>= 2,000m)
# ==============================================================================
def test_full_context_isolation_positive_public_pilot(public_pilot_data):
    """Positive test: The 40-case pilot dataset passes full-context isolation across all 79 coordinates."""
    cases = public_pilot_data["cases"]
    is_valid, min_d, violations = FullContextGeographicValidator.validate_isolation(
        cases, min_distance_m=2000.0, strict_raise=True
    )
    assert is_valid is True
    assert len(violations) == 0
    assert min_d >= 2000.0
    assert round(min_d, 2) == 2078.32  # Exact audited multi-coordinate minimum distance


def test_full_context_isolation_negative_candidate_leakage(public_pilot_data):
    """Negative test: A candidate report placed 1,500m across a partition boundary is caught and rejected."""
    cases = copy.deepcopy(public_pilot_data["cases"])
    # Find a 'calibration' case coordinate
    calib_case = next(c for c in cases if c["dataset_partition"] == "calibration" and c["target_report"]["coordinates"])
    calib_lat = calib_case["target_report"]["coordinates"]["latitude"]
    calib_lon = calib_case["target_report"]["coordinates"]["longitude"]

    # Inject a nearby candidate report in a 'dev' case that is 1,500m away from calib_case
    dev_case = next(c for c in cases if c["dataset_partition"] == "dev")
    # Shift latitude by ~1.5km (1 deg lat ~ 111,000m -> 0.0135 deg ~ 1500m)
    leaked_lat = calib_lat + 0.0135
    leaked_lon = calib_lon

    dev_case["active_context"]["nearby_reports"].append({
        "id": "REP_LEAKED_CANDIDATE",
        "category": "roads",
        "coordinates": {"latitude": leaked_lat, "longitude": leaked_lon}
    })

    with pytest.raises(GeographicIsolationViolationError) as exc_info:
        FullContextGeographicValidator.validate_isolation(cases, min_distance_m=2000.0, strict_raise=True)

    assert "GEOGRAPHIC ISOLATION BREACH DETECTED" in str(exc_info.value)
    assert "REP_LEAKED_CANDIDATE" in str(exc_info.value)


def test_full_context_isolation_negative_incident_leakage(public_pilot_data):
    """Negative test: An active incident coordinate placed 1,200m across partition boundary is caught."""
    cases = copy.deepcopy(public_pilot_data["cases"])
    dev_case = next(c for c in cases if c["dataset_partition"] == "dev" and c["target_report"]["coordinates"])
    d_lat = dev_case["target_report"]["coordinates"]["latitude"]
    d_lon = dev_case["target_report"]["coordinates"]["longitude"]

    # Inject an active incident into a held_out_test case ~1200m away
    test_case = next(c for c in cases if c["dataset_partition"] == "held_out_test")
    test_case["active_context"]["active_incidents"].append({
        "id": "INC_LEAKED_ACTIVE",
        "category": "roads",
        "coordinates": {"latitude": d_lat + 0.0108, "longitude": d_lon}  # ~1.2km
    })

    with pytest.raises(GeographicIsolationViolationError) as exc_info:
        FullContextGeographicValidator.validate_isolation(cases, min_distance_m=2000.0, strict_raise=True)

    assert "INC_LEAKED_ACTIVE" in str(exc_info.value)


def test_full_context_isolation_no_silent_mutation(public_pilot_data):
    """Verify that validation never modifies input case coordinates or partitions."""
    cases = copy.deepcopy(public_pilot_data["cases"])
    original_coords = [
        (c["case_id"], c["dataset_partition"], c["target_report"].get("coordinates"))
        for c in cases
    ]
    FullContextGeographicValidator.validate_isolation(cases, min_distance_m=2000.0, strict_raise=False)
    after_coords = [
        (c["case_id"], c["dataset_partition"], c["target_report"].get("coordinates"))
        for c in cases
    ]
    assert original_coords == after_coords


# ==============================================================================
# 4. EPISTEMOLOGICAL METADATA & ANTI-FABRICATION TESTS
# ==============================================================================
def test_epistemological_metadata_all_40_pilot_cases(public_pilot_data):
    """Positive test: All 40 cases in public pilot pass epistemological validation."""
    cases = public_pilot_data["cases"]
    res = EpistemologicalMetadataEnforcer.validate_all_cases(cases, strict_raise=True)
    assert res["is_valid"] is True
    assert res["error_count"] == 0


def test_anti_fabrication_rejects_unadjudicated_human_verified():
    """Negative test: human_verified=True without adjudication evidence raises FabricatedHumanVerificationError."""
    case = {
        "case_id": "CE-TEST-FABRICATED",
        "metadata": {
            "ground_truth_epistemology": "CONFIRMED_MUNICIPAL",
            "label_confidence_tier": "HIGH",
            "human_verified": True,  # Claimed without adjudication
            "publisher": "City of Chicago",
            "original_source_record_id": "SR123",
            "original_source_url": "https://example.com",
            "query_endpoint": "https://example.com/api",
            "licence": "Open"
        },
        "ground_truth": {}
    }
    with pytest.raises(FabricatedHumanVerificationError) as exc_info:
        EpistemologicalMetadataEnforcer.validate_case_metadata(case, strict_raise=True)
    assert "human_verified is True, but no independent human adjudication record" in str(exc_info.value)


def test_adjudicated_human_verified_passes():
    """Positive test: human_verified=True WITH independent adjudication record passes validation."""
    case = {
        "case_id": "CE-TEST-ADJUDICATED",
        "metadata": {
            "ground_truth_epistemology": "CONFIRMED_MUNICIPAL",
            "label_confidence_tier": "HIGH",
            "human_verified": True,
            "human_adjudication_record": {
                "verified_by": "panel_alpha",
                "adjudication_timestamp": "2026-11-01T12:00:00Z",
                "inter_rater_agreement": 1.0
            },
            "publisher": "City of Chicago",
            "original_source_record_id": "SR123",
            "original_source_url": "https://example.com",
            "query_endpoint": "https://example.com/api",
            "licence": "Open"
        },
        "ground_truth": {}
    }
    errors = EpistemologicalMetadataEnforcer.validate_case_metadata(case, strict_raise=True)
    assert len(errors) == 0


def test_epistemological_metadata_rejects_invalid_tier():
    """Negative test: Case with invalid epistemological tier is rejected."""
    case = {
        "case_id": "CE-TEST-INVALID-TIER",
        "metadata": {
            "ground_truth_epistemology": "SYNTHETIC_HEURISTIC_UNAUTHORIZED",  # Invalid
            "publisher": "City of Chicago",
            "original_source_record_id": "SR123",
            "original_source_url": "https://example.com",
            "query_endpoint": "https://example.com/api",
            "licence": "Open"
        },
        "ground_truth": {}
    }
    with pytest.raises(EpistemologicalMetadataError) as exc_info:
        EpistemologicalMetadataEnforcer.validate_case_metadata(case, strict_raise=True)
    assert "Invalid ground_truth_epistemology" in str(exc_info.value)


# ==============================================================================
# 5. CANONICAL CATEGORY TAXONOMY TESTS
# ==============================================================================
def test_canonical_taxonomy_all_7_categories():
    """Verify high-confidence mappings for all 7 canonical categories across portals."""
    # Roads
    assert CanonicalCategoryTaxonomy.map_chicago("Pothole in Street Complaint").category == "roads"
    assert CanonicalCategoryTaxonomy.map_sf("Street Defects", "Pothole").category == "roads"
    assert CanonicalCategoryTaxonomy.map_nyc("Street Condition", "Pothole").category == "roads"

    # Garbage
    assert CanonicalCategoryTaxonomy.map_chicago("Garbage Cart Maintenance").category == "garbage"
    assert CanonicalCategoryTaxonomy.map_sf("Street and Sidewalk Cleaning", "Bulky Items").category == "garbage"
    assert CanonicalCategoryTaxonomy.map_nyc("Sanitation Condition", "Dirty Condition").category == "garbage"

    # Water
    assert CanonicalCategoryTaxonomy.map_chicago("Water On Street Complaint").category == "water"
    assert CanonicalCategoryTaxonomy.map_sf("Sewers, Water & Flooding", "Water Leak").category == "water"
    assert CanonicalCategoryTaxonomy.map_nyc("Water System", "Water Leak").category == "water"

    # Streetlights
    assert CanonicalCategoryTaxonomy.map_chicago("Street Light Out Complaint").category == "streetlights"
    assert CanonicalCategoryTaxonomy.map_sf("Streetlights", "Light Out").category == "streetlights"
    assert CanonicalCategoryTaxonomy.map_nyc("Street Light Condition", "Street Light Out").category == "streetlights"

    # Drainage
    assert CanonicalCategoryTaxonomy.map_chicago("Sewer Cleaning Inspection").category == "drainage"
    assert CanonicalCategoryTaxonomy.map_sf("Sewers, Water & Flooding", "Sewer").category == "drainage"
    assert CanonicalCategoryTaxonomy.map_nyc("Sewer", "Catch Basin Clogged").category == "drainage"

    # Footpaths
    assert CanonicalCategoryTaxonomy.map_chicago("Sidewalk Inspection / Repair Request").category == "footpaths"
    assert CanonicalCategoryTaxonomy.map_sf("Sidewalk or Curb", "Damaged Sidewalk").category == "footpaths"
    assert CanonicalCategoryTaxonomy.map_nyc("Sidewalk Condition", "Broken Sidewalk").category == "footpaths"


def test_taxonomy_ambiguity_forestry_trees():
    """Verify tree complaints across Chicago, SF, and NYC map to 'other' with ambiguity documented."""
    for portal_fn, query in [
        (CanonicalCategoryTaxonomy.map_chicago, "Tree Removal Inspection"),
        (lambda q: CanonicalCategoryTaxonomy.map_sf("Tree Maintenance", q), "Fallen Tree"),
        (lambda q: CanonicalCategoryTaxonomy.map_nyc("Damaged Tree", q), "Overgrown Tree")
    ]:
        res = portal_fn(query)
        assert res.category == "other"
        assert res.is_ambiguous is True
        assert "Forestry" in res.ambiguity_notes or "forestry" in res.ambiguity_notes


def test_taxonomy_ambiguity_graffiti():
    """Verify graffiti complaints map to 'other' with surface defacement ambiguity documented."""
    res_chi = CanonicalCategoryTaxonomy.map_chicago("Graffiti Removal Request")
    assert res_chi.category == "other"
    assert res_chi.is_ambiguous is True
    assert "Graffiti" in res_chi.ambiguity_notes or "graffiti" in res_chi.ambiguity_notes

    res_sf = CanonicalCategoryTaxonomy.map_sf("Graffiti", "Graffiti on Sidewalk")
    assert res_sf.category == "other"
    assert res_sf.is_ambiguous is True

    res_nyc = CanonicalCategoryTaxonomy.map_nyc("Graffiti", "Police Action")
    assert res_nyc.category == "other"
    assert res_nyc.is_ambiguous is True


def test_taxonomy_ambiguity_encampments():
    """Verify SF encampment complaints map to 'other' with social welfare ambiguity documented."""
    res = CanonicalCategoryTaxonomy.map_sf("Encampments", "Homeless Concerns")
    assert res.category == "other"
    assert res.is_ambiguous is True
    assert "social welfare" in res.ambiguity_notes.lower()


def test_taxonomy_ambiguity_parking_hydrant():
    """Verify NYC Illegal Parking (Blocked Hydrant) maps to 'other' without forcing to 'water'."""
    res = CanonicalCategoryTaxonomy.map_nyc("Illegal Parking", "Blocked Hydrant")
    assert res.category == "other"
    assert res.is_ambiguous is True
    assert "not a water supply" in res.ambiguity_notes.lower()


# ==============================================================================
# 6. NON-REGRESSION & DATASET INTEGRITY
# ==============================================================================
def test_civiceval_100_and_public_pilot_40_unmodified():
    """Strict non-regression: verify exact SHA-256 hashes of CivicEval-100 and CivicEval-40."""
    with open(PILOT_100_PATH, "rb") as f:
        hash_100 = hashlib.sha256(f.read()).hexdigest()
    with open(PUBLIC_PILOT_PATH, "rb") as f:
        hash_40 = hashlib.sha256(f.read()).hexdigest()

    assert hash_100 == EXPECTED_100_HASH, "CivicEval-100 pilot was modified!"
    assert hash_40 == EXPECTED_40_HASH, "CivicEval-PublicPilot-40 was modified!"
