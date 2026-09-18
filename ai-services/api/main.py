"""
CivicSense AI Production Microservice Entry Point

Exposes FastAPI REST application with classification endpoint and health checks.
"""

from fastapi import FastAPI, status
from api.config import OLLAMA_MODEL, OLLAMA_BASE_URL
from api.routers.classify import router as classify_router

app = FastAPI(
    title="CivicSense AI Production API",
    description="Microservice providing AI report classification for CivicSense platform.",
    version="1.0.0"
)

# Mount Routers
app.include_router(classify_router)


@app.get("/health", status_code=status.HTTP_200_OK, tags=["Health"])
async def health_check():
    """Service health endpoint."""
    return {
        "success": True,
        "service": "CivicSense AI Service",
        "status": "operational",
        "configuredModel": OLLAMA_MODEL,
        "ollamaBaseUrl": OLLAMA_BASE_URL
    }
