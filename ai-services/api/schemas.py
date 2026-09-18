"""
Pydantic Schemas for CivicSense AI Production API

Defines strict request and response structures for report classification.
Excludes priority assessment from the classification contract.
"""

from typing import Optional, Dict, Any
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
