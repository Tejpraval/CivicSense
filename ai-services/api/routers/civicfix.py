"""
FastAPI Router for CivicFix AI Workflow Intelligence

Mounts POST /api/v1/civicfix/analyze endpoint with input validation and service authorization.
"""

import logging
from typing import Optional
from fastapi import APIRouter, HTTPException, Depends, status, Header

from api.config import AI_SERVICE_TOKEN, PROMPT_VERSION
from api.schemas import ClassificationAnalysis, ErrorResponse
from api.civicfix.schemas.models import CivicFixRequest, CivicFixResponse
from api.civicfix.pipeline.orchestrator import CivicFixPipeline
from api.routers.classify import verify_service_token

router = APIRouter(prefix="/api/v1/civicfix", tags=["CivicFix Intelligence"])

# Shared pipeline instance
pipeline_instance = CivicFixPipeline()
logger = logging.getLogger(__name__)


def get_pipeline() -> CivicFixPipeline:
    return pipeline_instance


@router.post(
    "/analyze",
    response_model=CivicFixResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid input payload"},
        401: {"model": ErrorResponse, "description": "Missing authorization token"},
        403: {"model": ErrorResponse, "description": "Invalid service token"},
        422: {"model": ErrorResponse, "description": "AI Output validation failure"},
        503: {"model": ErrorResponse, "description": "Ollama or LLM inference service unavailable"}
    },
    dependencies=[Depends(verify_service_token)]
)
async def analyze_report(
    request: CivicFixRequest,
    pipeline: CivicFixPipeline = Depends(get_pipeline)
):
    """
    Analyzes a civic complaint using the 8-stage CivicFix workflow intelligence pipeline.
    Returns full structured CivicFix analysis and backwards-compatible classification fields.
    """
    full_text = f"{request.title}. {request.description}".strip()

    try:
        analysis_result = pipeline.analyze_complaint(
            complaint_text=full_text,
            category_hint=request.category,
            location=request.location,
            visual_evidence=request.visual_evidence
        )

        # Derive backwards-compatible ClassificationAnalysis
        mapped_category = analysis_result.taxonomy_mapping.civicsense_category

        # Determine confidence score based on pipeline certainty
        if analysis_result.evidence_assessment:
            suff = analysis_result.evidence_assessment.evidence_sufficiency
            if suff == "SUFFICIENT":
                confidence = 0.95
            elif suff == "PARTIALLY_SUFFICIENT":
                confidence = 0.85
            else:
                confidence = 0.70
        elif analysis_result.boundary.boundary_status in {"EXPLICITLY_UNSUPPORTED", "PREVIOUS_COMPLAINT_UNRESOLVED"}:
            confidence = 0.95
        else:
            confidence = 0.60

        classification_analysis = ClassificationAnalysis(
            category=mapped_category,
            confidence=confidence,
            normalizedDescription=analysis_result.complaint_understanding.complaint_summary,
            attributes={
                "civicfix_recommendation": analysis_result.recommendation,
                "boundary_status": analysis_result.boundary.boundary_status,
                "civicfix_category": analysis_result.category
            },
            model=analysis_result.execution_metadata.model,
            promptVersion="civicfix-v1"
        )

        return CivicFixResponse(
            success=True,
            analysis=analysis_result,
            classification=classification_analysis
        )

    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"AI Output Validation Error: {str(val_err)}"
        )
    except TimeoutError as time_err:
        logger.warning("CivicFix pipeline timeout (504): %s", str(time_err)[:250])
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"CivicFix Service Timeout: {str(time_err)}"
        )
    except RuntimeError as run_err:
        err_str = str(run_err)
        if "timed out" in err_str.lower() or "timeout" in err_str.lower() or "deadline exceeded" in err_str.lower():
            logger.warning("CivicFix pipeline timeout (504): %s", err_str[:250])
            raise HTTPException(
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
                detail=f"CivicFix Service Timeout: {err_str}"
            )
        if "429" in err_str or "rate limit" in err_str.lower() or "resource_exhausted" in err_str.lower() or "quota" in err_str.lower():
            logger.warning("CivicFix pipeline rate limit (429): %s", err_str[:250])
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"CivicFix Service Rate Limited: {err_str}"
            )
        logger.error("CivicFix service unavailable (503): %s", err_str[:250])
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"AI Service Error: {err_str}"
        )
    except Exception as err:
        logger.error("CivicFix unexpected pipeline error (500): %s", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected CivicFix Pipeline Error: {str(err)}"
        )
