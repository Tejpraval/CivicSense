"""
CivicSense AI Production Microservice Entry Point

Exposes FastAPI REST application with classification endpoint and health checks.
"""

from fastapi import FastAPI, status
from fastapi.responses import JSONResponse
from api.config import OLLAMA_MODEL, VISION_MODEL, OLLAMA_BASE_URL
from api.clients.ollama_client import ProductionOllamaClient
from api.routers.classify import router as classify_router
from api.routers.civicfix import router as civicfix_router
from api.routers.vision import router as vision_router
from api.routers.similarity import router as similarity_router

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


@app.get("/health", status_code=status.HTTP_200_OK, tags=["Health"])
async def health_check():
    """Service liveness endpoint (public liveness probe; does not trigger inference or expose internal URLs)."""
    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "configuredModel": OLLAMA_MODEL,
        "configuredVisionModel": VISION_MODEL
    }


@app.get("/health/ready", status_code=status.HTTP_200_OK, tags=["Health"])
@app.get("/ready", status_code=status.HTTP_200_OK, tags=["Health"])
def readiness_check():
    """Service readiness endpoint (verifies Ollama daemon connectivity without triggering model inference)."""
    try:
        client = ProductionOllamaClient(base_url=OLLAMA_BASE_URL)
        is_ready = client.check_health()
    except Exception:
        is_ready = False

    if not is_ready:
        return JSONResponse(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            content={
                "success": False,
                "service": "CivicSense AI Service",
                "status": "degraded",
                "ready": False,
                "ollamaConnected": False,
                "detail": "Inference backend unreachable"
            }
        )

    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "ready": True,
        "ollamaConnected": True,
        "configuredModel": OLLAMA_MODEL,
        "configuredVisionModel": VISION_MODEL
    }
