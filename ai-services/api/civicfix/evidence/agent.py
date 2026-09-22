"""
CivicFix Production Evidence Sufficiency Agent (C2)

Classifies the sufficiency of the evidence available for selecting a civic workflow.
Strictly enforces C2 labels:
- SUFFICIENT
- PARTIALLY_SUFFICIENT
- INSUFFICIENT
- CONFLICTING
- UNSUPPORTED

Applies C2 deterministic routing-context corrections and validates structured output strictly.
"""

import json
import re
from typing import Dict, Any, List, Optional
from api.civicfix.client import CivicFixLLMClient
from api.civicfix.schemas.models import (
    StructuredComplaint,
    EvidenceAssessment,
    EvidenceSufficiencyLabel,
)
from api.civicfix.evidence.normalization import NormalizedVisualEvidence
from api.utils.json_parser import parse_llm_json

BASE_SYSTEM_PROMPT = """
You are the Evidence Sufficiency Agent in a civic grievance AI research system.

Your ONLY task is to classify the sufficiency of the evidence available for
selecting a civic workflow.

You receive:
1. The original citizen complaint through the structured complaint.
2. One retrieved official workflow document.

Do NOT decide the final action.
Do NOT output PROCEED, REQUEST_CLARIFICATION, ESCALATE, or ABSTAIN.

You MUST return exactly one of:

- SUFFICIENT
- PARTIALLY_SUFFICIENT
- INSUFFICIENT
- CONFLICTING
- UNSUPPORTED

============================================================
MOST IMPORTANT PRINCIPLE
============================================================

The goal is SAFE WORKFLOW SELECTION.
Do not ask whether the complaint contains every possible detail.
Ask: "Can the system reasonably identify the civic workflow, and is there a material evidence problem that prevents safe routing?"

The retrieved document supports a workflow.
RAG MATCH IS NOT PROOF OF SUFFICIENCY.
The retrieved document cannot erase uncertainty or contradiction explicitly present in the citizen complaint.

============================================================
CRITICAL CLASSIFICATION HIERARCHY
============================================================

Use this order:
1. CONFLICTING
2. UNSUPPORTED
3. INSUFFICIENT
4. PARTIALLY_SUFFICIENT
5. SUFFICIENT

For all supported civic complaints:
CONFLICTING > INSUFFICIENT > PARTIALLY_SUFFICIENT > SUFFICIENT

Return ONLY valid JSON:
{
  "evidence_sufficiency": "...",
  "missing_information": [],
  "conflicting_information": [],
  "evidence_supported": true,
  "rationale": "..."
}
"""

C2_SYSTEM_PROMPT = BASE_SYSTEM_PROMPT + r"""

============================================================
C2 TARGETED ROUTING-CONTEXT RULES
============================================================

1. LOCALIZED INFRASTRUCTURE COMPLAINTS REQUIRE USABLE LOCAL CONTEXT
For localized infrastructure complaints such as potholes, road defects, street lights:
A statement such as "somewhere in Mohali" or "somewhere in the city" alone is NOT sufficient routing context when no usable local location is provided.
If the complaint identifies the infrastructure issue but gives only a broad city-level location and no usable local location/context:
evidence_sufficiency = "INSUFFICIENT"
Do NOT require a precise address unless the official evidence establishes that requirement.

2. MATERIAL ALTERNATIVE CAUSES
If the complaint explicitly presents materially different possible causes or routes and the distinction affects workflow selection, classify as CONFLICTING.
Examples: "the source is disputed", "could be sewer overflow or broken water pipe", "not safe to choose between the two".
evidence_sufficiency = "CONFLICTING"
and conflicting_information must contain the actual contradiction.

3. COMPLAINT EVIDENCE HAS PRIORITY
The retrieved document cannot resolve an explicit material uncertainty or contradiction in the original complaint.

4. DO NOT INVENT GOVERNMENT REQUIREMENTS
Do not claim photographs, videos, exact addresses, dates, or contact info are mandatory unless the official retrieved source explicitly establishes that requirement.

5. PRESERVE HIERARCHY
Clearly supported and safely routable -> SUFFICIENT
Limited non-blocking uncertainty -> PARTIALLY_SUFFICIENT
Blocking uncertainty or missing essential routing context -> INSUFFICIENT
Explicit material contradiction -> CONFLICTING
Unsupported domain -> UNSUPPORTED

6. MULTIMODAL VISUAL EVIDENCE HANDLING
When visual observations from uploaded photographs are present:
- Distinguish CITIZEN CLAIM from VISUAL MODEL OBSERVATION from OFFICIAL RETRIEVED WORKFLOW.
- Visual observations are candidate sensory perceptions from an AI vision model (llava:7b), NOT authoritative ground truth.
- Relevant and usable visual evidence can corroborate a citizen complaint (e.g. verifying physical defect presence). Corroboration alone does NOT force SUFFICIENT if essential routing context (such as location) is missing.
- An IRRELEVANT image cannot substantiate the complaint, but does not automatically make the complaint require clarification if the citizen text is already sufficient.
- If visual evidence is UNUSABLE or confidence is low (< 0.60), ignore visual claims and evaluate text evidence normally.
- If visual evidence clearly contradicts the complaint with high confidence (>= 0.75), classify as CONFLICTING.
"""

VALID_LABELS = {
    "SUFFICIENT",
    "PARTIALLY_SUFFICIENT",
    "INSUFFICIENT",
    "CONFLICTING",
    "UNSUPPORTED",
}


def is_localized_infrastructure_complaint(structured: StructuredComplaint, full_text: str) -> bool:
    category = structured.category_hint
    text_lower = full_text.lower()
    if category in {"Roads/Potholes", "Street Light"}:
        return True
    infrastructure_patterns = [
        r"\bpothole\b",
        r"\broad\s+defect\b",
        r"\bstreet\s*light\b",
        r"\blamp\s*post\b",
        r"\belectric\s*pole\b",
        r"\bbroken\s+road\b",
        r"\broad\s+repair\b",
    ]
    return any(re.search(pat, text_lower) for pat in infrastructure_patterns)


def has_only_broad_city_location(structured: StructuredComplaint) -> bool:
    location = structured.location_information.strip().lower()
    if not location:
        return True

    broad_locations = {
        "mohali",
        "somewhere in mohali",
        "somewhere in the city",
        "in mohali",
        "in the city",
        "the city",
        "the area",
        "somewhere in the area",
    }
    if location in broad_locations:
        return True

    broad_patterns = [
        r"^somewhere\s+in\s+mohali$",
        r"^in\s+mohali$",
        r"^somewhere\s+in\s+the\s+city$",
        r"^in\s+the\s+city$",
        r"^somewhere\s+in\s+the\s+area$",
    ]
    return any(re.search(p, location) for p in broad_patterns)


def has_material_alternative_cause(structured: StructuredComplaint, full_text: str) -> bool:
    text = full_text.lower()
    explicit_patterns = [
        r"\bsource\s+is\s+disputed\b",
        r"\bnot\s+safe\s+to\s+choose\b",
        r"\bcannot\s+safely\s+choose\b",
        r"\bcan't\s+safely\s+choose\b",
        r"\bnot\s+sure\s+whether\b",
        r"\bnot\s+sure\s+if\b",
        r"\bcould\s+be\s+either\b",
        r"\bmay\s+be\s+either\b",
        r"\bmight\s+be\s+either\b",
        r"\beither\b.+\bor\b",
        r"\b(?:alternates?|alternative)\s+between\b",
        r"\bunclear\s+whether\b",
        r"\bunclear\s+if\b",
    ]
    if any(re.search(pat, text) for pat in explicit_patterns):
        return True

    if structured.ambiguity_detected:
        issue = structured.issue_information.lower()
        workflow_terms = [
            "water", "sewer", "sewerage", "stormwater", "rainwater",
            "supply pipe", "overflow", "source", "department", "service", "ownership"
        ]
        if sum(term in issue for term in workflow_terms) >= 2:
            return True

    return False


def apply_c2_deterministic_rules(
    structured: StructuredComplaint,
    data: Dict[str, Any],
    full_text: str,
    visual_evidence: Optional[NormalizedVisualEvidence] = None
) -> Dict[str, Any]:
    """Applies C2 deterministic corrections for alternative causes, localized infrastructure, and visual contradictions."""
    # Visual Contradiction rule (Rule F: confidence >= 0.75, usable, contradiction_detected == True)
    if visual_evidence and visual_evidence.is_eligible_contradiction:
        data["evidence_sufficiency"] = "CONFLICTING"
        conflicts = data.get("conflicting_information", [])
        if not isinstance(conflicts, list):
            conflicts = []
        reason = f"Visual evidence contradiction: {visual_evidence.contradiction_reason or 'Image evidence contradicts reported complaint.'}"
        if not any("Visual evidence" in str(c) for c in conflicts):
            conflicts.append(reason)
        data["conflicting_information"] = conflicts
        data["rationale"] = f"Visual evidence directly contradicts complaint claims ({visual_evidence.contradiction_reason or 'defect mismatch'})."
        return data

    if has_material_alternative_cause(structured, full_text):
        conflicts = data.get("conflicting_information", [])
        if not isinstance(conflicts, list) or not conflicts:
            conflicts = ["The complaint presents materially different possible causes or routes that affect workflow selection."]
        data["evidence_sufficiency"] = "CONFLICTING"
        data["conflicting_information"] = conflicts
        if not data.get("rationale"):
            data["rationale"] = "The complaint contains materially unresolved alternative causes that affect workflow selection."
        return data

    if is_localized_infrastructure_complaint(structured, full_text) and has_only_broad_city_location(structured):
        data["evidence_sufficiency"] = "INSUFFICIENT"
        missing = data.get("missing_information", [])
        if not isinstance(missing, list):
            missing = []
        if not any("location" in str(item).lower() for item in missing):
            missing.append("Usable local location/context for routing")
        data["missing_information"] = missing
        data["rationale"] = (
            "The civic issue is identifiable, but only a broad city-level location is available. "
            "Usable local routing context is missing, so available evidence is insufficient for safe routing."
        )
        return data

    return data


class EvidenceAgentC2:
    """Production Evidence Sufficiency Agent."""

    def __init__(self, llm_client: CivicFixLLMClient):
        self.llm_client = llm_client

    def assess_evidence(
        self,
        structured_complaint: StructuredComplaint,
        retrieved_document_content: str,
        full_complaint_text: str = "",
        visual_evidence: Optional[NormalizedVisualEvidence] = None
    ) -> EvidenceAssessment:
        """
        Submits structured complaint, retrieved document, and optional normalized visual evidence to LLM.
        Strictly validates evidence sufficiency label.
        Raises ValueError on malformed output.
        """
        combined_text = full_complaint_text or f"{structured_complaint.complaint_summary} {structured_complaint.issue_information}"

        visual_section = ""
        if visual_evidence and visual_evidence.is_usable:
            visual_section = f"""
VISUAL PERCEPTION EVIDENCE (OBSERVATIONS FROM UPLOADED PHOTOGRAPHS)
===================================================================
NOTE: Visual observations are candidate sensory perceptions from an AI vision model (llava:7b), NOT authoritative ground truth.
- Usability: {visual_evidence.usability}
- Relevance: {visual_evidence.relevance}
- Visual Summary: {visual_evidence.summary}
- Detected Physical Issue: {visual_evidence.detected_issue or "None"}
- Suggested Category: {visual_evidence.suggested_category or "None"}
- Category Matches Report: {visual_evidence.category_matches_report}
- Contradiction Detected: {visual_evidence.contradiction_detected}
- Contradiction Reason: {visual_evidence.contradiction_reason or "None"}
- Perception Certainty: {visual_evidence.confidence:.2f}
- Physical Attributes: {json.dumps(visual_evidence.attributes)}
"""

        user_prompt = f"""
STRUCTURED COMPLAINT
====================
{json.dumps(structured_complaint.model_dump(), indent=2)}

RETRIEVED OFFICIAL WORKFLOW
===========================
{retrieved_document_content}
{visual_section}
TASK
====
Assess ONLY the sufficiency of the available evidence.
Do not decide the final action.
Use the ORIGINAL COMPLAINT contained in the structured complaint as the primary evidence.
Follow the critical classification hierarchy.
Return ONLY valid JSON.
"""

        raw_response = self.llm_client.generate_response(
            system_prompt=C2_SYSTEM_PROMPT,
            user_prompt=user_prompt,
            temperature=0.0
        )

        is_valid, parsed_data, parse_error = parse_llm_json(raw_response)
        if not is_valid or not parsed_data:
            raise ValueError(f"Invalid AI output JSON from Evidence Agent: {parse_error}. Raw: {raw_response[:200]}")

        label = str(parsed_data.get("evidence_sufficiency", "")).strip().upper()
        if label not in VALID_LABELS:
            raise ValueError(f"Invalid evidence sufficiency label '{label}'. Allowed: {VALID_LABELS}")

        parsed_data.setdefault("missing_information", [])
        parsed_data.setdefault("conflicting_information", [])
        parsed_data.setdefault("evidence_supported", label in {"SUFFICIENT", "PARTIALLY_SUFFICIENT"})
        parsed_data.setdefault("rationale", "")

        # Apply C2 deterministic edge rules (including visual contradiction guard)
        normalized = apply_c2_deterministic_rules(structured_complaint, parsed_data, combined_text, visual_evidence)

        return EvidenceAssessment(
            evidence_sufficiency=normalized["evidence_sufficiency"],
            missing_information=[str(x).strip() for x in normalized.get("missing_information", []) if str(x).strip()],
            conflicting_information=[str(x).strip() for x in normalized.get("conflicting_information", []) if str(x).strip()],
            evidence_supported=bool(normalized.get("evidence_supported", False)),
            rationale=str(normalized.get("rationale", "")).strip()
        )
