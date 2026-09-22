"""
CivicFix Production Pipeline Orchestrator

Coordinates the complete 8-stage civic intelligence workflow:
1. Complaint Understanding (C2)
2. Workflow Boundary Check
3. RAG Document Retrieval
4. Evidence Sufficiency Assessment (C2)
5. Evidence Consistency Guard
6. Workflow Decision (C3)
7. Decision Guard
8. Final Aggregation & Taxonomy Mapping

Deterministic stage sequencing, zero hidden LLM calls, zero untracked recursive retries.
"""

import time
from datetime import datetime, timezone
from typing import Optional, Dict, Any

from api.civicfix.client import CivicFixLLMClient
from api.civicfix.complaint.agent import ComplaintAgentC2
from api.civicfix.boundary.checker import check_workflow_boundary
from api.civicfix.rag.retriever import WorkflowRetriever
from api.civicfix.evidence.agent import EvidenceAgentC2
from api.civicfix.guards.evidence_guard import apply_evidence_consistency_guard
from api.civicfix.decision.agent import DecisionAgentC3
from api.civicfix.guards.decision_guard import apply_decision_guard
from api.civicfix.taxonomy import map_civicfix_to_civicsense
from api.civicfix.schemas.models import (
    CivicFixAnalysisResult,
    ExecutionMetadata,
    WorkflowAction,
    VisualEvidencePayload,
)
from api.civicfix.evidence.normalization import normalize_visual_evidence


class CivicFixPipeline:
    """Production Pipeline Orchestrator for CivicFix intelligence."""

    def __init__(
        self,
        llm_client: Optional[CivicFixLLMClient] = None,
        retriever: Optional[WorkflowRetriever] = None,
        pipeline_version: str = "1.0.0"
    ):
        self.llm_client = llm_client or CivicFixLLMClient()
        self.retriever = retriever or WorkflowRetriever()
        self.pipeline_version = pipeline_version

        # Initialize sub-agents
        self.complaint_agent = ComplaintAgentC2(self.llm_client)
        self.evidence_agent = EvidenceAgentC2(self.llm_client)
        self.decision_agent = DecisionAgentC3(self.llm_client)

    def analyze_complaint(
        self,
        complaint_text: str,
        category_hint: Optional[str] = None,
        location: Optional[Dict[str, Any]] = None,
        visual_evidence: Optional[VisualEvidencePayload] = None
    ) -> CivicFixAnalysisResult:
        """
        Executes end-to-end analysis on report text and optional visual evidence.
        """
        start_time = time.perf_counter()
        analyzed_at = datetime.now(timezone.utc).isoformat()

        if not complaint_text or not complaint_text.strip():
            raise ValueError("Complaint text cannot be empty")

        # Deterministically normalize visual evidence
        normalized_visual = normalize_visual_evidence(visual_evidence)

        # Stage 1: Complaint Understanding
        structured = self.complaint_agent.analyze_complaint(complaint_text)

        # Stage 2: Workflow Boundary
        boundary = check_workflow_boundary(structured)

        # Handle Boundary Stop Cases (allow_rag = False)
        if not boundary.allow_rag:
            latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)
            tax_mapping = map_civicfix_to_civicsense(structured.category_hint, structured.issue_information)

            # Map boundary action to valid WorkflowAction
            boundary_action_map = {
                "ABSTAIN": "ABSTAIN",
                "ESCALATE": "ESCALATE",
                "REQUEST_CLARIFICATION": "REQUEST_CLARIFICATION",
            }
            final_action: WorkflowAction = boundary_action_map.get(boundary.action, "REQUEST_CLARIFICATION")  # type: ignore

            model_name = getattr(self.llm_client, "model_name", "llama3.2:3b")
            model_str = model_name if isinstance(model_name, str) else "mock-model"

            return CivicFixAnalysisResult(
                recommendation=final_action,
                final_reason=boundary.reason,
                category=structured.category_hint,
                complaint_understanding=structured,
                boundary=boundary,
                retrieval=None,
                evidence_assessment=None,
                evidence_guard=None,
                decision=None,
                decision_guard=None,
                taxonomy_mapping=tax_mapping,
                execution_metadata=ExecutionMetadata(
                    model=model_str,
                    pipeline_version=self.pipeline_version,
                    latency_ms=latency_ms,
                    analyzed_at=analyzed_at
                )
            )

        # Stage 3: RAG Retrieval
        retrieval_query = (
            f"Category: {structured.category_hint}\n"
            f"Issue: {structured.issue_information}\n"
            f"Summary: {structured.complaint_summary}"
        )
        retrieved_docs = self.retriever.retrieve(retrieval_query, top_k=1)
        if not retrieved_docs:
            raise RuntimeError("No workflow documents could be retrieved for this complaint")

        top_doc = retrieved_docs[0]
        retrieval_info = {
            "workflow_document": top_doc.filename,
            "score": top_doc.score
        }

        # Stage 4: Evidence Sufficiency Assessment
        raw_evidence = self.evidence_agent.assess_evidence(
            structured_complaint=structured,
            retrieved_document_content=top_doc.content,
            full_complaint_text=complaint_text,
            visual_evidence=normalized_visual
        )

        # Stage 5: Evidence Consistency Guard
        guarded_evidence, evidence_guard_result = apply_evidence_consistency_guard(
            structured_complaint=structured,
            evidence_assessment=raw_evidence,
            complaint_text=complaint_text,
            visual_evidence=normalized_visual
        )

        # Stage 6: Workflow Decision
        raw_decision = self.decision_agent.decide_action(
            structured_complaint=structured,
            evidence_assessment=guarded_evidence,
            retrieved_document_content=top_doc.content
        )

        # Stage 7: Decision Guard
        final_action, final_reason, decision_guard_result = apply_decision_guard(
            structured_complaint=structured,
            evidence_assessment=guarded_evidence,
            llm_decision=raw_decision
        )

        # Stage 8: Assembly & Taxonomy Mapping
        tax_mapping = map_civicfix_to_civicsense(structured.category_hint, structured.issue_information)
        latency_ms = round((time.perf_counter() - start_time) * 1000.0, 2)

        model_name = getattr(self.llm_client, "model_name", "llama3.2:3b")
        model_str = model_name if isinstance(model_name, str) else "mock-model"

        return CivicFixAnalysisResult(
            recommendation=final_action,
            final_reason=final_reason,
            category=structured.category_hint,
            complaint_understanding=structured,
            boundary=boundary,
            retrieval=retrieval_info,
            evidence_assessment=guarded_evidence,
            evidence_guard=evidence_guard_result,
            decision=raw_decision,
            decision_guard=decision_guard_result,
            taxonomy_mapping=tax_mapping,
            execution_metadata=ExecutionMetadata(
                model=model_str,
                pipeline_version=self.pipeline_version,
                latency_ms=latency_ms,
                analyzed_at=analyzed_at
            )
        )
