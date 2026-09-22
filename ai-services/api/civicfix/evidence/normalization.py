"""
CivicFix Visual Evidence Trust Normalization Layer

Applies deterministic safety boundaries and trust gating to visual observations from Vision AI.
Enforces centralized thresholds from api.config:
- VISUAL_LOW_CONFIDENCE_THRESHOLD (default 0.60)
- VISUAL_CONTRADICTION_THRESHOLD (default 0.75)

Rules enforced:
Rule A: Vision unavailable or failed -> visual_evidence = None (CivicFix runs text-only).
Rule B: UNUSABLE image -> cannot support or refute complaint claims.
Rule C: IRRELEVANT image -> cannot substantiate complaint claims (does not auto-reject).
Rule D: AMBIGUOUS image -> visual observations remain advisory only.
Rule E: confidence < VISUAL_LOW_CONFIDENCE_THRESHOLD -> unverified candidate, cannot force contradiction.
Rule F: confidence >= VISUAL_CONTRADICTION_THRESHOLD and usable and contradiction_detected -> eligible for contradiction guard.
"""

from typing import Optional, List, Dict, Any
from pydantic import BaseModel, Field

from api.civicfix.schemas.models import VisualEvidencePayload
from api.config import VISUAL_LOW_CONFIDENCE_THRESHOLD, VISUAL_CONTRADICTION_THRESHOLD


class NormalizedVisualEvidence(BaseModel):
    """Normalized visual evidence structure consumed by CivicFix Stage 4 and Stage 5."""
    is_usable: bool = True
    is_relevant: bool = True
    is_ambiguous: bool = False
    is_low_confidence: bool = False
    is_eligible_contradiction: bool = False

    summary: str
    relevance: str
    detected_issue: Optional[str] = None
    suggested_category: Optional[str] = None
    category_matches_report: Optional[bool] = None
    contradiction_detected: bool = False
    contradiction_reason: Optional[str] = None
    attributes: List[Dict[str, Any]] = Field(default_factory=list)
    confidence: float = 1.0
    usability: str = "USABLE"
    quality_notes: Optional[str] = None
    uncertainty_notes: Optional[str] = None
    trust_notes: List[str] = Field(default_factory=list)


def normalize_visual_evidence(payload: Optional[VisualEvidencePayload]) -> Optional[NormalizedVisualEvidence]:
    """
    Applies deterministic trust normalization to incoming visual evidence.
    Returns None if visual evidence is absent or failed, initiating text-only fallback.
    """
    if payload is None:
        return None

    # Rule A: Vision unavailable or failed -> text-only fallback
    if getattr(payload, "status", "failed") != "completed":
        return None

    trust_notes: List[str] = []
    usability = (payload.quality.usability if payload.quality else "USABLE").upper().strip()
    relevance = (payload.relevance or "RELEVANT").upper().strip()
    confidence = float(payload.confidence if payload.confidence is not None else 1.0)
    contradiction = bool(payload.contradiction_detected)

    # Rule B: Unusable image
    is_usable = (usability != "UNUSABLE")
    if not is_usable:
        trust_notes.append("Image is UNUSABLE; visual observations cannot corroborate or refute complaint claims.")

    # Rule C: Irrelevant image (cannot substantiate, but does not auto-reject report)
    is_relevant = (relevance == "RELEVANT")
    if relevance == "IRRELEVANT":
        trust_notes.append("Image is IRRELEVANT; visual observations cannot substantiate complaint claims.")

    # Rule D: Ambiguous image
    is_ambiguous = (relevance == "AMBIGUOUS")
    if is_ambiguous:
        trust_notes.append("Image is AMBIGUOUS; observations remain strictly advisory.")

    # Rule E: Low confidence
    is_low_confidence = (confidence < VISUAL_LOW_CONFIDENCE_THRESHOLD)
    if is_low_confidence:
        trust_notes.append(
            f"Confidence ({confidence:.2f}) < {VISUAL_LOW_CONFIDENCE_THRESHOLD:.2f}; "
            "visual claims are unverified candidates and cannot trigger contradiction guards."
        )

    # Rule F: Eligible contradiction
    # Requires usable, relevant or identifiable, confidence >= contradiction threshold, and explicit contradiction
    is_eligible_contradiction = (
        is_usable
        and not is_low_confidence
        and confidence >= VISUAL_CONTRADICTION_THRESHOLD
        and contradiction
    )
    if is_eligible_contradiction:
        trust_notes.append(
            f"Verified visual contradiction meeting confidence threshold (>={VISUAL_CONTRADICTION_THRESHOLD:.2f}) "
            "and usability criteria."
        )

    return NormalizedVisualEvidence(
        is_usable=is_usable,
        is_relevant=is_relevant,
        is_ambiguous=is_ambiguous,
        is_low_confidence=is_low_confidence,
        is_eligible_contradiction=is_eligible_contradiction,
        summary=payload.summary,
        relevance=relevance,
        detected_issue=payload.detected_issue,
        suggested_category=payload.suggested_category,
        category_matches_report=payload.category_matches_report,
        contradiction_detected=contradiction,
        contradiction_reason=payload.contradiction_reason,
        attributes=payload.attributes or [],
        confidence=confidence,
        usability=usability,
        quality_notes=payload.quality.quality_notes if payload.quality else None,
        uncertainty_notes=payload.uncertainty_notes,
        trust_notes=trust_notes
    )
