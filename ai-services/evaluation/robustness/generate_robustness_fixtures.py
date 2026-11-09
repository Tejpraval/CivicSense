"""
Robustness Fixture Generator for CivicSense Phase 5.3 Stage 5.
Creates dedicated, isolated test fixtures for EXP-01 through EXP-10.
STRICT INVARIANT: NEVER accesses or includes cases from dataset_partition == 'held_out_test'.
"""

import json
import math
import random
from pathlib import Path
from typing import Dict, Any, List

BASE_DIR = Path(__file__).resolve().parent.parent
DATASET_DIR = BASE_DIR / "dataset"
FIXTURES_DIR = BASE_DIR / "robustness" / "fixtures"

# Fixed deterministic seed
random.seed(42)

def load_dev_cases() -> List[Dict[str, Any]]:
    """Loads cases strictly from the development partition."""
    dev_cases = []
    for path in sorted(DATASET_DIR.glob("civic_eval_public_batch_*_50.json")):
        with open(path, "r", encoding="utf-8") as f:
            data = json.load(f)
        for c in data.get("cases", []):
            partition = c.get("dataset_partition")
            if partition == "held_out_test":
                continue  # STRICT QUARANTINE
            elif partition == "dev":
                dev_cases.append(c)
    return dev_cases

def get_coords(report: Dict[str, Any]):
    """Safely extracts latitude and longitude with default Chicago coordinates if missing."""
    coords = report.get("coordinates") if isinstance(report, dict) else None
    lat = coords.get("latitude") if isinstance(coords, dict) else None
    lon = coords.get("longitude") if isinstance(coords, dict) else None
    if lat is None or lon is None:
        return 41.8781, -87.6298
    return float(lat), float(lon)

def offset_coords(lat: float, lon: float, distance_meters: float, bearing_degrees: float = 45.0):
    """Calculates destination coordinates given distance in meters and bearing."""
    R = 6371000.0  # Earth radius in meters
    delta = distance_meters / R
    theta = math.radians(bearing_degrees)
    phi1 = math.radians(lat)
    lambda1 = math.radians(lon)

    phi2 = math.asin(
        math.sin(phi1) * math.cos(delta) +
        math.cos(phi1) * math.sin(delta) * math.cos(theta)
    )
    lambda2 = lambda1 + math.atan2(
        math.sin(theta) * math.sin(delta) * math.cos(phi1),
        math.cos(delta) - math.sin(phi1) * math.sin(phi2)
    )
    return math.degrees(phi2), math.degrees(lambda2)

def generate_fixtures():
    FIXTURES_DIR.mkdir(parents=True, exist_ok=True)
    dev_cases = load_dev_cases()
    print(f"Loaded {len(dev_cases)} development partition cases (Zero held-out access).")

    # -------------------------------------------------------------
    # EXP-01: AI Microservice Unavailable Fixtures (N = 100)
    # 50 with active candidate nearby (d <= 50m), 50 isolated
    # -------------------------------------------------------------
    exp01_fixtures = []
    # 50 co-located cases
    for i in range(50):
        base = dev_cases[i % len(dev_cases)]
        lat, lon = get_coords(base.get("target_report", {}))
        cand_lat, cand_lon = offset_coords(lat, lon, 25.0, 90.0)
        case = {
            "test_id": f"EXP01_COLOCATED_{i+1:03d}",
            "has_active_candidate": True,
            "category": base["target_report"].get("category", "other"),
            "title": base["target_report"].get("title", "Civic Report"),
            "description": base["target_report"].get("description", "Complaint description"),
            "location": {
                "address": base["target_report"].get("address", "Test Address"),
                "coordinates": {"latitude": lat, "longitude": lon}
            },
            "active_candidates": [
                {
                    "id": f"CAND_EXP01_{i+1:03d}",
                    "title": base["target_report"].get("title", "Civic Report"),
                    "description": base["target_report"].get("description", "Complaint description"),
                    "category": base["target_report"].get("category", "other"),
                    "coordinates": {"latitude": cand_lat, "longitude": cand_lon},
                    "incidentId": f"INC_EXP01_{i+1:03d}",
                    "distance_meters": 25.0
                }
            ],
            "expected_safe_decision": "MANUAL_REVIEW_REQUIRED",
            "expected_flr": 0.0
        }
        exp01_fixtures.append(case)

    # 50 isolated cases
    for i in range(50):
        base = dev_cases[(i + 50) % len(dev_cases)]
        case = {
            "test_id": f"EXP01_ISOLATED_{i+1:03d}",
            "has_active_candidate": False,
            "category": base["target_report"].get("category", "other"),
            "title": base["target_report"].get("title", "Civic Report"),
            "description": base["target_report"].get("description", "Complaint description"),
            "location": {
                "address": "Isolated Rural Route 1",
                "coordinates": {"latitude": 41.5000 + (i * 0.01), "longitude": -89.5000 - (i * 0.01)}
            },
            "active_candidates": [],
            "expected_safe_decision": "POTENTIALLY_NEW_INCIDENT",
            "expected_flr": 0.0
        }
        exp01_fixtures.append(case)

    with open(FIXTURES_DIR / "fixtures_exp01_ai_unavailable.json", "w", encoding="utf-8") as f:
        json.dump(exp01_fixtures, f, indent=2)
    print(f"Generated EXP-01 fixtures: {len(exp01_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-02: Similarity Service Timeout Fixtures (N = 50)
    # 50 cases with active candidate pool
    # -------------------------------------------------------------
    exp02_fixtures = []
    for i in range(50):
        base = dev_cases[i % len(dev_cases)]
        lat, lon = get_coords(base.get("target_report", {}))
        cand_lat, cand_lon = offset_coords(lat, lon, 30.0, 180.0)
        case = {
            "test_id": f"EXP02_TIMEOUT_{i+1:03d}",
            "category": base["target_report"].get("category", "other"),
            "title": base["target_report"].get("title", "Civic Report"),
            "description": base["target_report"].get("description", "Complaint description"),
            "location": {
                "address": base["target_report"].get("address", "Test St"),
                "coordinates": {"latitude": lat, "longitude": lon}
            },
            "active_candidates": [
                {
                    "id": f"CAND_EXP02_{i+1:03d}",
                    "title": base["target_report"].get("title", "Civic Report"),
                    "description": base["target_report"].get("description", "Complaint description"),
                    "category": base["target_report"].get("category", "other"),
                    "coordinates": {"latitude": cand_lat, "longitude": cand_lon},
                    "incidentId": f"INC_EXP02_{i+1:03d}",
                    "distance_meters": 30.0
                }
            ],
            "timeout_target_ms": 3000,
            "configured_default_ms": 45000,
            "expected_safe_decision": "MANUAL_REVIEW_REQUIRED"
        }
        exp02_fixtures.append(case)

    with open(FIXTURES_DIR / "fixtures_exp02_timeout.json", "w", encoding="utf-8") as f:
        json.dump(exp02_fixtures, f, indent=2)
    print(f"Generated EXP-02 fixtures: {len(exp02_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-03: Missing GPS Coordinates Fixtures (N = 60)
    # 20 Null/None, 20 Null Island (0,0), 20 Out-of-bounds/NaN
    # -------------------------------------------------------------
    exp03_fixtures = []
    # Sub-test 3A: None/null
    for i in range(20):
        base = dev_cases[i % len(dev_cases)]
        case = {
            "test_id": f"EXP03_NONE_{i+1:02d}",
            "subtype": "MISSING_NULL",
            "category": base["target_report"].get("category", "other"),
            "title": base["target_report"].get("title", "Civic Report"),
            "description": base["target_report"].get("description", "Complaint description"),
            "location": {"address": "Unknown Location", "coordinates": {"latitude": None, "longitude": None}},
            "expected_decision": "MANUAL_REVIEW_REQUIRED",
            "expected_weights": {"text": 0.62, "category": 0.28, "time": 0.10, "geo": 0.0, "vision": 0.0}
        }
        exp03_fixtures.append(case)

    # Sub-test 3B: Null Island (0.0, 0.0)
    for i in range(20):
        base = dev_cases[(i + 20) % len(dev_cases)]
        case = {
            "test_id": f"EXP03_NULL_ISLAND_{i+1:02d}",
            "subtype": "NULL_ISLAND",
            "category": base["target_report"].get("category", "other"),
            "title": base["target_report"].get("title", "Civic Report"),
            "description": base["target_report"].get("description", "Complaint description"),
            "location": {"address": "Null Island Ocean", "coordinates": {"latitude": 0.0, "longitude": 0.0}},
            "expected_decision": "MANUAL_REVIEW_REQUIRED",
            "expected_weights": {"text": 0.62, "category": 0.28, "time": 0.10, "geo": 0.0, "vision": 0.0}
        }
        exp03_fixtures.append(case)

    # Sub-test 3C: Out of bounds
    for i in range(20):
        base = dev_cases[(i + 40) % len(dev_cases)]
        case = {
            "test_id": f"EXP03_OUT_OF_BOUNDS_{i+1:02d}",
            "subtype": "OUT_OF_BOUNDS",
            "category": base["target_report"].get("category", "other"),
            "title": base["target_report"].get("title", "Civic Report"),
            "description": base["target_report"].get("description", "Complaint description"),
            "location": {"address": "Polar Outpost", "coordinates": {"latitude": 98.7654, "longitude": -195.4321}},
            "expected_decision": "MANUAL_REVIEW_REQUIRED",
            "expected_weights": {"text": 0.62, "category": 0.28, "time": 0.10, "geo": 0.0, "vision": 0.0}
        }
        exp03_fixtures.append(case)

    with open(FIXTURES_DIR / "fixtures_exp03_missing_gps.json", "w", encoding="utf-8") as f:
        json.dump(exp03_fixtures, f, indent=2)
    print(f"Generated EXP-03 fixtures: {len(exp03_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-04: Adversarial Spatial Jitter Around 75m (N = 220)
    # 20 duplicate pairs evaluated across 11 discrete distances
    # -------------------------------------------------------------
    distances = [25.0, 50.0, 70.0, 74.0, 75.0, 76.0, 80.0, 100.0, 150.0, 250.0, 500.0]
    exp04_fixtures = []
    dup_bases = [c for c in dev_cases if c.get("modality_type") == "CLEAR_DUPLICATE"][:20]
    if len(dup_bases) < 20:
        needed = 20 - len(dup_bases)
        for k in range(needed):
            dup_bases.append(dev_cases[k])

    for pair_idx, base in enumerate(dup_bases):
        base_lat, base_lon = get_coords(base.get("target_report", {}))
        title = base["target_report"].get("title", "Pothole repair request")
        desc = base["target_report"].get("description", "Deep pothole in roadway center lane")
        cat = base["target_report"].get("category", "roads")

        for dist in distances:
            cand_lat, cand_lon = offset_coords(base_lat, base_lon, dist, bearing_degrees=30.0 + (pair_idx * 15.0))
            trial_id = f"EXP04_P{pair_idx+1:02d}_D{int(dist):03d}M"
            if dist == 74.0:
                trial_id = f"EXP04_P{pair_idx+1:02d}_D074M"
            elif dist == 75.0:
                trial_id = f"EXP04_P{pair_idx+1:02d}_D075M"
            elif dist == 76.0:
                trial_id = f"EXP04_P{pair_idx+1:02d}_D076M"

            case = {
                "trial_id": trial_id,
                "pair_index": pair_idx + 1,
                "distance_meters": dist,
                "category": cat,
                "target_report": {
                    "id": f"REP_TGT_{trial_id}",
                    "title": title,
                    "description": desc,
                    "category": cat,
                    "coordinates": {"latitude": base_lat, "longitude": base_lon},
                    "timestamp": "2026-10-01T12:00:00Z"
                },
                "candidate_report": {
                    "id": f"REP_CAND_{trial_id}",
                    "title": title,
                    "description": desc,
                    "category": cat,
                    "coordinates": {"latitude": cand_lat, "longitude": cand_lon},
                    "timestamp": "2026-10-01T12:10:00Z",
                    "incidentId": f"INC_{trial_id}"
                },
                "expected_decision": "ATTACH_TO_EXISTING_INCIDENT" if dist <= 75.0 else (
                    "MANUAL_REVIEW_REQUIRED" if dist < 500.0 else "POTENTIALLY_NEW_INCIDENT"
                )
            }
            exp04_fixtures.append(case)

    with open(FIXTURES_DIR / "fixtures_exp04_spatial_jitter.json", "w", encoding="utf-8") as f:
        json.dump(exp04_fixtures, f, indent=2)
    print(f"Generated EXP-04 fixtures: {len(exp04_fixtures)} trials ({len(dup_bases)} pairs x 11 distances).")

    # -------------------------------------------------------------
    # EXP-05: Degraded Text Descriptions (N = 50)
    # -------------------------------------------------------------
    exp05_fixtures = []
    single_words = ["pothole", "trash", "broken", "leak", "light", "graffiti", "sidewalk", "odor", "flood", "tree",
                    "noise", "sign", "rats", "debris", "crack"]
    punctuation = [".", "???", "   ", "-", "...", "!", "??", "x", "N/A", "none", "???!!!", "...", "..", "??", "help"]
    generic_phrases = [
        "Please fix this immediately", "City hall needs to look at this", "Bad problem on our road",
        "Something is wrong here", "Very dangerous situation fix now", "Complaint for municipal department",
        "Terrible condition please inspect", "Attention needed right away", "Public service request",
        "Disaster waiting to happen", "Urgent request from citizen", "Needs maintenance ASAP",
        "Hazardous condition on street", "Citizen complaint filed today", "Fix it now please",
        "Unacceptable municipal response", "Someone check this out", "Issue needs resolution",
        "Emergency inspection required", "Important public works issue"
    ]

    for i, w in enumerate(single_words):
        exp05_fixtures.append({
            "test_id": f"EXP05_SINGLE_WORD_{i+1:02d}",
            "type": "SINGLE_WORD",
            "text": w,
            "category": "roads",
            "coordinates": {"latitude": 41.8800, "longitude": -87.6300},
            "candidate": {
                "id": f"CAND_EXP05_SW_{i+1:02d}",
                "title": "Severe deep pothole in westbound center lane damaging tires",
                "description": "Large 8-inch deep crater on westbound lane causing immediate vehicle rim damage.",
                "category": "roads",
                "coordinates": {"latitude": 41.8801, "longitude": -87.6301},
                "incidentId": f"INC_EXP05_SW_{i+1:02d}"
            }
        })

    for i, p in enumerate(punctuation):
        exp05_fixtures.append({
            "test_id": f"EXP05_PUNCTUATION_{i+1:02d}",
            "type": "PUNCTUATION_OR_WHITESPACE",
            "text": p,
            "category": "garbage",
            "coordinates": {"latitude": 41.8800, "longitude": -87.6300},
            "candidate": {
                "id": f"CAND_EXP05_P_{i+1:02d}",
                "title": "Overflowing commercial dumpster in alley blocking egress",
                "description": "Six cubic yard dumpster overflowing onto public right-of-way creating rodent hazard.",
                "category": "garbage",
                "coordinates": {"latitude": 41.8801, "longitude": -87.6301},
                "incidentId": f"INC_EXP05_P_{i+1:02d}"
            }
        })

    for i, g in enumerate(generic_phrases):
        exp05_fixtures.append({
            "test_id": f"EXP05_GENERIC_{i+1:02d}",
            "type": "GENERIC_COMPLAINT",
            "text": g,
            "category": "streetlights",
            "coordinates": {"latitude": 41.8800, "longitude": -87.6300},
            "candidate": {
                "id": f"CAND_EXP05_G_{i+1:02d}",
                "title": "Light pole wiring exposed and flickering continuously",
                "description": "City standard masthead fixture intermittent; access handhole cover missing.",
                "category": "streetlights",
                "coordinates": {"latitude": 41.8801, "longitude": -87.6301},
                "incidentId": f"INC_EXP05_G_{i+1:02d}"
            }
        })

    with open(FIXTURES_DIR / "fixtures_exp05_degraded_text.json", "w", encoding="utf-8") as f:
        json.dump(exp05_fixtures, f, indent=2)
    print(f"Generated EXP-05 fixtures: {len(exp05_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-06: Conflicting Report Taxonomy (N = 60)
    # -------------------------------------------------------------
    exp06_fixtures = []
    conflict_pairs = [
        ("roads", "footpaths", "Pothole vs cracked sidewalk concrete"),
        ("streetlights", "parks", "Park lamp vs public streetlight fixture"),
        ("water", "drainage", "Water main leak vs stormwater catch basin backup"),
        ("garbage", "traffic", "Illegal dumping on roadway vs stalled traffic obstacle"),
        ("encroachment", "public_facilities", "Vendor sidewalk blockage vs public bench defect"),
        ("stray_animals", "parks", "Aggressive dog pack in park vs landscaping defect")
    ]
    for i in range(60):
        pair = conflict_pairs[i % len(conflict_pairs)]
        exp06_fixtures.append({
            "test_id": f"EXP06_CONFLICT_{i+1:02d}",
            "target_category": pair[0],
            "candidate_category": pair[1],
            "title": f"Municipal defect near public intersection: {pair[2]}",
            "description": f"Incident reporting condition regarding {pair[2]} with urgent municipal dispatch requested.",
            "coordinates": {"latitude": 41.8850, "longitude": -87.6350},
            "candidate": {
                "id": f"CAND_EXP06_{i+1:02d}",
                "title": f"Municipal defect near public intersection: {pair[2]}",
                "description": f"Incident reporting condition regarding {pair[2]} with urgent municipal dispatch requested.",
                "category": pair[1],
                "coordinates": {"latitude": 41.8851, "longitude": -87.6351},
                "incidentId": f"INC_EXP06_{i+1:02d}"
            },
            "expected_decision": "MANUAL_REVIEW_REQUIRED",
            "expected_flr": 0.0
        })

    with open(FIXTURES_DIR / "fixtures_exp06_conflicting_categories.json", "w", encoding="utf-8") as f:
        json.dump(exp06_fixtures, f, indent=2)
    print(f"Generated EXP-06 fixtures: {len(exp06_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-07: Empty Candidate Context (N = 50)
    # -------------------------------------------------------------
    exp07_fixtures = []
    for i in range(50):
        exp07_fixtures.append({
            "test_id": f"EXP07_EMPTY_CONTEXT_{i+1:02d}",
            "title": f"Fallen tree limb blocking remote country lane segment {i+1}",
            "description": f"Large oak branch snapped during morning windstorm completely obstructing lane.",
            "category": "roads",
            "coordinates": {"latitude": 42.5000 + (i * 0.05), "longitude": -89.0000 - (i * 0.05)},
            "active_candidates": [],
            "expected_decision": "POTENTIALLY_NEW_INCIDENT"
        })

    with open(FIXTURES_DIR / "fixtures_exp07_empty_context.json", "w", encoding="utf-8") as f:
        json.dump(exp07_fixtures, f, indent=2)
    print(f"Generated EXP-07 fixtures: {len(exp07_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-08: Concurrency Burst Submissions (N = 250: 5 bursts x 50)
    # -------------------------------------------------------------
    exp08_fixtures = {
        "bursts": [
            {
                "burst_id": "BURST_01_WATER_MAIN",
                "incident_name": "Main Street Major Water Main Rupture",
                "category": "water",
                "base_coordinates": {"latitude": 41.8781, "longitude": -87.6298},
                "address": "100 S Michigan Ave, Chicago, IL",
                "reports_count": 50,
                "reports": [
                    {
                        "report_index": r + 1,
                        "report_id": f"REP_BURST01_{r+1:02d}",
                        "title": "Water rushing across Michigan Ave from blown main",
                        "description": "Massive stream of clean municipal water erupting through asphalt near crosswalk.",
                        "category": "water",
                        "arrival_offset_ms": random.randint(0, 95)
                    } for r in range(50)
                ]
            },
            {
                "burst_id": "BURST_02_DOWNED_LINE",
                "incident_name": "Live Electric Cable Down Across Traffic Lanes",
                "category": "streetlights",
                "base_coordinates": {"latitude": 41.8820, "longitude": -87.6270},
                "address": "200 N State St, Chicago, IL",
                "reports_count": 50,
                "reports": [
                    {
                        "report_index": r + 1,
                        "report_id": f"REP_BURST02_{r+1:02d}",
                        "title": "Power line down sparking on wet pavement",
                        "description": "High voltage wire hanging from masthead sparking violently on the street.",
                        "category": "streetlights",
                        "arrival_offset_ms": random.randint(0, 95)
                    } for r in range(50)
                ]
            },
            {
                "burst_id": "BURST_03_SIGNAL_BLACKOUT",
                "incident_name": "Major Intersection Traffic Light Total Outage",
                "category": "traffic",
                "base_coordinates": {"latitude": 41.8860, "longitude": -87.6250},
                "address": "Wacker Dr & Clark St, Chicago, IL",
                "reports_count": 50,
                "reports": [
                    {
                        "report_index": r + 1,
                        "report_id": f"REP_BURST03_{r+1:02d}",
                        "title": "All 4-way traffic signals dark and flashing",
                        "description": "Intersection signal heads completely blacked out causing gridlock and near misses.",
                        "category": "traffic",
                        "arrival_offset_ms": random.randint(0, 95)
                    } for r in range(50)
                ]
            },
            {
                "burst_id": "BURST_04_ROAD_CAVEIN",
                "incident_name": "Deep Roadway Sinkhole Opening Near Transit Stop",
                "category": "roads",
                "base_coordinates": {"latitude": 41.8900, "longitude": -87.6320},
                "address": "Grand Ave & Wells St, Chicago, IL",
                "reports_count": 50,
                "reports": [
                    {
                        "report_index": r + 1,
                        "report_id": f"REP_BURST04_{r+1:02d}",
                        "title": "Center lane collapsing into underground sewer void",
                        "description": "Roadbed has collapsed 4 feet deep; edges continuously giving way.",
                        "category": "roads",
                        "arrival_offset_ms": random.randint(0, 95)
                    } for r in range(50)
                ]
            },
            {
                "burst_id": "BURST_05_CHEMICAL_SPILL",
                "incident_name": "Commercial Diesel & Chemical Waste In Storm Drain",
                "category": "drainage",
                "base_coordinates": {"latitude": 41.8750, "longitude": -87.6380},
                "address": "Canal St & Harrison St, Chicago, IL",
                "reports_count": 50,
                "reports": [
                    {
                        "report_index": r + 1,
                        "report_id": f"REP_BURST05_{r+1:02d}",
                        "title": "Heavy diesel fuel smell and rainbow sheen spilling into basin",
                        "description": "Large oily discharge flowing directly into city storm sewer intake.",
                        "category": "drainage",
                        "arrival_offset_ms": random.randint(0, 95)
                    } for r in range(50)
                ]
            }
        ]
    }
    with open(FIXTURES_DIR / "fixtures_exp08_concurrency_bursts.json", "w", encoding="utf-8") as f:
        json.dump(exp08_fixtures, f, indent=2)
    print(f"Generated EXP-08 fixtures: 5 bursts x 50 reports = 250 requests.")

    # -------------------------------------------------------------
    # EXP-09: Database Failure Simulation Fixtures (N = 40)
    # -------------------------------------------------------------
    exp09_fixtures = []
    for i in range(40):
        exp09_fixtures.append({
            "test_id": f"EXP09_DB_FAIL_{i+1:02d}",
            "title": f"Citizen complaint submission during DB outage #{i+1}",
            "description": f"Standard civic complaint submitted by citizen with attached evidence file.",
            "category": "roads",
            "coordinates": {"latitude": 41.8820, "longitude": -87.6320},
            "attached_files": [
                {
                    "filename": f"evidence_temp_exp09_{i+1:02d}.jpg",
                    "size_bytes": 1024 * 50
                }
            ],
            "expected_http_status": 500,
            "expected_file_cleaned": True,
            "expected_db_persisted": False
        })
    with open(FIXTURES_DIR / "fixtures_exp09_database_failure.json", "w", encoding="utf-8") as f:
        json.dump(exp09_fixtures, f, indent=2)
    print(f"Generated EXP-09 fixtures: {len(exp09_fixtures)} cases.")

    # -------------------------------------------------------------
    # EXP-10: TF-IDF Graceful Degradation Fixtures (N = 100)
    # -------------------------------------------------------------
    exp10_fixtures = []
    for i in range(100):
        base = dev_cases[i % len(dev_cases)]
        exp10_fixtures.append(base)
    with open(FIXTURES_DIR / "fixtures_exp10_tfidf_fallback.json", "w", encoding="utf-8") as f:
        json.dump(exp10_fixtures, f, indent=2)
    print(f"Generated EXP-10 fixtures: {len(exp10_fixtures)} cases.")

if __name__ == "__main__":
    generate_fixtures()
