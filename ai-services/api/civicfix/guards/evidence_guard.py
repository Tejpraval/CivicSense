"""
CivicFix Deterministic Evidence Consistency Guard

Validates Evidence Agent output independently of the model recommendation.
Detects:
- Explicit material contradictions in complaint text.
- Decision-blocking missing routing information.
- Inconsistent rationale vs sufficiency claim.
- Enforcement of unsupported claims identified by Complaint Understanding.
"""

import re
from typing import Tuple, List, Optional
from api.civicfix.schemas.models import (
    StructuredComplaint,
    EvidenceAssessment,
    EvidenceGuardResult,
    EvidenceSufficiencyLabel,
)
from api.civicfix.evidence.normalization import NormalizedVisualEvidence


def contains_any(text: str, phrases: List[str]) -> bool:
    return any(p in text for p in phrases)


def has_explicit_material_conflict(complaint_text: str) -> bool:
    text = complaint_text.lower()
    contradiction_patterns = [
        r"\bwhile the same (?:message|complaint|report)\b",
        r"\bbut the same (?:message|complaint|report)\b",
        r"\bthe two descriptions\b",
        r"\bconflicting description\b",
        r"\bconflicting descriptions\b",
        r"\bcontradictory description\b",
        r"\bcontradictory descriptions\b",
        r"\bsource/status\b.*\bdisputed\b",
        r"\bsource\b.*\bdisputed\b.*\bstatus\b",
    ]
    if any(re.search(pat, text) for pat in contradiction_patterns):
        return True

    has_asserted_source = contains_any(
        text,
        [
            "coming from", "is from", "is caused by", "responsible",
            "is an illegal", "illegal encroachment"
        ]
    )
    has_competing_source = contains_any(
        text,
        [
            "may be responsible", "may have municipal permission",
            "may have permission", "but"
        ]
    )
    return has_asserted_source and has_competing_source


def has_decision_blocking_rationale(rationale: str) -> bool:
    blocking_phrases = [
        "decision-blocking", "decision blocking", "prevents safe routing",
        "prevent safe routing", "prevents safe workflow selection",
        "prevent safe workflow selection", "prevents safe selection",
        "prevent safe selection", "cannot safely select", "can't safely select",
        "cannot safely route", "can't safely route", "necessary for safe routing",
        "required for safe routing", "prevents a safe", "not enough information to safely"
    ]
    return contains_any(rationale.lower(), blocking_phrases)


def has_routing_blocking_missing_info(
    structured: StructuredComplaint,
    evidence: EvidenceAssessment,
    complaint_text: str
) -> bool:
    combined_missing = " ".join(structured.missing_information + evidence.missing_information).lower()
    location_missing = contains_any(combined_missing, ["location", "address", "landmark", "pole/junction"])
    location_value = structured.location_information.strip()

    if location_missing and not location_value:
        return True

    issue_detail_missing = contains_any(
        combined_missing,
        ["specific details", "condition", "overflow", "blockage", "type of issue"]
    )
    complaint_lower = complaint_text.lower()
    if issue_detail_missing and contains_any(
        complaint_lower,
        ["without saying whether", "without specifying whether", "not saying whether", "cannot tell what", "unclear what", "do not know whether"]
    ):
        return True

    return False


def apply_evidence_consistency_guard(
    structured_complaint: StructuredComplaint,
    evidence_assessment: EvidenceAssessment,
    complaint_text: str = "",
    visual_evidence: Optional[NormalizedVisualEvidence] = None
) -> Tuple[EvidenceAssessment, EvidenceGuardResult]:
    """
    Deterministic consistency layer after Agent 2.
    Validates evidence assessment against complaint text, domain boundaries, and visual evidence.
    Returns (guarded_assessment, guard_result).
    """
    original_label = evidence_assessment.evidence_sufficiency
    full_text = complaint_text or f"{structured_complaint.complaint_summary} {structured_complaint.issue_information}"

    # 1. Unsupported claim from Agent 1
    if structured_complaint.unsupported_claim_detected:
        changed = original_label != "UNSUPPORTED"
        new_assessment = evidence_assessment.model_copy(
            update={
                "evidence_sufficiency": "UNSUPPORTED",
                "evidence_supported": False,
                "rationale": "Guard override: Agent 1 identified an explicitly unsupported domain."
            }
        )
        return new_assessment, EvidenceGuardResult(
            applied=changed,
            reason="Agent 1 identified an explicitly unsupported claim/domain.",
            original_sufficiency=original_label,
            final_sufficiency="UNSUPPORTED"
        )

    # 2. Visual Contradiction Guard (Rules B, E, F)
    # Only triggered if visual evidence is usable, non-low-confidence, and meets contradiction threshold
    if visual_evidence and visual_evidence.is_eligible_contradiction:
        changed = original_label != "CONFLICTING"
        conflicts = list(evidence_assessment.conflicting_information)
        guard_reason = (
            f"Deterministic guard: Visual evidence directly contradicts complaint claims "
            f"({visual_evidence.contradiction_reason or 'visual defect mismatch'})."
        )
        if not any("Visual evidence" in str(c) for c in conflicts):
            conflicts.append(guard_reason)
        new_assessment = evidence_assessment.model_copy(
            update={
                "evidence_sufficiency": "CONFLICTING",
                "conflicting_information": conflicts,
                "rationale": f"Guard override: {guard_reason}"
            }
        )
        return new_assessment, EvidenceGuardResult(
            applied=changed,
            reason=guard_reason,
            original_sufficiency=original_label,
            final_sufficiency="CONFLICTING"
        )

    # 2. Material contradiction in complaint text
    if full_text and has_explicit_material_conflict(full_text):
        changed = original_label != "CONFLICTING"
        conflicts = list(evidence_assessment.conflicting_information)
        if not conflicts:
            conflicts = ["The complaint text contains an explicit material contradiction affecting workflow selection."]
        new_assessment = evidence_assessment.model_copy(
            update={
                "evidence_sufficiency": "CONFLICTING",
                "conflicting_information": conflicts,
                "rationale": "Guard override: The complaint contains an explicit material contradiction affecting workflow routing."
            }
        )
        return new_assessment, EvidenceGuardResult(
            applied=changed,
            reason="The complaint contains an explicit material contradiction affecting workflow routing.",
            original_sufficiency=original_label,
            final_sufficiency="CONFLICTING"
        )

    # 3. Agent 2 contradiction information supported by complaint
    if evidence_assessment.conflicting_information and full_text and has_explicit_material_conflict(full_text):
        changed = original_label != "CONFLICTING"
        new_assessment = evidence_assessment.model_copy(
            update={
                "evidence_sufficiency": "CONFLICTING",
                "rationale": "Guard override: Conflicting information verified against complaint text."
            }
        )
        return new_assessment, EvidenceGuardResult(
            applied=changed,
            reason="Agent 2 reported conflicting information confirmed by complaint text.",
            original_sufficiency=original_label,
            final_sufficiency="CONFLICTING"
        )

    # 4. Rationale says routing is blocked (only if not already SUFFICIENT)
    if original_label != "SUFFICIENT" and has_decision_blocking_rationale(evidence_assessment.rationale):
        changed = original_label != "INSUFFICIENT"
        new_assessment = evidence_assessment.model_copy(
            update={
                "evidence_sufficiency": "INSUFFICIENT",
                "rationale": "Guard override: Agent 2 rationale explicitly indicates safe routing is prevented."
            }
        )
        return new_assessment, EvidenceGuardResult(
            applied=changed,
            reason="Agent 2 explicitly states that the available information prevents safe routing.",
            original_sufficiency=original_label,
            final_sufficiency="INSUFFICIENT"
        )

    # 5. Routing-blocking missing info
    if has_routing_blocking_missing_info(structured_complaint, evidence_assessment, full_text):
        changed = original_label != "INSUFFICIENT"
        new_assessment = evidence_assessment.model_copy(
            update={
                "evidence_sufficiency": "INSUFFICIENT",
                "rationale": "Guard override: Required routing context is missing."
            }
        )
        return new_assessment, EvidenceGuardResult(
            applied=changed,
            reason="Required routing context is missing; the complaint cannot be safely routed from available information.",
            original_sufficiency=original_label,
            final_sufficiency="INSUFFICIENT"
        )

    # 6. No override needed
    return evidence_assessment, EvidenceGuardResult(
        applied=False,
        reason="",
        original_sufficiency=original_label,
        final_sufficiency=original_label
    )
