/**
 * CivicOps Agent & Controlled Actions Service (Phases C & D)
 * Handles communication with /api/agent endpoints for context retrieval and action proposals.
 */
import { request, isMockMode } from './apiClient.js';

const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

const mockProposals = [
  {
    _id: 'prop_001',
    actionType: 'assign_worker',
    targetEntity: {
      entityType: 'Incident',
      entityId: 'inc_mock_123',
      referenceId: 'INC-2026-0045'
    },
    proposedPayload: {
      workerId: 'wrk_01',
      instructions: 'Urgent asphalt patching required at junction.'
    },
    reasoning: 'Incident INC-2026-0045 is high priority and unassigned in Roads & Infrastructure.',
    status: 'pending_approval',
    review: { reviewedBy: null, reviewedAt: null, notes: '' },
    execution: { status: 'idle', attempts: 0 },
    proposedBy: { name: 'CivicOps Assistant', role: 'supervisor' },
    expiresAt: new Date(Date.now() + 86400000).toISOString(),
    createdAt: new Date().toISOString()
  }
];

export const agentActionService = {
  /**
   * Queries the read-only CivicOps agent.
   */
  async queryAgent(payload) {
    if (isMockMode()) {
      await delay(250);
      return {
        success: true,
        data: {
          summary: 'Read-only CivicOps Agent overview for municipal operations.',
          recordedFacts: ['3 active high-priority incidents in Central Ward'],
          recommendations: ['Dispatch available road crews to MG Road.'],
          suggestedActions: []
        }
      };
    }
    return await request('/agent/query', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  /**
   * Proposes a new controlled action blueprint.
   */
  async proposeAction(payload) {
    if (isMockMode()) {
      await delay(250);
      const newProposal = {
        _id: `prop_${Date.now()}`,
        ...payload,
        status: 'pending_approval',
        review: { reviewedBy: null, reviewedAt: null, notes: '' },
        execution: { status: 'idle', attempts: 0 },
        proposedBy: { name: 'Officer', role: 'supervisor' },
        expiresAt: new Date(Date.now() + 86400000).toISOString(),
        createdAt: new Date().toISOString()
      };
      mockProposals.unshift(newProposal);
      return { success: true, data: newProposal };
    }
    return await request('/agent/actions/propose', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  /**
   * Lists action proposals with optional filters.
   */
  async listProposals(params = {}) {
    if (isMockMode()) {
      await delay(200);
      let list = [...mockProposals];
      if (params.status) {
        list = list.filter((p) => p.status === params.status);
      }
      return { success: true, count: list.length, data: list };
    }
    const q = new URLSearchParams(params).toString();
    const endpoint = `/agent/actions${q ? `?${q}` : ''}`;
    return await request(endpoint, { method: 'GET' });
  },

  /**
   * Retrieves a single proposal by ID.
   */
  async getProposal(id) {
    if (isMockMode()) {
      await delay(150);
      const item = mockProposals.find((p) => p._id === id) || mockProposals[0];
      return { success: true, data: item };
    }
    return await request(`/agent/actions/${id}`, { method: 'GET' });
  },

  /**
   * Reviews (approves/rejects) an action proposal.
   */
  async reviewProposal(id, { decision, notes, reason }) {
    const textReason = reason || notes || '';
    if (isMockMode()) {
      await delay(250);
      const item = mockProposals.find((p) => p._id === id);
      if (item) {
        item.status = decision === 'approved' ? 'approved' : 'rejected';
        item.review = {
          reviewedBy: 'Supervisor Reviewer',
          reviewedAt: new Date().toISOString(),
          decision,
          notes: textReason,
          reason: textReason
        };
      }
      return { success: true, data: item };
    }
    return await request(`/agent/actions/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ decision, notes: textReason, reason: textReason })
    });
  },

  /**
   * Executes an approved action.
   */
  async executeAction(id, payload = {}) {
    if (isMockMode()) {
      await delay(350);
      const item = mockProposals.find((p) => p._id === id);
      if (item) {
        item.status = 'executed';
        item.execution = {
          status: 'success',
          executedBy: 'Executing Officer',
          executedAt: new Date().toISOString(),
          executionResult: { message: 'Action executed successfully in mock mode' }
        };
      }
      return { success: true, message: 'Action executed successfully', data: item };
    }
    return await request(`/agent/actions/${id}/execute`, {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  }
};
