"""
CivicSense AI Production Microservice Entry Point

Exposes FastAPI REST application with classification endpoint and health checks.
"""

import logging
import os
from fastapi import FastAPI, status
from fastapi.responses import JSONResponse
from api.config import (
    OLLAMA_MODEL,
    VISION_MODEL,
    OLLAMA_BASE_URL,
    GEMINI_MODEL,
    GEMINI_VISION_MODEL,
    OPENAI_MODEL,
    OPENAI_VISION_MODEL,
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


@app.get("/health", status_code=status.HTTP_200_OK, tags=["Health"])
async def health_check():
    """Service liveness endpoint (public liveness probe; does not trigger inference or expose internal URLs)."""
    provider = resolve_active_provider()
    if provider == "gemini":
        configured_model = GEMINI_MODEL
        configured_vision_model = GEMINI_VISION_MODEL
    elif provider in ("groq", "openai"):
        configured_model = os.getenv("OPENAI_MODEL", OPENAI_MODEL)
        configured_vision_model = os.getenv("OPENAI_VISION_MODEL", OPENAI_VISION_MODEL)
    else:
        configured_model = OLLAMA_MODEL
        configured_vision_model = VISION_MODEL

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
    openai_connected = is_ready if provider in ("groq", "openai") else False

    if not is_ready:
        if provider == "gemini":
            detail_msg = "Gemini inference backend unreachable or unauthenticated"
        elif provider in ("groq", "openai"):
            detail_msg = f"{provider} inference backend unreachable or unauthenticated"
        else:
            detail_msg = "Inference backend unreachable"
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
                "openaiConnected": openai_connected,
                "detail": detail_msg
            }
        )

    configured_model = getattr(
        client,
        "model",
        GEMINI_MODEL if provider == "gemini" else (os.getenv("OPENAI_MODEL", OPENAI_MODEL) if provider in ("groq", "openai") else OLLAMA_MODEL),
    )
    configured_vision_model = (
        GEMINI_VISION_MODEL
        if provider == "gemini"
        else (os.getenv("OPENAI_VISION_MODEL", OPENAI_VISION_MODEL) if provider in ("groq", "openai") else VISION_MODEL)
    )

    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "ready": True,
        "provider": provider,
        "geminiConnected": gemini_connected,
        "ollamaConnected": ollama_connected,
        "openaiConnected": openai_connected,
        "configuredModel": configured_model,
        "configuredVisionModel": configured_vision_model
    }
