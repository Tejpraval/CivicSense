"""
CivicSense AI Production Microservice Entry Point

Exposes FastAPI REST application with classification endpoint and health checks.
"""

import os
import threading
import logging
from fastapi import FastAPI, status
from fastapi.responses import JSONResponse
from api.config import (
    IS_PRODUCTION,
    OLLAMA_MODEL,
    VISION_MODEL,
    OLLAMA_BASE_URL,
    GEMINI_MODEL,
    GEMINI_VISION_MODEL,
)
from api.clients.factory import get_inference_client, resolve_active_provider
from api.clients.ollama_client import ProductionOllamaClient
from api.routers.classify import router as classify_router
from api.routers.civicfix import router as civicfix_router
from api.routers.vision import router as vision_router
from api.routers.similarity import router as similarity_router
from api.routers.agent import router as agent_router

app = FastAPI(
    title="CivicSense AI Production API",
    description="Microservice providing AI report classification, CivicFix workflow intelligence, Vision AI perception, and Incident Intelligence similarity for CivicSense platform.",
    version="1.3.0"
)

# Mount Routers
app.include_router(classify_router)
app.include_router(civicfix_router)
app.include_router(vision_router)
app.include_router(similarity_router)
app.include_router(agent_router)


logger = logging.getLogger(__name__)
_warmup_lock = threading.Lock()
_warmup_started = False


def _trigger_production_model_warmup() -> None:
    """Pre-loads the CivicFix RAG embedding model once in the background in production."""
    global _warmup_started
    if not IS_PRODUCTION or os.getenv("PYTEST_CURRENT_TEST"):
        return
    with _warmup_lock:
        if _warmup_started:
            return
        _warmup_started = True

    def _warm():
        try:
            retriever = civicfix_router and getattr(
                __import__("api.routers.civicfix", fromlist=["pipeline_instance"]).pipeline_instance,
                "retriever",
                None,
            )
            if retriever is not None:
                model = retriever._get_model()
                retriever._get_document_embeddings(model)
                logger.info("Background warm-up of CivicFix WorkflowRetriever embeddings completed.")
        except Exception as exc:
            logger.warning("Background CivicFix model warm-up skipped/failed: %s", type(exc).__name__)

    threading.Thread(target=_warm, name="civicfix-warmup", daemon=True).start()


@app.get("/health", status_code=status.HTTP_200_OK, tags=["Health"])
async def health_check():
    """Service liveness endpoint (public liveness probe; does not trigger inference or expose internal URLs)."""
    _trigger_production_model_warmup()
    provider = resolve_active_provider()
    configured_model = GEMINI_MODEL if provider == "gemini" else OLLAMA_MODEL
    configured_vision_model = GEMINI_VISION_MODEL if provider == "gemini" else VISION_MODEL

    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "provider": provider,
        "configuredModel": configured_model,
        "configuredVisionModel": configured_vision_model
    }


@app.get("/health/ready", status_code=status.HTTP_200_OK, tags=["Health"])
@app.get("/ready", status_code=status.HTTP_200_OK, tags=["Health"])
def readiness_check():
    """Service readiness endpoint (verifies active inference backend reachability without triggering model inference)."""
    provider = resolve_active_provider()
    client = get_inference_client(client_type="text")

    try:
        is_ready = client.check_health()
    except Exception:
        is_ready = False

    ollama_connected = is_ready if provider == "ollama" else False
    gemini_connected = is_ready if provider == "gemini" else False

    if not is_ready:
        detail_msg = (
            "Gemini inference backend unreachable or unauthenticated"
            if provider == "gemini"
            else "Inference backend unreachable"
        )
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "success": False,
                "service": "CivicSense AI Service",
                "status": "degraded",
                "ready": False,
                "provider": provider,
                "geminiConnected": gemini_connected,
                "ollamaConnected": ollama_connected,
                "detail": detail_msg
            }
        )

    configured_model = getattr(client, "model", GEMINI_MODEL if provider == "gemini" else OLLAMA_MODEL)
    configured_vision_model = GEMINI_VISION_MODEL if provider == "gemini" else VISION_MODEL

    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "ready": True,
        "provider": provider,
        "geminiConnected": gemini_connected,
        "ollamaConnected": ollama_connected,
        "configuredModel": configured_model,
        "configuredVisionModel": configured_vision_model
    }
