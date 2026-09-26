"""
FastAPI Router for Civic Report AI Classification

Mounts POST /api/v1/classify endpoint with input validation and service-to-service authorization.
"""

import secrets
from fastapi import APIRouter, HTTPException, Header, Depends, status
from typing import Optional
from api.config import AI_SERVICE_TOKEN, IS_PRODUCTION
from api.schemas import ClassificationRequest, ClassificationResponse, ErrorResponse
from api.services.classifier import ProductionClassifier

router = APIRouter(prefix="/api/v1", tags=["Classification"])

# Shared classifier instance
classifier = ProductionClassifier()


def verify_service_token(authorization: Optional[str] = Header(default=None)):
    """Validates service-to-service authorization token using constant-time comparison."""
    # In production, AI_SERVICE_TOKEN is strictly mandatory
    if IS_PRODUCTION and not AI_SERVICE_TOKEN:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="AI_SERVICE_TOKEN is not configured on production AI service"
        )

    if AI_SERVICE_TOKEN or IS_PRODUCTION:
        if not authorization or not authorization.strip():
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Service authorization token is required"
            )

        if authorization.startswith("Bearer "):
            token = authorization[7:].strip()
        else:
            token = authorization.strip()

        if not token:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Service authorization token cannot be empty"
            )

        if not secrets.compare_digest(token, AI_SERVICE_TOKEN):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Invalid service authorization token"
            )


@router.post(
    "/classify",
    response_model=ClassificationResponse,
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
async def classify_report(request: ClassificationRequest):
    """
    Classifies a civic report using Ollama llama3.2:3b model.
    Returns structured analysis with validated category, confidence score, and summary.
    """
    try:
        analysis = classifier.classify_report(request)
        return ClassificationResponse(success=True, analysis=analysis)
    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"AI Output Validation Error: {str(val_err)}"
        )
    except RuntimeError as run_err:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"AI Service Error: {str(run_err)}"
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected Classification Error: {str(err)}"
        )
