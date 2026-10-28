const mongoose = require('mongoose');
const FollowUpEvent = require('../models/FollowUpEvent');
const Assignment = require('../models/Assignment');
const Incident = require('../models/Incident');
const Resolution = require('../models/Resolution');
const Report = require('../models/Report');
const User = require('../models/User');
const ActionProposal = require('../models/ActionProposal');
const notificationService = require('./notificationService');
const actionProposalService = require('./actionProposalService');
const agentTriageService = require('./agentTriageService');

let followUpSchedulerInterval = null;

/**
 * Format a Date cleanly for notification and event logs.
 */
const formatDate = (date) => {
  if (!date) return 'Not specified';
  try {
    const d = new Date(date);
    if (isNaN(d.getTime())) return 'Not specified';
    return d.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric'
    });
  } catch {
    return 'Not specified';
  }
};

/**
 * Publishes a lifecycle or follow-up event idempotently.
 *
 * @param {Object} eventData
 * @param {string} eventData.eventType
 * @param {string} eventData.entityType
 * @param {mongoose.Types.ObjectId|string} eventData.entityId
 * @param {Object} [eventData.payload={}]
 * @param {string} [eventData.rule=null]
 * @param {string} eventData.idempotencyKey
 * @param {number} [eventData.delaySeconds=0]
 * @param {Object} [eventData.metadata={}]
 * @returns {Promise<{ event: Object, created: boolean, duplicate: boolean }>}
 */
const publishEvent = async (eventData) => {
  const {
    eventType,
    entityType,
    entityId,
    payload = {},
    rule = null,
    idempotencyKey,
    delaySeconds = 0,
    metadata = {}
  } = eventData;

  if (!eventType || !entityType || !entityId) {
    const err = new Error('eventType, entityType, and entityId are required');
    err.statusCode = 400;
    throw err;
  }

  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    const err = new Error('idempotencyKey is required');
    err.statusCode = 400;
    throw err;
  }

  const cleanKey = idempotencyKey.trim();

  // Fast-path idempotency check
  const existing = await FollowUpEvent.findOne({ idempotencyKey: cleanKey });
  if (existing) {
    return { event: existing, created: false, duplicate: true };
  }

  const nextAttemptAt = new Date(Date.now() + Math.max(0, delaySeconds) * 1000);

  try {
    const doc = new FollowUpEvent({
      eventType,
      entityType,
      entityId,
      payload,
      rule,
      idempotencyKey: cleanKey,
      nextAttemptAt,
      metadata
    });

    const saved = await doc.save();
    return { event: saved, created: true, duplicate: false };
  } catch (error) {
    if (error.code === 11000 || (error.message && error.message.includes('duplicate key'))) {
      const duplicateDoc = await FollowUpEvent.findOne({ idempotencyKey: cleanKey });
      return { event: duplicateDoc, created: false, duplicate: true };
    }
    throw error;
  }
};

/**
 * Rule 1: Overdue active work orders
 * Evaluates work orders past their deadline and emits overdue follow-ups.
 */
const evaluateOverdueWorkOrders = async () => {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10);

  const overdueAssignments = await Assignment.find({
    status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
    dueDate: { $ne: null, $lt: now }
  })
    .populate('incidentId', 'referenceId title status')
    .populate('assignedWorkerId', 'name email role')
    .populate('assignedBy', 'name email role');

  let evaluatedCount = 0;
  let eventsCreated = 0;

  for (const assignment of overdueAssignments) {
    // Skip if associated incident is resolved or rejected
    if (assignment.incidentId && ['resolved', 'rejected'].includes(assignment.incidentId.status)) {
      continue;
    }

    evaluatedCount++;
    const key = `event:assignment:${assignment._id}:overdue:${dayKey}`;

    const res = await publishEvent({
      eventType: 'assignment_overdue',
      entityType: 'assignment',
      entityId: assignment._id,
      rule: 'OVERDUE_WORK_ORDER',
      payload: {
        assignmentReferenceId: assignment.assignmentReferenceId,
        department: assignment.department,
        dueDate: assignment.dueDate,
        status: assignment.status,
        workerId: assignment.assignedWorkerId?._id,
        workerName: assignment.assignedWorkerId?.name,
        supervisorId: assignment.assignedBy?._id,
        incidentId: assignment.incidentId?._id
      },
      idempotencyKey: key
    });

    if (res.created) {
      eventsCreated++;
    }
  }

  return { evaluatedCount, eventsCreated };
};

/**
 * Rule 2: Missing evidence after work completion
 * Identifies work orders marked 'work_completed' that lack submitted evidence or resolution.
 */
const evaluateMissingEvidence = async ({ graceMinutes = 30 } = {}) => {
  const cutoff = new Date(Date.now() - graceMinutes * 60 * 1000);
  const dayKey = new Date().toISOString().slice(0, 10);

  const completedAssignments = await Assignment.find({
    status: 'work_completed',
    completedAt: { $ne: null, $lte: cutoff }
  })
    .populate('incidentId', 'referenceId title status')
    .populate('assignedWorkerId', 'name email role');

  let evaluatedCount = 0;
  let eventsCreated = 0;

  for (const assignment of completedAssignments) {
    // Skip if associated incident is in a terminal status ('resolved' or 'rejected')
    if (assignment.incidentId && ['resolved', 'rejected'].includes(assignment.incidentId.status)) {
      continue;
    }

    evaluatedCount++;

    const resolution = await Resolution.findOne({ assignmentId: assignment._id });
    const hasEvidence =
      resolution &&
      ((resolution.beforeImages && resolution.beforeImages.length > 0) ||
        (resolution.afterImages && resolution.afterImages.length > 0) ||
        (resolution.submissionHistory && resolution.submissionHistory.length > 0));

    if (!hasEvidence) {
      const key = `event:assignment:${assignment._id}:missing_evidence:${dayKey}`;
      const res = await publishEvent({
        eventType: 'evidence_missing',
        entityType: 'assignment',
        entityId: assignment._id,
        rule: 'MISSING_EVIDENCE_AFTER_COMPLETION',
        payload: {
          assignmentReferenceId: assignment.assignmentReferenceId,
          department: assignment.department,
          completedAt: assignment.completedAt,
          workerId: assignment.assignedWorkerId?._id,
          workerName: assignment.assignedWorkerId?.name,
          resolutionExists: Boolean(resolution)
        },
        idempotencyKey: key
      });

      if (res.created) {
        eventsCreated++;
      }
    }
  }

  return { evaluatedCount, eventsCreated };
};

/**
 * Rule 3: Pending supervisor verification backlog
 * Identifies resolutions awaiting supervisor review beyond the expected verification window.
 */
const evaluatePendingVerification = async ({ ageHours = 24 } = {}) => {
  const cutoff = new Date(Date.now() - ageHours * 60 * 60 * 1000);
  const dayKey = new Date().toISOString().slice(0, 10);

  const pendingResolutions = await Resolution.find({
    verificationStatus: 'pending_supervisor',
    createdAt: { $lte: cutoff }
  })
    .populate('incidentId', 'referenceId title status')
    .populate('assignmentId', 'assignmentReferenceId department assignedBy')
    .populate('submittedBy', 'name email');

  let evaluatedCount = 0;
  let eventsCreated = 0;

  for (const resDoc of pendingResolutions) {
    // Skip if associated incident is in a terminal status ('resolved' or 'rejected')
    if (resDoc.incidentId && ['resolved', 'rejected'].includes(resDoc.incidentId.status)) {
      continue;
    }

    evaluatedCount++;
    const key = `event:resolution:${resDoc._id}:verification_backlog:${dayKey}`;

    const res = await publishEvent({
      eventType: 'resolution_submitted',
      entityType: 'resolution',
      entityId: resDoc._id,
      rule: 'PENDING_VERIFICATION_BACKLOG',
      payload: {
        resolutionId: resDoc._id,
        assignmentId: resDoc.assignmentId?._id,
        assignmentRef: resDoc.assignmentId?.assignmentReferenceId,
        department: resDoc.assignmentId?.department,
        submittedBy: resDoc.submittedBy?._id,
        supervisorId: resDoc.assignmentId?.assignedBy,
        pendingSince: resDoc.createdAt
      },
      idempotencyKey: key
    });

    if (res.created) {
      eventsCreated++;
    }
  }

  return { evaluatedCount, eventsCreated };
};

/**
 * Rule 4: Unactioned rework
 * Identifies work orders returned for rework that have not been resubmitted within the threshold window.
 */
const evaluatePendingRework = async ({ ageHours = 48 } = {}) => {
  const cutoff = new Date(Date.now() - ageHours * 60 * 60 * 1000);
  const dayKey = new Date().toISOString().slice(0, 10);

  const reworkAssignments = await Assignment.find({
    status: 'rework_required',
    updatedAt: { $lte: cutoff }
  })
    .populate('incidentId', 'referenceId title status')
    .populate('assignedWorkerId', 'name email role')
    .populate('assignedBy', 'name email role');

  let evaluatedCount = 0;
  let eventsCreated = 0;

  for (const assignment of reworkAssignments) {
    // Skip if associated incident is in a terminal status ('resolved' or 'rejected')
    if (assignment.incidentId && ['resolved', 'rejected'].includes(assignment.incidentId.status)) {
      continue;
    }
    evaluatedCount++;
    const key = `event:assignment:${assignment._id}:unactioned_rework:${dayKey}`;

    const res = await publishEvent({
      eventType: 'escalation_needed',
      entityType: 'assignment',
      entityId: assignment._id,
      rule: 'UNACTIONED_REWORK_ESCALATION',
      payload: {
        assignmentReferenceId: assignment.assignmentReferenceId,
        department: assignment.department,
        workerId: assignment.assignedWorkerId?._id,
        workerName: assignment.assignedWorkerId?.name,
        supervisorId: assignment.assignedBy?._id,
        reworkSince: assignment.updatedAt
      },
      idempotencyKey: key
    });

    if (res.created) {
      eventsCreated++;
    }
  }

  return { evaluatedCount, eventsCreated };
};

/**
 * Processes a single event by applying its rule handler and dispatching notifications if required.
 */
const processEventRecord = async (event) => {
  const { eventType, payload, entityId, rule } = event;

  switch (eventType) {
    case 'assignment_overdue': {
      // Delegate to notification service for worker & supervisor alerts
      const dayKey = new Date().toISOString().slice(0, 10);
      const workerId = payload.workerId;
      const supervisorId = payload.supervisorId;
      const refId = payload.assignmentReferenceId || 'Work Order';
      const formattedDue = formatDate(payload.dueDate);

      if (workerId) {
        await notificationService.createNotification({
          recipient: workerId,
          recipientRole: 'field_worker',
          type: 'work_overdue',
          title: `Overdue Work Order Alert: ${refId}`,
          message: `Work order ${refId} (${payload.department}) was due on ${formattedDue} and remains ${payload.status}.`,
          priority: 'high',
          relatedEntity: {
            entityType: 'assignment',
            entityId
          },
          actionUrl: `/field/tasks/${entityId}`,
          idempotencyKey: `notif:assignment:${entityId}:overdue:worker:${workerId}:${dayKey}`
        }).catch((err) => console.error('[FollowUpEngine] Worker overdue notification error:', err.message));
      }

      if (supervisorId) {
        await notificationService.createNotification({
          recipient: supervisorId,
          recipientRole: 'supervisor',
          type: 'work_overdue',
          title: `Overdue Assignment Warning: ${refId}`,
          message: `Assignment ${refId} (${payload.department}) is overdue (due: ${formattedDue}). Status: ${payload.status}.`,
          priority: 'high',
          relatedEntity: {
            entityType: 'assignment',
            entityId
          },
          actionUrl: payload.incidentId ? `/authority/incidents/${payload.incidentId}` : `/operations/dashboard`,
          idempotencyKey: `notif:assignment:${entityId}:overdue:supervisor:${supervisorId}:${dayKey}`
        }).catch((err) => console.error('[FollowUpEngine] Supervisor overdue notification error:', err.message));
      }
      break;
    }

    case 'evidence_missing': {
      const dayKey = new Date().toISOString().slice(0, 10);
      const workerId = payload.workerId;
      const refId = payload.assignmentReferenceId || 'Work Order';

      if (workerId) {
        await notificationService.createNotification({
          recipient: workerId,
          recipientRole: 'field_worker',
          type: 'work_overdue',
          title: `Evidence Required: ${refId}`,
          message: `Work order ${refId} was marked completed but missing required before/after photos. Please submit photographic evidence.`,
          priority: 'high',
          relatedEntity: {
            entityType: 'assignment',
            entityId
          },
          actionUrl: `/field/tasks/${entityId}`,
          idempotencyKey: `notif:assignment:${entityId}:missing_evidence:${dayKey}`
        }).catch((err) => console.error('[FollowUpEngine] Missing evidence notification error:', err.message));
      }
      break;
    }

    case 'escalation_needed': {
      const dayKey = new Date().toISOString().slice(0, 10);
      const supervisorId = payload.supervisorId;
      const refId = payload.assignmentReferenceId || 'Work Order';

      if (supervisorId) {
        await notificationService.createNotification({
          recipient: supervisorId,
          recipientRole: 'supervisor',
          type: 'work_overdue',
          title: `Rework Escalation Notice: ${refId}`,
          message: `Work order ${refId} has been awaiting rework for more than 48 hours without action. Reassignment may be required.`,
          priority: 'critical',
          relatedEntity: {
            entityType: 'assignment',
            entityId
          },
          actionUrl: `/operations/dashboard`,
          idempotencyKey: `notif:assignment:${entityId}:escalation:${dayKey}`
        }).catch((err) => console.error('[FollowUpEngine] Escalation notification error:', err.message));
      }
      break;
    }

    case 'resolution_submitted': {
      // Pending verification reminder for supervisor
      const dayKey = new Date().toISOString().slice(0, 10);
      const supervisorId = payload.supervisorId;
      const refId = payload.assignmentRef || 'Resolution';

      if (supervisorId) {
        await notificationService.createNotification({
          recipient: supervisorId,
          recipientRole: 'supervisor',
          type: 'resolution_submitted',
          title: `Pending Verification Reminder: ${refId}`,
          message: `Repair resolution for ${refId} has been awaiting supervisor verification for over 24 hours.`,
          priority: 'medium',
          relatedEntity: {
            entityType: 'resolution',
            entityId
          },
          actionUrl: `/supervisor/verifications`,
          idempotencyKey: `notif:resolution:${entityId}:verification_reminder:${dayKey}`
        }).catch((err) => console.error('[FollowUpEngine] Verification reminder notification error:', err.message));
      }
      break;
    }

    default:
      // Other events processed without extra side-effects
      break;
  }
};

/**
 * Processes pending events in the queue with batch limiting, bounded retries, and exponential backoff.
 *
 * @param {Object} [options={}]
 * @param {number} [options.batchSize=50]
 * @returns {Promise<{ processedCount: number, failedCount: number, skippedCount: number }>}
 */
const processPendingEvents = async ({ batchSize = 50, staleLeaseMs = 15 * 60 * 1000 } = {}) => {
  const now = new Date();
  const staleCutoff = new Date(now.getTime() - staleLeaseMs);

  // Atomically claim pending events ready for execution OR stale processing events whose lease expired
  const events = await FollowUpEvent.find({
    $or: [
      { status: 'pending', nextAttemptAt: { $lte: now } },
      { status: 'processing', lastAttemptAt: { $lte: staleCutoff } }
    ]
  })
    .sort({ nextAttemptAt: 1, createdAt: 1 })
    .limit(Math.min(100, Math.max(1, batchSize)));

  let processedCount = 0;
  let failedCount = 0;
  let skippedCount = 0;

  for (const event of events) {
    // Optimistic locking / atomic claim: claim if pending, or if processing with expired lease
    const claimed = await FollowUpEvent.findOneAndUpdate(
      {
        _id: event._id,
        $or: [
          { status: 'pending' },
          { status: 'processing', lastAttemptAt: { $lte: staleCutoff } }
        ]
      },
      {
        $set: {
          status: 'processing',
          lastAttemptAt: now
        },
        $inc: { attempts: 1 }
      },
      { returnDocument: 'after' }
    );

    if (!claimed) {
      skippedCount++;
      continue;
    }

    // Check if max retry attempts exceeded
    if (claimed.attempts > claimed.maxAttempts) {
      claimed.status = 'failed';
      claimed.error = claimed.error || 'Max retry attempts exceeded';
      await claimed.save();
      failedCount++;
      continue;
    }

    try {
      await processEventRecord(claimed);

      claimed.status = 'processed';
      claimed.processedAt = new Date();
      claimed.error = null;
      await claimed.save();
      processedCount++;
    } catch (err) {
      console.error(`[FollowUpEngine] Error processing event ${claimed._id}:`, err.message);
      failedCount++;

      const isExhausted = claimed.attempts >= claimed.maxAttempts;
      claimed.status = isExhausted ? 'failed' : 'pending';
      claimed.error = err.message.slice(0, 1000);

      if (!isExhausted) {
        // Exponential backoff: 30s * 2^(attempts-1)
        const backoffMs = Math.min(3600000, 30000 * Math.pow(2, claimed.attempts - 1));
        claimed.nextAttemptAt = new Date(Date.now() + backoffMs);
      }
      await claimed.save();
    }
  }

  return { processedCount, failedCount, skippedCount, totalClaimed: events.length };
};

/**
 * Rule 5: Overdue work order remediation proposals (Stage E)
 * Evaluates active work orders at least 24 hours past due and generates deduplicated ActionProposals.
 */
const evaluateOverdueRemediationProposals = async ({ overdueHours = 24 } = {}) => {
  const now = new Date();
  const overdueThreshold = new Date(now.getTime() - overdueHours * 60 * 60 * 1000);

  const overdueAssignments = await Assignment.find({
    status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
    dueDate: { $ne: null, $lte: overdueThreshold }
  })
    .populate('incidentId', 'referenceId title status priority assignedDepartment')
    .populate('assignedWorkerId', 'name email role department workerId')
    .populate('assignedBy', 'name email role');

  let evaluatedCount = 0;
  let proposalsCreated = 0;

  for (const assignment of overdueAssignments) {
    if (!assignment.incidentId || ['resolved', 'rejected'].includes(assignment.incidentId.status)) {
      continue;
    }

    evaluatedCount++;
    const hoursOverdue = Math.max(overdueHours, Math.round((now.getTime() - new Date(assignment.dueDate).getTime()) / (60 * 60 * 1000)));
    const idempotencyKey = `proposal:remediation:overdue:assignment:${assignment._id}`;

    // Fast-path deduplication
    const existing = await ActionProposal.findOne({
      idempotencyKey,
      status: { $in: ['pending_approval', 'approved', 'executing', 'executed'] }
    });

    if (existing) {
      continue;
    }

    const currentPriority = assignment.incidentId.priority || 'medium';
    const escalatedPriority = currentPriority === 'critical' ? 'critical' : (currentPriority === 'high' ? 'critical' : 'high');

    try {
      await actionProposalService.proposeAction({
        actionType: 'escalate_issue',
        targetEntity: {
          entityType: 'incident',
          entityId: assignment.incidentId._id
        },
        parameters: {
          priority: escalatedPriority,
          previousPriority: currentPriority,
          assignmentId: assignment._id,
          assignmentReferenceId: assignment.assignmentReferenceId,
          assignedWorkerId: assignment.assignedWorkerId?._id,
          assignedWorkerName: assignment.assignedWorkerId?.name,
          department: assignment.department,
          dueDate: assignment.dueDate,
          hoursOverdue
        },
        reason: `Overdue Work Order Remediation: Assignment ${assignment.assignmentReferenceId} (${assignment.department}) is ${hoursOverdue} hours overdue past deadline (${formatDate(assignment.dueDate)}). Proposing escalation from ${currentPriority.toUpperCase()} to ${escalatedPriority.toUpperCase()} priority for supervisor intervention.`,
        origin: 'follow_up_remediation',
        user: null,
        metadata: {
          assignmentId: assignment._id,
          assignmentReferenceId: assignment.assignmentReferenceId,
          hoursOverdue,
          workerName: assignment.assignedWorkerId?.name,
          dueDate: assignment.dueDate
        },
        idempotencyKey
      });
      proposalsCreated++;
    } catch (err) {
      if (err.code !== 11000 && !err.message?.includes('duplicate key')) {
        console.error(`[FollowUpEngine] Remediation proposal error for assignment ${assignment._id}:`, err.message);
      }
    }
  }

  return { evaluatedCount, proposalsCreated };
};

/**
 * Complete reconciliation pass:
 * Evaluates all deterministic rules and processes pending queue.
 */
const reconcileAllRules = async () => {
  const overdueRes = await evaluateOverdueWorkOrders();
  const evidenceRes = await evaluateMissingEvidence();
  const verificationRes = await evaluatePendingVerification();
  const reworkRes = await evaluatePendingRework();
  const processRes = await processPendingEvents({ batchSize: 100 });

  let remediationRes = null;
  try {
    remediationRes = await evaluateOverdueRemediationProposals();
  } catch (err) {
    console.error('[FollowUpEngine] Error evaluating overdue remediation proposals:', err.message);
    remediationRes = { error: err.message };
  }

  let triageRes = null;
  try {
    triageRes = await agentTriageService.runTriageCycle({ batchSize: 20 });
  } catch (err) {
    console.error('[FollowUpEngine] Error during scheduled agent triage cycle:', err.message);
    triageRes = { error: err.message, status: 'failed' };
  }

  return {
    reconciledAt: new Date().toISOString(),
    overdue: overdueRes,
    evidence: evidenceRes,
    verification: verificationRes,
    rework: reworkRes,
    processing: processRes,
    remediation: remediationRes,
    triage: triageRes
  };
};

/**
 * Starts periodic in-process follow-up engine scheduler with unref().
 */
const startFollowUpScheduler = ({ intervalMs = 15 * 60 * 1000 } = {}) => {
  if (followUpSchedulerInterval) {
    clearInterval(followUpSchedulerInterval);
    followUpSchedulerInterval = null;
  }

  followUpSchedulerInterval = setInterval(async () => {
    try {
      await reconcileAllRules();
    } catch (err) {
      console.error('[FollowUpEngine.Scheduler] Error during scheduled reconciliation:', err.message);
    }
  }, intervalMs);

  if (typeof followUpSchedulerInterval.unref === 'function') {
    followUpSchedulerInterval.unref();
  }

  return followUpSchedulerInterval;
};

/**
 * Stops periodic follow-up scheduler.
 */
const stopFollowUpScheduler = () => {
  if (followUpSchedulerInterval) {
    clearInterval(followUpSchedulerInterval);
    followUpSchedulerInterval = null;
  }
};

module.exports = {
  publishEvent,
  evaluateOverdueWorkOrders,
  evaluateMissingEvidence,
  evaluatePendingVerification,
  evaluatePendingRework,
  evaluateOverdueRemediationProposals,
  processPendingEvents,
  reconcileAllRules,
  startFollowUpScheduler,
  stopFollowUpScheduler,
  formatDate
};
