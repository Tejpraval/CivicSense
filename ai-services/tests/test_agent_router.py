import sys
from pathlib import Path
import pytest
from unittest.mock import MagicMock, patch

AI_SERVICES_DIR = Path(__file__).resolve().parent.parent
if str(AI_SERVICES_DIR) not in sys.path:
    sys.path.insert(0, str(AI_SERVICES_DIR))

from fastapi.testclient import TestClient
from api.main import app
from api.config import AI_SERVICE_TOKEN

client = TestClient(app)


def test_agent_chat_unauthorized():
    res = client.post("/api/v1/agent/chat", json={
        "message": "What is the status of my report?",
        "user_role": "citizen"
    })
    # If AI_SERVICE_TOKEN is configured, expect 401/403
    if AI_SERVICE_TOKEN:
        assert res.status_code in [401, 403]


def test_agent_chat_authorized():
    headers = {"Authorization": f"Bearer {AI_SERVICE_TOKEN}"} if AI_SERVICE_TOKEN else {}

    res = client.post("/api/v1/agent/chat", headers=headers, json={
        "message": "What is the status of my report REP-2026-0001?",
        "user_role": "citizen",
        "verified_facts": [
            "Report REP-2026-0001: Pothole on Main Road",
            "Current Status: IN_PROGRESS",
            "Field Crew Dispatched"
        ]
    })

    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert "reply" in data
    assert len(data["verified_facts_used"]) == 3


def test_agent_chat_with_intent():
    headers = {"Authorization": f"Bearer {AI_SERVICE_TOKEN}"} if AI_SERVICE_TOKEN else {}

    res = client.post("/api/v1/agent/chat", headers=headers, json={
        "message": "Can I get the phone number of the field worker?",
        "user_role": "citizen",
        "intent": "contact_privacy",
        "verified_facts": [
            "Data Privacy Policy: Personal phone numbers are confidential."
        ]
    })

    assert res.status_code == 200
    data = res.json()
    assert data["success"] is True
    assert "reply" in data
