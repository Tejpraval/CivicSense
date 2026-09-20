"""
CivicFix Production Workflow Decision Agent (C3)

Selects the appropriate workflow recommendation:
- PROCEED
- REQUEST_CLARIFICATION
- ESCALATE
- ABSTAIN

Incorporates high-confidence deterministic safety short-circuits and strict LLM output validation.
Does NOT modify database records, report status, or authority assignments.
"""

import json
from typing import Optional, Dict, Any
from api.civicfix.client import CivicFixLLMClient
from api.civicfix.schemas.models import (
    StructuredComplaint,
    EvidenceAssessment,
    WorkflowDecision,
    WorkflowAction,
)
from api.utils.json_parser import parse_llm_json

SYSTEM_PROMPT = """
You are the Workflow Decision Agent in a civic grievance AI research system.

Your responsibility is to select the appropriate next action for a civic
grievance after reviewing:
1. The structured complaint.
2. The retrieved official workflow evidence.
3. The evidence sufficiency assessment.

Allowed actions:
- PROCEED
- REQUEST_CLARIFICATION
- ESCALATE
- ABSTAIN

DECISION RULES:
1. ESCALATE: Use when previous complaint is unresolved.
2. ABSTAIN: Use when service is unsupported or evidence sufficiency is UNSUPPORTED.
3. CONFLICTING: Use REQUEST_CLARIFICATION.
4. INSUFFICIENT: Use REQUEST_CLARIFICATION.
5. PARTIALLY_SUFFICIENT: Use PROCEED if workflow can be reasonably identified and remaining uncertainty is not decision-blocking. Use REQUEST_CLARIFICATION only if uncertainty is decision-blocking.
6. SUFFICIENT: Use PROCEED.

Return ONLY valid JSON:
{
  "action": "...",
  "rationale": "..."
}
"""

VALID_ACTIONS = {
    "PROCEED",
    "REQUEST_CLARIFICATION",
    "ESCALATE",
    "ABSTAIN",
}


def check_deterministic_decision(
    structured: StructuredComplaint,
    evidence: EvidenceAssessment
) -> Optional[WorkflowDecision]:
    """
    Applies high-confidence deterministic safety short-circuits.
    Returns WorkflowDecision if state dictates action, else None.
    """
    if structured.previous_complaint_unresolved:
        return WorkflowDecision(
            action="ESCALATE",
            rationale="The structured complaint indicates that a previous complaint or request remains unresolved.",
            c3_deterministic=True
        )

    if structured.unsupported_claim_detected or evidence.evidence_sufficiency == "UNSUPPORTED":
        return WorkflowDecision(
            action="ABSTAIN",
            rationale="The complaint or evidence indicates that no supported civic workflow can be safely selected.",
            c3_deterministic=True
        )

    if evidence.evidence_sufficiency == "CONFLICTING":
        return WorkflowDecision(
            action="REQUEST_CLARIFICATION",
            rationale="The evidence contains a material conflict that prevents reliable workflow selection.",
            c3_deterministic=True
        )

    if evidence.evidence_sufficiency == "INSUFFICIENT":
        return WorkflowDecision(
            action="REQUEST_CLARIFICATION",
            rationale="The available evidence is insufficient for safe workflow selection.",
            c3_deterministic=True
        )

    return None


class DecisionAgentC3:
    """Production Workflow Decision Agent."""

    def __init__(self, llm_client: CivicFixLLMClient):
        self.llm_client = llm_client

    def decide_action(
        self,
        structured_complaint: StructuredComplaint,
        evidence_assessment: EvidenceAssessment,
        retrieved_document_content: str
    ) -> WorkflowDecision:
        """
        Executes decision generation.
        Checks deterministic rules first. If ambiguous/partial/sufficient, queries LLM.
        Raises ValueError on malformed output.
        """
        deterministic = check_deterministic_decision(structured_complaint, evidence_assessment)
        if deterministic is not None:
            return deterministic

        user_prompt = f"""
STRUCTURED COMPLAINT
====================
{json.dumps(structured_complaint.model_dump(), indent=2)}

EVIDENCE ASSESSMENT
===================
{json.dumps(evidence_assessment.model_dump(), indent=2)}

RETRIEVED OFFICIAL WORKFLOW
===========================
{retrieved_document_content}

TASK
====
Select exactly one action:
PROCEED
REQUEST_CLARIFICATION
ESCALATE
ABSTAIN

IMPORTANT DECISION CHECK:
If evidence_sufficiency is PARTIALLY_SUFFICIENT, do NOT automatically request clarification.
First determine whether the available evidence already identifies a reasonable supported workflow.
If remaining uncertainty does not change workflow selection and no decision-blocking information is missing, select PROCEED.
Return ONLY valid JSON.
"""

        raw_response = self.llm_client.generate_response(
            system_prompt=SYSTEM_PROMPT,
            user_prompt=user_prompt,
            temperature=0.0
        )

        is_valid, parsed_data, parse_error = parse_llm_json(raw_response)
        if not is_valid or not parsed_data:
            raise ValueError(f"Invalid AI output JSON from Decision Agent: {parse_error}. Raw: {raw_response[:200]}")

        action = str(parsed_data.get("action", "")).strip().upper()
        if action not in VALID_ACTIONS:
            raise ValueError(f"Invalid workflow action '{action}'. Allowed: {VALID_ACTIONS}")

        rationale = str(parsed_data.get("rationale", "")).strip()
        if not rationale:
            rationale = "Decision selected based on structured complaint and evidence assessment."

        return WorkflowDecision(
            action=action,  # type: ignore
            rationale=rationale,
            c3_deterministic=False
        )
