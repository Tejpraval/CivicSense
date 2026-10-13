"""
CivicSense AI Production Microservice Entry Point

Exposes FastAPI REST application with classification endpoint and health checks.
"""

from fastapi import FastAPI, status
from api.config import OLLAMA_MODEL, VISION_MODEL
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
    """Service health endpoint (public liveness; does not trigger inference or expose internal URLs)."""
    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "configuredModel": OLLAMA_MODEL,
        "configuredVisionModel": VISION_MODEL
    }
