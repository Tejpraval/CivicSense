"""
Tests for CivicFix + Vision AI Multimodal Fusion (Milestone 4.6)

Validates:
- Visual trust normalization layer (Rules A through F)
- Centralized confidence threshold enforcement (0.60 and 0.75)
- Evidence Agent multimodal prompt integration
- Deterministic Evidence Consistency Guard with visual contradictions
- FastAPI /civicfix/analyze endpoint with and without visual evidence
"""

import sys
from pathlib import Path
from unittest.mock import MagicMock, patch
import pytest

# Ensure ai-services root is in Python sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from api.config import VISUAL_LOW_CONFIDENCE_THRESHOLD, VISUAL_CONTRADICTION_THRESHOLD
from api.civicfix.schemas.models import (
    VisualEvidencePayload,
    VisualEvidenceQuality,
    StructuredComplaint,
    EvidenceAssessment,
    BoundaryResult,
    TaxonomyMapping,
    ExecutionMetadata,
    CivicFixAnalysisResult,
)
from api.civicfix.evidence.normalization import (
    normalize_visual_evidence,
    NormalizedVisualEvidence,
)
from api.civicfix.guards.evidence_guard import apply_evidence_consistency_guard
from api.civicfix.evidence.agent import EvidenceAgentC2


client = TestClient(app)


# ==============================================================================
# 1. Visual Trust Normalization Unit Tests
# ==============================================================================

def test_normalization_rule_a_null_or_failed():
    """Rule A: None or failed vision payload yields None (triggers text-only fallback)."""
    assert normalize_visual_evidence(None) is None

    failed_payload = VisualEvidencePayload(
        status="failed",
        summary="Vision pipeline failed",
        relevance="IRRELEVANT"
    )
    assert normalize_visual_evidence(failed_payload) is None


def test_normalization_rule_b_unusable_image():
    """Rule B: Unusable image is marked is_usable=False; cannot corroborate or refute."""
    payload = VisualEvidencePayload(
        status="completed",
        summary="Extremely blurry image of asphalt",
        relevance="RELEVANT",
        quality=VisualEvidenceQuality(usability="UNUSABLE", is_blurry=True),
        confidence=0.85,
        contradiction_detected=True
    )
    norm = normalize_visual_evidence(payload)
    assert norm is not None
    assert norm.is_usable is False
    assert norm.is_eligible_contradiction is False
    assert any("UNUSABLE" in note for note in norm.trust_notes)


def test_normalization_rule_c_irrelevant_image():
    """Rule C: Irrelevant image is marked is_relevant=False; cannot substantiate complaint."""
    payload = VisualEvidencePayload(
        status="completed",
        summary="Close up of a domestic house cat",
        relevance="IRRELEVANT",
        confidence=0.95
    )
    norm = normalize_visual_evidence(payload)
    assert norm is not None
    assert norm.is_relevant is False
    assert norm.is_usable is True
    assert any("IRRELEVANT" in note for note in norm.trust_notes)


def test_normalization_rule_d_ambiguous_image():
    """Rule D: Ambiguous image is marked is_ambiguous=True; advisory only."""
    payload = VisualEvidencePayload(
        status="completed",
        summary="Tree shadow across road surface",
        relevance="AMBIGUOUS",
        confidence=0.70
    )
    norm = normalize_visual_evidence(payload)
    assert norm is not None
    assert norm.is_ambiguous is True
    assert any("AMBIGUOUS" in note for note in norm.trust_notes)


def test_normalization_rule_e_low_confidence():
    """Rule E: Confidence < 0.60 is marked is_low_confidence=True; cannot force contradiction."""
    assert VISUAL_LOW_CONFIDENCE_THRESHOLD == 0.60

    payload = VisualEvidencePayload(
        status="completed",
        summary="Unclear surface anomaly",
        relevance="RELEVANT",
        confidence=0.55,
        contradiction_detected=True
    )
    norm = normalize_visual_evidence(payload)
    assert norm is not None
    assert norm.is_low_confidence is True
    assert norm.is_eligible_contradiction is False
    assert any("Confidence" in note for note in norm.trust_notes)


def test_normalization_rule_f_eligible_contradiction():
    """Rule F: Confidence >= 0.75, usable, contradiction_detected -> is_eligible_contradiction=True."""
    assert VISUAL_CONTRADICTION_THRESHOLD == 0.75

    payload = VisualEvidencePayload(
        status="completed",
        summary="Completely smooth, freshly paved asphalt road with zero defects",
        relevance="RELEVANT",
        detected_issue="no defects observable",
        contradiction_detected=True,
        contradiction_reason="Image shows clear undamaged road, contradicting deep pothole claim",
        confidence=0.88,
        quality=VisualEvidenceQuality(usability="USABLE")
    )
    norm = normalize_visual_evidence(payload)
    assert norm is not None
    assert norm.is_usable is True
    assert norm.is_low_confidence is False
    assert norm.is_eligible_contradiction is True


# ==============================================================================
# 2. Evidence Consistency Guard Tests
# ==============================================================================

def test_guard_with_eligible_visual_contradiction():
    """Eligible visual contradiction deterministically forces CONFLICTING label."""
    structured = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Huge pothole on Main Street",
        location_information="Main Street near Sector 17",
        issue_information="huge pothole causing accidents"
    )
    evidence = EvidenceAssessment(
        evidence_sufficiency="SUFFICIENT",
        evidence_supported=True,
        rationale="Text provides clear road defect and location."
    )
    norm_visual = NormalizedVisualEvidence(
        is_usable=True,
        is_relevant=True,
        is_ambiguous=False,
        is_low_confidence=False,
        is_eligible_contradiction=True,
        summary="Intact smooth road",
        relevance="RELEVANT",
        contradiction_detected=True,
        contradiction_reason="Photograph shows completely clear road with no potholes",
        confidence=0.90
    )

    guarded, guard_result = apply_evidence_consistency_guard(
        structured_complaint=structured,
        evidence_assessment=evidence,
        complaint_text="Huge pothole on Main Street near Sector 17",
        visual_evidence=norm_visual
    )

    assert guarded.evidence_sufficiency == "CONFLICTING"
    assert guard_result.applied is True
    assert "Visual evidence" in guard_result.reason
    assert any("Visual evidence" in c for c in guarded.conflicting_information)


def test_guard_with_low_confidence_contradiction_ignored():
    """Low confidence visual contradiction (<0.60) CANNOT override evidence to CONFLICTING."""
    structured = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Huge pothole on Main Street",
        location_information="Main Street near Sector 17",
        issue_information="huge pothole"
    )
    evidence = EvidenceAssessment(
        evidence_sufficiency="SUFFICIENT",
        evidence_supported=True,
        rationale="Text provides clear road defect and location."
    )
    norm_visual = NormalizedVisualEvidence(
        is_usable=True,
        is_relevant=True,
        is_ambiguous=False,
        is_low_confidence=True,
        is_eligible_contradiction=False,  # Not eligible due to low confidence!
        summary="Possible road shadow",
        relevance="RELEVANT",
        contradiction_detected=True,
        confidence=0.50
    )

    guarded, guard_result = apply_evidence_consistency_guard(
        structured_complaint=structured,
        evidence_assessment=evidence,
        complaint_text="Huge pothole on Main Street near Sector 17",
        visual_evidence=norm_visual
    )

    # Label remains SUFFICIENT because low-confidence visual contradiction is ignored!
    assert guarded.evidence_sufficiency == "SUFFICIENT"
    assert guard_result.applied is False


def test_guard_without_visual_evidence_preserves_text_behavior():
    """When visual_evidence is None, existing text behavior is 100% unchanged."""
    structured = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Pothole on Main Street",
        location_information="Main Street near Sector 17",
        issue_information="pothole"
    )
    evidence = EvidenceAssessment(
        evidence_sufficiency="SUFFICIENT",
        evidence_supported=True,
        rationale="Text provides clear road defect and location."
    )

    guarded, guard_result = apply_evidence_consistency_guard(
        structured_complaint=structured,
        evidence_assessment=evidence,
        complaint_text="Pothole on Main Street near Sector 17",
        visual_evidence=None
    )

    assert guarded.evidence_sufficiency == "SUFFICIENT"
    assert guard_result.applied is False


# ==============================================================================
# 3. Evidence Agent C2 Prompt Rendering
# ==============================================================================

def test_evidence_agent_multimodal_prompt():
    """Verifies that EvidenceAgentC2 formats the visual observation section when usable."""
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = '{"evidence_sufficiency": "SUFFICIENT", "rationale": "Corroborated by image."}'

    agent = EvidenceAgentC2(mock_llm)
    structured = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Pothole on Main Street",
        location_information="Main Street",
        issue_information="deep pothole"
    )
    norm_visual = NormalizedVisualEvidence(
        is_usable=True,
        is_relevant=True,
        summary="Deep asphalt crater with exposed aggregate",
        relevance="RELEVANT",
        detected_issue="pothole crater",
        confidence=0.88
    )

    result = agent.assess_evidence(
        structured_complaint=structured,
        retrieved_document_content="Road workflow documentation...",
        full_complaint_text="Pothole on Main Street",
        visual_evidence=norm_visual
    )

    assert result.evidence_sufficiency == "SUFFICIENT"
    call_args = mock_llm.generate_response.call_args[1]
    prompt = call_args["user_prompt"]
    assert "VISUAL PERCEPTION EVIDENCE" in prompt
    assert "Deep asphalt crater with exposed aggregate" in prompt
    assert "Perception Certainty: 0.88" in prompt


# ==============================================================================
# 4. FastAPI /api/v1/civicfix/analyze Multimodal Integration
# ==============================================================================

@patch("api.civicfix.pipeline.orchestrator.CivicFixPipeline.analyze_complaint")
def test_fastapi_civicfix_with_visual_evidence(mock_analyze):
    """Tests POST /api/v1/civicfix/analyze accepting visual_evidence payload."""
    mock_analyze.return_value = CivicFixAnalysisResult(
        recommendation="PROCEED",
        final_reason="All evidence verified.",
        category="Roads/Potholes",
        complaint_understanding=StructuredComplaint(
            category_hint="Roads/Potholes",
            complaint_summary="Pothole on road",
            location_information="Sector 15",
            issue_information="Crater"
        ),
        boundary=BoundaryResult(
            boundary_status="SUPPORTED",
            action="CONTINUE",
            reason="Supported category",
            allow_rag=True
        ),
        taxonomy_mapping=TaxonomyMapping(
            civicfix_category="Roads/Potholes",
            civicsense_category="roads",
            is_exact_match=True,
            mapping_rule="1:1 match"
        ),
        execution_metadata=ExecutionMetadata(
            model="llama3.2:3b",
            latency_ms=120.0,
            analyzed_at="2026-09-22T12:00:00Z"
        )
    )

    payload = {
        "report_id": "test-rep-001",
        "title": "Severe pothole on sector 15 road",
        "description": "Deep asphalt crater creating vehicle hazard near the library gate.",
        "category": "roads",
        "location": {"latitude": 30.7333, "longitude": 76.7794},
        "visual_evidence": {
            "status": "completed",
            "summary": "Visible deep asphalt crater on paved road",
            "relevance": "RELEVANT",
            "detected_issue": "asphalt crater pothole",
            "suggested_category": "roads",
            "category_matches_report": True,
            "contradiction_detected": False,
            "confidence": 0.90,
            "quality": {
                "usability": "USABLE",
                "is_blurry": False,
                "is_low_light": False,
                "is_obstructed": False
            }
        }
    }

    response = client.post("/api/v1/civicfix/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert "analysis" in data
    assert data["analysis"]["recommendation"] == "PROCEED"
    assert mock_analyze.called
    kwargs = mock_analyze.call_args[1]
    assert kwargs["visual_evidence"] is not None
    assert kwargs["visual_evidence"].summary == "Visible deep asphalt crater on paved road"


@patch("api.civicfix.pipeline.orchestrator.CivicFixPipeline.analyze_complaint")
def test_fastapi_civicfix_without_visual_evidence_backward_compatibility(mock_analyze):
    """Tests POST /api/v1/civicfix/analyze without visual_evidence (backward compatible)."""
    mock_analyze.return_value = CivicFixAnalysisResult(
        recommendation="REQUEST_CLARIFICATION",
        final_reason="Location missing.",
        category="Street Light",
        complaint_understanding=StructuredComplaint(
            category_hint="Street Light",
            complaint_summary="Dark pole",
            location_information="",
            issue_information="Light out"
        ),
        boundary=BoundaryResult(
            boundary_status="SUPPORTED",
            action="CONTINUE",
            reason="Supported category",
            allow_rag=True
        ),
        taxonomy_mapping=TaxonomyMapping(
            civicfix_category="Street Light",
            civicsense_category="streetlights",
            is_exact_match=True,
            mapping_rule="1:1 match"
        ),
        execution_metadata=ExecutionMetadata(
            model="llama3.2:3b",
            latency_ms=95.0,
            analyzed_at="2026-09-22T12:00:00Z"
        )
    )

    payload = {
        "report_id": "test-rep-002",
        "title": "Streetlight not functioning",
        "description": "The lamp pole outside house 102 has been dark for 3 days.",
        "category": "streetlights",
        "location": {"latitude": 30.7333, "longitude": 76.7794}
    }

    response = client.post("/api/v1/civicfix/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["analysis"]["recommendation"] == "REQUEST_CLARIFICATION"
    assert mock_analyze.called
    kwargs = mock_analyze.call_args[1]
    assert kwargs.get("visual_evidence") is None
