"""
CivicFix Deterministic Workflow Boundary Checker

Enforces deterministic boundary rules prior to RAG retrieval and downstream agents.
Evaluates:
- EXPLICITLY_UNSUPPORTED
- PREVIOUS_COMPLAINT_UNRESOLVED
- UNSUPPORTED_OR_UNIDENTIFIABLE
- UNIDENTIFIABLE
- UNCLASSIFIED_ISSUE
- INSUFFICIENT_ISSUE_INFORMATION
- AMBIGUOUS
- SUPPORTED
"""

from api.civicfix.schemas.models import StructuredComplaint, BoundaryResult

SUPPORTED_CATEGORIES = {
    "Water/Sewerage",
    "Encroachment",
    "Roads/Potholes",
    "Street Light",
    "Sanitation",
}


def check_workflow_boundary(structured_complaint: StructuredComplaint) -> BoundaryResult:
    """
    Evaluates conservative deterministic boundary conditions.
    Returns BoundaryResult indicating action, justification, and allow_rag flag.
    """
    category = structured_complaint.category_hint
    issue_information = structured_complaint.issue_information.strip()
    unsupported_claim = structured_complaint.unsupported_claim_detected
    previous_unresolved = structured_complaint.previous_complaint_unresolved
    ambiguity_detected = structured_complaint.ambiguity_detected

    # 1. Explicitly unsupported complaint
    if unsupported_claim:
        return BoundaryResult(
            boundary_status="EXPLICITLY_UNSUPPORTED",
            action="ABSTAIN",
            reason="The complaint explicitly indicates that the requested service or domain is outside supported municipal workflows.",
            allow_rag=False
        )

    # 2. Previous complaint explicitly unresolved
    if previous_unresolved:
        return BoundaryResult(
            boundary_status="PREVIOUS_COMPLAINT_UNRESOLVED",
            action="ESCALATE",
            reason="The complaint explicitly states that a previous complaint or request remains unresolved.",
            allow_rag=False
        )

    # 3. Invalid category
    if category not in SUPPORTED_CATEGORIES and category != "Other":
        return BoundaryResult(
            boundary_status="UNSUPPORTED_OR_UNIDENTIFIABLE",
            action="ABSTAIN",
            reason="The complaint category is not one of the supported civic workflow categories.",
            allow_rag=False
        )

    # 4. Other + no identifiable issue
    if category == "Other" and not issue_information:
        return BoundaryResult(
            boundary_status="UNIDENTIFIABLE",
            action="REQUEST_CLARIFICATION",
            reason="The complaint does not contain enough information to identify the civic issue or workflow.",
            allow_rag=False
        )

    # 5. Other + meaningful issue
    if category == "Other" and issue_information:
        return BoundaryResult(
            boundary_status="UNCLASSIFIED_ISSUE",
            action="CONTINUE",
            reason="The complaint contains a meaningful issue, but could not be mapped to a standard category. RAG and evidence assessment are required to determine if an official workflow exists.",
            allow_rag=True
        )

    # 6. Supported category but no issue information
    if not issue_information:
        return BoundaryResult(
            boundary_status="INSUFFICIENT_ISSUE_INFORMATION",
            action="REQUEST_CLARIFICATION",
            reason="A supported category was identified, but the complaint lacks sufficient issue details to determine the workflow.",
            allow_rag=False
        )

    # 7. Explicit ambiguity
    if ambiguity_detected:
        return BoundaryResult(
            boundary_status="AMBIGUOUS",
            action="CONTINUE",
            reason="The complaint contains ambiguity, but the issue is identifiable enough to require evidence assessment before deciding whether clarification or abstention is necessary.",
            allow_rag=True
        )

    # 8. Supported and sufficiently identifiable
    return BoundaryResult(
        boundary_status="SUPPORTED",
        action="CONTINUE",
        reason=f"The complaint has an identifiable supported category: {category}.",
        allow_rag=True
    )
