"""
FastAPI Router for Civic Report Similarity & Incident Intelligence

Exposes:
- POST /api/v1/similarity/score: Pairwise multi-signal scoring
- POST /api/v1/similarity/rank: Candidate list scoring and descending ranking
"""

from fastapi import APIRouter, HTTPException, Depends, status
from api.routers.classify import verify_service_token
from api.schemas import ErrorResponse
from api.similarity.schemas import (
    ScoreRequest,
    ScoreResponse,
    RankRequest,
    RankResponse,
)
from api.similarity.engine import SimilarityEngine

router = APIRouter(prefix="/api/v1/similarity", tags=["Similarity & Incident Intelligence"])

# Lazy singleton getter for FastAPI dependency injection
def get_engine() -> SimilarityEngine:
    """Returns the singleton SimilarityEngine instance, initializing lazily on first request."""
    return SimilarityEngine.get_instance()


def __getattr__(name: str):
    """Preserves backwards-compatibility for any caller referencing similarity_engine."""
    if name == "similarity_engine":
        return SimilarityEngine.get_instance()
    raise AttributeError(f"module '{__name__}' has no attribute '{name}'")


@router.post(
    "/score",
    response_model=ScoreResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid report payload or parameters"},
        401: {"model": ErrorResponse, "description": "Missing authorization token"},
        403: {"model": ErrorResponse, "description": "Invalid service token"},
        422: {"model": ErrorResponse, "description": "Schema validation failure"},
        500: {"model": ErrorResponse, "description": "Unexpected similarity engine error"},
    },
    dependencies=[Depends(verify_service_token)],
)
async def score_report_similarity(
    request: ScoreRequest,
    engine: SimilarityEngine = Depends(get_engine)
):
    """
    Computes deterministic multi-signal similarity between exactly two citizen reports.
    Evaluates semantic text cosine, Haversine spatial decay, category compatibility,
    temporal decay, and safety-gated Vision corroboration.
    """
    try:
        response = engine.score_pair(
            report_a=request.report_a,
            report_b=request.report_b,
            max_dist_meters=request.max_distance_meters,
            temporal_half_life=request.temporal_half_life_days
        )
        return response
    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid similarity scoring input: {str(val_err)}"
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected error in similarity scoring: {str(err)}"
        )


@router.post(
    "/rank",
    response_model=RankResponse,
    status_code=status.HTTP_200_OK,
    responses={
        400: {"model": ErrorResponse, "description": "Invalid candidate list or parameters"},
        401: {"model": ErrorResponse, "description": "Missing authorization token"},
        403: {"model": ErrorResponse, "description": "Invalid service token"},
        422: {"model": ErrorResponse, "description": "Schema validation failure"},
        500: {"model": ErrorResponse, "description": "Unexpected ranking engine error"},
    },
    dependencies=[Depends(verify_service_token)],
)
async def rank_candidate_reports(
    request: RankRequest,
    engine: SimilarityEngine = Depends(get_engine)
):
    """
    Scores and ranks multiple candidate reports against a target report.
    Returns descending-ordered candidate list with component scores, human-readable
    explanations, and recommendation tiers (HIGH_CONFIDENCE_CANDIDATE, POSSIBLE_RELATIONSHIP, LOW_CONFIDENCE).
    """
    try:
        response = engine.rank_candidates(
            target_report=request.target_report,
            candidates=request.candidates,
            max_dist_meters=request.max_distance_meters,
            temporal_half_life=request.temporal_half_life_days,
            min_score_threshold=request.min_score_threshold
        )
        return response
    except ValueError as val_err:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid similarity ranking input: {str(val_err)}"
        )
    except Exception as err:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Unexpected error in candidate ranking: {str(err)}"
        )
