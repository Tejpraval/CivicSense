"""
Pydantic Schemas for CivicSense AI Production API

Defines strict request and response structures for report classification.
Excludes priority assessment from the classification contract.
"""

from typing import Optional, Dict, Any, List
from pydantic import BaseModel, Field, field_validator, ConfigDict


class LocationCoordinates(BaseModel):
    latitude: Optional[float] = None
    longitude: Optional[float] = None


class ClassificationRequest(BaseModel):
    reportId: Optional[str] = Field(default=None, description="Backend report ObjectId if available")
    title: str = Field(..., min_length=1, max_length=150, description="Report title")
    description: str = Field(..., min_length=1, max_length=2000, description="Detailed problem description")
    category: Optional[str] = Field(default=None, description="Citizen-selected category")
    location: Optional[LocationCoordinates] = None


class ClassificationAnalysis(BaseModel):
    category: str = Field(..., description="Validated canonical category")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Model confidence score between 0.0 and 1.0")
    normalizedDescription: str = Field(..., description="Concise, normalized problem summary")
    attributes: Dict[str, Any] = Field(default_factory=dict, description="Structured analysis attributes")
    model: str = Field(..., description="Model identifier used for inference")
    promptVersion: str = Field(..., description="Version of the prompt template used")

    @field_validator("confidence")

    def validate_confidence(cls, v: float) -> float:
        if not (0.0 <= v <= 1.0):
            raise ValueError("Confidence score must be between 0.0 and 1.0")
        return round(float(v), 4)


class ClassificationResponse(BaseModel):
    success: bool = True
    analysis: ClassificationAnalysis


class ErrorResponse(BaseModel):
    success: bool = False
    error: str
    details: Optional[Any] = None


# ==============================================================================
# Vision AI Production Schemas
# ==============================================================================

class VisionImagePayload(BaseModel):
    """
    Image payload containing Base64-encoded image data.
    FastAPI receives raw image data exclusively; local filesystem paths are not accepted.
    """
    data: str = Field(..., min_length=10, description="Base64-encoded image string")
    mime_type: Optional[str] = Field(default="image/jpeg", description="MIME type of the image (image/jpeg, image/png, image/webp)")


class VisionQuality(BaseModel):
    usability: str = Field(..., description="Image usability: 'USABLE', 'DEGRADED', or 'UNUSABLE'")
    is_blurry: bool = Field(default=False)
    is_low_light: bool = Field(default=False)
    is_obstructed: bool = Field(default=False)
    quality_notes: Optional[str] = None

    @field_validator("usability")
    def validate_usability(cls, v: str) -> str:
        upper_v = v.upper().strip()
        if upper_v not in {"USABLE", "DEGRADED", "UNUSABLE"}:
            raise ValueError(f"Invalid usability '{v}'. Must be 'USABLE', 'DEGRADED', or 'UNUSABLE'")
        return upper_v


class VisionAttribute(BaseModel):
    name: str
    value: Any
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)


class VisionAnalysis(BaseModel):
    """Structured perception output schema conforming strictly to M4.2/M4.3 evaluation contract."""
    status: str = Field(default="completed", description="Vision analysis status: 'completed' or 'failed'")
    summary: str = Field(..., description="1-2 concise sentences describing visible scene and defect")
    relevance: str = Field(..., description="'RELEVANT', 'IRRELEVANT', or 'AMBIGUOUS'")
    detected_issue: Optional[str] = Field(default=None, description="Primary observable physical defect")
    suggested_category: str = Field(..., description="Suggested civic category based on physical evidence")
    category_matches_report: bool = Field(..., description="Whether suggested_category matches citizen category")
    contradiction_detected: bool = Field(default=False, description="True if image contradicts citizen description")
    contradiction_reason: Optional[str] = None
    attributes: List[VisionAttribute] = Field(default_factory=list)
    quality: VisionQuality
    confidence: float = Field(..., ge=0.0, le=1.0, description="Overall perception certainty [0.0, 1.0]")
    uncertainty_notes: Optional[str] = None
    model: str = Field(..., description="Model identifier used for vision inference")
    prompt_version: str = Field(..., description="Prompt template version")
    analyzed_at: str = Field(..., description="ISO 8601 timestamp of analysis completion")

    @field_validator("relevance")
    def validate_relevance(cls, v: str) -> str:
        upper_v = v.upper().strip()
        if upper_v not in {"RELEVANT", "IRRELEVANT", "AMBIGUOUS"}:
            raise ValueError(f"Invalid relevance '{v}'. Must be 'RELEVANT', 'IRRELEVANT', or 'AMBIGUOUS'")
        return upper_v


class VisionAnalysisRequest(BaseModel):
    """Production vision analysis request payload."""
    report_id: Optional[str] = Field(default=None, description="Backend report ObjectId if available")
    title: str = Field(..., min_length=1, max_length=150, description="Report title")
    description: str = Field(..., min_length=1, max_length=2000, description="Detailed problem description")
    category: str = Field(..., min_length=1, max_length=50, description="Citizen-selected category")
    images: List[VisionImagePayload] = Field(..., min_length=1, max_length=3, description="1 to 3 Base64-encoded report images")


class VisionAnalysisResponse(BaseModel):
    success: bool = True
    analysis: VisionAnalysis


# ==============================================================================
# Resolution Evidence Vision Schemas (M4C.5)
# ==============================================================================

class ResolutionVisionAnalysis(BaseModel):
    """Structured perception output schema for field resolution evidence comparison."""
    status: str = Field(default="completed", description="Analysis status: 'completed' or 'failed'")
    summary: str = Field(..., description="1-2 concise sentences describing visible scene and observed physical changes")
    detected_issue: Optional[str] = Field(default=None, description="Primary observable defect, or null")
    detected_fix: Optional[str] = Field(default=None, description="Primary observable physical remediation, or null")
    is_plausible_fix: Optional[bool] = Field(default=None, description="Advisory indicator whether physical changes match reported work")
    confidence: float = Field(..., ge=0.0, le=1.0, description="Overall perception certainty [0.0, 1.0]")
    quality: VisionQuality
    relevance: str = Field(..., description="'RELEVANT', 'IRRELEVANT', or 'AMBIGUOUS'")
    contradiction_detected: bool = Field(default=False, description="True if evidence contradicts stated work or reported defect")
    contradiction_reason: Optional[str] = None
    uncertainty_notes: Optional[str] = None
    model: str = Field(..., description="Model identifier used for vision inference")
    prompt_version: str = Field(..., description="Prompt template version")
    analyzed_at: str = Field(..., description="ISO 8601 timestamp of analysis completion")

    @field_validator("relevance")
    def validate_relevance(cls, v: str) -> str:
        upper_v = v.upper().strip()
        if upper_v not in {"RELEVANT", "IRRELEVANT", "AMBIGUOUS"}:
            raise ValueError(f"Invalid relevance '{v}'. Must be 'RELEVANT', 'IRRELEVANT', or 'AMBIGUOUS'")
        return upper_v


class ResolutionVisionRequest(BaseModel):
    """Production resolution evidence vision analysis request payload."""
    incident_id: Optional[str] = Field(default=None, description="Backend incident ObjectId")
    resolution_id: Optional[str] = Field(default=None, description="Backend resolution ObjectId")
    category: str = Field(..., min_length=1, max_length=50, description="Incident category")
    title: str = Field(..., min_length=1, max_length=150, description="Incident title")
    description: str = Field(..., min_length=1, max_length=2000, description="Detailed defect description")
    work_summary: str = Field(..., min_length=1, max_length=2000, description="Field worker summary of work done")
    before_images: List[VisionImagePayload] = Field(default_factory=list, max_length=3, description="0 to 3 Before images")
    after_images: List[VisionImagePayload] = Field(default_factory=list, max_length=3, description="0 to 3 After images")


class ResolutionVisionResponse(BaseModel):
    success: bool = True
    analysis: ResolutionVisionAnalysis
