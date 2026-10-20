const mongoose = require('mongoose');
const ActionProposal = require('../models/ActionProposal');
const Incident = require('../models/Incident');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const User = require('../models/User');
const IncidentAudit = require('../models/IncidentAudit');
const assignmentService = require('./assignmentService');
const resolutionService = require('./resolutionService');
const notificationService = require('./notificationService');

/**
 * Phase D: Controlled Agent Actions & Approval Gateways
 *
 * Rules:
 * 1. Proposal is strictly separated from execution.
 * 2. Identity, role, and department boundaries are verified server-side.
 * 3. Arguments are schema-validated.
 * 4. Resource state is revalidated immediately before execution.
 * 5. Replay and duplicate execution are prevented via state locks and idempotency keys.
 */

/**
 * 1. Propose Action Blueprint
 */
const proposeAction = async ({ actionType, targetEntity, parameters = {}, reason, user }) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (!['supervisor', 'authority', 'admin'].includes(user.role)) {
    const err = new Error('Access denied. Only supervisors, authorities, and administrators can propose operational actions.');
    err.statusCode = 403;
    throw err;
  }

  if (!actionType || !ActionProposal.actionTypes.includes(actionType)) {
    const err = new Error(`Invalid actionType. Allowed: ${ActionProposal.actionTypes.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  if (!targetEntity || !targetEntity.entityType || !targetEntity.entityId) {
    const err = new Error('targetEntity with valid entityType and entityId is required');
    err.statusCode = 400;
    throw err;
  }

  if (!reason || typeof reason !== 'string' || reason.trim().length < 5) {
    const err = new Error('A meaningful justification reason (minimum 5 characters) is required');
    err.statusCode = 400;
    throw err;
  }

  // Validate Target Entity existence
  let targetDoc = null;
  switch (targetEntity.entityType) {
    case 'incident':
      targetDoc = await Incident.findById(targetEntity.entityId);
      break;
    case 'assignment':
      targetDoc = await Assignment.findById(targetEntity.entityId);
      break;
    case 'resolution':
      targetDoc = await Resolution.findById(targetEntity.entityId);
      break;
    default:
      break;
  }

  if (!targetDoc) {
    const err = new Error(`Target ${targetEntity.entityType} with ID ${targetEntity.entityId} was not found`);
    err.statusCode = 404;
    throw err;
  }

  // Authority department boundary check
  if (user.role === 'authority' && user.department) {
    const docDept = targetDoc.assignedDepartment || targetDoc.department;
    if (docDept && docDept.trim().toLowerCase() !== user.department.trim().toLowerCase()) {
      const err = new Error(`Access denied. You cannot propose actions outside your department (${user.department}).`);
      err.statusCode = 403;
      throw err;
    }
  }

  // Validate Parameters based on actionType
  switch (actionType) {
    case 'assign_worker': {
      const { workerId } = parameters;
      if (!workerId || !mongoose.Types.ObjectId.isValid(workerId)) {
        const err = new Error('Valid workerId is required for assign_worker action');
        err.statusCode = 400;
        throw err;
      }

      const worker = await User.findById(workerId);
      if (!worker || worker.role !== 'field_worker' || worker.approvalStatus !== 'approved' || !worker.isActive) {
        const err = new Error('Assigned worker must be an active, approved field worker');
        err.statusCode = 400;
        throw err;
      }
      break;
    }

    case 'send_notification': {
      const { recipientId, title, message } = parameters;
      if (!recipientId || !title || !message) {
        const err = new Error('recipientId, title, and message are required for send_notification action');
        err.statusCode = 400;
        throw err;
      }
      break;
    }

    case 'escalate_issue': {
      const { priority } = parameters;
      if (!priority || !['low', 'medium', 'high', 'critical'].includes(priority)) {
        const err = new Error('Valid priority (low, medium, high, critical) is required for escalate_issue action');
        err.statusCode = 400;
        throw err;
      }
      break;
    }

    case 'request_rework': {
      const { reworkNotes } = parameters;
      if (!reworkNotes || reworkNotes.trim().length < 10) {
        const err = new Error('reworkNotes with at least 10 characters are required for request_rework action');
        err.statusCode = 400;
        throw err;
      }
      break;
    }

    default:
      break;
  }

  const idempotencyKey = `proposal:${actionType}:${targetEntity.entityType}:${targetEntity.entityId}:${Date.now()}`;
  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours expiry

  const proposal = new ActionProposal({
    actionType,
    targetEntity,
    parameters,
    reason: reason.trim(),
    proposedBy: user._id,
    proposedByRole: user.role,
    expiresAt,
    idempotencyKey
  });

  await proposal.save();

  return proposal;
};

/**
 * 2. Review Action Proposal (Approve or Reject)
 */
const reviewActionProposal = async ({ proposalId, decision, reason = null, notes = null, user }) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  // Only Supervisor or Admin can approve/reject
  if (!['supervisor', 'admin'].includes(user.role)) {
    const err = new Error('Access denied. Only supervisors and administrators can approve or reject action proposals.');
    err.statusCode = 403;
    throw err;
  }

  if (!['approved', 'rejected'].includes(decision)) {
    const err = new Error('Decision must be either "approved" or "rejected"');
    err.statusCode = 400;
    throw err;
  }

  const existing = await ActionProposal.findById(proposalId);
  if (!existing) {
    const err = new Error('Action proposal not found');
    err.statusCode = 404;
    throw err;
  }

  const now = new Date();
  if (now > existing.expiresAt) {
    if (existing.status === 'pending_approval') {
      existing.status = 'expired';
      await existing.save().catch(() => {});
    }
    const err = new Error('This action proposal has expired and can no longer be approved.');
    err.statusCode = 410;
    throw err;
  }

  if (existing.status !== 'pending_approval') {
    const err = new Error(`Action proposal cannot be reviewed because current status is "${existing.status}"`);
    err.statusCode = 409;
    throw err;
  }

  const userIdStr = (user._id || user.id || '').toString();
  const proposerIdStr = (existing.proposedBy?._id || existing.proposedBy || '').toString();

  // Enforce separation of duties: supervisors cannot approve their own action proposals.
  // System administrators are explicitly permitted emergency/supervisory approval.
  if (decision === 'approved' && userIdStr === proposerIdStr && user.role !== 'admin') {
    const err = new Error('Access denied. Supervisors cannot approve their own action proposals. Another supervisor or administrator must approve.');
    err.statusCode = 403;
    throw err;
  }

  const rejectionReason = (reason || notes || '').trim() || 'Rejected by supervisor/administrator';
  const updateFields = {
    status: decision
  };
  if (decision === 'approved') {
    updateFields.approvedBy = user._id || user.id;
  } else {
    updateFields.rejectedBy = user._id || user.id;
    updateFields.rejectionReason = rejectionReason;
  }

  // Atomic conditional transition: only one reviewer can claim the pending proposal
  const updatedProposal = await ActionProposal.findOneAndUpdate(
    {
      _id: proposalId,
      status: 'pending_approval',
      expiresAt: { $gt: now }
    },
    { $set: updateFields },
    { returnDocument: 'after' }
  );

  if (!updatedProposal) {
    const recheck = await ActionProposal.findById(proposalId);
    const currentStatus = recheck ? recheck.status : 'unknown';
    const err = new Error(`Action proposal cannot be reviewed because current status is "${currentStatus}"`);
    err.statusCode = 409;
    throw err;
  }

  return updatedProposal;
};

/**
 * 3. Execute Approved Action
 * Re-validates resource state and executes side-effect safely.
 */
const executeApprovedAction = async ({ proposalId, user }) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (!['supervisor', 'admin'].includes(user.role)) {
    const err = new Error('Access denied. Only supervisors and administrators can execute approved actions.');
    err.statusCode = 403;
    throw err;
  }

  const now = new Date();

  // Atomically claim approved proposal before executing side effects
  const proposal = await ActionProposal.findOneAndUpdate(
    {
      _id: proposalId,
      status: 'approved',
      expiresAt: { $gt: now }
    },
    {
      $set: {
        status: 'executing',
        executedBy: user._id || user.id
      }
    },
    { returnDocument: 'after' }
  );

  if (!proposal) {
    const existing = await ActionProposal.findById(proposalId);
    if (!existing) {
      const err = new Error('Action proposal not found');
      err.statusCode = 404;
      throw err;
    }

    if (existing.expiresAt && now > existing.expiresAt) {
      if (existing.status === 'approved') {
        existing.status = 'expired';
        await existing.save();
      }
      const err = new Error('This approved action has expired prior to execution.');
      err.statusCode = 410;
      throw err;
    }

    if (existing.status === 'executing' || existing.status === 'executed') {
      const STALE_EXEC_LOCK_MS = 5 * 60 * 1000;
      const timeSinceUpdate = now.getTime() - new Date(existing.updatedAt || existing.createdAt).getTime();
      if (existing.status === 'executing' && timeSinceUpdate > STALE_EXEC_LOCK_MS) {
        existing.status = 'failed';
        existing.executionResult = {
          error: 'Execution lock timed out after 5 minutes (process crash or network disconnect during execution). Outcome is unknown; manual reconciliation is required before re-dispatch.',
          failureStage: 'unknown_crash_timeout',
          failedAt: new Date()
        };
        await existing.save().catch(() => {});
      }
      const err = new Error(`Action proposal is already ${existing.status} (cannot execute concurrently or duplicate execution).`);
      err.statusCode = 409;
      throw err;
    }

    const err = new Error(`Action cannot be executed. Current proposal status is "${existing.status}" (must be "approved").`);
    err.statusCode = 400;
    throw err;
  }

  let executionResult = null;

  try {
    switch (proposal.actionType) {
      case 'assign_worker': {
        const incident = await Incident.findById(proposal.targetEntity.entityId);
        if (!incident || ['resolved', 'rejected', 'closed'].includes(incident.status)) {
          throw new Error('Incident is already in a terminal state (resolved/closed) and cannot be assigned.');
        }

        const assignmentData = {
          assignedWorkerId: proposal.parameters.workerId,
          department: incident.assignedDepartment || proposal.parameters.department,
          priority: proposal.parameters.priority || incident.priority || 'medium',
          instructions: proposal.parameters.instructions || proposal.reason,
          dueDate: proposal.parameters.dueDate || new Date(Date.now() + 48 * 60 * 60 * 1000)
        };

        const newAssignment = await assignmentService.createAssignment(incident._id.toString(), assignmentData, user);
        executionResult = {
          assignmentId: newAssignment._id,
          assignmentReferenceId: newAssignment.assignmentReferenceId,
          workerId: proposal.parameters.workerId
        };
        break;
      }

      case 'escalate_issue': {
        const incident = await Incident.findById(proposal.targetEntity.entityId);
        if (!incident) {
          throw new Error('Target incident not found for escalation.');
        }

        const oldPriority = incident.priority;
        incident.priority = proposal.parameters.priority;
        if (incident.status === 'open') {
          incident.status = 'investigating';
        }
        await incident.save();

        await IncidentAudit.create({
          incidentId: incident._id,
          action: 'priority_escalated',
          performedBy: user._id || user.id,
          details: {
            previousPriority: oldPriority,
            newPriority: incident.priority,
            reason: proposal.reason
          }
        });

        executionResult = {
          incidentId: incident._id,
          previousPriority: oldPriority,
          newPriority: incident.priority
        };
        break;
      }

      case 'send_notification': {
        const notifRes = await notificationService.createNotification({
          recipient: proposal.parameters.recipientId,
          recipientRole: proposal.parameters.recipientRole || 'field_worker',
          type: 'work_dispatched',
          title: proposal.parameters.title,
          message: proposal.parameters.message,
          priority: proposal.parameters.priority || 'high',
          relatedEntity: proposal.targetEntity,
          actionUrl: proposal.parameters.actionUrl || '/operations/dashboard',
          idempotencyKey: `notif:action:${proposal._id}:exec`
        });

        executionResult = {
          notificationId: notifRes.notification?._id,
          recipient: proposal.parameters.recipientId
        };
        break;
      }

      case 'request_rework': {
        let resolutionId = null;
        if (proposal.targetEntity.entityType === 'resolution') {
          resolutionId = proposal.targetEntity.entityId;
        } else if (proposal.targetEntity.entityType === 'assignment') {
          const resDoc = await Resolution.findOne({
            assignmentId: proposal.targetEntity.entityId,
            verificationStatus: 'pending_supervisor'
          });
          if (!resDoc) {
            throw new Error(`No resolution pending supervisor verification found for assignment ${proposal.targetEntity.entityId}.`);
          }
          resolutionId = resDoc._id;
        } else {
          throw new Error(`Unsupported target entity type '${proposal.targetEntity.entityType}' for request_rework.`);
        }

        const reworkReason = (proposal.parameters.reworkNotes || proposal.reason || '').trim();
        if (!reworkReason || reworkReason.length < 10) {
          throw new Error('Rework reason must be at least 10 characters long.');
        }

        const rejectResult = await resolutionService.rejectResolution(
          resolutionId.toString(),
          { reason: reworkReason },
          user
        );

        executionResult = {
          resolutionId: rejectResult.resolution._id,
          assignmentId: rejectResult.assignment?._id,
          status: 'rework_required',
          reworkReason
        };
        break;
      }

      default:
        throw new Error(`Unsupported actionType for execution: ${proposal.actionType}`);
    }

    proposal.status = 'executed';
    proposal.executedBy = user._id || user.id;
    proposal.executedAt = new Date();
    proposal.executionResult = executionResult;
    await proposal.save();

    return proposal;
  } catch (err) {
    proposal.status = 'failed';
    proposal.executionResult = {
      error: err.message,
      failureStage: 'execution_error',
      failedAt: new Date()
    };
    await proposal.save().catch(() => {});
    throw err;
  }
};

/**
 * 4. List Action Proposals with filters & pagination
 */
const listProposals = async (query = {}, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  const { status, actionType, page = 1, limit = 20 } = query;
  const filter = {};

  if (status) filter.status = status;
  if (actionType) filter.actionType = actionType;

  const parsedPage = Math.max(1, parseInt(page, 10) || 1);
  const parsedLimit = Math.min(100, Math.max(1, parseInt(limit, 10) || 20));

  const total = await ActionProposal.countDocuments(filter);
  const proposals = await ActionProposal.find(filter)
    .populate('proposedBy', 'name email role')
    .populate('approvedBy', 'name email role')
    .populate('executedBy', 'name email role')
    .sort({ createdAt: -1 })
    .skip((parsedPage - 1) * parsedLimit)
    .limit(parsedLimit)
    .lean();

  return {
    total,
    page: parsedPage,
    limit: parsedLimit,
    pages: Math.ceil(total / parsedLimit) || 1,
    proposals
  };
};

/**
 * 5. Get Proposal Details
 */
const getProposalById = async (proposalId, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  const proposal = await ActionProposal.findById(proposalId)
    .populate('proposedBy', 'name email role')
    .populate('approvedBy', 'name email role')
    .populate('executedBy', 'name email role')
    .lean();

  if (!proposal) {
    const err = new Error('Action proposal not found');
    err.statusCode = 404;
    throw err;
  }

  return proposal;
};

module.exports = {
  proposeAction,
  reviewActionProposal,
  executeApprovedAction,
  listProposals,
  getProposalById
};
