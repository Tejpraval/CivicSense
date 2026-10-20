"""
FastAPI Router for CivicOps Assistant and Agent Generation
Mounts POST /api/v1/agent/chat endpoint for grounded assistant queries.
"""

import logging
from typing import List, Optional, Dict, Any
from fastapi import APIRouter, HTTPException, Depends, status
from pydantic import BaseModel, Field

from api.clients.factory import get_inference_client
from api.routers.classify import verify_service_token

router = APIRouter(prefix="/api/v1/agent", tags=["CivicOps Agent"])
logger = logging.getLogger(__name__)


class AgentChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1500)
    user_role: str = Field(..., pattern="^(citizen|field_worker|supervisor|authority|admin)$")
    verified_facts: List[str] = Field(default_factory=list)
    department: Optional[str] = None
    conversation_history: List[Dict[str, str]] = Field(default_factory=list)


class AgentChatResponse(BaseModel):
    success: bool = True
    reply: str
    verified_facts_used: List[str] = Field(default_factory=list)
    recommendations: List[str] = Field(default_factory=list)


@router.post(
    "/chat",
    response_model=AgentChatResponse,
    status_code=status.HTTP_200_OK,
    dependencies=[Depends(verify_service_token)]
)
async def agent_chat(request: AgentChatRequest):
    """
    Synthesizes a grounded, role-aware response using verified application facts.
    """
    facts_block = "\n".join([f"- {fact}" for fact in request.verified_facts]) if request.verified_facts else "No specific database entities provided."

    system_prompt = (
        f"You are the CivicSense CivicOps Assistant, an authoritative municipal intelligence assistant.\n"
        f"You are speaking to an authenticated user with role: {request.user_role.upper()}.\n\n"
        f"GROUNDING RULES:\n"
        f"1. Rely strictly on the following verified database facts:\n{facts_block}\n"
        f"2. Never fabricate status updates, inspection outcomes, or repair completion dates not stated in the facts.\n"
        f"3. Clearly distinguish verified facts from advice or next steps.\n"
        f"4. If citizen asks about status, summarize their reported issue and current lifecycle stage.\n"
        f"5. If officer asks, provide concise workload summaries and recommended administrative actions.\n"
        f"6. Keep responses professional, helpful, and concise."
    )

    client = get_inference_client(client_type="text")

    try:
        gen_result = client.generate_text(
            prompt=f"{system_prompt}\n\nUser Question: {request.message}",
            system_instruction="You are CivicSense CivicOps Assistant. Provide grounded, factual civic guidance."
        )

        reply_text = gen_result.text.strip() if hasattr(gen_result, "text") else str(gen_result).strip()

        return AgentChatResponse(
            success=True,
            reply=reply_text,
            verified_facts_used=request.verified_facts,
            recommendations=["Check the reports or operations dashboard for live updates."]
        )
    except Exception as exc:
        logger.warning(f"[AgentRouter] Inference failed, using rule-based synthesis: {exc}")
        # Graceful fallback response grounded in verified facts
        fallback_reply = (
            f"Here is your latest verified municipal status:\n"
            f"{facts_block}\n\n"
            f"If you need further assistance or wish to take action, please check your dashboard."
        )
        return AgentChatResponse(
            success=True,
            reply=fallback_reply,
            verified_facts_used=request.verified_facts,
            recommendations=["Verify information via the relevant portal view."]
        )
