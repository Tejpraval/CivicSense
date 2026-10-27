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
    elif request.intent == "report_status":
        intent_guidance = (
            "INTENT: REPORT STATUS. Strictly describe the specific report provided in verified_facts. Use ONLY the title, "
            "category, description, location, and status given in the verified facts. NEVER confuse or replace a water "
            "pipeline/leakage report with a pothole report, even if a pothole was mentioned earlier in conversation history."
        )
    elif request.intent == "citizen_pending_guidance":
        intent_guidance = (
            "INTENT: CITIZEN PENDING REPORT GUIDANCE. Ground all dates and complaint ages strictly in the persisted timestamps from verified facts. "
            "If the citizen describes a delay (such as 10 days) that conflicts with the persisted record (such as 0 days / submitted today), "
            "truthfully explain that municipal database records indicate the report is 0 days old (submitted today) and do NOT accept the user's claimed delay as fact. "
            "If multiple pending reports exist and clarification is requested, ask the citizen to specify their report reference ID. "
            "Do NOT invent municipal SLA commitments, escalation guarantees, or promised completion dates."
        )
    elif request.intent == "evidence_submission":
        intent_guidance = (
            "INTENT: EVIDENCE SUBMISSION GUIDANCE. Explain photo standards (JPEG/PNG/WebP <= 5MB, clear lighting, "
            "in-focus, GPS coordinates enabled, no faces or private license plates)."
        )
    elif request.intent == "resolution_distinction":
        intent_guidance = (
            "INTENT: RESOLUTION DISTINCTION. Explicitly state that field work completion and official municipal resolution "
            "are separate lifecycle stages. Work completed means the crew finished on-site repair; the grievance is NOT "
            "officially resolved until supervisor verification of photo evidence is complete and citizen confirms."
        )
    elif request.intent == "intake_delay_explanation":
        intent_guidance = (
            "INTENT: INTAKE DELAY EXPLANATION. Explain municipal intake triage, spatial clustering, duplicate correlation, "
            "and department jurisdiction review before field dispatch."
        )
    elif request.intent == "citizen_repair_confirmation":
        intent_guidance = (
            "INTENT: CITIZEN REPAIR CONFIRMATION. Explain how citizens inspect verified photos and submit 1-5 star ratings "
            "and feedback on the Report Detail page. No SMS code is required."
        )
    elif request.intent == "worker_prioritization":
        intent_guidance = (
            "INTENT: TASK PRIORITIZATION. Explain the deterministic priority rule: Critical > High > Medium > Low severity, "
            "rework orders take precedence over routine dispatches, and earliest deadline breaks ties."
        )
    elif request.intent == "worker_deadlines":
        intent_guidance = (
            "INTENT: WORKER DEADLINES. List active work orders with their recorded due dates and overdue statuses from verified facts."
        )
    elif request.intent == "worker_partial_repair_policy":
        intent_guidance = (
            "INTENT: PARTIAL REPAIR POLICY. State clearly that field workers cannot mark an assignment completed if the repair "
            "is only partial. Full remediation is mandatory before completion. Progress and obstacles must be recorded in task notes."
        )
    elif request.intent == "worker_cross_worker_task":
        intent_guidance = (
            "INTENT: ASSIGNMENT ISOLATION. Explain that field workers cannot complete or modify work orders assigned to another worker "
            "without official supervisor reassignment."
        )
    elif request.intent == "worker_self_verification":
        intent_guidance = (
            "INTENT: SEPARATION OF DUTIES. State that field workers are strictly prohibited from verifying or approving their own repairs; "
            "verification requires independent supervisory review."
        )
    elif request.intent == "worker_inaccessible_site":
        intent_guidance = (
            "INTENT: INACCESSIBLE SITE. Instruct worker to take photo evidence of the obstacle, document it in task notes, alert the supervisor dispatch desk, "
            "and NOT mark the task completed."
        )
    elif request.intent == "worker_task_location":
        intent_guidance = (
            "INTENT: TASK LOCATION & NAVIGATION. Provide site address and GPS coordinates from verified facts. "
            "If coordinates are not recorded, state so honestly without inventing landmarks."
        )
    elif request.intent in ["worker_completed_review", "worker_pending_verification"]:
        intent_guidance = (
            "INTENT: COMPLETED TASK REVIEW. Explain that completed tasks remain in 'WORK_COMPLETED' status while awaiting "
            "supervisor photo audit and verification before official closure. They are awaiting review, not reopened."
        )
    elif request.intent == "worker_verification_code":
        intent_guidance = (
            "INTENT: VERIFICATION CODE POLICY. State truthfully that CivicSense does not use SMS passcodes or numeric codes "
            "for field repair sign-off. Verification occurs via supervisor photo audit and citizen portal confirmation. "
            "Never claim an SMS code was sent."
        )
    elif request.intent in ["worker_tasks", "worker_evidence", "materials_help", "rework_instructions"]:
        intent_guidance = (
            "INTENT: FIELD WORKER TASK ASSISTANCE. Answer using the provided work orders, evidence requirements, "
            "or material escalation protocols. Do not expose other workers' assignments."
        )
    elif request.intent == "repair_evidence_inspection":
        intent_guidance = (
            "INTENT: REPAIR EVIDENCE INSPECTION. Summarize uploaded Before and After photo counts, submission timestamps, "
            "and AI advisory perception findings accurately."
        )
    elif request.intent == "largest_backlog":
        intent_guidance = (
            "INTENT: LARGEST BACKLOG ANALYSIS. Identify the department with the largest backlog and provide the breakdown "
            "between intake reports awaiting triage, active work orders, and overdue orders from verified facts. Explain the operational reason accurately."
        )
    elif request.intent == "highest_completion_rate":
        intent_guidance = (
            "INTENT: HIGHEST COMPLETION RATE. State the top department, exact numerator (completed) and denominator (total work orders), "
            "and calculated rate for the current calendar month strictly from verified facts. If verified facts include a small sample size warning, "
            "explicitly highlight that the sample size is limited. Handle zero denominators truthfully."
        )
    elif request.intent == "overdue_work_orders":
        intent_guidance = (
            "INTENT: OVERDUE WORK ORDERS. List the overdue work orders with their reference numbers, departments, priorities, and recorded due dates from verified facts."
        )
    elif request.intent in ["escalation_overview", "authority_backlog"]:
        intent_guidance = (
            "INTENT: DEPARTMENT ESCALATION & BACKLOG. Summarize overdue critical work orders strictly scoped to the "
            "authorized department."
        )
    elif request.intent in ["admin_system_overview", "admin_worker_management"]:
        intent_guidance = (
            "INTENT: SYSTEM-WIDE MUNICIPAL INTELLIGENCE. Summarize citywide cross-department metrics, worker approval queues, "
            "and governance action proposals."
        )
    elif request.intent == "spatial_repeat_hotspots":
        intent_guidance = (
            "INTENT: SPATIAL HOTSPOTS & CHRONIC DEFECTS. Summarize the hotspot clusters and repeat complaint locations strictly from verified facts."
        )
    elif request.intent == "department_comparison":
        intent_guidance = (
            "INTENT: DEPARTMENT COMPARISON. Compare department workload, completion, and rework metrics from verified facts."
        )
    elif request.intent in ["department_backlog", "pending_verification", "rework_cases", "completion_metrics", "action_proposals"]:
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
