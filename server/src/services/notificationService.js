const mongoose = require('mongoose');
const Notification = require('../models/Notification');
const Assignment = require('../models/Assignment');
const Incident = require('../models/Incident');
const Report = require('../models/Report');
const User = require('../models/User');

let overdueSchedulerInterval = null;

/**
 * Format a Date cleanly for notification messages.
 * @param {Date|string|null} date
 * @returns {string}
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
 * Creates a notification document idempotently.
 * Catches duplicate key collisions on idempotencyKey gracefully without throwing.
 *
 * @param {Object} data
 * @param {mongoose.Types.ObjectId|string} data.recipient
 * @param {string} data.recipientRole
 * @param {string} data.type
 * @param {string} data.title
 * @param {string} data.message
 * @param {string} [data.priority='medium']
 * @param {Object} data.relatedEntity - { entityType, entityId }
 * @param {string} data.actionUrl
 * @param {string} data.idempotencyKey
 * @returns {Promise<{ notification: Object, created: boolean, duplicate: boolean }>}
 */
const createNotification = async (data) => {
  const {
    recipient,
    recipientRole,
    type,
    title,
    message,
    priority = 'medium',
    relatedEntity,
    actionUrl,
    idempotencyKey
  } = data;

  if (!recipient || !mongoose.Types.ObjectId.isValid(recipient)) {
    const err = new Error('Valid recipient User ID is required');
    err.statusCode = 400;
    throw err;
  }

  if (!idempotencyKey || typeof idempotencyKey !== 'string' || !idempotencyKey.trim()) {
    const err = new Error('Idempotency key is required');
    err.statusCode = 400;
    throw err;
  }

  // Fast-path idempotency check
  const existing = await Notification.findOne({ idempotencyKey: idempotencyKey.trim() });
  if (existing) {
    return { notification: existing, created: false, duplicate: true };
  }

  try {
    const doc = new Notification({
      recipient,
      recipientRole,
      type,
      title: title?.trim(),
      message: message?.trim(),
      priority,
      relatedEntity,
      actionUrl: actionUrl?.trim(),
      idempotencyKey: idempotencyKey.trim()
    });

    const saved = await doc.save();
    return { notification: saved, created: true, duplicate: false };
  } catch (error) {
    // Graceful handling of concurrent duplicate key insertions (MongoDB E11000)
    if (error.code === 11000 || (error.message && error.message.includes('duplicate key'))) {
      const duplicateDoc = await Notification.findOne({ idempotencyKey: idempotencyKey.trim() });
      return { notification: duplicateDoc || null, created: false, duplicate: true };
    }
    throw error;
  }
};

/**
 * Retrieves paginated notifications strictly owned by the authenticated user.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @param {Object} options - { page, limit, unreadOnly }
 * @returns {Promise<Object>} { notifications, total, unreadCount, page, pages }
 */
const getUserNotifications = async (userId, options = {}) => {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const err = new Error('Invalid user ID');
    err.statusCode = 400;
    throw err;
  }

  const query = { recipient: userId };
  if (options.unreadOnly === true || options.unreadOnly === 'true') {
    query.isRead = false;
  }

  const page = Math.max(1, parseInt(options.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(options.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [notifications, total, unreadCount] = await Promise.all([
    Notification.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Notification.countDocuments(query),
    Notification.countDocuments({ recipient: userId, isRead: false })
  ]);

  return {
    notifications,
    total,
    unreadCount,
    page,
    pages: Math.ceil(total / limit) || 1
  };
};

/**
 * Returns total count of unread notifications for the authenticated user.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<number>}
 */
const getUnreadCount = async (userId) => {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const err = new Error('Invalid user ID');
    err.statusCode = 400;
    throw err;
  }

  return await Notification.countDocuments({ recipient: userId, isRead: false });
};

/**
 * Marks a single notification as read if owned by the authenticated user.
 *
 * @param {string|mongoose.Types.ObjectId} notificationId
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<Object>} Updated notification document
 */
const markNotificationAsRead = async (notificationId, userId) => {
  if (!notificationId || !mongoose.Types.ObjectId.isValid(notificationId)) {
    const err = new Error('Invalid notification ID');
    err.statusCode = 400;
    throw err;
  }

  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const err = new Error('Invalid user ID');
    err.statusCode = 400;
    throw err;
  }

  const notification = await Notification.findById(notificationId);
  if (!notification) {
    const err = new Error('Notification not found');
    err.statusCode = 404;
    throw err;
  }

  // Enforce strict recipient ownership
  if (notification.recipient.toString() !== userId.toString()) {
    const err = new Error('Access denied. You do not own this notification.');
    err.statusCode = 403;
    throw err;
  }

  if (notification.isRead) {
    return notification;
  }

  notification.isRead = true;
  notification.readAt = new Date();
  await notification.save();

  return notification;
};

/**
 * Marks all unread notifications as read for the authenticated user.
 *
 * @param {string|mongoose.Types.ObjectId} userId
 * @returns {Promise<{ updatedCount: number }>}
 */
const markAllNotificationsAsRead = async (userId) => {
  if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
    const err = new Error('Invalid user ID');
    err.statusCode = 400;
    throw err;
  }

  const result = await Notification.updateMany(
    { recipient: userId, isRead: false },
    { $set: { isRead: true, readAt: new Date() } }
  );

  return { updatedCount: result.modifiedCount || 0 };
};

// ============================================================================
// Lifecycle Event Notification Triggers
// ============================================================================

/**
 * 1. Work order dispatched -> assigned field worker
 */
const notifyWorkDispatched = async ({ assignment, incident, worker, assignedBy }) => {
  try {
    const workerId = worker?._id || assignment?.assignedWorkerId;
    if (!workerId) {
      console.warn('[NotificationService] Work dispatched without assignedWorkerId; skipping worker notification.');
      return null;
    }

    const workerUser = await User.findById(workerId).select('name email role');
    if (!workerUser || workerUser.role !== 'field_worker') {
      console.warn(`[NotificationService] Recipient ${workerId} is not an active field_worker.`);
      return null;
    }

    const assignmentId = assignment._id.toString();
    const idempotencyKey = `assignment:${assignmentId}:dispatched:worker:${workerId.toString()}`;

    const formattedDue = formatDate(assignment.dueDate);
    const departmentName = assignment.department || incident?.assignedDepartment || 'Municipal Operations';

    return await createNotification({
      recipient: workerId,
      recipientRole: 'field_worker',
      type: 'work_dispatched',
      title: `New Work Order Dispatched: ${assignment.assignmentReferenceId}`,
      message: `You have been assigned work order ${assignment.assignmentReferenceId} (${departmentName}). Due date: ${formattedDue}.`,
      priority: assignment.priority || 'medium',
      relatedEntity: {
        entityType: 'assignment',
        entityId: assignment._id
      },
      actionUrl: `/field/tasks/${assignmentId}`,
      idempotencyKey
    });
  } catch (error) {
    console.error('[NotificationService] Failed to deliver work dispatched notification:', {
      assignmentId: assignment?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 2. Assignment accepted -> assigning supervisor
 */
const notifyAssignmentAccepted = async ({ assignment, actor }) => {
  try {
    const supervisorId = assignment.assignedBy;
    if (!supervisorId) {
      console.warn(`[NotificationService] Assignment ${assignment._id} missing assignedBy supervisor; skipping supervisor notification.`);
      return null;
    }

    const supervisorUser = await User.findById(supervisorId).select('name email role');
    if (!supervisorUser || !['supervisor', 'authority', 'admin'].includes(supervisorUser.role)) {
      console.warn(`[NotificationService] Supervisor recipient ${supervisorId} not found or invalid role.`);
      return null;
    }

    const idempotencyKey = `assignment:${assignment._id}:accepted:supervisor:${supervisorId.toString()}`;
    const workerName = actor?.name || 'Assigned field worker';

    return await createNotification({
      recipient: supervisorId,
      recipientRole: supervisorUser.role,
      type: 'assignment_accepted',
      title: `Work Order Accepted: ${assignment.assignmentReferenceId}`,
      message: `${workerName} has accepted work order ${assignment.assignmentReferenceId}.`,
      priority: assignment.priority || 'medium',
      relatedEntity: {
        entityType: 'assignment',
        entityId: assignment._id
      },
      actionUrl: `/authority/incidents/${assignment.incidentId}`,
      idempotencyKey
    });
  } catch (error) {
    console.error('[NotificationService] Failed to deliver assignment accepted notification:', {
      assignmentId: assignment?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 3. Work started -> citizens linked to the affected incident (verified relationship)
 */
const notifyWorkStarted = async ({ assignment, actor }) => {
  try {
    const incidentId = assignment.incidentId;
    if (!incidentId) return null;

    const incident = await Incident.findById(incidentId).select('referenceId title reportIds');
    if (!incident) return null;

    // Find all verified reports linked to this incident
    const reports = await Report.find({
      $or: [
        { incidentId: incident._id },
        { _id: { $in: incident.reportIds || [] } }
      ]
    }).select('userId referenceId _id');

    if (!reports || reports.length === 0) {
      return null;
    }

    // Map distinct citizen user IDs with their respective report
    const citizenReportMap = new Map();
    for (const rep of reports) {
      if (rep.userId) {
        const uid = rep.userId.toString();
        if (!citizenReportMap.has(uid)) {
          citizenReportMap.set(uid, rep);
        }
      }
    }

    const userIds = Array.from(citizenReportMap.keys());
    if (userIds.length === 0) {
      return null;
    }

    // Filter to active, verified users and obtain actual roles
    const activeUsers = await User.find({
      _id: { $in: userIds },
      isActive: { $ne: false }
    }).select('_id role');

    const activeUserMap = new Map(activeUsers.map((u) => [u._id.toString(), u]));

    const notifications = [];
    for (const [citizenUserId, report] of citizenReportMap.entries()) {
      const activeUser = activeUserMap.get(citizenUserId);
      if (!activeUser) continue;

      const idempotencyKey = `incident:${incident._id}:work_started:citizen:${citizenUserId}`;
      const actionUrl = `/reports/${report._id}`;

      const res = await createNotification({
        recipient: citizenUserId,
        recipientRole: activeUser.role || 'citizen',
        type: 'work_started',
        title: 'Work Started on Your Reported Issue',
        message: `Municipal field crew has started repair work for incident ${incident.referenceId} relating to your report (${report.referenceId}).`,
        priority: 'medium',
        relatedEntity: {
          entityType: 'incident',
          entityId: incident._id
        },
        actionUrl,
        idempotencyKey
      }).catch((err) => {
        console.error('[NotificationService] Citizen work started notification failed:', {
          citizenUserId,
          error: err.message
        });
        return null;
      });

      if (res) notifications.push(res);
    }

    return notifications;
  } catch (error) {
    console.error('[NotificationService] Failed to notify citizens of work started:', {
      assignmentId: assignment?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 4. Repair evidence/resolution submitted -> responsible supervisor or authority
 */
const notifyResolutionSubmitted = async ({ assignment, resolution, actor }) => {
  try {
    let supervisorId = assignment?.assignedBy;

    // Fallback: if assignment not populated or missing assignedBy, fetch from DB
    if (!supervisorId && assignment?._id) {
      const fetchedAssignment = await Assignment.findById(assignment._id).select('assignedBy assignmentReferenceId department');
      supervisorId = fetchedAssignment?.assignedBy;
    }

    if (!supervisorId) {
      console.warn(`[NotificationService] No supervisor recipient found for resolution ${resolution._id}.`);
      return null;
    }

    const supervisorUser = await User.findById(supervisorId).select('name email role');
    if (!supervisorUser || !['supervisor', 'authority', 'admin'].includes(supervisorUser.role)) {
      console.warn(`[NotificationService] Supervisor recipient ${supervisorId} is not an authorized supervisor.`);
      return null;
    }

    const cycle = resolution.currentCycle || 1;
    const idempotencyKey = `resolution:${resolution._id}:cycle:${cycle}:submitted:supervisor:${supervisorId.toString()}`;
    const workerName = actor?.name || 'Field worker';
    const refId = assignment.assignmentReferenceId || 'Work Order';

    return await createNotification({
      recipient: supervisorId,
      recipientRole: supervisorUser.role,
      type: 'resolution_submitted',
      title: `Resolution Submitted: ${refId}`,
      message: `${workerName} submitted repair evidence for ${refId} (Cycle ${cycle}). Ready for supervisor verification.`,
      priority: 'high',
      relatedEntity: {
        entityType: 'resolution',
        entityId: resolution._id
      },
      actionUrl: `/supervisor/verifications/${resolution._id}`,
      idempotencyKey
    });
  } catch (error) {
    console.error('[NotificationService] Failed to deliver resolution submitted notification:', {
      resolutionId: resolution?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 5. Resolution verified -> assigned worker and affected citizens
 */
const notifyResolutionVerified = async ({ resolution, incident, actor }) => {
  try {
    const results = { worker: null, citizens: [] };

    // 5a. Notify assigned worker
    const assignment = await Assignment.findById(resolution.assignmentId).select('assignedWorkerId assignmentReferenceId');
    const workerId = assignment?.assignedWorkerId || resolution.submittedBy;

    if (workerId) {
      const workerUser = await User.findById(workerId).select('name email role');
      if (workerUser && workerUser.role === 'field_worker') {
        const idempotencyKey = `resolution:${resolution._id}:verified:worker:${workerId.toString()}`;
        const refId = assignment?.assignmentReferenceId || 'Work Order';

        results.worker = await createNotification({
          recipient: workerId,
          recipientRole: 'field_worker',
          type: 'resolution_verified',
          title: `Resolution Verified: ${refId}`,
          message: `Your resolution work for ${refId} has been verified and approved by the supervisor.`,
          priority: 'medium',
          relatedEntity: {
            entityType: 'resolution',
            entityId: resolution._id
          },
          actionUrl: `/field/tasks/${resolution.assignmentId}`,
          idempotencyKey
        }).catch((err) => {
          console.error('[NotificationService] Worker resolution verified notification failed:', err.message);
          return null;
        });
      }
    }

    // 5b. Notify affected citizens
    const incidentDoc = incident || (await Incident.findById(resolution.incidentId).select('referenceId title reportIds'));
    if (incidentDoc) {
      const reports = await Report.find({
        $or: [
          { incidentId: incidentDoc._id },
          { _id: { $in: incidentDoc.reportIds || [] } }
        ]
      }).select('userId referenceId _id');

      const citizenReportMap = new Map();
      for (const rep of reports) {
        if (rep.userId) {
          const uid = rep.userId.toString();
          if (!citizenReportMap.has(uid)) {
            citizenReportMap.set(uid, rep);
          }
        }
      }

      const userIds = Array.from(citizenReportMap.keys());
      if (userIds.length > 0) {
        const activeUsers = await User.find({
          _id: { $in: userIds },
          isActive: { $ne: false }
        }).select('_id role');

        const activeUserMap = new Map(activeUsers.map((u) => [u._id.toString(), u]));

        for (const [citizenUserId, report] of citizenReportMap.entries()) {
          const activeUser = activeUserMap.get(citizenUserId);
          if (!activeUser) continue;

          const idempotencyKey = `incident:${incidentDoc._id}:verified:citizen:${citizenUserId}`;
          const actionUrl = `/reports/${report._id}`;

          const citizenNotif = await createNotification({
            recipient: citizenUserId,
            recipientRole: activeUser.role || 'citizen',
            type: 'resolution_verified',
            title: `Issue Resolved: ${incidentDoc.title || incidentDoc.referenceId}`,
            message: `The civic issue reported in your report (${report.referenceId}) has been resolved and verified by municipal authorities.`,
            priority: 'medium',
            relatedEntity: {
              entityType: 'incident',
              entityId: incidentDoc._id
            },
            actionUrl,
            idempotencyKey
          }).catch((err) => {
            console.error('[NotificationService] Citizen verified notification failed:', {
              citizenUserId,
              error: err.message
            });
            return null;
          });

          if (citizenNotif) results.citizens.push(citizenNotif);
        }
      }
    }

    return results;
  } catch (error) {
    console.error('[NotificationService] Failed to notify on resolution verified:', {
      resolutionId: resolution?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 6. Resolution rejected/rework requested -> assigned worker, including supervisor reason
 */
const notifyResolutionRejected = async ({ resolution, assignment, reason, actor }) => {
  try {
    const workerId = assignment?.assignedWorkerId || resolution.submittedBy;
    if (!workerId) {
      console.warn(`[NotificationService] No worker found for rejected resolution ${resolution._id}.`);
      return null;
    }

    const workerUser = await User.findById(workerId).select('name email role');
    if (!workerUser || workerUser.role !== 'field_worker') {
      console.warn(`[NotificationService] Worker ${workerId} is not a valid field_worker.`);
      return null;
    }

    const cycle = resolution.currentCycle || 1;
    const idempotencyKey = `resolution:${resolution._id}:cycle:${cycle}:rejected:worker:${workerId.toString()}`;
    const refId = assignment.assignmentReferenceId || 'Work Order';
    const supervisorReason = (reason || '').trim();

    return await createNotification({
      recipient: workerId,
      recipientRole: 'field_worker',
      type: 'resolution_rejected',
      title: `Rework Required: ${refId}`,
      message: `Resolution was rejected by supervisor: "${supervisorReason}". Please review feedback and resubmit repair evidence.`,
      priority: 'high',
      relatedEntity: {
        entityType: 'assignment',
        entityId: assignment._id
      },
      actionUrl: `/field/tasks/${assignment._id}`,
      idempotencyKey
    });
  } catch (error) {
    console.error('[NotificationService] Failed to deliver resolution rejected notification:', {
      resolutionId: resolution?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 7. Citizen confirms resolution -> supervisor and assigned worker
 */
const notifyCitizenConfirmed = async ({ resolution, incident, actor, rating, comments }) => {
  try {
    const results = { supervisor: null, worker: null };
    const assignment = await Assignment.findById(resolution.assignmentId).select(
      'assignedWorkerId assignedBy assignmentReferenceId'
    );
    const refId = assignment?.assignmentReferenceId || 'Work Order';
    const citizenName = actor?.name || 'Citizen';
    const ratingText = rating ? ` (${rating} stars)` : '';

    // 7a. Notify responsible supervisor
    const supervisorId = resolution.verifiedBy || assignment?.assignedBy;
    if (supervisorId) {
      const supervisorUser = await User.findById(supervisorId).select('name email role');
      if (supervisorUser && ['supervisor', 'authority', 'admin'].includes(supervisorUser.role)) {
        const idempotencyKey = `resolution:${resolution._id}:confirmed:supervisor:${supervisorId.toString()}`;
        results.supervisor = await createNotification({
          recipient: supervisorId,
          recipientRole: supervisorUser.role,
          type: 'resolution_confirmed',
          title: `Resolution Confirmed: ${refId}`,
          message: `${citizenName} confirmed the repair work for ${refId}${ratingText}. The ticket has been officially closed.`,
          priority: 'medium',
          relatedEntity: {
            entityType: 'resolution',
            entityId: resolution._id
          },
          actionUrl: `/supervisor/verifications/${resolution._id}`,
          idempotencyKey
        }).catch((err) => {
          console.error('[NotificationService] Supervisor resolution confirmed notification failed:', err.message);
          return null;
        });
      }
    }

    // 7b. Notify assigned field worker
    const workerId = assignment?.assignedWorkerId || resolution.submittedBy;
    if (workerId) {
      const workerUser = await User.findById(workerId).select('name email role');
      if (workerUser && workerUser.role === 'field_worker') {
        const idempotencyKey = `resolution:${resolution._id}:confirmed:worker:${workerId.toString()}`;
        results.worker = await createNotification({
          recipient: workerId,
          recipientRole: 'field_worker',
          type: 'resolution_confirmed',
          title: `Repair Confirmed: ${refId}`,
          message: `${citizenName} verified and confirmed your repair work for ${refId}${ratingText}!`,
          priority: 'medium',
          relatedEntity: {
            entityType: 'assignment',
            entityId: assignment._id
          },
          actionUrl: `/field/tasks/${assignment._id}`,
          idempotencyKey
        }).catch((err) => {
          console.error('[NotificationService] Worker repair confirmed notification failed:', err.message);
          return null;
        });
      }
    }

    // 7c. If confirmed by worker using citizen-presented code, notify reporting citizen
    if (actor?.role === 'field_worker') {
      const report = await Report.findOne({ incidentId: resolution.incidentId });
      if (report && report.userId) {
        const idempotencyKey = `resolution:${resolution._id}:confirmed:citizen:${report.userId.toString()}`;
        results.citizen = await createNotification({
          recipient: report.userId,
          recipientRole: 'citizen',
          type: 'resolution_confirmed',
          title: `Repair Completed & Confirmed: ${refId}`,
          message: `Your repair for "${report.title || refId}" has been confirmed on-site using your verification code and closed.`,
          priority: 'medium',
          relatedEntity: {
            entityType: 'report',
            entityId: report._id
          },
          actionUrl: `/reports/${report._id}`,
          idempotencyKey
        }).catch((err) => {
          console.error('[NotificationService] Citizen repair confirmed notification failed:', err.message);
          return null;
        });
      }
    }

    return results;
  } catch (error) {
    console.error('[NotificationService] Failed to deliver citizen confirmed notification:', {
      resolutionId: resolution?._id,
      error: error.message
    });
    return null;
  }
};

/**
 * 8. Citizen disputes resolution or requests reopening -> supervisor, authority, and assigned worker
 */
const notifyCitizenDisputed = async ({ resolution, incident, actor, reason, isReopen = false }) => {
  try {
    const results = { supervisor: null, authority: null, worker: null };
    const assignment = await Assignment.findById(resolution.assignmentId).select(
      'assignedWorkerId assignedBy assignmentReferenceId department'
    );
    const refId = assignment?.assignmentReferenceId || 'Work Order';
    const incidentRef = incident?.referenceId || 'Incident';
    const citizenName = actor?.name || 'Citizen';
    const actionLabel = isReopen ? 'reopened' : 'disputed';
    const notifType = isReopen ? 'incident_reopened' : 'resolution_disputed';
    const cycle = resolution.currentCycle || 1;
    const reopenCount = incident?.reopenCount || 0;

    // 8a. Notify responsible supervisor
    const supervisorId = resolution.verifiedBy || assignment?.assignedBy;
    if (supervisorId) {
      const supervisorUser = await User.findById(supervisorId).select('name email role');
      if (supervisorUser && ['supervisor', 'authority', 'admin'].includes(supervisorUser.role)) {
        const idempotencyKey = `resolution:${resolution._id}:cycle:${cycle}:reopen:${reopenCount}:${notifType}:supervisor:${supervisorId.toString()}`;
        results.supervisor = await createNotification({
          recipient: supervisorId,
          recipientRole: supervisorUser.role,
          type: notifType,
          title: isReopen ? `Incident Reopened: ${incidentRef}` : `Resolution Disputed: ${refId}`,
          message: `${citizenName} ${actionLabel} the resolution for ${refId}: "${reason}". The incident has been returned to investigation.`,
          priority: 'high',
          relatedEntity: {
            entityType: 'resolution',
            entityId: resolution._id
          },
          actionUrl: `/supervisor/verifications/${resolution._id}`,
          idempotencyKey
        }).catch((err) => {
          console.error('[NotificationService] Supervisor dispute notification failed:', err.message);
          return null;
        });
      }
    }

    // 8b. Notify municipal authorities in this department
    const targetDept = assignment?.department || incident?.assignedDepartment;
    const authorities = await User.find({
      role: 'authority',
      isActive: { $ne: false },
      ...(targetDept ? { department: targetDept } : {})
    }).select('_id role');

    for (const authUser of authorities) {
      const idempotencyKey = `incident:${incident?._id || resolution.incidentId}:reopen:${reopenCount}:authority:${authUser._id.toString()}`;
      await createNotification({
        recipient: authUser._id,
        recipientRole: 'authority',
        type: notifType,
        title: `Incident ${isReopen ? 'Reopened' : 'Disputed'}: ${incidentRef}`,
        message: `${citizenName} ${actionLabel} resolution for ${incidentRef}: "${reason}".`,
        priority: 'high',
        relatedEntity: {
          entityType: 'incident',
          entityId: incident?._id || resolution.incidentId
        },
        actionUrl: `/authority/incidents/${incident?._id || resolution.incidentId}`,
        idempotencyKey
      }).catch((err) => {
        console.error('[NotificationService] Authority dispute notification failed:', err.message);
        return null;
      });
    }

    // 8c. Notify assigned field worker (informative alert, non-punitive)
    const workerId = assignment?.assignedWorkerId || resolution.submittedBy;
    if (workerId) {
      const workerUser = await User.findById(workerId).select('name email role');
      if (workerUser && workerUser.role === 'field_worker') {
        const idempotencyKey = `resolution:${resolution._id}:cycle:${cycle}:reopen:${reopenCount}:worker:${workerId.toString()}`;
        results.worker = await createNotification({
          recipient: workerId,
          recipientRole: 'field_worker',
          type: notifType,
          title: `Repair Follow-up: ${refId}`,
          message: `Citizen reported follow-up concerns regarding ${refId}. Supervisor is reviewing the report.`,
          priority: 'medium',
          relatedEntity: {
            entityType: 'assignment',
            entityId: assignment._id
          },
          actionUrl: `/field/tasks/${assignment._id}`,
          idempotencyKey
        }).catch((err) => {
          console.error('[NotificationService] Worker dispute notification failed:', err.message);
          return null;
        });
      }
    }

    return results;
  } catch (error) {
    console.error('[NotificationService] Failed to deliver dispute notification:', {
      resolutionId: resolution?._id,
      error: error.message
    });
    return null;
  }
};

// ============================================================================
// Overdue Follow-up Evaluator & Scheduler
// ============================================================================

/**
 * 7. Evaluates overdue, incomplete assignments and creates daily deduplicated notifications
 * for both assigned worker and responsible supervisor.
 *
 * @returns {Promise<{ evaluatedCount: number, overdueCount: number, notificationsCreated: number }>}
 */
const evaluateOverdueAssignments = async () => {
  const now = new Date();
  const dayKey = now.toISOString().slice(0, 10); // UTC YYYY-MM-DD

  // Eligible statuses: assigned, accepted, in_progress, rework_required
  // Excluded statuses: work_completed, cancelled
  const overdueAssignments = await Assignment.find({
    status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
    dueDate: { $ne: null, $lt: now }
  })
    .populate('incidentId', 'referenceId title status')
    .populate('assignedWorkerId', 'name email role')
    .populate('assignedBy', 'name email role');

  let notificationsCreated = 0;
  let overdueCount = 0;

  for (const assignment of overdueAssignments) {
    // Exclude if associated incident is already resolved or rejected
    if (assignment.incidentId && ['resolved', 'rejected'].includes(assignment.incidentId.status)) {
      continue;
    }

    overdueCount++;
    const formattedDue = formatDate(assignment.dueDate);
    const refId = assignment.assignmentReferenceId;

    // 7a. Notify worker if assigned
    if (assignment.assignedWorkerId && assignment.assignedWorkerId.role === 'field_worker') {
      const workerId = assignment.assignedWorkerId._id.toString();
      const workerKey = `assignment:${assignment._id}:overdue:worker:${workerId}:${dayKey}`;

      const res = await createNotification({
        recipient: assignment.assignedWorkerId._id,
        recipientRole: 'field_worker',
        type: 'work_overdue',
        title: `Overdue Work Order Alert: ${refId}`,
        message: `Work order ${refId} (${assignment.department}) was due on ${formattedDue} and remains ${assignment.status}.`,
        priority: 'high',
        relatedEntity: {
          entityType: 'assignment',
          entityId: assignment._id
        },
        actionUrl: `/field/tasks/${assignment._id}`,
        idempotencyKey: workerKey
      }).catch((err) => {
        console.error('[NotificationService] Overdue worker notification failed:', err.message);
        return null;
      });

      if (res && res.created) {
        notificationsCreated++;
      }
    }

    // 7b. Notify assigning supervisor
    if (assignment.assignedBy && ['supervisor', 'authority', 'admin'].includes(assignment.assignedBy.role)) {
      const supervisorId = assignment.assignedBy._id.toString();
      const supervisorKey = `assignment:${assignment._id}:overdue:supervisor:${supervisorId}:${dayKey}`;
      const workerName = assignment.assignedWorkerId?.name || 'Unassigned / Field crew';

      const res = await createNotification({
        recipient: assignment.assignedBy._id,
        recipientRole: assignment.assignedBy.role,
        type: 'work_overdue',
        title: `Overdue Assignment Warning: ${refId}`,
        message: `Assignment ${refId} assigned to ${workerName} is overdue (due: ${formattedDue}). Current status: ${assignment.status}.`,
        priority: 'high',
        relatedEntity: {
          entityType: 'assignment',
          entityId: assignment._id
        },
        actionUrl: `/authority/incidents/${assignment.incidentId?._id || assignment.incidentId}`,
        idempotencyKey: supervisorKey
      }).catch((err) => {
        console.error('[NotificationService] Overdue supervisor notification failed:', err.message);
        return null;
      });

      if (res && res.created) {
        notificationsCreated++;
      }
    }
  }

  return {
    evaluatedCount: overdueAssignments.length,
    overdueCount,
    notificationsCreated
  };
};

/**
 * Starts periodic in-process overdue evaluation with unref().
 * @param {Object} options - { intervalMs }
 */
const startOverdueScheduler = ({ intervalMs = 15 * 60 * 1000 } = {}) => {
  if (overdueSchedulerInterval) {
    clearInterval(overdueSchedulerInterval);
    overdueSchedulerInterval = null;
  }

  // Periodic timer with .unref() so Node event loop is never blocked
  overdueSchedulerInterval = setInterval(async () => {
    try {
      await evaluateOverdueAssignments();
    } catch (err) {
      console.error('[NotificationService.Scheduler] Error evaluating overdue assignments:', err.message);
    }
  }, intervalMs);

  if (typeof overdueSchedulerInterval.unref === 'function') {
    overdueSchedulerInterval.unref();
  }

  return overdueSchedulerInterval;
};

/**
 * Stops periodic in-process overdue evaluation.
 */
const stopOverdueScheduler = () => {
  if (overdueSchedulerInterval) {
    clearInterval(overdueSchedulerInterval);
    overdueSchedulerInterval = null;
  }
};

module.exports = {
  createNotification,
  getUserNotifications,
  getUnreadCount,
  markNotificationAsRead,
  markAllNotificationsAsRead,
  notifyWorkDispatched,
  notifyAssignmentAccepted,
  notifyWorkStarted,
  notifyResolutionSubmitted,
  notifyResolutionVerified,
  notifyResolutionRejected,
  notifyCitizenConfirmed,
  notifyCitizenDisputed,
  evaluateOverdueAssignments,
  startOverdueScheduler,
  stopOverdueScheduler,
  formatDate
};

