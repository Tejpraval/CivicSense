"""
Pydantic Schemas for CivicSense Similarity Microservice

Defines strictly typed request and response contracts for:
- POST /api/v1/similarity/score
- POST /api/v1/similarity/rank
"""

from typing import List, Optional, Dict, Any, Literal
from pydantic import BaseModel, Field, field_validator, ConfigDict


class ReportCoordinate(BaseModel):
    """Geographic coordinate representation."""
    latitude: float = Field(..., ge=-90.0, le=90.0, description="Latitude [-90.0, 90.0]")
    longitude: float = Field(..., ge=-180.0, le=180.0, description="Longitude [-180.0, 180.0]")


class VisionAttributeItem(BaseModel):
    name: str = Field(..., description="Physical attribute name (e.g. depth, standing_water)")
    value: Any = Field(..., description="Attribute value (boolean, string, or number)")
    confidence: float = Field(default=1.0, ge=0.0, le=1.0)


class VisionQualityRepresentation(BaseModel):
    usability: str = Field(default="USABLE", description="'USABLE', 'DEGRADED', or 'UNUSABLE'")
    is_blurry: bool = Field(default=False)
    is_low_light: bool = Field(default=False)
    is_obstructed: bool = Field(default=False)
    quality_notes: Optional[str] = None

    @field_validator("usability")
    def validate_usability(cls, v: str) -> str:
        upper_v = (v or "").upper().strip()
        if upper_v not in {"USABLE", "DEGRADED", "UNUSABLE"}:
            return "USABLE"
        return upper_v


class VisionRepresentation(BaseModel):
    """Structured perception metadata extracted by Vision AI."""
    detected_issue: Optional[str] = Field(default=None, description="Primary observable physical defect")
    suggested_category: Optional[str] = Field(default=None, description="Suggested civic category")
    relevance: Optional[str] = Field(default="RELEVANT", description="'RELEVANT', 'IRRELEVANT', or 'AMBIGUOUS'")
    confidence: float = Field(default=1.0, ge=0.0, le=1.0, description="Vision perception confidence [0.0, 1.0]")
    attributes: List[VisionAttributeItem] = Field(default_factory=list, description="Extracted physical attributes")
    quality: Optional[VisionQualityRepresentation] = Field(default=None, description="Image quality metrics")

    @field_validator("relevance")
    def validate_relevance(cls, v: Optional[str]) -> str:
        if not v:
            return "RELEVANT"
        upper_v = v.upper().strip()
        if upper_v not in {"RELEVANT", "IRRELEVANT", "AMBIGUOUS"}:
            return "RELEVANT"
        return upper_v


class ReportRepresentation(BaseModel):
    """Lightweight representation of a citizen report for similarity evaluation."""
    id: str = Field(..., min_length=1, description="Report ObjectId or unique identifier")
    title: Optional[str] = Field(default="", max_length=200, description="Report title")
    description: Optional[str] = Field(default="", max_length=3000, description="Citizen complaint description")
    normalized_description: Optional[str] = Field(default=None, description="AI-normalized complaint summary")
    category: str = Field(..., min_length=1, max_length=50, description="Report category (e.g. roads, garbage)")
    address: Optional[str] = Field(default=None, description="Textual location address")
    coordinates: Optional[ReportCoordinate] = Field(default=None, description="Optional GPS coordinates")
    timestamp: Optional[str] = Field(default=None, description="ISO 8601 creation timestamp")
    vision: Optional[VisionRepresentation] = Field(default=None, description="Structured Vision AI metadata")


class ComponentScores(BaseModel):
    """Component score breakdown for multi-signal similarity."""
    text_score: float = Field(..., ge=0.0, le=1.0, description="Semantic text embedding cosine similarity [0.0, 1.0]")
    geo_score: float = Field(..., ge=0.0, le=1.0, description="Geospatial proximity score [0.0, 1.0]")
    category_score: float = Field(..., ge=0.0, le=1.0, description="Category compatibility score [0.0, 1.0]")
    time_score: float = Field(..., ge=0.0, le=1.0, description="Temporal decay proximity score [0.0, 1.0]")
    vision_score: float = Field(..., ge=0.0, le=1.0, description="Structured vision corroboration score [0.0, 1.0]")
    composite_score: float = Field(..., ge=0.0, le=1.0, description="Weighted composite similarity score [0.0, 1.0]")


SimilarityTier = Literal[
    "HIGH_CONFIDENCE_CANDIDATE",
    "POSSIBLE_RELATIONSHIP",
    "LOW_CONFIDENCE"
]

VisionContributionStatus = Literal[
    "CONTRIBUTED",
    "EXCLUDED_UNUSABLE",
    "EXCLUDED_IRRELEVANT",
    "EXCLUDED_LOW_CONFIDENCE",
    "ABSENT"
]


class SafetyFlags(BaseModel):
    """Transparent safety and gating indicators."""
    vision_status: VisionContributionStatus = Field(default="ABSENT")
    vision_excluded_reason: Optional[str] = None
    geo_fallback_used: bool = Field(default=False, description="True if coordinates were missing/invalid")
    is_null_island_rejected: bool = Field(default=False, description="True if [0,0] coordinates were rejected")
    temporal_decay_applied: bool = Field(default=True)


# ==============================================================================
# Endpoint Request & Response Models
# ==============================================================================

class ScoreRequest(BaseModel):
    """Request payload to score pairwise similarity between exactly two reports."""
    report_a: ReportRepresentation
    report_b: ReportRepresentation
    max_distance_meters: Optional[float] = Field(default=None, ge=10.0, le=5000.0)
    temporal_half_life_days: Optional[float] = Field(default=None, ge=0.1, le=365.0)


class ScoreResponse(BaseModel):
    """Response payload with detailed component scores and human-readable explanation."""
    success: bool = True
    scores: ComponentScores
    tier: SimilarityTier
    distance_meters: Optional[float] = Field(default=None, description="Haversine distance in meters if GPS present")
    delta_days: Optional[float] = Field(default=None, description="Time difference in days")
    reasons: List[str] = Field(default_factory=list, description="Deterministic, human-readable match reasons")
    safety_flags: SafetyFlags
    model: str = Field(default="all-MiniLM-L6-v2")
    execution_time_ms: float = Field(default=0.0)


class RankRequest(BaseModel):
    """Request payload to score and rank multiple candidates against a target report."""
    target_report: ReportRepresentation
    candidates: List[ReportRepresentation] = Field(..., max_length=100, description="Candidate reports to score and rank")
    max_distance_meters: Optional[float] = Field(default=None, ge=10.0, le=5000.0)
    temporal_half_life_days: Optional[float] = Field(default=None, ge=0.1, le=365.0)
    min_score_threshold: Optional[float] = Field(default=0.0, ge=0.0, le=1.0, description="Optional minimum score cutoff")


class RankedCandidate(BaseModel):
    """Ranked candidate report with composite score and explainability attributes."""
    candidate_id: str
    composite_score: float = Field(..., ge=0.0, le=1.0)
    tier: SimilarityTier
    component_scores: ComponentScores
    distance_meters: Optional[float] = None
    delta_days: Optional[float] = None
    reasons: List[str] = Field(default_factory=list)
    safety_flags: SafetyFlags
    vision_contribution_status: VisionContributionStatus = "ABSENT"


class RankResponse(BaseModel):
    """Response payload containing descending-ranked candidate reports."""
    success: bool = True
    target_report_id: str
    total_candidates: int
    matched_candidates_count: int
    ranked_candidates: List[RankedCandidate]
    model: str = Field(default="all-MiniLM-L6-v2")
    execution_time_ms: float = Field(default=0.0)
