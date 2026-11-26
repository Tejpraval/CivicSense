const mongoose = require('mongoose');
const Incident = require('../models/Incident');
const IncidentAudit = require('../models/IncidentAudit');
const Report = require('../models/Report');
const Counter = require('../models/Counter');
const aiService = require('./aiService');

/**
 * Generates a concurrency-safe unique incident reference ID in format INC-YYYY-XXXX.
 * @param {mongoose.ClientSession|null} session
 * @returns {Promise<string>}
 */
/**
 * Generates a concurrency-safe unique incident reference ID in format INC-YYYY-XXXX.
 * Uses atomic sequence counter.
 * @returns {Promise<string>}
 */
const generateIncidentReferenceId = async () => {
  const year = new Date().getFullYear();
  const counterId = `incident_ref_${year}`;

  const counter = await Counter.findByIdAndUpdate(
    counterId,
    { $inc: { seq: 1 } },
    { returnDocument: 'after', upsert: true, setDefaultsOnInsert: true }
  );

  const seqNumber = String(counter.seq).padStart(4, '0');
  return `INC-${year}-${seqNumber}`;
};

/**
 * Helper to run an operation inside a MongoDB transaction when supported,
 * falling back to a compensating execution pattern for standalone MongoDB instances.
 * @param {Function} transactionalFn - async (session) => result
 * @param {Function} fallbackFn - async () => result
 * @returns {Promise<any>}
 */
const executeWithTransactionOrFallback = async (transactionalFn, fallbackFn) => {
  let session = null;
  try {
    session = await mongoose.startSession();
    let result;
    await session.withTransaction(async () => {
      result = await transactionalFn(session);
    });
    return result;
  } catch (error) {
    // If fallback function provided, invoke it on transaction failures
    if (typeof fallbackFn === 'function') {
      return await fallbackFn();
    }
    throw error;
  } finally {
    if (session) {
      await session.endSession().catch(() => {});
    }
  }
};

/**
 * Retrieves spatial/temporal candidate reports and scores/ranks them via similarity microservice.
 * @param {string} reportId - Target report ID
 * @param {Object} options - { maxDistanceMeters, maxAgeDays, limit, minScoreThreshold }
 * @returns {Promise<Object>} Ranked candidates response
 */
const getCandidatesForReport = async (reportId, options = {}) => {
  const targetReport = await Report.findById(reportId);
  if (!targetReport) {
    const err = new Error(`Report not found with ID: ${reportId}`);
    err.statusCode = 404;
    throw err;
  }

  const maxDistanceMeters = options.maxDistanceMeters ? Number(options.maxDistanceMeters) : 200;
  const maxAgeDays = options.maxAgeDays ? Number(options.maxAgeDays) : 30;
  const limit = options.limit ? Math.min(Number(options.limit), 50) : 20;
  const minScoreThreshold = options.minScoreThreshold ? Number(options.minScoreThreshold) : 0.0;

  const targetDate = targetReport.createdAt || new Date();
  const minDate = new Date(targetDate.getTime() - maxAgeDays * 24 * 60 * 60 * 1000);
  const maxDate = new Date(targetDate.getTime() + maxAgeDays * 24 * 60 * 60 * 1000);

  // Extract coordinates
  const coords = targetReport.location?.coordinates;
  const geoCoords = targetReport.location?.geo?.coordinates;
  let lat = coords?.latitude;
  let lng = coords?.longitude;

  if ((lat == null || lng == null) && Array.isArray(geoCoords) && geoCoords.length === 2) {
    lng = geoCoords[0];
    lat = geoCoords[1];
  }

  const hasValidCoordinates =
    typeof lat === 'number' &&
    typeof lng === 'number' &&
    !(lat === 0 && lng === 0) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  const query = {
    _id: { $ne: targetReport._id },
    status: { $ne: 'rejected' },
    createdAt: { $gte: minDate, $lte: maxDate }
  };

  if (hasValidCoordinates) {
    query['location.geo'] = {
      $nearSphere: {
        $geometry: {
          type: 'Point',
          coordinates: [lng, lat]
        },
        $maxDistance: maxDistanceMeters
      }
    };
  }

  const candidates = await Report.find(query).limit(limit).lean();

  if (candidates.length === 0) {
    return {
      success: true,
      target_report_id: targetReport._id.toString(),
      total_candidates: 0,
      matched_candidates_count: 0,
      ranked_candidates: [],
      has_valid_coordinates: hasValidCoordinates
    };
  }

  // Rank via AI similarity service
  let rankResult;
  try {
    rankResult = await aiService.rankIncidentCandidates(targetReport, candidates, {
      max_distance_meters: maxDistanceMeters,
      temporal_half_life_days: 14.0,
      min_score_threshold: minScoreThreshold
    });
  } catch (error) {
    // If it's a client error (e.g. 400, 401, 403) other than 429 rate-limit, do not mask it
    if (error.statusCode && error.statusCode >= 400 && error.statusCode < 500 && error.statusCode !== 429) {
      throw error;
    }
    console.warn('[incidentService.getCandidatesForReport] AI similarity service ranking failed, applying deterministic fallback:', error.message);
    const formattedTarget = aiService.formatReportForSimilarity(targetReport);
    const formattedCandidates = candidates.map(aiService.formatReportForSimilarity);
    rankResult = aiService.buildOfflineFallbackRanking(
      formattedTarget,
      formattedCandidates,
      `AI Similarity ranking exception (${error.statusCode ? `HTTP ${error.statusCode}` : error.message || 'offline'}) - fallback basic candidate listing`
    );
  }

  // Enrich ranked candidates with report documents
  const candidateMap = new Map(candidates.map((c) => [c._id.toString(), c]));
  const enrichedCandidates = (rankResult.ranked_candidates || []).map((rc) => ({
    ...rc,
    report: candidateMap.get(rc.candidate_id) || null
  }));

  return {
    success: true,
    target_report: {
      id: targetReport._id.toString(),
      referenceId: targetReport.referenceId,
      title: targetReport.title,
      category: targetReport.category,
      address: targetReport.location?.address,
      coordinates: hasValidCoordinates ? { latitude: lat, longitude: lng } : null,
      createdAt: targetReport.createdAt,
      incidentId: targetReport.incidentId
    },
    total_candidates: candidates.length,
    matched_candidates_count: enrichedCandidates.length,
    ranked_candidates: enrichedCandidates,
    model: rankResult.model || 'all-MiniLM-L6-v2',
    execution_time_ms: rankResult.execution_time_ms ?? 0.0,
    has_valid_coordinates: hasValidCoordinates
  };
};

/**
 * Creates a new Incident from a primary report and assigns it atomically.
 * @param {Object} data - { primaryReportId, title, category, priority, assignedDepartment, address, coordinates }
 * @param {Object} user - Authenticated user creating the incident
 * @returns {Promise<Object>} Created incident document
 */
const createIncident = async (data, user) => {
  const { primaryReportId, title, category, priority, assignedDepartment, address, coordinates } = data;

  if (!primaryReportId) {
    const err = new Error('primaryReportId is required to create an incident');
    err.statusCode = 400;
    throw err;
  }

  const primaryReport = await Report.findById(primaryReportId);
  if (!primaryReport) {
    const err = new Error(`Primary report not found with ID: ${primaryReportId}`);
    err.statusCode = 404;
    throw err;
  }

  if (primaryReport.incidentId) {
    const err = new Error(`Report ${primaryReport.referenceId || primaryReportId} is already linked to incident ${primaryReport.incidentId}`);
    err.statusCode = 409;
    throw err;
  }

  // Derive initial values from report if not explicitly provided
  const incidentTitle = title || primaryReport.title;
  const incidentCategory = category || primaryReport.category;
  const incidentAddress = address || primaryReport.location?.address;
  const lat = coordinates?.latitude ?? primaryReport.location?.coordinates?.latitude ?? primaryReport.location?.geo?.coordinates?.[1] ?? 0;
  const lng = coordinates?.longitude ?? primaryReport.location?.coordinates?.longitude ?? primaryReport.location?.geo?.coordinates?.[0] ?? 0;

  const referenceId = await generateIncidentReferenceId();

  const transactionalWork = async (session) => {
    const incidentDoc = new Incident({
      referenceId,
      title: incidentTitle,
      category: incidentCategory,
      status: 'open',
      priority: priority || 'medium',
      location: {
        address: incidentAddress,
        coordinates: { latitude: lat, longitude: lng },
        geo: {
          type: 'Point',
          coordinates: [lng, lat]
        }
      },
      primaryReportId: primaryReport._id,
      reportIds: [primaryReport._id],
      assignedDepartment: assignedDepartment || null,
      createdBy: user._id || user.id,
      confirmedAt: new Date()
    });

    await incidentDoc.save({ session });

    const updateReportResult = await Report.updateOne(
      { _id: primaryReport._id, incidentId: null },
      { $set: { incidentId: incidentDoc._id } },
      { session }
    );

    if (updateReportResult.matchedCount === 0 || updateReportResult.modifiedCount === 0) {
      const err = new Error(`Report ${primaryReport._id} is already linked to another incident`);
      err.statusCode = 409;
      throw err;
    }

    await IncidentAudit.create(
      [
        {
          incidentId: incidentDoc._id,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'incident_created',
          affectedReportId: primaryReport._id,
          afterState: {
            referenceId: incidentDoc.referenceId,
            status: incidentDoc.status,
            priority: incidentDoc.priority,
            category: incidentDoc.category,
            primaryReportId: primaryReport._id
          },
          reason: 'Initial incident creation from primary report'
        }
      ],
      { session }
    );

    return incidentDoc;
  };

  const fallbackWork = async () => {
    const incidentDoc = new Incident({
      referenceId,
      title: incidentTitle,
      category: incidentCategory,
      status: 'open',
      priority: priority || 'medium',
      location: {
        address: incidentAddress,
        coordinates: { latitude: lat, longitude: lng },
        geo: {
          type: 'Point',
          coordinates: [lng, lat]
        }
      },
      primaryReportId: primaryReport._id,
      reportIds: [primaryReport._id],
      assignedDepartment: assignedDepartment || null,
      createdBy: user._id || user.id,
      confirmedAt: new Date()
    });

    await incidentDoc.save();

    // Conditional atomic link
    const updateResult = await Report.updateOne(
      { _id: primaryReport._id, incidentId: null },
      { $set: { incidentId: incidentDoc._id } }
    );

    if (updateResult.modifiedCount === 0) {
      // Compensate / Rollback
      await Incident.deleteOne({ _id: incidentDoc._id });
      const err = new Error(`Report ${primaryReport._id} is already linked to another incident`);
      err.statusCode = 409;
      throw err;
    }

    await IncidentAudit.create({
      incidentId: incidentDoc._id,
      actorId: user._id || user.id,
      actorRole: user.role,
      action: 'incident_created',
      affectedReportId: primaryReport._id,
      afterState: {
        referenceId: incidentDoc.referenceId,
        status: incidentDoc.status,
        priority: incidentDoc.priority,
        category: incidentDoc.category,
        primaryReportId: primaryReport._id
      },
      reason: 'Initial incident creation from primary report'
    });

    return incidentDoc;
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

/**
 * Atomically links a report to an existing incident.
 * @param {string} incidentId
 * @param {string} reportId
 * @param {Object} user
 * @param {string} [reason]
 * @returns {Promise<Object>} Updated incident document
 */
const linkReportToIncident = async (incidentId, reportId, user, reason = null) => {
  const incident = await Incident.findById(incidentId);
  if (!incident) {
    const err = new Error(`Incident not found with ID: ${incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  if (incident.status === 'resolved' || incident.status === 'rejected') {
    const err = new Error(`Cannot link reports to an incident that is already ${incident.status}`);
    err.statusCode = 400;
    throw err;
  }

  const report = await Report.findById(reportId);
  if (!report) {
    const err = new Error(`Report not found with ID: ${reportId}`);
    err.statusCode = 404;
    throw err;
  }

  if (report.incidentId) {
    if (report.incidentId.toString() === incident._id.toString()) {
      return incident; // Idempotent success
    }
    const err = new Error(`Report ${report.referenceId || reportId} is already linked to another incident (${report.incidentId})`);
    err.statusCode = 409;
    throw err;
  }

  const transactionalWork = async (session) => {
    const reportUpdate = await Report.updateOne(
      { _id: report._id, incidentId: null },
      { $set: { incidentId: incident._id } },
      { session }
    );

    if (reportUpdate.matchedCount === 0 || reportUpdate.modifiedCount === 0) {
      const err = new Error(`Report ${reportId} is already linked to an incident`);
      err.statusCode = 409;
      throw err;
    }

    const updatedIncident = await Incident.findByIdAndUpdate(
      incident._id,
      { $addToSet: { reportIds: report._id } },
      { new: true, session }
    );

    await IncidentAudit.create(
      [
        {
          incidentId: incident._id,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'report_linked',
          affectedReportId: report._id,
          afterState: {
            reportIds: updatedIncident.reportIds,
            reportCount: updatedIncident.reportIds.length
          },
          reason: reason || 'Report linked to incident by authority'
        }
      ],
      { session }
    );

    return updatedIncident;
  };

  const fallbackWork = async () => {
    const reportUpdate = await Report.updateOne(
      { _id: report._id, incidentId: null },
      { $set: { incidentId: incident._id } }
    );

    if (reportUpdate.modifiedCount === 0) {
      const err = new Error(`Report ${reportId} is already linked to an incident`);
      err.statusCode = 409;
      throw err;
    }

    try {
      const updatedIncident = await Incident.findByIdAndUpdate(
        incident._id,
        { $addToSet: { reportIds: report._id } },
        { new: true }
      );

      await IncidentAudit.create({
        incidentId: incident._id,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'report_linked',
        affectedReportId: report._id,
        afterState: {
          reportIds: updatedIncident.reportIds,
          reportCount: updatedIncident.reportIds.length
        },
        reason: reason || 'Report linked to incident by authority'
      });

      return updatedIncident;
    } catch (err) {
      // Compensate
      await Report.updateOne({ _id: report._id, incidentId: incident._id }, { $set: { incidentId: null } });
      throw err;
    }
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

/**
 * Atomically unlinks a report from an incident.
 * @param {string} incidentId
 * @param {string} reportId
 * @param {Object} user
 * @param {string} [reason]
 * @returns {Promise<Object>} Updated incident document
 */
const unlinkReportFromIncident = async (incidentId, reportId, user, reason = null) => {
  const incident = await Incident.findById(incidentId);
  if (!incident) {
    const err = new Error(`Incident not found with ID: ${incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  const isLinked = incident.reportIds.some((id) => id.toString() === reportId.toString());
  if (!isLinked) {
    const err = new Error(`Report ${reportId} is not linked to this incident`);
    err.statusCode = 400;
    throw err;
  }

  if (incident.reportIds.length <= 1) {
    const err = new Error('Cannot unlink the only remaining report from an incident. Delete or reject the incident instead.');
    err.statusCode = 400;
    throw err;
  }

  const remainingReportIds = incident.reportIds.filter((id) => id.toString() !== reportId.toString());
  let newPrimaryReportId = incident.primaryReportId;
  if (incident.primaryReportId.toString() === reportId.toString()) {
    newPrimaryReportId = remainingReportIds[0];
  }

  const transactionalWork = async (session) => {
    await Report.updateOne(
      { _id: reportId, incidentId: incident._id },
      { $set: { incidentId: null } },
      { session }
    );

    const updatedIncident = await Incident.findByIdAndUpdate(
      incident._id,
      {
        $set: {
          reportIds: remainingReportIds,
          primaryReportId: newPrimaryReportId
        }
      },
      { new: true, session }
    );

    await IncidentAudit.create(
      [
        {
          incidentId: incident._id,
          actorId: user._id || user.id,
          actorRole: user.role,
          action: 'report_unlinked',
          affectedReportId: reportId,
          afterState: {
            reportIds: remainingReportIds,
            primaryReportId: newPrimaryReportId,
            reportCount: remainingReportIds.length
          },
          reason: reason || 'Report unlinked from incident by authority'
        }
      ],
      { session }
    );

    return updatedIncident;
  };

  const fallbackWork = async () => {
    await Report.updateOne(
      { _id: reportId, incidentId: incident._id },
      { $set: { incidentId: null } }
    );

    try {
      const updatedIncident = await Incident.findByIdAndUpdate(
        incident._id,
        {
          $set: {
            reportIds: remainingReportIds,
            primaryReportId: newPrimaryReportId
          }
        },
        { new: true }
      );

      await IncidentAudit.create({
        incidentId: incident._id,
        actorId: user._id || user.id,
        actorRole: user.role,
        action: 'report_unlinked',
        affectedReportId: reportId,
        afterState: {
          reportIds: remainingReportIds,
          primaryReportId: newPrimaryReportId,
          reportCount: remainingReportIds.length
        },
        reason: reason || 'Report unlinked from incident by authority'
      });

      return updatedIncident;
    } catch (err) {
      // Compensate
      await Report.updateOne({ _id: reportId, incidentId: null }, { $set: { incidentId: incident._id } });
      throw err;
    }
  };

  return await executeWithTransactionOrFallback(transactionalWork, fallbackWork);
};

/**
 * Updates incident status and preserves linked reports independence.
 * @param {string} incidentId
 * @param {string} newStatus
 * @param {Object} user
 * @param {string} [reason]
 * @returns {Promise<Object>} Updated incident document
 */
const updateIncidentStatus = async (incidentId, newStatus, user, reason = null) => {
  const allowedStatuses = ['open', 'investigating', 'in_progress', 'resolved', 'rejected'];
  if (!allowedStatuses.includes(newStatus)) {
    const err = new Error(`Invalid incident status: ${newStatus}. Allowed: ${allowedStatuses.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) {
    const err = new Error(`Incident not found with ID: ${incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  const oldStatus = incident.status;
  if (oldStatus === newStatus) {
    return incident;
  }

  const updateFields = { status: newStatus };
  let auditAction = 'status_changed';

  if (newStatus === 'resolved') {
    updateFields.resolvedAt = new Date();
    auditAction = 'incident_resolved';
  } else if (newStatus === 'rejected') {
    updateFields.rejectedAt = new Date();
    auditAction = 'incident_rejected';
  }

  const updatedIncident = await Incident.findByIdAndUpdate(
    incident._id,
    { $set: updateFields },
    { new: true }
  );

  await IncidentAudit.create({
    incidentId: incident._id,
    actorId: user._id || user.id,
    actorRole: user.role,
    action: auditAction,
    beforeState: { status: oldStatus },
    afterState: { status: newStatus, resolvedAt: updateFields.resolvedAt, rejectedAt: updateFields.rejectedAt },
    reason: reason || `Incident status updated from ${oldStatus} to ${newStatus}`
  });

  return updatedIncident;
};

/**
 * Updates incident priority.
 * @param {string} incidentId
 * @param {string} priority
 * @param {Object} user
 * @param {string} [reason]
 * @returns {Promise<Object>} Updated incident document
 */
const updateIncidentPriority = async (incidentId, priority, user, reason = null) => {
  const allowedPriorities = ['low', 'medium', 'high', 'critical'];
  if (!allowedPriorities.includes(priority)) {
    const err = new Error(`Invalid priority: ${priority}. Allowed: ${allowedPriorities.join(', ')}`);
    err.statusCode = 400;
    throw err;
  }

  const incident = await Incident.findById(incidentId);
  if (!incident) {
    const err = new Error(`Incident not found with ID: ${incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  const oldPriority = incident.priority;
  if (oldPriority === priority) {
    return incident;
  }

  const updatedIncident = await Incident.findByIdAndUpdate(
    incident._id,
    { $set: { priority } },
    { new: true }
  );

  await IncidentAudit.create({
    incidentId: incident._id,
    actorId: user._id || user.id,
    actorRole: user.role,
    action: 'priority_changed',
    beforeState: { priority: oldPriority },
    afterState: { priority },
    reason: reason || `Incident priority changed from ${oldPriority} to ${priority}`
  });

  return updatedIncident;
};

/**
 * Lists incidents with filtering and pagination.
 * @param {Object} filterParams
 * @param {Object} pagination
 * @returns {Promise<Object>} { incidents, total, page, pages }
 */
const getIncidents = async (filterParams = {}, pagination = {}) => {
  const query = {};

  if (filterParams.status) {
    query.status = filterParams.status;
  }
  if (filterParams.category) {
    query.category = filterParams.category;
  }
  if (filterParams.priority) {
    query.priority = filterParams.priority;
  }
  if (filterParams.referenceId) {
    query.referenceId = filterParams.referenceId;
  }

  const page = Math.max(1, parseInt(pagination.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(pagination.limit, 10) || 20));
  const skip = (page - 1) * limit;

  const [incidents, total] = await Promise.all([
    Incident.find(query)
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .populate('primaryReportId', 'referenceId title category status location.address createdAt')
      .populate('createdBy', 'name email role')
      .lean(),
    Incident.countDocuments(query)
  ]);

  return {
    incidents,
    total,
    page,
    pages: Math.ceil(total / limit)
  };
};

/**
 * Retrieves a single incident by ID with linked reports and audit trail.
 * @param {string} incidentId
 * @returns {Promise<Object>}
 */
const getIncidentById = async (incidentId) => {
  const incident = await Incident.findById(incidentId)
    .populate('reportIds')
    .populate('primaryReportId')
    .populate('createdBy', 'name email role');

  if (!incident) {
    const err = new Error(`Incident not found with ID: ${incidentId}`);
    err.statusCode = 404;
    throw err;
  }

  const auditTrail = await IncidentAudit.find({ incidentId: incident._id })
    .sort({ timestamp: -1 })
    .populate('actorId', 'name email role')
    .populate('affectedReportId', 'referenceId title category')
    .lean();

  return {
    incident,
    auditTrail
  };
};

module.exports = {
  generateIncidentReferenceId,
  getCandidatesForReport,
  createIncident,
  linkReportToIncident,
  unlinkReportFromIncident,
  updateIncidentStatus,
  updateIncidentPriority,
  getIncidents,
  getIncidentById
};
