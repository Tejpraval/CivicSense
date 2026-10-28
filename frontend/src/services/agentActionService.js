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
  },

  /**
   * Triggers a bounded autonomous triage cycle.
   */
  async triggerTriageRun(payload = {}) {
    if (isMockMode()) {
      await delay(400);
      return {
        success: true,
        data: {
          status: 'completed',
          scanned: 3,
          proposedNewIncidents: 1,
          proposedLinks: 1,
          ambiguous: 1,
          skipped: 0,
          failed: 0,
          proposals: []
        }
      };
    }
    return await request('/agent/triage/run', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  },

  /**
   * Retrieves autonomous triage operational status and metrics.
   */
  async getTriageStatus() {
    if (isMockMode()) {
      await delay(200);
      return {
        success: true,
        data: {
          untriagedReportsCount: 2,
          pendingAgentProposalsCount: 1,
          executedAgentProposalsCount: 3,
          policyVersion: '1.0.0',
          thresholds: {
            duplicateMinScore: 0.75,
            duplicateMaxDistanceMeters: 100,
            ambiguousMinScore: 0.50,
            novelMaxScore: 0.50
          }
        }
      };
    }
    return await request('/agent/triage/status', { method: 'GET' });
  },

  /**
   * Retrieves reports flagged for manual supervisory review with pagination and department scoping.
   */
  async getManualReviewQueue(params = {}) {
    if (isMockMode()) {
      await delay(200);
      return {
        success: true,
        data: {
          total: 1,
          page: 1,
          limit: 10,
          pages: 1,
          department: 'Roads & Infrastructure',
          reports: [
            {
              _id: 'mock_rep_001',
              referenceId: 'REP-2026-0099',
              title: 'Ambiguous pothole candidate near ward boundary',
              category: 'roads',
              description: 'Pothole observed near old municipal ward border with conflicting candidate matches.',
              location: { address: 'Old Bus Stand Junction' },
              createdAt: new Date().toISOString(),
              aiMetadata: {
                triage: {
                  status: 'manual_review_required',
                  decision: 'AMBIGUOUS',
                  reason: 'Candidate similarity in ambiguous range [0.50 - 0.75); manual supervisory verification recommended.',
                  score: 0.62,
                  distanceMeters: 45,
                  evaluatedAt: new Date().toISOString()
                }
              }
            }
          ]
        }
      };
    }
    const query = new URLSearchParams();
    if (params.page) query.set('page', params.page);
    if (params.limit) query.set('limit', params.limit);
    if (params.department) query.set('department', params.department);
    const qs = query.toString();
    return await request(`/agent/triage/manual-review${qs ? `?${qs}` : ''}`, { method: 'GET' });
  }
};
