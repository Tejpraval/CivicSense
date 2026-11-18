"""
FastAPI Router for Civic Report Vision AI Perception

Mounts POST /api/v1/vision/analyze endpoint with input validation,
service-to-service authorization, and structured vision analysis.
"""

import logging
from fastapi import APIRouter, HTTPException, Depends, status
from api.routers.classify import verify_service_token
from api.schemas import (
    VisionAnalysisRequest,
    VisionAnalysisResponse,
    ResolutionVisionRequest,
    ResolutionVisionResponse,
    ErrorResponse,
)
from api.services.vision_analyzer import ProductionVisionAnalyzer

router = APIRouter(prefix="/api/v1/vision", tags=["Vision"])

# Shared vision analyzer instance
analyzer = ProductionVisionAnalyzer()
logger = logging.getLogger(__name__)


@router.post(
    "/analyze",
    response_model=VisionAnalysisResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid image payload or request parameters"},
        401: {"model": ErrorResponse, "description": "Missing authorization token"},
        403: {"model": ErrorResponse, "description": "Invalid service token"},
        422: {"model": ErrorResponse, "description": "AI output schema validation failure"},
        429: {"model": ErrorResponse, "description": "Vision inference provider rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Ollama or VLM inference service unavailable"},
        504: {"model": ErrorResponse, "description": "VLM inference request timed out"},
    },
    dependencies=[Depends(verify_service_token)],
)
async def analyze_report_vision(request: VisionAnalysisRequest):
    """
    Analyzes citizen-uploaded civic report images using multimodal VLM (llava:7b).
    Returns structured perception analysis with physical attributes, usability,
    relevance, and potential contradiction detection.
    """
    try:
        analysis = analyzer.analyze(request)
        return VisionAnalysisResponse(success=True, analysis=analysis)
    except ValueError as val_err:
        # Check if validation error is from image input or model output
        err_msg = str(val_err)
        if "Image" in err_msg or "image" in err_msg or "Base64" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid Image Input: {err_msg}",
            )
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Vision Output Validation Error: {err_msg}",
        )
    except TimeoutError as time_err:
        logger.warning("Vision analysis timeout (504): %s", str(time_err)[:250])
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"Vision Service Timeout: {str(time_err)}",
        )
    except RuntimeError as run_err:
        err_msg = str(run_err)
        if "429" in err_msg or "rate limit" in err_msg.lower() or "resource_exhausted" in err_msg.lower():
            logger.warning("Vision service rate limit (429): %s", err_msg[:250])
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Vision Service Rate Limited: {err_msg}",
            )
        logger.error("Vision service unavailable (503): %s", err_msg[:250])
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vision Service Unavailable: {err_msg}",
        )
    except Exception as err:
        logger.error("Vision service unexpected error (500): %s", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected Vision Error: {str(err)}",
        )


@router.post(
    "/compare-resolution",
    response_model=ResolutionVisionResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid resolution evidence payload"},
        401: {"model": ErrorResponse, "description": "Missing authorization token"},
        403: {"model": ErrorResponse, "description": "Invalid service token"},
        422: {"model": ErrorResponse, "description": "AI output schema validation failure"},
        429: {"model": ErrorResponse, "description": "Vision inference provider rate limit exceeded"},
        503: {"model": ErrorResponse, "description": "Ollama or VLM inference service unavailable"},
        504: {"model": ErrorResponse, "description": "VLM inference request timed out"},
    },
    dependencies=[Depends(verify_service_token)],
)
async def compare_resolution_vision(request: ResolutionVisionRequest):
    """
    Analyzes resolution evidence (Before and/or After photos) using multimodal VLM (llava:7b).
    Returns structured advisory perception analysis evaluating physical changes and plausible remediation.
    """
    try:
        analysis = analyzer.analyze_resolution(request)
        return ResolutionVisionResponse(success=True, analysis=analysis)
    except ValueError as val_err:
        err_msg = str(val_err)
        if "Image" in err_msg or "image" in err_msg or "Base64" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Invalid Image Input: {err_msg}",
            )
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"Resolution Vision Output Validation Error: {err_msg}",
        )
    except TimeoutError as time_err:
        logger.warning("Resolution vision timeout (504): %s", str(time_err)[:250])
        raise HTTPException(
            status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            detail=f"Vision Service Timeout: {str(time_err)}",
        )
    except RuntimeError as run_err:
        err_msg = str(run_err)
        if "429" in err_msg or "rate limit" in err_msg.lower() or "resource_exhausted" in err_msg.lower():
            logger.warning("Resolution vision rate limit (429): %s", err_msg[:250])
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail=f"Resolution Vision Rate Limited: {err_msg}",
            )
        logger.error("Resolution vision service unavailable (503): %s", err_msg[:250])
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Vision Service Unavailable: {err_msg}",
        )
    except Exception as err:
        logger.error("Resolution vision unexpected error (500): %s", type(err).__name__)
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected Resolution Vision Error: {str(err)}",
        )
