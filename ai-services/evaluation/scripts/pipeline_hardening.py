#!/usr/bin/env python3
"""
CivicSense Phase 5.2B.2.2: Hardened Research Pipeline Module
Implements the five mandatory conditions from Phase 5.2B.2.1 Ground-Truth & Licensing Audit:
1. SODA Spatial Radius Verification (500m, 30-day window) for Novel Incidents.
2. Duplicate Evidence Prioritization (Chicago parent-child >= 70% requirement, provisional heuristics).
3. Full-Context Geographic Isolation Enforcement (Target, Candidate, Incident across partitions >= 2000m).
4. Four-Tier Epistemological Metadata & Anti-Fabrication Enforcement.
5. Canonical Seven-Category Municipal Taxonomy Mapping & Ambiguity Documentation.
"""

import os
import re
import json
import math
import time
import socket
import urllib.parse
import urllib.request
from datetime import datetime, timezone, timedelta
from typing import Dict, Any, List, Tuple, Optional

CANONICAL_CATEGORIES = {
    "roads",
    "garbage",
    "water",
    "streetlights",
    "drainage",
    "footpaths",
    "other"
}

EPISTEMOLOGICAL_TIERS = {
    "CONFIRMED_MUNICIPAL",
    "EMPIRICAL_DEFECT",
    "PROVISIONAL_HEURISTIC",
    "PROVISIONAL_NEGATIVE"
}

CONFIDENCE_TIERS = {
    "HIGH",
    "MEDIUM_PROVISIONAL",
    "LOW_PROVISIONAL_UNVERIFIED"
}

HEADERS = {'User-Agent': 'CivicSense-Pipeline-Hardening/1.0 (academic research verification)'}


# ==============================================================================
# Helper: Haversine distance
# ==============================================================================
def haversine_m(lat1: Optional[float], lon1: Optional[float],
                lat2: Optional[float], lon2: Optional[float]) -> Optional[float]:
    """Calculate great-circle distance in meters between two lat/lon points."""
    if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
        return None
    R = 6371000.0  # Earth's radius in meters
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2.0)**2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2.0)**2
    return R * 2.0 * math.atan2(math.sqrt(a), math.sqrt(1.0 - a))


# ==============================================================================
# 1. Novel Incident Verification
# ==============================================================================
class NoveltyVerificationError(Exception):
    """Raised when an incident proposed as novel has conflicting records in spatial radius."""
    pass


class NovelIncidentVerifier:
    """
    Verifies that a candidate report proposed as NOVEL_INCIDENT has zero conflicting
    active municipal complaints within a 500m radius over the preceding 30 days.
    """

    PORTAL_CONFIG = {
        "chicago": {
            "endpoint": "https://data.cityofchicago.org/resource/v6vf-nfxy.json",
            "geom_col": "location",
            "date_col": "created_date",
            "id_col": "sr_number",
            "date_format": "%Y-%m-%dT%H:%M:%S"
        },
        "san_francisco": {
            "endpoint": "https://data.sf.gov/resource/vw6y-z8j6.json",
            "geom_col": "point",
            "date_col": "requested_datetime",
            "id_col": "service_request_id",
            "date_format": "%Y-%m-%dT%H:%M:%S"
        },
        "nyc": {
            "endpoint": "https://data.cityofnewyork.us/resource/erm2-nwe9.json",
            "geom_col": "location",
            "date_col": "created_date",
            "id_col": "unique_key",
            "date_format": "%Y-%m-%dT%H:%M:%S"
        }
    }

    @classmethod
    def get_portal_key(cls, portal: str) -> str:
        p = portal.lower().replace(" ", "_").replace("311", "").strip("_")
        if "chicago" in p:
            return "chicago"
        if "francisco" in p or "sf" in p:
            return "san_francisco"
        if "nyc" in p or "york" in p:
            return "nyc"
        raise ValueError(f"Unsupported portal for SODA spatial query: {portal}")

    @classmethod
    def build_soda_query(cls, portal: str, lat: float, lon: float,
                         target_timestamp_iso: str, radius_m: float = 500.0,
                         days_window: int = 30) -> Tuple[str, str, str, str]:
        """
        Builds the SODA SoQL URL and $where clause for the 500m / 30-day window.
        Returns: (query_url, where_clause, start_iso, end_iso)
        """
        portal_key = cls.get_portal_key(portal)
        cfg = cls.PORTAL_CONFIG[portal_key]

        # Parse target timestamp
        clean_ts = target_timestamp_iso.replace("Z", "+00:00")
        if "." in clean_ts:
            dt = datetime.fromisoformat(clean_ts)
        else:
            dt = datetime.fromisoformat(clean_ts)

        t_end = dt
        t_start = t_end - timedelta(days=days_window)

        # Socrata date strings (without timezone offset)
        start_str = t_start.strftime("%Y-%m-%dT%H:%M:%S")
        end_str = t_end.strftime("%Y-%m-%dT%H:%M:%S")

        geom = cfg["geom_col"]
        date_col = cfg["date_col"]

        where_clause = (
            f"within_circle({geom}, {lat:.6f}, {lon:.6f}, {radius_m:.1f}) AND "
            f"{date_col} between '{start_str}' and '{end_str}'"
        )
        encoded_where = urllib.parse.quote(where_clause)
        query_url = f"{cfg['endpoint']}?$where={encoded_where}&$limit=20"
        return query_url, where_clause, start_str, end_str

    COMPATIBLE_CLUSTERS = [
        {"roads", "footpaths"},
        {"drainage", "water"},
        {"garbage", "sanitation"}
    ]

    @classmethod
    def evaluate_category_compatibility(
        cls,
        target_category: Optional[str],
        candidate_category: Optional[str],
        target_rule: Optional[str] = None,
        candidate_rule: Optional[str] = None
    ) -> Tuple[float, str]:
        """
        Evaluates category compatibility score:
        - 1.0: Exact category match (conflict)
        - 0.5: Compatible civic domain cluster (roads/footpaths, drainage/water, garbage/sanitation) (conflict)
        - 0.5: Unmappable / missing category (conservative conflict)
        - 0.0: Unrelated cross-domain categories (not a conflict)
        """
        if not target_category or not candidate_category:
            return 0.5, "MISSING_CATEGORY_CONSERVATIVE_CONFLICT"

        tc = target_category.strip().lower()
        cc = candidate_category.strip().lower()

        if not tc or not cc:
            return 0.5, "MISSING_CATEGORY_CONSERVATIVE_CONFLICT"

        # Check if candidate rule was an unmapped fallback
        if (candidate_rule and ("FALLBACK" in candidate_rule or "UNMAPPED" in candidate_rule)) or \
           (target_rule and ("FALLBACK" in target_rule or "UNMAPPED" in target_rule)):
            return 0.5, "UNMAPPABLE_CONSERVATIVE_CONFLICT"

        # Catch-all "other" sub-domain comparison
        if tc == "other" and cc == "other":
            if target_rule and candidate_rule and target_rule != candidate_rule:
                return 0.0, "UNRELATED_OTHER_SUBDOMAINS"
            return 1.0, "EXACT_CATEGORY_MATCH"

        if tc == cc:
            return 1.0, "EXACT_CATEGORY_MATCH"

        for cluster in cls.COMPATIBLE_CLUSTERS:
            if tc in cluster and cc in cluster:
                return 0.5, "COMPATIBLE_DOMAIN_CLUSTER"

        return 0.0, "UNRELATED_CROSS_DOMAIN"

    @classmethod
    def map_candidate_record(cls, portal: str, candidate_rec: Dict[str, Any]):
        """
        Maps a raw municipal complaint candidate to CivicSense's 7 canonical categories.
        """
        portal_key = cls.get_portal_key(portal)
        if portal_key == "chicago":
            sr_type = candidate_rec.get("sr_type") or candidate_rec.get("type_of_service_request") or ""
            return CanonicalCategoryTaxonomy.map_chicago(sr_type)
        elif portal_key == "san_francisco":
            s_name = candidate_rec.get("service_name") or ""
            s_sub = candidate_rec.get("service_subtype") or candidate_rec.get("service_details") or ""
            return CanonicalCategoryTaxonomy.map_sf(s_name, s_sub)
        elif portal_key == "nyc":
            c_type = candidate_rec.get("complaint_type") or ""
            desc = candidate_rec.get("descriptor") or ""
            return CanonicalCategoryTaxonomy.map_nyc(c_type, desc)
        else:
            raise ValueError(f"Unsupported portal for category mapping: {portal}")

    @classmethod
    def verify_novelty(cls, portal: str, lat: float, lon: float,
                        target_timestamp_iso: str, target_id: Optional[str] = None,
                        target_category: Optional[str] = None,
                        target_rule: Optional[str] = None,
                        radius_m: float = 500.0, days_window: int = 30,
                        fetch_fn=None, strict_raise: bool = True) -> Dict[str, Any]:
        """
        Executes or simulates category-aware spatial verification.
        If conflicting records exist (matching or compatible category within 500m / 30d,
        excluding target_id itself), raises NoveltyVerificationError or returns failure metadata.
        Unrelated categories (e.g. noise/parking vs water) are not treated as conflicts.
        """
        portal_key = cls.get_portal_key(portal)
        cfg = cls.PORTAL_CONFIG[portal_key]

        query_url, where_clause, start_str, end_str = cls.build_soda_query(
            portal, lat, lon, target_timestamp_iso, radius_m, days_window
        )

        retrieval_timestamp = datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")

        raw_results = None
        fetch_err = None
        for attempt in range(3):
            try:
                if fetch_fn is not None:
                    raw_results = fetch_fn(query_url)
                else:
                    req = urllib.request.Request(query_url, headers=HEADERS)
                    with urllib.request.urlopen(req, timeout=30) as resp:
                        raw_results = json.loads(resp.read().decode('utf-8'))
                fetch_err = None
                break
            except Exception as e:
                fetch_err = e
                if attempt == 2:
                    break
                time.sleep(1.5 * (attempt + 1))

        if fetch_err is not None or raw_results is None:
            if strict_raise:
                raise NoveltyVerificationError(
                    f"Novelty verification query FAILED for {portal} at ({lat}, {lon}): {fetch_err}"
                )
            return {
                "verified": False,
                "portal": portal,
                "target_category": target_category,
                "radius_m": radius_m,
                "days_window": days_window,
                "window_start": start_str,
                "window_end": end_str,
                "soda_query_where": where_clause,
                "query_url": query_url,
                "retrieval_timestamp": retrieval_timestamp,
                "raw_candidates_count": 0,
                "conflicting_records_count": 0,
                "compatible_category_count": 0,
                "unmappable_category_count": 0,
                "unrelated_category_count": 0,
                "conflicting_record_ids": [],
                "conflicting_records_summary": [],
                "query_status": "FAILED",
                "query_error": str(fetch_err)
            }

        id_col = cfg["id_col"]

        # Filter out the target record itself if present in results
        raw_candidates = []
        for r in raw_results:
            rid = str(r.get(id_col, ''))
            if target_id and rid == str(target_id):
                continue
            raw_candidates.append(r)

        if target_category is not None:
            conflicting_records = []
            unrelated_records = []
            for r in raw_candidates:
                cand_tax = cls.map_candidate_record(portal, r)
                score, rel = cls.evaluate_category_compatibility(
                    target_category, cand_tax.category, target_rule, cand_tax.rule
                )
                entry = {
                    "id": str(r.get(id_col, '')),
                    "candidate_category": cand_tax.category,
                    "rule": cand_tax.rule,
                    "compatibility_score": score,
                    "relationship": rel,
                    "record": r
                }
                if score > 0.0:
                    conflicting_records.append(entry)
                else:
                    unrelated_records.append(entry)

            conflict_count = len(conflicting_records)
            is_novel = (conflict_count == 0)
            conflicting_ids = [c["id"] for c in conflicting_records[:5]]
            conflicting_summary = [
                {
                    "id": c["id"],
                    "category": c["candidate_category"],
                    "rule": c["rule"],
                    "score": c["compatibility_score"],
                    "relationship": c["relationship"]
                }
                for c in conflicting_records[:5]
            ]
            compatible_count = len([c for c in conflicting_records if c["relationship"] in ("EXACT_CATEGORY_MATCH", "COMPATIBLE_DOMAIN_CLUSTER")])
            unmappable_count = len([c for c in conflicting_records if c["relationship"] in ("UNMAPPABLE_CONSERVATIVE_CONFLICT", "MISSING_CATEGORY_CONSERVATIVE_CONFLICT")])
            unrelated_count = len(unrelated_records)
        else:
            conflicting_records = raw_candidates
            conflict_count = len(conflicting_records)
            is_novel = (conflict_count == 0)
            conflicting_ids = [str(c.get(id_col)) for c in conflicting_records[:5]]
            conflicting_summary = []
            compatible_count = conflict_count
            unmappable_count = 0
            unrelated_count = 0

        verification_record = {
            "verified": is_novel,
            "portal": portal,
            "target_category": target_category,
            "radius_m": radius_m,
            "days_window": days_window,
            "window_start": start_str,
            "window_end": end_str,
            "soda_query_where": where_clause,
            "query_url": query_url,
            "retrieval_timestamp": retrieval_timestamp,
            "raw_candidates_count": len(raw_candidates),
            "conflicting_records_count": conflict_count,
            "compatible_category_count": compatible_count,
            "unmappable_category_count": unmappable_count,
            "unrelated_category_count": unrelated_count,
            "conflicting_record_ids": conflicting_ids,
            "conflicting_records_summary": conflicting_summary,
            "query_status": "SUCCESS"
        }

        if not is_novel and strict_raise:
            raise NoveltyVerificationError(
                f"Novelty verification FAILED for {portal} at ({lat}, {lon})! "
                f"Found {conflict_count} conflicting records within {radius_m}m "
                f"in window {start_str} to {end_str}. Sample conflicts: "
                f"{verification_record['conflicting_record_ids']}. Cannot label NOVEL_INCIDENT."
            )

        return verification_record


# ==============================================================================
# 2. Duplicate Evidence Prioritization & Auditing
# ==============================================================================
class DuplicateEvidenceRatioError(Exception):
    """Raised when duplicate cases fail the minimum confirmed municipal threshold."""
    pass


class DuplicateEvidenceAuditor:
    """
    Audits duplicate cases to ensure at least 70% have confirmed municipal parent-child
    linkage, and that synthetic spatial heuristics are never labeled as empirical proof.
    """

    MIN_CONFIRMED_RATIO = 0.70

    @classmethod
    def audit_duplicate_cases(cls, cases: List[Dict[str, Any]],
                              min_ratio: float = MIN_CONFIRMED_RATIO,
                              strict_raise: bool = True) -> Dict[str, Any]:
        dup_cases = [c for c in cases if c.get("modality_type") == "CLEAR_DUPLICATE"]
        total_dup = len(dup_cases)

        if total_dup == 0:
            return {
                "total_duplicates": 0,
                "confirmed_municipal_count": 0,
                "heuristic_count": 0,
                "confirmed_ratio": 1.0,
                "required_ratio": min_ratio,
                "status": "PASS",
                "confirmed_case_ids": [],
                "heuristic_case_ids": [],
                "invalid_claims": []
            }

        confirmed_cases = []
        heuristic_cases = []
        invalid_claims = []

        for c in dup_cases:
            cid = c.get("case_id")
            meta = c.get("metadata", {})
            gt = c.get("ground_truth", {})
            ann_type = meta.get("annotation_type", "")
            conf = meta.get("label_confidence_tier", "")
            snapshot = meta.get("source_record_snapshot", {})
            parent_sr = snapshot.get("parent_sr_number")
            dup_flag = snapshot.get("duplicate")

            # Check if genuine municipal parent-child
            is_confirmed = (
                ann_type == "municipal_parent_child_record" and
                parent_sr is not None and
                dup_flag is True
            )

            if is_confirmed:
                confirmed_cases.append(cid)
            else:
                heuristic_cases.append(cid)
                # Verify that heuristic is NOT claiming empirical/high confidence
                rationale = gt.get("rationale", "").lower()
                if "official duplicate" in rationale or "empirical parent" in rationale:
                    invalid_claims.append(f"{cid}: Heuristic duplicate claims official duplicate in rationale.")
                if conf == "HIGH":
                    invalid_claims.append(f"{cid}: Heuristic duplicate claims HIGH confidence tier.")

        confirmed_count = len(confirmed_cases)
        ratio = confirmed_count / total_dup
        passed = (ratio >= min_ratio) and (len(invalid_claims) == 0)

        result = {
            "total_duplicates": total_dup,
            "confirmed_municipal_count": confirmed_count,
            "heuristic_count": len(heuristic_cases),
            "confirmed_ratio": round(ratio, 4),
            "required_ratio": min_ratio,
            "status": "PASS" if passed else "FAIL",
            "confirmed_case_ids": confirmed_cases,
            "heuristic_case_ids": heuristic_cases,
            "invalid_claims": invalid_claims
        }

        if not passed and strict_raise:
            msg = (
                f"Duplicate evidence audit FAILED! Confirmed municipal ratio is "
                f"{ratio*100:.1f}% ({confirmed_count}/{total_dup}), required >= {min_ratio*100:.1f}%. "
            )
            if invalid_claims:
                msg += f" Invalid heuristic claims detected: {invalid_claims}"
            raise DuplicateEvidenceRatioError(msg)

        return result


# ==============================================================================
# 3. Full-Context Geographic Isolation Validator (>= 2,000m)
# ==============================================================================
class GeographicIsolationViolationError(Exception):
    """Raised when cross-partition coordinates violate the 2,000m minimum buffer."""
    pass


class FullContextGeographicValidator:
    """
    Validates cross-partition spatial separation (>= 2,000m) across ALL coordinate-bearing
    entities: target reports, nearby candidate reports, and active incidents.
    Strictly forbids silent coordinate adjustment or label mutation upon failure.
    """

    MIN_DISTANCE_M = 2000.0

    @classmethod
    def extract_all_coordinate_entities(cls, cases: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        points = []
        for c in cases:
            cid = c.get("case_id")
            part = c.get("dataset_partition")
            cluster = c.get("incident_cluster_id")

            # 1. Target Report
            tgt = c.get("target_report", {})
            t_coords = tgt.get("coordinates")
            if t_coords and t_coords.get("latitude") is not None and t_coords.get("longitude") is not None:
                lat, lon = float(t_coords["latitude"]), float(t_coords["longitude"])
                if lat != 0.0 or lon != 0.0:
                    points.append({
                        "entity_id": f"{cid}:target",
                        "case_id": cid,
                        "entity_type": "target_report",
                        "partition": part,
                        "cluster": cluster,
                        "lat": lat,
                        "lon": lon
                    })

            # 2. Nearby Reports (candidates)
            ctx = c.get("active_context", {})
            for r in ctx.get("nearby_reports", []):
                rid = r.get("id")
                r_coords = r.get("coordinates")
                if r_coords and r_coords.get("latitude") is not None and r_coords.get("longitude") is not None:
                    lat, lon = float(r_coords["latitude"]), float(r_coords["longitude"])
                    if lat != 0.0 or lon != 0.0:
                        points.append({
                            "entity_id": f"{cid}:nearby:{rid}",
                            "case_id": cid,
                            "entity_type": "nearby_report",
                            "partition": part,
                            "cluster": cluster,
                            "lat": lat,
                            "lon": lon
                        })

            # 3. Active Incidents
            for inc in ctx.get("active_incidents", []):
                inc_id = inc.get("id")
                i_coords = inc.get("coordinates")
                if i_coords and i_coords.get("latitude") is not None and i_coords.get("longitude") is not None:
                    lat, lon = float(i_coords["latitude"]), float(i_coords["longitude"])
                    if lat != 0.0 or lon != 0.0:
                        points.append({
                            "entity_id": f"{cid}:incident:{inc_id}",
                            "case_id": cid,
                            "entity_type": "active_incident",
                            "partition": part,
                            "cluster": cluster,
                            "lat": lat,
                            "lon": lon
                        })

        return points

    @classmethod
    def validate_isolation(cls, cases: List[Dict[str, Any]],
                           min_distance_m: float = MIN_DISTANCE_M,
                           strict_raise: bool = True) -> Tuple[bool, float, List[Dict[str, Any]]]:
        points = cls.extract_all_coordinate_entities(cases)
        violations = []
        min_observed_dist = float('inf')

        n = len(points)
        for i in range(n):
            for j in range(i + 1, n):
                p1 = points[i]
                p2 = points[j]
                if p1["partition"] != p2["partition"]:
                    d = haversine_m(p1["lat"], p1["lon"], p2["lat"], p2["lon"])
                    if d is not None:
                        if d < min_observed_dist:
                            min_observed_dist = d
                        if d < min_distance_m:
                            violation = {
                                "entity_1": p1["entity_id"],
                                "partition_1": p1["partition"],
                                "cluster_1": p1["cluster"],
                                "coords_1": (p1["lat"], p1["lon"]),
                                "entity_2": p2["entity_id"],
                                "partition_2": p2["partition"],
                                "cluster_2": p2["cluster"],
                                "coords_2": (p2["lat"], p2["lon"]),
                                "distance_m": round(d, 2),
                                "required_min_m": min_distance_m
                            }
                            violations.append(violation)

        is_valid = (len(violations) == 0)

        if not is_valid and strict_raise:
            first_v = violations[0]
            msg = (
                f"GEOGRAPHIC ISOLATION BREACH DETECTED! {len(violations)} pairs violate the "
                f"{min_distance_m}m threshold. Closest breach: {first_v['entity_1']} ({first_v['partition_1']}) "
                f"and {first_v['entity_2']} ({first_v['partition_2']}) are {first_v['distance_m']}m apart! "
                f"Policy strictly prohibits silent shifting of coordinates or label mutation."
            )
            raise GeographicIsolationViolationError(msg)

        return is_valid, min_observed_dist, violations

    @classmethod
    def validate_bipartite_isolation(cls, cases_a: List[Dict[str, Any]], cases_b: List[Dict[str, Any]],
                                     min_distance_m: float = MIN_DISTANCE_M,
                                     strict_raise: bool = True) -> Tuple[bool, float, List[Dict[str, Any]]]:
        """
        Validates cross-partition isolation strictly across two distinct datasets.
        Checks all pairs (p_a, p_b) where p_a is from cases_a and p_b is from cases_b.
        Does not validate internal pairs within either dataset.
        """
        points_a = cls.extract_all_coordinate_entities(cases_a)
        points_b = cls.extract_all_coordinate_entities(cases_b)
        violations = []
        min_observed_dist = float('inf')

        for p1 in points_a:
            for p2 in points_b:
                if p1["partition"] != p2["partition"]:
                    d = haversine_m(p1["lat"], p1["lon"], p2["lat"], p2["lon"])
                    if d is not None:
                        if d < min_observed_dist:
                            min_observed_dist = d
                        if d < min_distance_m:
                            violation = {
                                "entity_1": p1["entity_id"],
                                "partition_1": p1["partition"],
                                "cluster_1": p1["cluster"],
                                "coords_1": (p1["lat"], p1["lon"]),
                                "entity_2": p2["entity_id"],
                                "partition_2": p2["partition"],
                                "cluster_2": p2["cluster"],
                                "coords_2": (p2["lat"], p2["lon"]),
                                "distance_m": round(d, 2),
                                "required_min_m": min_distance_m
                            }
                            violations.append(violation)

        is_valid = (len(violations) == 0)

        if not is_valid and strict_raise:
            first_v = violations[0]
            msg = (
                f"BIPARTITE GEOGRAPHIC ISOLATION BREACH DETECTED! {len(violations)} pairs violate the "
                f"{min_distance_m}m threshold. Closest breach: {first_v['entity_1']} ({first_v['partition_1']}) "
                f"and {first_v['entity_2']} ({first_v['partition_2']}) are {first_v['distance_m']}m apart!"
            )
            raise GeographicIsolationViolationError(msg)

        return is_valid, min_observed_dist, violations


# ==============================================================================
# 4. Epistemological Metadata & Anti-Fabrication Enforcer
# ==============================================================================
class EpistemologicalMetadataError(Exception):
    """Raised when epistemological tags or human verification rules are violated."""
    pass


class FabricatedHumanVerificationError(EpistemologicalMetadataError):
    """Raised when human_verified is set to True without independent human adjudication."""
    pass


class EpistemologicalMetadataEnforcer:
    """
    Enforces that every case carries valid epistemological tags, correct confidence tiers,
    full provenance metadata, and strictly prevents unsubstantiated human_verified=True claims.
    """

    @classmethod
    def infer_epistemology_from_annotation(cls, ann_type: str) -> str:
        if ann_type == "municipal_parent_child_record":
            return "CONFIRMED_MUNICIPAL"
        if ann_type == "null_coordinate_observation":
            return "EMPIRICAL_DEFECT"
        if ann_type == "isolated_spatial_query":
            return "PROVISIONAL_NEGATIVE"
        if ann_type in ["unverified_spatial_heuristic", "adjacent_corridor_candidate",
                        "co_located_orthogonal_query", "distant_sector_baseline"]:
            return "PROVISIONAL_HEURISTIC"
        return "UNKNOWN"

    @classmethod
    def validate_case_metadata(cls, case: Dict[str, Any], strict_raise: bool = True) -> List[str]:
        errors = []
        cid = case.get("case_id", "UNKNOWN")
        meta = case.get("metadata", {})
        gt = case.get("ground_truth", {})

        # 1. Epistemology Tag
        epist = meta.get("ground_truth_epistemology") or gt.get("ground_truth_epistemology")
        if not epist:
            ann_type = meta.get("annotation_type", "")
            inferred = cls.infer_epistemology_from_annotation(ann_type)
            if inferred in EPISTEMOLOGICAL_TIERS:
                epist = inferred
            else:
                errors.append(f"{cid}: Missing or unmappable ground_truth_epistemology (ann_type: '{ann_type}').")

        if epist and epist not in EPISTEMOLOGICAL_TIERS:
            errors.append(f"{cid}: Invalid ground_truth_epistemology '{epist}'. Must be one of {EPISTEMOLOGICAL_TIERS}.")

        # 2. Confidence Tier
        conf = meta.get("label_confidence_tier")
        if conf and conf not in CONFIDENCE_TIERS:
            errors.append(f"{cid}: Invalid label_confidence_tier '{conf}'. Must be one of {CONFIDENCE_TIERS}.")

        # 3. Human Verification Anti-Fabrication Rule
        hv_meta = meta.get("human_verified")
        hv_gt = gt.get("human_verified")
        is_hv = (hv_meta is True) or (hv_gt is True)

        if is_hv:
            adjudication = meta.get("human_adjudication_record") or gt.get("human_adjudication_record")
            if not adjudication or not adjudication.get("verified_by"):
                msg = (
                    f"{cid}: human_verified is True, but no independent human adjudication record "
                    f"('verified_by', 'adjudication_timestamp') is present! Fabricated ground truth prohibited."
                )
                errors.append(msg)
                if strict_raise:
                    raise FabricatedHumanVerificationError(msg)

        # 4. Provenance Metadata Completeness
        req_provenance = ["publisher", "original_source_record_id", "original_source_url", "query_endpoint", "licence"]
        for field in req_provenance:
            if not meta.get(field):
                errors.append(f"{cid}: Missing required provenance metadata field '{field}'.")

        if errors and strict_raise:
            raise EpistemologicalMetadataError("; ".join(errors))

        return errors

    @classmethod
    def validate_all_cases(cls, cases: List[Dict[str, Any]], strict_raise: bool = True) -> Dict[str, Any]:
        all_errors = []
        for c in cases:
            errs = cls.validate_case_metadata(c, strict_raise=False)
            all_errors.extend(errs)

        is_valid = (len(all_errors) == 0)
        if not is_valid and strict_raise:
            raise EpistemologicalMetadataError(
                f"Epistemological metadata validation FAILED with {len(all_errors)} errors:\n" +
                "\n".join(all_errors[:10])
            )

        return {
            "is_valid": is_valid,
            "error_count": len(all_errors),
            "errors": all_errors
        }


# ==============================================================================
# 5. Canonical Seven-Category Municipal Taxonomy & Ambiguity Documentation
# ==============================================================================
class TaxonomyMappingResult:
    def __init__(self, category: str, confidence: float, rule: str,
                 is_ambiguous: bool = False, ambiguity_notes: str = ""):
        assert category in CANONICAL_CATEGORIES, f"Category '{category}' must be one of {CANONICAL_CATEGORIES}"
        self.category = category
        self.confidence = confidence
        self.rule = rule
        self.is_ambiguous = is_ambiguous
        self.ambiguity_notes = ambiguity_notes

    def to_dict(self) -> Dict[str, Any]:
        return {
            "category": self.category,
            "confidence": self.confidence,
            "rule": self.rule,
            "is_ambiguous": self.is_ambiguous,
            "ambiguity_notes": self.ambiguity_notes
        }


class CanonicalCategoryTaxonomy:
    """
    Formalizes the mapping of municipal service request types across Chicago, San Francisco,
    and NYC to CivicSense's 7 canonical categories:
    roads, garbage, water, streetlights, drainage, footpaths, other.

    Explicitly documents ambiguous cross-cutting municipal categories rather than forcing
    unsupported equivalence.
    """

    # --------------------------------------------------------------------------
    # Chicago 311 Mapping
    # --------------------------------------------------------------------------
    @classmethod
    def map_chicago(cls, sr_type: str) -> TaxonomyMappingResult:
        s = (sr_type or "").strip().lower()

        # Documented Ambiguous / Composite Mappings (Evaluated FIRST to prevent keyword collisions)
        if any(k in s for k in ['tree removal', 'tree trim', 'tree debris', 'fallen tree']):
            return TaxonomyMappingResult(
                "other", 0.70, "CHICAGO_FORESTRY_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Forestry complaints impact roadways/sidewalks but represent botanical maintenance rather than structural defects."
            )
        if 'graffiti' in s:
            return TaxonomyMappingResult(
                "other", 0.70, "CHICAGO_GRAFFITI_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Graffiti removal is surface defacement abatement, crossing public works and private property sanitation."
            )
        if 'dead animal' in s:
            return TaxonomyMappingResult(
                "garbage", 0.75, "CHICAGO_DEAD_ANIMAL_MUNICIPAL",
                is_ambiguous=True,
                ambiguity_notes="Handled by Bureau of Sanitation under solid waste collection, though involves animal control."
            )
        if any(k in s for k in ['abandoned vehicle', 'vehicle']):
            return TaxonomyMappingResult(
                "other", 0.80, "CHICAGO_VEHICLE_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Parking enforcement/vehicle abandonment obstruction; not a structural road defect."
            )
        if 'snow' in s:
            return TaxonomyMappingResult(
                "other", 0.70, "CHICAGO_SNOW_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Seasonal snow clearance assistance; municipal service access."
            )

        # High-confidence direct mappings
        if any(k in s for k in ['pothole', 'street cut', 'pavement', 'resurfacing']):
            return TaxonomyMappingResult("roads", 0.95, "CHICAGO_ROADS_SURFACE")
        if any(k in s for k in ['garbage', 'trash', 'fly dumping', 'sanitation']):
            return TaxonomyMappingResult("garbage", 0.95, "CHICAGO_SAN_REFUSE")
        if any(k in s for k in ['water on street', 'fire hydrant', 'water leak', 'water main', 'low pressure']):
            return TaxonomyMappingResult("water", 0.95, "CHICAGO_WATER_SUPPLY")
        if any(k in s for k in ['street light', 'alley light', 'traffic signal', 'lamp']):
            return TaxonomyMappingResult("streetlights", 0.95, "CHICAGO_LIGHTING_SIGNAL")
        if any(k in s for k in ['sewer', 'drain', 'catch basin', 'basement flood', 'water in basement']):
            return TaxonomyMappingResult("drainage", 0.95, "CHICAGO_DRAINAGE_SEWER")
        if any(k in s for k in ['sidewalk', 'curb damage', 'walkway']):
            return TaxonomyMappingResult("footpaths", 0.95, "CHICAGO_PEDESTRIAN_FOOTPATH")

        return TaxonomyMappingResult("other", 0.50, "CHICAGO_UNMAPPED_FALLBACK",
                                     is_ambiguous=True, ambiguity_notes="Unmapped Chicago SR type.")

    # --------------------------------------------------------------------------
    # San Francisco 311 Mapping
    # --------------------------------------------------------------------------
    @classmethod
    def map_sf(cls, service_name: str, service_subtype: str = "") -> TaxonomyMappingResult:
        full = f"{service_name or ''} {service_subtype or ''}".strip().lower()

        # Documented Ambiguous / Composite Mappings (Evaluated FIRST to prevent keyword collisions)
        if 'graffiti' in full:
            return TaxonomyMappingResult(
                "other", 0.70, "SF_GRAFFITI_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Surface graffiti abatement on public/private infrastructure; not structural concrete failure."
            )
        if any(k in full for k in ['encampment', 'homeless']):
            return TaxonomyMappingResult(
                "other", 0.65, "SF_ENCAMPMENT_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Involves social welfare, homelessness, and public health; sidewalk obstruction is secondary."
            )
        if any(k in full for k in ['tree maintenance', 'fallen tree', 'damaged tree']) or bool(re.search(r'\btree(s)?\b', full)):
            return TaxonomyMappingResult(
                "other", 0.70, "SF_FORESTRY_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Urban forestry maintenance; impacts rights-of-way but managed by Bureau of Urban Forestry."
            )
        if any(k in full for k in ['muni', 'transit', 'bus']):
            return TaxonomyMappingResult(
                "other", 0.80, "SF_TRANSIT_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Municipal transit operational feedback; out of scope of civil infrastructure."
            )

        # High-confidence direct mappings
        if any(k in full for k in ['pothole', 'street defects', 'pavement defect', 'rough road', 'sunken pavement']):
            return TaxonomyMappingResult("roads", 0.95, "SF_ROADS_SURFACE")
        if any(k in full for k in ['bulky items', 'trash', 'garbage', 'debris', 'overflowing', 'cleaning']):
            return TaxonomyMappingResult("garbage", 0.95, "SF_CLEANING_REFUSE")
        if any(k in full for k in ['water leak', 'hydrant', 'clean water', 'water main']):
            return TaxonomyMappingResult("water", 0.95, "SF_WATER_UTILITY")
        if any(k in full for k in ['streetlight', 'light out', 'lamp', 'damaged pole']):
            return TaxonomyMappingResult("streetlights", 0.95, "SF_LIGHTING_POLE")
        if any(k in full for k in ['sewer', 'flooding', 'catch basin', 'clogged drain', 'sewers']):
            return TaxonomyMappingResult("drainage", 0.95, "SF_DRAINAGE_SEWER")
        if any(k in full for k in ['sidewalk or curb', 'damaged sidewalk', 'curb', 'cracked concrete', 'sidewalk']):
            return TaxonomyMappingResult("footpaths", 0.95, "SF_SIDEWALK_CURB")

        return TaxonomyMappingResult("other", 0.50, "SF_UNMAPPED_FALLBACK",
                                     is_ambiguous=True, ambiguity_notes="Unmapped SF service type.")

    # --------------------------------------------------------------------------
    # NYC 311 Mapping
    # --------------------------------------------------------------------------
    @classmethod
    def map_nyc(cls, complaint_type: str, descriptor: str = "") -> TaxonomyMappingResult:
        full = f"{complaint_type or ''} {descriptor or ''}".strip().lower()

        # Documented Ambiguous / Composite Mappings (Evaluated FIRST to prevent keyword collisions)
        if any(k in full for k in ['illegal parking', 'blocked driveway']):
            return TaxonomyMappingResult(
                "other", 0.80, "NYC_PARKING_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Traffic/parking regulation enforcement (including blocked hydrants); not a water supply or road defect."
            )
        if any(k in full for k in ['damaged tree', 'overgrown tree']) or bool(re.search(r'\btree(s)?\b', full)):
            return TaxonomyMappingResult(
                "other", 0.70, "NYC_FORESTRY_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Handled by NYC Parks & Recreation; impacts streets/footpaths but categorized as forestry."
            )
        if 'graffiti' in full:
            return TaxonomyMappingResult(
                "other", 0.70, "NYC_GRAFFITI_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Surface vandalism cleanup; crosses multiple municipal jurisdictions."
            )
        if any(k in full for k in ['noise', 'residential noise', 'street noise']):
            return TaxonomyMappingResult(
                "other", 0.85, "NYC_ACOUSTIC_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Acoustic quality of life complaint; non-physical municipal grievance."
            )
        if 'building' in full:
            return TaxonomyMappingResult(
                "other", 0.75, "NYC_BUILDING_AMBIGUOUS",
                is_ambiguous=True,
                ambiguity_notes="Department of Buildings code compliance; private structural defect."
            )

        # High-confidence direct mappings
        if any(k in full for k in ['street condition', 'pothole', 'highway condition', 'cave-in']):
            return TaxonomyMappingResult("roads", 0.95, "NYC_ROADS_SURFACE")
        if any(k in full for k in ['sanitation condition', 'missed collection', 'dirty condition', 'rodent', 'litter']):
            return TaxonomyMappingResult("garbage", 0.95, "NYC_SANITATION_REFUSE")
        if any(k in full for k in ['water system', 'hydrant running', 'water leak', 'no water']):
            return TaxonomyMappingResult("water", 0.95, "NYC_WATER_SUPPLY")
        if any(k in full for k in ['street light condition', 'traffic signal', 'lamp', 'street light']):
            return TaxonomyMappingResult("streetlights", 0.95, "NYC_LIGHTING_SIGNAL")
        if any(k in full for k in ['sewer', 'catch basin', 'manhole overflow', 'street flooding']):
            return TaxonomyMappingResult("drainage", 0.95, "NYC_SEWER_DRAINAGE")
        if any(k in full for k in ['sidewalk condition', 'broken sidewalk', 'curb condition']):
            return TaxonomyMappingResult("footpaths", 0.95, "NYC_SIDEWALK_CURB")

        return TaxonomyMappingResult("other", 0.50, "NYC_UNMAPPED_FALLBACK",
                                     is_ambiguous=True, ambiguity_notes="Unmapped NYC complaint type.")
