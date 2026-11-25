"""
Unit and Integration Tests for CivicFix Production AI Microservice Pipeline

Covers:
1. Complaint output validation & C2 semantic corrections
2. Deterministic workflow boundary checks
3. RAG retrieval against ai-services/knowledge/workflows
4. Evidence sufficiency validation & C2 routing-context rules
5. Deterministic evidence consistency guard
6. Decision agent output validation & deterministic short-circuits
7. Deterministic decision guard
8. Full pipeline orchestration across PROCEED, REQUEST_CLARIFICATION, ABSTAIN, ESCALATE
9. Invalid LLM JSON error handling (controlled 422)
10. Unsupported category handling
11. Missing workflow evidence handling
12. Conflicting evidence handling
13. Safe failure when Ollama is unavailable (503)
14. Taxonomy mapping layer
"""

import sys
from pathlib import Path
import pytest
from unittest.mock import MagicMock, patch

# Ensure ai-services root is in Python sys.path
AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from evaluation.clients.ollama_client import GenerationResult
from api.civicfix.schemas.models import (
    StructuredComplaint,
    BoundaryResult,
    EvidenceAssessment,
    WorkflowDecision,
)
from api.civicfix.complaint.agent import ComplaintAgentC2
from api.civicfix.boundary.checker import check_workflow_boundary
from api.civicfix.rag.retriever import WorkflowRetriever
from api.civicfix.evidence.agent import EvidenceAgentC2
from api.civicfix.guards.evidence_guard import apply_evidence_consistency_guard
from api.civicfix.decision.agent import DecisionAgentC3
from api.civicfix.guards.decision_guard import apply_decision_guard
from api.civicfix.taxonomy import map_civicfix_to_civicsense
from api.civicfix.pipeline.orchestrator import CivicFixPipeline

client = TestClient(app)


# =====================================================================
# 1. Complaint Agent Tests
# =====================================================================

def test_complaint_agent_valid():
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = '''
    {
      "category_hint": "Roads/Potholes",
      "complaint_summary": "Pothole on 5th cross road",
      "location_information": "5th Cross Road",
      "issue_information": "Deep pothole causing vehicle damage",
      "previous_complaint_mentioned": false,
      "previous_complaint_unresolved": false,
      "missing_information": [],
      "ambiguity_detected": false,
      "unsupported_claim_detected": false
    }
    '''
    agent = ComplaintAgentC2(mock_llm)
    result = agent.analyze_complaint("Pothole on 5th cross road causing problems.")
    assert result.category_hint == "Roads/Potholes"
    assert "Pothole" in result.complaint_summary
    assert result.previous_complaint_unresolved is False


def test_complaint_agent_c2_dead_animal():
    mock_llm = MagicMock()
    # LLM mistakenly thinks it's Roads/Potholes because it's on a road
    mock_llm.generate_response.return_value = '''
    {
      "category_hint": "Roads/Potholes",
      "complaint_summary": "Dead dog lying on the road",
      "location_information": "Sector 62 road",
      "issue_information": "Dead dog carcass needs removal",
      "previous_complaint_mentioned": false,
      "previous_complaint_unresolved": false,
      "missing_information": [],
      "ambiguity_detected": false,
      "unsupported_claim_detected": false
    }
    '''
    agent = ComplaintAgentC2(mock_llm)
    result = agent.analyze_complaint("There is a dead animal carcass lying on the road near sector 62.")
    assert result.category_hint == "Sanitation"


def test_complaint_agent_c2_private_appliance():
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = '''
    {
      "category_hint": "Other",
      "complaint_summary": "Refrigerator stopped working",
      "location_information": "House 45",
      "issue_information": "Fridge is not cooling",
      "previous_complaint_mentioned": false,
      "previous_complaint_unresolved": false,
      "missing_information": [],
      "ambiguity_detected": false,
      "unsupported_claim_detected": false
    }
    '''
    agent = ComplaintAgentC2(mock_llm)
    result = agent.analyze_complaint("My LG refrigerator stopped cooling, please fix it.")
    assert result.category_hint == "Other"
    assert result.unsupported_claim_detected is True


def test_complaint_agent_invalid_json():
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = "This is definitely not JSON!"
    agent = ComplaintAgentC2(mock_llm)
    with pytest.raises(ValueError, match="Invalid AI output JSON"):
        agent.analyze_complaint("Broken pipe on main road.")


# =====================================================================
# 2. Workflow Boundary Tests
# =====================================================================

def test_boundary_decisions():
    # Unsupported
    c_unsupported = StructuredComplaint(
        category_hint="Other",
        complaint_summary="Phone SIM card lost",
        unsupported_claim_detected=True
    )
    b_unsupported = check_workflow_boundary(c_unsupported)
    assert b_unsupported.boundary_status == "EXPLICITLY_UNSUPPORTED"
    assert b_unsupported.action == "ABSTAIN"
    assert b_unsupported.allow_rag is False

    # Previous Unresolved
    c_escalate = StructuredComplaint(
        category_hint="Water/Sewerage",
        complaint_summary="Water leak reported last week but nothing done",
        previous_complaint_unresolved=True
    )
    b_escalate = check_workflow_boundary(c_escalate)
    assert b_escalate.boundary_status == "PREVIOUS_COMPLAINT_UNRESOLVED"
    assert b_escalate.action == "ESCALATE"
    assert b_escalate.allow_rag is False

    # Unidentifiable
    c_vague = StructuredComplaint(
        category_hint="Other",
        complaint_summary="Problem near my house",
        issue_information=""
    )
    b_vague = check_workflow_boundary(c_vague)
    assert b_vague.boundary_status == "UNIDENTIFIABLE"
    assert b_vague.action == "REQUEST_CLARIFICATION"
    assert b_vague.allow_rag is False

    # Supported
    c_supported = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Big pothole",
        issue_information="Deep pothole"
    )
    b_supported = check_workflow_boundary(c_supported)
    assert b_supported.boundary_status == "SUPPORTED"
    assert b_supported.action == "CONTINUE"
    assert b_supported.allow_rag is True


# =====================================================================
# 3. RAG Retrieval Tests
# =====================================================================

def test_rag_retrieval_documents_exist():
    retriever = WorkflowRetriever()
    assert len(retriever.documents) == 6
    assert "roads_potholes.md" in retriever.filenames
    assert "water_sewerage.md" in retriever.filenames

    results = retriever.retrieve("Severe potholes causing traffic jam on sector road", top_k=1)
    assert len(results) == 1
    assert results[0].filename == "roads_potholes.md"
    assert results[0].score > 0.0


def test_rag_retrieval_tfidf_lightweight_backend():
    retriever = WorkflowRetriever(backend="tfidf")
    assert len(retriever.documents) == 6
    results = retriever.retrieve("Severe potholes causing traffic jam on sector road", top_k=1)
    assert len(results) == 1
    assert results[0].filename == "roads_potholes.md"
    assert results[0].score > 0.0


def test_rag_retrieval_missing_directory():
    non_existent = Path("C:/non/existent/workflows/path")
    with pytest.raises(FileNotFoundError):
        WorkflowRetriever(workflow_dir=non_existent)


# =====================================================================
# 4. Evidence Agent Tests
# =====================================================================

def test_evidence_agent_valid():
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = '''
    {
      "evidence_sufficiency": "SUFFICIENT",
      "missing_information": [],
      "conflicting_information": [],
      "evidence_supported": true,
      "rationale": "Clear pothole description with exact street location."
    }
    '''
    agent = EvidenceAgentC2(mock_llm)
    sc = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Pothole near gate 2",
        location_information="Gate 2, Sector 15",
        issue_information="Deep pothole"
    )
    evidence = agent.assess_evidence(sc, "Workflow document content", "Pothole near gate 2")
    assert evidence.evidence_sufficiency == "SUFFICIENT"
    assert evidence.evidence_supported is True


def test_evidence_agent_c2_broad_location_insufficient():
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = '''
    {
      "evidence_sufficiency": "SUFFICIENT",
      "missing_information": [],
      "conflicting_information": [],
      "evidence_supported": true,
      "rationale": "Identifiable issue."
    }
    '''
    agent = EvidenceAgentC2(mock_llm)
    sc = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Pothole somewhere in Mohali",
        location_information="somewhere in Mohali",
        issue_information="Big pothole"
    )
    evidence = agent.assess_evidence(sc, "Workflow document content", "There is a big pothole somewhere in Mohali.")
    assert evidence.evidence_sufficiency == "INSUFFICIENT"
    assert any("location" in str(m).lower() for m in evidence.missing_information)


def test_evidence_agent_c2_material_alternative_conflicting():
    mock_llm = MagicMock()
    mock_llm.generate_response.return_value = '''
    {
      "evidence_sufficiency": "PARTIALLY_SUFFICIENT",
      "missing_information": [],
      "conflicting_information": [],
      "evidence_supported": true,
      "rationale": "Water issue."
    }
    '''
    agent = EvidenceAgentC2(mock_llm)
    sc = StructuredComplaint(
        category_hint="Water/Sewerage",
        complaint_summary="Disputed water leak",
        location_information="Main street",
        issue_information="The source is disputed and cannot safely choose between sewer or water pipe"
    )
    evidence = agent.assess_evidence(sc, "Workflow document", "The source is disputed and cannot safely choose.")
    assert evidence.evidence_sufficiency == "CONFLICTING"


# =====================================================================
# 5. Evidence Consistency Guard Tests
# =====================================================================

def test_evidence_consistency_guard_override():
    sc = StructuredComplaint(
        category_hint="Water/Sewerage",
        complaint_summary="Water leak",
        location_information="Street 4"
    )
    raw_evidence = EvidenceAssessment(
        evidence_sufficiency="SUFFICIENT",
        evidence_supported=True,
        rationale="Plausible issue."
    )
    # Complaint with explicit material contradiction
    contradictory_text = "Dirty water is coming from a broken supply pipe while the same report claims it is an illegal encroachment."
    guarded, guard_result = apply_evidence_consistency_guard(sc, raw_evidence, contradictory_text)
    assert guarded.evidence_sufficiency == "CONFLICTING"
    assert guard_result.applied is True


def test_evidence_consistency_guard_preserve_sufficient():
    sc = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Pothole near bakery",
        location_information="Near Sweet Bakery, Sector 20"
    )
    raw_evidence = EvidenceAssessment(
        evidence_sufficiency="SUFFICIENT",
        evidence_supported=True,
        rationale="Safe routing."
    )
    guarded, guard_result = apply_evidence_consistency_guard(sc, raw_evidence, "Pothole near Sweet Bakery")
    assert guarded.evidence_sufficiency == "SUFFICIENT"
    assert guard_result.applied is False


# =====================================================================
# 6. Decision Agent Tests
# =====================================================================

def test_decision_agent_deterministic_short_circuits():
    mock_llm = MagicMock()
    agent = DecisionAgentC3(mock_llm)

    # 1. Previous unresolved -> ESCALATE
    sc_esc = StructuredComplaint(
        category_hint="Roads/Potholes",
        complaint_summary="Unresolved pothole",
        previous_complaint_unresolved=True
    )
    ev_suff = EvidenceAssessment(evidence_sufficiency="SUFFICIENT", rationale="Enough info.")
    dec_esc = agent.decide_action(sc_esc, ev_suff, "Workflow doc")
    assert dec_esc.action == "ESCALATE"
    assert dec_esc.c3_deterministic is True
    mock_llm.generate_response.assert_not_called()

    # 2. Conflicting -> REQUEST_CLARIFICATION
    sc_norm = StructuredComplaint(category_hint="Water/Sewerage", complaint_summary="Leak")
    ev_conf = EvidenceAssessment(evidence_sufficiency="CONFLICTING", rationale="Conflict.")
    dec_conf = agent.decide_action(sc_norm, ev_conf, "Workflow doc")
    assert dec_conf.action == "REQUEST_CLARIFICATION"
    assert dec_conf.c3_deterministic is True


# =====================================================================
# 7. Decision Guard Tests
# =====================================================================

def test_decision_guard_enforcement():
    sc = StructuredComplaint(category_hint="Roads/Potholes", complaint_summary="Pothole")
    ev_insufficient = EvidenceAssessment(evidence_sufficiency="INSUFFICIENT", rationale="Location missing.")
    # LLM erroneously attempts to PROCEED
    llm_dec = WorkflowDecision(action="PROCEED", rationale="I will proceed anyway.")

    final_action, final_reason, guard_result = apply_decision_guard(sc, ev_insufficient, llm_dec)
    assert final_action == "REQUEST_CLARIFICATION"
    assert guard_result.applied is True
    assert guard_result.original_action == "PROCEED"
    assert guard_result.final_action == "REQUEST_CLARIFICATION"


# =====================================================================
# 8. Full Pipeline Orchestrator Integration Tests
# =====================================================================

def test_pipeline_proceed_flow():
    mock_llm = MagicMock()
    mock_llm.model_name = "llama3.2:3b"
    # Step 1: Complaint Agent
    # Step 2: Evidence Agent
    # Step 3: Decision Agent
    mock_llm.generate_response.side_effect = [
        # Agent 1
        '''{
          "category_hint": "Street Light",
          "complaint_summary": "Street lamp not working near pole 42",
          "location_information": "Pole 42, Sector 12",
          "issue_information": "Street light dark at night",
          "previous_complaint_mentioned": false,
          "previous_complaint_unresolved": false,
          "missing_information": [],
          "ambiguity_detected": false,
          "unsupported_claim_detected": false
        }''',
        # Agent 2
        '''{
          "evidence_sufficiency": "SUFFICIENT",
          "missing_information": [],
          "conflicting_information": [],
          "evidence_supported": true,
          "rationale": "Clear streetlight location and defect."
        }''',
        # Agent 3
        '''{
          "action": "PROCEED",
          "rationale": "Sufficient evidence to dispatch electrical maintenance team."
        }'''
    ]

    pipeline = CivicFixPipeline(llm_client=mock_llm)
    result = pipeline.analyze_complaint("Street light near pole 42 in Sector 12 has been broken.")

    assert result.recommendation == "PROCEED"
    assert result.category == "Street Light"
    assert result.taxonomy_mapping.civicsense_category == "streetlights"
    assert result.boundary.boundary_status == "SUPPORTED"
    assert result.evidence_assessment.evidence_sufficiency == "SUFFICIENT"


def test_pipeline_boundary_short_circuit_abstain():
    mock_llm = MagicMock()
    mock_llm.model_name = "llama3.2:3b"
    # Agent 1 identifies private appliance
    mock_llm.generate_response.return_value = '''{
      "category_hint": "Other",
      "complaint_summary": "Private washing machine broken",
      "location_information": "Flat 301",
      "issue_information": "Spin cycle not working",
      "previous_complaint_mentioned": false,
      "previous_complaint_unresolved": false,
      "missing_information": [],
      "ambiguity_detected": false,
      "unsupported_claim_detected": true
    }'''

    pipeline = CivicFixPipeline(llm_client=mock_llm)
    result = pipeline.analyze_complaint("My private washing machine broke down.")

    assert result.recommendation == "ABSTAIN"
    assert result.boundary.boundary_status == "EXPLICITLY_UNSUPPORTED"
    assert result.retrieval is None
    assert result.evidence_assessment is None


# =====================================================================
# 9. FastAPI Endpoint Integration Tests
# =====================================================================

@patch("api.civicfix.pipeline.orchestrator.CivicFixPipeline.analyze_complaint")
def test_api_civicfix_endpoint_success(mock_analyze):
    from api.civicfix.schemas.models import (
        CivicFixAnalysisResult,
        StructuredComplaint,
        BoundaryResult,
        TaxonomyMapping,
        ExecutionMetadata
    )

    mock_analyze.return_value = CivicFixAnalysisResult(
        recommendation="PROCEED",
        final_reason="All evidence sufficient for dispatch.",
        category="Roads/Potholes",
        complaint_understanding=StructuredComplaint(
            category_hint="Roads/Potholes",
            complaint_summary="Pothole on main street",
            location_information="Main street near bus stop",
            issue_information="Deep pothole"
        ),
        boundary=BoundaryResult(
            boundary_status="SUPPORTED",
            action="CONTINUE",
            reason="Supported category",
            allow_rag=True
        ),
        taxonomy_mapping=TaxonomyMapping(
            civicfix_category="Roads/Potholes",
            civicsense_category="roads",
            is_exact_match=True,
            mapping_rule="Direct 1:1 match"
        ),
        execution_metadata=ExecutionMetadata(
            model="llama3.2:3b",
            pipeline_version="1.0.0",
            latency_ms=120.5,
            analyzed_at="2026-09-20T12:00:00Z"
        )
    )

    payload = {
        "title": "Large Pothole",
        "description": "Deep hole on Main Street near bus stop.",
        "category": "roads"
    }
    response = client.post("/api/v1/civicfix/analyze", json=payload)
    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["analysis"]["recommendation"] == "PROCEED"
    assert data["classification"]["category"] == "roads"
    assert data["classification"]["confidence"] == 0.60


def test_api_civicfix_invalid_json_handling():
    with patch("api.civicfix.client.CivicFixLLMClient.generate_response", return_value="Malformed JSON text"):
        payload = {
            "title": "Leaking Pipe",
            "description": "Water overflowing everywhere."
        }
        response = client.post("/api/v1/civicfix/analyze", json=payload)
        assert response.status_code == 422
        data = response.json()
        assert "AI Output Validation Error" in data["detail"]


def test_api_civicfix_ollama_offline_handling():
    with patch(
        "api.civicfix.client.OllamaClient.generate",
        return_value=GenerationResult(
            success=False,
            model="llama3.2:3b",
            error_message="Connection refused at http://localhost:11434"
        )
    ):
        payload = {
            "title": "Dark Street",
            "description": "Streetlights off for 3 days."
        }
        response = client.post("/api/v1/civicfix/analyze", json=payload)
        assert response.status_code == 503
        data = response.json()
        assert "AI Service Error" in data["detail"]


def test_api_civicfix_rate_limit_429_handling():
    """Stage 2 Regression Test: CivicFix router maps Gemini 429 / RESOURCE_EXHAUSTED to HTTP 429."""
    with patch(
        "api.civicfix.pipeline.orchestrator.CivicFixPipeline.analyze_complaint",
        side_effect=RuntimeError("CivicFix LLM inference failed: Gemini API rate limit exceeded (HTTP 429). Free Tier quota may be temporarily exhausted. [RESOURCE_EXHAUSTED]")
    ):
        payload = {
            "title": "Overfilled Trash Bin",
            "description": "Garbage has not been collected for a week."
        }
        response = client.post("/api/v1/civicfix/analyze", json=payload)
        assert response.status_code == 429
        data = response.json()
        assert "CivicFix Service Rate Limited" in data["detail"]
        assert "RESOURCE_EXHAUSTED" in data["detail"]


def test_api_civicfix_deadline_exceeded_504_handling():
    """Stage 2 Regression Test: CivicFix router maps deadline exceeded / timeout to HTTP 504."""
    with patch(
        "api.civicfix.pipeline.orchestrator.CivicFixPipeline.analyze_complaint",
        side_effect=RuntimeError("Gemini API request deadline exceeded (45.0s budget exhausted during backoff)")
    ):
        payload = {
            "title": "Broken Water Main",
            "description": "Massive leak near the market."
        }
        response = client.post("/api/v1/civicfix/analyze", json=payload)
        assert response.status_code == 504
        data = response.json()
        assert "CivicFix Service Timeout" in data["detail"]



# =====================================================================
# 10. Taxonomy Mapping Tests
# =====================================================================

def test_taxonomy_mapping_cases():
    m_roads = map_civicfix_to_civicsense("Roads/Potholes")
    assert m_roads.civicsense_category == "roads"

    m_lights = map_civicfix_to_civicsense("Street Light")
    assert m_lights.civicsense_category == "streetlights"

    m_sanitation = map_civicfix_to_civicsense("Sanitation")
    assert m_sanitation.civicsense_category == "garbage"

    m_encroach = map_civicfix_to_civicsense("Encroachment")
    assert m_encroach.civicsense_category == "encroachment"

    m_water = map_civicfix_to_civicsense("Water/Sewerage", "drinking water pipeline burst")
    assert m_water.civicsense_category == "water"

    m_drainage = map_civicfix_to_civicsense("Water/Sewerage", "sewer line overflowing on street")
    assert m_drainage.civicsense_category == "drainage"

    m_other = map_civicfix_to_civicsense("Other")
    assert m_other.civicsense_category == "other"


# =====================================================================
# 11. Ollama Fallback Independence Regression Tests
# =====================================================================

def test_civicfix_llm_client_ollama_configured_and_reachable():
    """1. Verifies CivicFix successfully uses local Ollama fallback when Gemini fails."""
    from api.civicfix.client import CivicFixLLMClient
    from api.clients.gemini_client import ProductionGeminiClient

    mock_gemini = MagicMock(spec=ProductionGeminiClient)
    mock_gemini.generate.return_value = GenerationResult(
        success=False,
        model="gemini-3.1-flash-lite",
        error_message="Gemini HTTP 503 high demand"
    )

    valid_json = '{"category_hint": "Roads/Potholes", "complaint_summary": "Pothole crater"}'

    with patch("api.civicfix.client.ProductionOllamaClient.generate", return_value=GenerationResult(
        success=True,
        model="llama3.2:3b",
        raw_text=valid_json
    )):
        client = CivicFixLLMClient(custom_client=mock_gemini)
        response_text = client.generate_response("System prompt", "User prompt")
        assert response_text == valid_json
        assert mock_gemini.generate.called


def test_civicfix_llm_client_ollama_configured_but_unreachable():
    """2. Verifies CivicFix raises RuntimeError without fabricating when Ollama is unreachable."""
    from api.civicfix.client import CivicFixLLMClient
    from api.clients.gemini_client import ProductionGeminiClient

    mock_gemini = MagicMock(spec=ProductionGeminiClient)
    mock_gemini.generate.return_value = GenerationResult(
        success=False,
        model="gemini-3.1-flash-lite",
        error_message="Gemini HTTP 503 high demand"
    )

    with patch("api.civicfix.client.ProductionOllamaClient.generate", return_value=GenerationResult(
        success=False,
        model="llama3.2:3b",
        error_message="Connection refused to http://localhost:11434"
    )):
        client = CivicFixLLMClient(custom_client=mock_gemini)
        with pytest.raises(RuntimeError) as exc_info:
            client.generate_response("System prompt", "User prompt")
        assert "CivicFix LLM inference failed" in str(exc_info.value)
        assert "HTTP 503" in str(exc_info.value)


def test_civicfix_llm_client_ollama_not_configured():
    """3. Verifies CivicFix raises RuntimeError immediately when Ollama is unconfigured."""
    import os
    from api.civicfix.client import CivicFixLLMClient
    from api.clients.gemini_client import ProductionGeminiClient

    mock_gemini = MagicMock(spec=ProductionGeminiClient)
    mock_gemini.generate.return_value = GenerationResult(
        success=False,
        model="gemini-3.1-flash-lite",
        error_message="Gemini HTTP 503 high demand"
    )

    with patch.dict(os.environ, {"OLLAMA_BASE_URL": ""}):
        client = CivicFixLLMClient(custom_client=mock_gemini)
        with pytest.raises(RuntimeError) as exc_info:
            client.generate_response("System prompt", "User prompt")
        assert "CivicFix LLM inference failed" in str(exc_info.value)
