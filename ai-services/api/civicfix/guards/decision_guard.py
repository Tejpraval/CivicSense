"""
CivicFix Deterministic Decision Guard

Applies deterministic safety constraints to the Workflow Decision Agent (Agent 3).
Validates that model actions do not violate evidence states or complaint boundary conditions.
"""

from typing import Tuple
from api.civicfix.schemas.models import (
    StructuredComplaint,
    EvidenceAssessment,
    WorkflowDecision,
    DecisionGuardResult,
    WorkflowAction,
)


def apply_decision_guard(
    structured_complaint: StructuredComplaint,
    evidence_assessment: EvidenceAssessment,
    llm_decision: WorkflowDecision
) -> Tuple[WorkflowAction, str, DecisionGuardResult]:
    """
    Validates final action against structured complaint and evidence assessment.
    Returns (final_action, final_reason, guard_result).
    """
    original_action = llm_decision.action
    previous_unresolved = structured_complaint.previous_complaint_unresolved
    evidence_sufficiency = evidence_assessment.evidence_sufficiency

    # 1. Previous unresolved complaint -> ESCALATE
    if previous_unresolved:
        applied = original_action != "ESCALATE"
        reason = "Deterministic guard: the complaint explicitly indicates that a previous complaint or request remains unresolved."
        return (
            "ESCALATE",
            reason,
            DecisionGuardResult(
                applied=applied,
                reason=reason,
                original_action=original_action,
                final_action="ESCALATE"
            )
        )

    # 2. Unsupported workflow
    if evidence_sufficiency == "UNSUPPORTED":
        applied = original_action != "ABSTAIN"
        reason = "Deterministic guard: available evidence does not support a reliable municipal workflow."
        return (
            "ABSTAIN",
            reason,
            DecisionGuardResult(
                applied=applied,
                reason=reason,
                original_action=original_action,
                final_action="ABSTAIN"
            )
        )

    # 3. Conflicting evidence
    if evidence_sufficiency == "CONFLICTING":
        applied = original_action != "REQUEST_CLARIFICATION"
        reason = "Deterministic guard: available evidence is conflicting and requires clarification before a safe decision can be made."
        return (
            "REQUEST_CLARIFICATION",
            reason,
            DecisionGuardResult(
                applied=applied,
                reason=reason,
                original_action=original_action,
                final_action="REQUEST_CLARIFICATION"
            )
        )

    # 4. Insufficient evidence
    if evidence_sufficiency == "INSUFFICIENT":
        applied = original_action != "REQUEST_CLARIFICATION"
        reason = "Deterministic guard: evidence is insufficient for a reliable workflow decision."
        return (
            "REQUEST_CLARIFICATION",
            reason,
            DecisionGuardResult(
                applied=applied,
                reason=reason,
                original_action=original_action,
                final_action="REQUEST_CLARIFICATION"
            )
        )

    # 5. Partially sufficient evidence -> Preserve Agent 3 decision
    if evidence_sufficiency == "PARTIALLY_SUFFICIENT":
        return (
            original_action,
            llm_decision.rationale,
            DecisionGuardResult(
                applied=False,
                reason="Partial evidence is not automatically decision-blocking; Agent 3 decision preserved.",
                original_action=original_action,
                final_action=original_action
            )
        )

    # 6. Sufficient evidence -> Preserve Agent 3 decision
    if evidence_sufficiency == "SUFFICIENT":
        return (
            original_action,
            llm_decision.rationale,
            DecisionGuardResult(
                applied=False,
                reason="Evidence is sufficient; Agent 3 decision preserved.",
                original_action=original_action,
                final_action=original_action
            )
        )

    # 7. Fallback: fail safely to clarification
    applied = original_action != "REQUEST_CLARIFICATION"
    reason = "Deterministic guard: evidence state is unknown, so the workflow decision cannot be safely validated."
    return (
        "REQUEST_CLARIFICATION",
        reason,
        DecisionGuardResult(
            applied=applied,
            reason=reason,
            original_action=original_action,
            final_action="REQUEST_CLARIFICATION"
        )
    )
