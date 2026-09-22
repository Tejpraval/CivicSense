"""
Pydantic Data Models for CivicFix AI Microservice Pipeline

Defines strict structured models for every stage of the CivicFix workflow pipeline.
"""

from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field
from api.schemas import ClassificationAnalysis


CivicFixCategory = Literal[
    "Water/Sewerage",
    "Encroachment",
    "Roads/Potholes",
    "Street Light",
    "Sanitation",
    "Other"
]

EvidenceSufficiencyLabel = Literal[
    "SUFFICIENT",
    "PARTIALLY_SUFFICIENT",
    "INSUFFICIENT",
    "CONFLICTING",
    "UNSUPPORTED"
]

WorkflowAction = Literal[
    "PROCEED",
    "REQUEST_CLARIFICATION",
    "ESCALATE",
    "ABSTAIN"
]


class StructuredComplaint(BaseModel):
    category_hint: CivicFixCategory = Field(..., description="Identified CivicFix category hint")
    complaint_summary: str = Field(..., description="Concise summary of the complaint")
    location_information: str = Field(default="", description="Extracted location details from text")
    issue_information: str = Field(default="", description="Extracted issue details from text")
    previous_complaint_mentioned: bool = Field(default=False, description="Whether previous grievance was mentioned")
    previous_complaint_unresolved: bool = Field(default=False, description="Whether previous grievance remains unresolved")
    missing_information: List[str] = Field(default_factory=list, description="Missing required details")
    ambiguity_detected: bool = Field(default=False, description="Whether multi-service ambiguity was expressed")
    unsupported_claim_detected: bool = Field(default=False, description="Whether out-of-scope domain was claimed")


class BoundaryResult(BaseModel):
    boundary_status: str = Field(..., description="Deterministic boundary status name")
    action: str = Field(..., description="Boundary action (CONTINUE, ABSTAIN, ESCALATE, REQUEST_CLARIFICATION)")
    reason: str = Field(..., description="Deterministic justification")
    allow_rag: bool = Field(..., description="Whether downstream RAG and evidence stages are permitted")


class RetrievedDocument(BaseModel):
    filename: str = Field(..., description="Workflow markdown document filename")
    score: float = Field(..., description="Cosine similarity score")
    content: str = Field(..., description="Markdown document text")


class EvidenceAssessment(BaseModel):
    evidence_sufficiency: EvidenceSufficiencyLabel = Field(..., description="Evidence sufficiency assessment label")
    missing_information: List[str] = Field(default_factory=list, description="Information gaps identified by evidence agent")
    conflicting_information: List[str] = Field(default_factory=list, description="Material contradictions identified")
    evidence_supported: bool = Field(default=False, description="Whether evidence supports a valid workflow")
    rationale: str = Field(..., description="Detailed rationale for the evidence label")


class EvidenceGuardResult(BaseModel):
    applied: bool = Field(default=False, description="Whether the consistency guard altered Agent 2 output")
    reason: str = Field(default="", description="Guard override justification if triggered")
    original_sufficiency: str = Field(..., description="Evidence sufficiency label before guard")
    final_sufficiency: str = Field(..., description="Evidence sufficiency label after guard")


class WorkflowDecision(BaseModel):
    action: WorkflowAction = Field(..., description="Decision recommendation (PROCEED, REQUEST_CLARIFICATION, ESCALATE, ABSTAIN)")
    rationale: str = Field(..., description="Decision justification")
    c3_deterministic: bool = Field(default=False, description="Whether decision was derived via deterministic short-circuit")


class DecisionGuardResult(BaseModel):
    applied: bool = Field(default=False, description="Whether decision guard overrode Agent 3 output")
    reason: str = Field(default="", description="Decision guard override justification")
    original_action: str = Field(..., description="Action before decision guard")
    final_action: str = Field(..., description="Action after decision guard")


class TaxonomyMapping(BaseModel):
    civicfix_category: str = Field(..., description="Original CivicFix research category")
    civicsense_category: str = Field(..., description="Mapped CivicSense production category")
    is_exact_match: bool = Field(..., description="Whether category had a direct 1:1 match")
    mapping_rule: str = Field(..., description="Explanation of taxonomy mapping rule applied")


class ExecutionMetadata(BaseModel):
    model: str = Field(..., description="LLM model identifier used for inference")
    pipeline_version: str = Field(default="1.0.0", description="CivicFix production pipeline version")
    latency_ms: float = Field(default=0.0, description="End-to-end pipeline execution time in milliseconds")
    analyzed_at: str = Field(..., description="ISO 8601 UTC timestamp of analysis")


class CivicFixAnalysisResult(BaseModel):
    recommendation: WorkflowAction = Field(..., description="Final workflow recommendation")
    final_reason: str = Field(..., description="Authoritative reason for recommendation")
    category: str = Field(..., description="Authoritative CivicFix research category")
    complaint_understanding: StructuredComplaint
    boundary: BoundaryResult
    retrieval: Optional[Dict[str, Any]] = None
    evidence_assessment: Optional[EvidenceAssessment] = None
    evidence_guard: Optional[EvidenceGuardResult] = None
    decision: Optional[WorkflowDecision] = None
    decision_guard: Optional[DecisionGuardResult] = None
    taxonomy_mapping: TaxonomyMapping
    execution_metadata: ExecutionMetadata


class VisualEvidenceQuality(BaseModel):
    usability: str = Field(default="USABLE", description="'USABLE', 'DEGRADED', or 'UNUSABLE'")
    is_blurry: bool = Field(default=False)
    is_low_light: bool = Field(default=False)
    is_obstructed: bool = Field(default=False)
    quality_notes: Optional[str] = None


class VisualEvidencePayload(BaseModel):
    status: str = Field(default="completed", description="'completed' or 'failed'")
    summary: str = Field(..., description="Concise visual observation of physical scene and defect")
    relevance: str = Field(..., description="'RELEVANT', 'IRRELEVANT', or 'AMBIGUOUS'")
    detected_issue: Optional[str] = None
    suggested_category: Optional[str] = None
    category_matches_report: Optional[bool] = None
    contradiction_detected: bool = Field(default=False)
    contradiction_reason: Optional[str] = None
    attributes: List[Dict[str, Any]] = Field(default_factory=list)
    quality: Optional[VisualEvidenceQuality] = None
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)
    uncertainty_notes: Optional[str] = None


class CivicFixRequest(BaseModel):
    report_id: Optional[str] = Field(default=None, description="CivicSense Report ObjectId if available")
    title: str = Field(..., min_length=1, max_length=150, description="Report title")
    description: str = Field(..., min_length=1, max_length=2000, description="Detailed complaint description")
    category: Optional[str] = Field(default=None, description="Citizen-selected category")
    location: Optional[Dict[str, Any]] = Field(default=None, description="Location information")
    visual_evidence: Optional[VisualEvidencePayload] = Field(default=None, description="Optional normalized visual evidence from Vision AI perception")


class CivicFixResponse(BaseModel):
    success: bool = True
    analysis: CivicFixAnalysisResult
    classification: ClassificationAnalysis
