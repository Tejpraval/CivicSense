"""
CivicSense Vision AI Benchmark Dataset Loader and Schemas

Provides strict Pydantic schemas for ground truth annotations and test cases,
as well as a robust loader for the 50-case pilot benchmark.
Preserves perception-layer taxonomy neutrality (does not alter Report.category).
"""

import json
from pathlib import Path
from typing import Dict, List, Optional, Any, Literal
from pydantic import BaseModel, Field, field_validator

from evaluation.vision_config import (
    VISION_DATASET_PATH,
    VISION_IMAGES_DIR,
    ALL_ALLOWED_CATEGORIES,
    VALID_RELEVANCE_VALUES,
    VALID_USABILITY_VALUES,
)


class AssociatedReport(BaseModel):
    """The citizen-reported complaint context attached to the evidence image."""
    title: str = Field(..., description="Citizen report title")
    description: str = Field(..., description="Citizen detailed description")
    category: str = Field(..., description="Citizen-selected category")


class VisionGroundTruth(BaseModel):
    """Ground truth expectations for evaluating VLM perception."""
    relevance: Literal["RELEVANT", "IRRELEVANT", "AMBIGUOUS"] = Field(
        ..., description="Whether photo depicts municipal infrastructure"
    )
    detected_issue: Optional[str] = Field(
        default=None, description="Expected primary physical defect"
    )
    canonical_category: Optional[str] = Field(
        default=None, description="Expected canonical category indicated by visual evidence"
    )
    category_matches_report: Optional[bool] = Field(
        default=None, description="Whether visual category corroborates citizen category"
    )
    contradiction: bool = Field(
        default=False, description="True if image physically contradicts citizen's text complaint"
    )
    usability: Literal["USABLE", "DEGRADED", "UNUSABLE"] = Field(
        ..., description="Expected image quality classification"
    )
    key_attributes: Dict[str, Any] = Field(
        default_factory=dict, description="Expected observable physical attributes"
    )
    notes: Optional[str] = Field(
        default=None, description="Annotation notes or rationale"
    )

    @field_validator("canonical_category")
    def validate_category(cls, v: Optional[str]) -> Optional[str]:
        if v is not None and v.lower() not in ALL_ALLOWED_CATEGORIES:
            raise ValueError(f"Category '{v}' not in allowed categories: {ALL_ALLOWED_CATEGORIES}")
        return v.lower() if v else None


class VisionTestCase(BaseModel):
    """An individual vision benchmark test case."""
    case_id: str = Field(..., description="Unique case identifier, e.g. VIS-PILOT-001")
    image_file: str = Field(..., description="Image filename relative to images/ directory")
    case_type: Literal[
        "canonical_issue",
        "degraded_quality",
        "irrelevant",
        "contradictory",
        "ambiguous"
    ] = Field(..., description="Stratification type of test case")
    category_bucket: str = Field(
        ..., description="Category or scenario group (roads, garbage, etc.)"
    )
    associated_report: AssociatedReport
    ground_truth: VisionGroundTruth
    evaluation_focus: str = Field(..., description="Primary capability being assessed")
    placeholder: bool = Field(
        default=True, description="True if physical image asset is pending curation"
    )

    def resolve_image_path(self, images_dir: Optional[Path] = None) -> Path:
        """Resolves the absolute path to the image file."""
        base = Path(images_dir) if images_dir else VISION_IMAGES_DIR
        return (base / self.image_file).resolve()

    def image_exists(self, images_dir: Optional[Path] = None) -> bool:
        """Checks if the actual image file is present on disk."""
        path = self.resolve_image_path(images_dir)
        return path.exists() and path.is_file() and path.stat().st_size > 0


class VisionBenchmarkDataset(BaseModel):
    """The complete benchmark dataset container."""
    metadata: Dict[str, Any]
    cases: List[VisionTestCase]


class VisionDatasetLoader:
    """Loads and queries the vision evaluation dataset."""

    def __init__(
        self,
        dataset_path: Optional[Path] = None,
        images_dir: Optional[Path] = None,
    ):
        self.dataset_path = Path(dataset_path) if dataset_path else VISION_DATASET_PATH
        self.images_dir = Path(images_dir) if images_dir else VISION_IMAGES_DIR
        self.dataset: Optional[VisionBenchmarkDataset] = None
        self._load()

    def _load(self):
        """Loads and validates dataset JSON from disk."""
        if not self.dataset_path.exists():
            raise FileNotFoundError(f"Vision dataset file not found at: {self.dataset_path}")

        raw_text = self.dataset_path.read_text(encoding="utf-8")
        raw_json = json.loads(raw_text)
        self.dataset = VisionBenchmarkDataset(**raw_json)

    @property
    def total_cases(self) -> int:
        return len(self.dataset.cases) if self.dataset else 0

    def get_case(self, case_id: str) -> Optional[VisionTestCase]:
        """Retrieves a test case by its ID."""
        if not self.dataset:
            return None
        for c in self.dataset.cases:
            if c.case_id == case_id:
                return c
        return None

    def filter_cases(
        self,
        case_type: Optional[str] = None,
        category_bucket: Optional[str] = None,
        available_only: bool = False,
    ) -> List[VisionTestCase]:
        """
        Filters cases by stratification type, category bucket, and physical file presence.
        """
        if not self.dataset:
            return []

        results = []
        for case in self.dataset.cases:
            if case_type and case.case_type != case_type:
                continue
            if category_bucket and case.category_bucket != category_bucket:
                continue
            if available_only and not case.image_exists(self.images_dir):
                continue
            results.append(case)
        return results

    def check_asset_availability(self) -> Dict[str, Any]:
        """
        Inspects physical file availability for all benchmark entries.
        Returns detailed summary of present vs missing image assets.
        """
        if not self.dataset:
            return {"total": 0, "available": 0, "missing": 0, "missing_files": []}

        available = []
        missing = []

        for case in self.dataset.cases:
            if case.image_exists(self.images_dir):
                available.append(case.case_id)
            else:
                missing.append({
                    "case_id": case.case_id,
                    "image_file": case.image_file,
                    "category": case.category_bucket,
                    "evaluation_focus": case.evaluation_focus
                })

        return {
            "total_cases": len(self.dataset.cases),
            "available_count": len(available),
            "missing_count": len(missing),
            "available_case_ids": available,
            "missing_cases": missing,
        }
