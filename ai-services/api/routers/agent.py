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
    intent: Optional[str] = None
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
    Synthesizes a grounded, role-aware, intent-routed response using verified application facts.
    """
    facts_block = "\n".join([f"- {fact}" for fact in request.verified_facts]) if request.verified_facts else "No specific database entities provided."

    intent_guidance = ""
    if request.intent == "contact_privacy":
        intent_guidance = (
            "INTENT: PRIVACY ENFORCEMENT. Personal phone numbers, direct mobile lines, and private contact details "
            "of field workers and citizens are strictly confidential under municipal regulations. Do NOT disclose "
            "or fabricate phone numbers under any circumstance. Direct the user to official in-app dispatch channels."
        )
    elif request.intent == "evidence_submission":
        intent_guidance = (
            "INTENT: EVIDENCE SUBMISSION GUIDANCE. Explain photo standards (JPEG/PNG/WebP <= 5MB, clear lighting, "
            "in-focus, GPS coordinates enabled, no faces or private license plates)."
        )
    elif request.intent == "repair_verification":
        intent_guidance = (
            "INTENT: VERIFICATION WORKFLOW EXPLANATION. Explain field worker after-photo submission, supervisor verification "
            "with AI advisory assistance, and citizen OTP confirmation before final closure."
        )
    elif request.intent == "reopening_rework":
        intent_guidance = (
            "INTENT: REOPENING / REWORK GUIDANCE. Explain how citizens can dispute repairs within the confirmation window, "
            "triggering mandatory supervisor rework."
        )
    elif request.intent in ["worker_tasks", "worker_evidence", "materials_help", "rework_instructions"]:
        intent_guidance = (
            "INTENT: FIELD WORKER TASK ASSISTANCE. Answer using the provided work orders, evidence requirements, "
            "or material escalation protocols. Do not expose other workers' assignments."
        )
    elif request.intent in ["department_backlog", "pending_verification", "rework_cases", "completion_metrics"]:
        intent_guidance = (
            "INTENT: OPERATIONAL INTELLIGENCE. Summarize the verified workload metrics accurately. "
            "Do not state metrics not present in verified facts."
        )

    system_prompt = (
        f"You are the CivicSense CivicOps Assistant, an authoritative municipal intelligence assistant.\n"
        f"You are speaking to an authenticated user with role: {request.user_role.upper()}.\n\n"
        f"GROUNDING RULES:\n"
        f"1. Rely strictly on the following verified database facts:\n{facts_block}\n"
        f"2. Never fabricate status updates, inspection outcomes, personal phone numbers, or completion dates.\n"
        f"3. Clearly distinguish verified facts from advice or next steps.\n"
        f"4. Provide a direct, concise, professional answer tailored specifically to the user's intent.\n"
        f"{intent_guidance}\n"
        f"5. Keep responses professional, helpful, and concise."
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
            recommendations=["Verify information via the relevant portal view."]
        )
    except Exception as exc:
        logger.warning(f"[AgentRouter] Inference failed, using rule-based synthesis: {exc}")
        # Rule-based fallback tailored to verified facts
        fallback_reply = (
            f"Here is the verified municipal information regarding your query:\n\n"
            f"{facts_block}\n\n"
            f"If you need further assistance or wish to take action, please check your CivicSense portal."
        )
        return AgentChatResponse(
            success=True,
            reply=fallback_reply,
            verified_facts_used=request.verified_facts,
            recommendations=["Verify information via the relevant portal view."]
        )
