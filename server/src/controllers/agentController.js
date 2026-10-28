const civicOpsAgentService = require('../services/civicOpsAgentService');
const actionProposalService = require('../services/actionProposalService');
const agentTriageService = require('../services/agentTriageService');

/**
 * Phase C: Read-Only Intelligence Query
 * POST /api/agent/query
 */
const queryAgent = async (req, res, next) => {
  try {
    const result = await civicOpsAgentService.queryCivicOpsAgent(req.body, req.user);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/agent/context/report/:id
 */
const getReportContext = async (req, res, next) => {
  try {
    const result = await civicOpsAgentService.getCitizenReportContext(req.params.id, req.user);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/agent/context/incident/:id
 */
const getIncidentContext = async (req, res, next) => {
  try {
    const result = await civicOpsAgentService.getOfficerIncidentContext(req.params.id, req.user);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/agent/context/department/:dept
 */
const getDepartmentContext = async (req, res, next) => {
  try {
    const result = await civicOpsAgentService.getDepartmentWorkloadContext(req.params.dept, req.user);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Phase D: Propose Action Blueprint
 * POST /api/agent/actions/propose
 */
const proposeAction = async (req, res, next) => {
  try {
    const proposal = await actionProposalService.proposeAction(
      {
        ...req.body,
        user: req.user
      }
    );
    res.status(201).json({
      success: true,
      message: 'Action proposal submitted for supervisor/administrator approval',
      data: proposal
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/agent/actions
 */
const listProposals = async (req, res, next) => {
  try {
    const result = await actionProposalService.listProposals(req.query, req.user);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * GET /api/agent/actions/:id
 */
const getProposal = async (req, res, next) => {
  try {
    const result = await actionProposalService.getProposalById(req.params.id, req.user);
    res.status(200).json({
      success: true,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Review Action Proposal (Approve/Reject)
 * POST /api/agent/actions/:id/review
 */
const reviewProposal = async (req, res, next) => {
  try {
    const { decision, reason, notes } = req.body;
    const finalReason = reason || notes;
    const result = await actionProposalService.reviewActionProposal({
      proposalId: req.params.id,
      decision,
      reason: finalReason,
      notes: finalReason,
      user: req.user
    });
    res.status(200).json({
      success: true,
      message: `Action proposal successfully ${decision}`,
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Execute Approved Action
 * POST /api/agent/actions/:id/execute
 */
const executeAction = async (req, res, next) => {
  try {
    const result = await actionProposalService.executeApprovedAction({
      proposalId: req.params.id,
      user: req.user
    });
    res.status(200).json({
      success: true,
      message: 'Approved action executed successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Autonomous Triage Manual Run Trigger
 * POST /api/agent/triage/run
 */
const triggerTriageRun = async (req, res, next) => {
  try {
    const { batchSize, maxAgeDays, dryRun } = req.body || {};
    const result = await agentTriageService.runTriageCycle({
      batchSize: batchSize ? parseInt(batchSize, 10) : 20,
      maxAgeDays: maxAgeDays ? parseInt(maxAgeDays, 10) : 30,
      dryRun: Boolean(dryRun),
      user: req.user
    });

    res.status(200).json({
      success: true,
      message: result.status === 'locked'
        ? 'Autonomous triage cycle is already in progress on another worker instance'
        : 'Autonomous triage cycle completed successfully',
      data: result
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Autonomous Triage Operational Status
 * GET /api/agent/triage/status
 */
const getTriageStatus = async (req, res, next) => {
  try {
    const status = await agentTriageService.getTriageStatus();
    res.status(200).json({
      success: true,
      data: status
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Autonomous Triage Manual Review Queue
 * GET /api/agent/triage/manual-review
 */
const getManualReviewQueue = async (req, res, next) => {
  try {
    const { limit, page, department } = req.query || {};
    const queue = await agentTriageService.getManualReviewQueue({
      limit,
      page,
      department,
      user: req.user
    });
    res.status(200).json({
      success: true,
      data: queue
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  queryAgent,
  getReportContext,
  getIncidentContext,
  getDepartmentContext,
  proposeAction,
  listProposals,
  getProposal,
  reviewProposal,
  executeAction,
  triggerTriageRun,
  getTriageStatus,
  getManualReviewQueue
};
