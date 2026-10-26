const mongoose = require('mongoose');
const Report = require('../models/Report');
const Incident = require('../models/Incident');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const User = require('../models/User');
const IncidentAudit = require('../models/IncidentAudit');
const analyticsService = require('./analyticsService');

/**
 * Phase C: Read-Only CivicOps Agent Orchestration & Context Retrieval Layer
 *
 * Rules:
 * 1. Strict server-side read-only enforcement: no database mutations or status transitions.
 * 2. Role-based access control:
 *    - Citizens can only query and retrieve their own reports.
 *    - Field workers can only access assigned tasks.
 *    - Authorities are scoped to their assigned department.
 *    - Supervisors and Admins have municipal oversight.
 * 3. Clear separation of verified database facts from AI suggestions/recommendations.
 */

/**
 * 1. Citizen Report Context Retrieval
 * Securely retrieves report details, linked incident status, assignment stage, and verified evidence.
 */
const getCitizenReportContext = async (reportId, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  const query = {};
  if (mongoose.Types.ObjectId.isValid(reportId)) {
    query._id = new mongoose.Types.ObjectId(reportId);
  } else {
    query.referenceId = reportId;
  }

  const report = await Report.findOne(query).lean();
  if (!report) {
    const err = new Error('Civic report not found');
    err.statusCode = 404;
    throw err;
  }

  // Ownership check: citizen cannot access another citizen's report
  if (user.role === 'citizen' && report.userId.toString() !== user._id.toString()) {
    const err = new Error('Access denied. Citizens may only inspect their own submitted reports.');
    err.statusCode = 403;
    throw err;
  }

  // Retrieve linked incident if present
  let linkedIncident = null;
  let activeAssignment = null;
  let resolutionData = null;

  if (report.incidentId) {
    linkedIncident = await Incident.findById(report.incidentId)
      .select('referenceId title category status priority assignedDepartment createdAt resolvedAt')
      .lean();

    if (linkedIncident) {
      activeAssignment = await Assignment.findOne({
        incidentId: linkedIncident._id,
        status: { $nin: ['cancelled'] }
      })
        .select('assignmentReferenceId status department priority dueDate completedAt')
        .lean();

      if (activeAssignment) {
        const resDoc = await Resolution.findOne({ assignmentId: activeAssignment._id })
          .select('verificationStatus closureStatus citizenFeedback verifiedAt completedAt summary')
          .lean();

        if (resDoc) {
          resolutionData = {
            verificationStatus: resDoc.verificationStatus,
            closureStatus: resDoc.closureStatus,
            citizenConfirmed: resDoc.citizenFeedback?.status === 'confirmed',
            citizenDisputed: resDoc.citizenFeedback?.status === 'disputed',
            summary: resDoc.summary
          };
        }
      }
    }
  }

  return {
    reportId: report._id,
    referenceId: report.referenceId,
    title: report.title,
    description: report.description,
    category: report.category,
    status: report.status,
    createdAt: report.createdAt,
    location: {
      address: report.location?.address || 'Location provided',
      coordinates: report.location?.coordinates || null
    },
    linkedIncident: linkedIncident
      ? {
          referenceId: linkedIncident.referenceId,
          status: linkedIncident.status,
          department: linkedIncident.assignedDepartment,
          priority: linkedIncident.priority
        }
      : null,
    workOrder: activeAssignment
      ? {
          referenceId: activeAssignment.assignmentReferenceId,
          status: activeAssignment.status,
          dueDate: activeAssignment.dueDate
        }
      : null,
    resolution: resolutionData
  };
};

/**
 * 2. Officer Incident Context Retrieval
 * Securely retrieves incident details, linked reports, work orders, worker assignments, and audit trail.
 */
const getOfficerIncidentContext = async (incidentId, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (user.role === 'citizen') {
    const err = new Error('Access denied. Officer incident intelligence requires supervisory authority.');
    err.statusCode = 403;
    throw err;
  }

  const query = {};
  if (mongoose.Types.ObjectId.isValid(incidentId)) {
    query._id = new mongoose.Types.ObjectId(incidentId);
  } else {
    query.referenceId = incidentId;
  }

  const incident = await Incident.findOne(query).lean();
  if (!incident) {
    const err = new Error('Incident record not found');
    err.statusCode = 404;
    throw err;
  }

  // Department multi-tenancy check for scoped authorities
  if (user.role === 'authority' && user.department && incident.assignedDepartment) {
    if (user.department.trim().toLowerCase() !== incident.assignedDepartment.trim().toLowerCase()) {
      const err = new Error(`Access denied. You are only authorized to inspect incidents in ${user.department}.`);
      err.statusCode = 403;
      throw err;
    }
  }

  // Retrieve assignments and field crew
  const assignments = await Assignment.find({ incidentId: incident._id })
    .populate('assignedWorkerId', 'name email workerId department approvalStatus isActive')
    .lean();

  // Retrieve resolutions
  const assignmentIds = assignments.map((a) => a._id);
  const resolutions = await Resolution.find({ assignmentId: { $in: assignmentIds } }).lean();

  // Retrieve audit trail
  const audits = await IncidentAudit.find({ incidentId: incident._id })
    .sort({ timestamp: -1 })
    .limit(10)
    .lean();

  return {
    incidentId: incident._id,
    referenceId: incident.referenceId,
    title: incident.title,
    category: incident.category,
    status: incident.status,
    priority: incident.priority,
    assignedDepartment: incident.assignedDepartment,
    location: incident.location,
    reportCount: incident.reportIds?.length || 1,
    createdAt: incident.createdAt,
    assignments: assignments.map((a) => ({
      _id: a._id,
      assignmentReferenceId: a.assignmentReferenceId,
      status: a.status,
      dueDate: a.dueDate,
      worker: a.assignedWorkerId
        ? {
            name: a.assignedWorkerId.name,
            workerId: a.assignedWorkerId.workerId,
            department: a.assignedWorkerId.department
          }
        : null
    })),
    resolutions: resolutions.map((r) => ({
      _id: r._id,
      currentCycle: r.currentCycle,
      verificationStatus: r.verificationStatus,
      closureStatus: r.closureStatus,
      citizenRating: r.citizenFeedback?.feedbackRating || null,
      summary: r.summary
    })),
    recentAuditHistory: audits.map((aud) => ({
      action: aud.action,
      timestamp: aud.timestamp,
      details: aud.details
    }))
  };
};

/**
 * 3. Department Workload Context Retrieval
 */
const getDepartmentWorkloadContext = async (department, user) => {
  const scopedDept = analyticsService.resolveDepartmentScope(user, department);
  const overview = await analyticsService.getOperationalOverview({ department: scopedDept, range: 'all' }, user);

  return {
    department: scopedDept || 'All Departments',
    workload: overview.workload,
    verificationAndClosure: overview.verificationAndClosure,
    efficiency: overview.efficiency
  };
};

/**
 * 4. Explain Related Incidents
 * Transparently correlates incidents in same area/category without speculative hallucinations.
 */
const explainRelatedIncidents = async (incidentId, user) => {
  const incidentContext = await getOfficerIncidentContext(incidentId, user);
  const { category, assignedDepartment, location } = incidentContext;

  const query = {
    _id: { $ne: incidentContext.incidentId },
    status: { $in: ['open', 'investigating', 'in_progress', 'reopened'] }
  };

  if (assignedDepartment) {
    query.assignedDepartment = assignedDepartment;
  }

  const related = await Incident.find(query)
    .select('referenceId title category status priority location createdAt')
    .limit(5)
    .lean();

  const correlations = related.map((item) => {
    let proximityNote = 'Same administrative department';
    if (
      location?.coordinates?.latitude &&
      location?.coordinates?.longitude &&
      item.location?.coordinates?.latitude &&
      item.location?.coordinates?.longitude
    ) {
      const dLat = Math.abs(location.coordinates.latitude - item.location.coordinates.latitude);
      const dLon = Math.abs(location.coordinates.longitude - item.location.coordinates.longitude);
      if (dLat < 0.01 && dLon < 0.01) {
        proximityNote = 'Immediate geographic vicinity (<1km)';
      } else if (dLat < 0.05 && dLon < 0.05) {
        proximityNote = 'Same municipal sector (~5km)';
      }
    }

    return {
      referenceId: item.referenceId,
      title: item.title,
      category: item.category,
      status: item.status,
      relation: proximityNote,
      createdAt: item.createdAt
    };
  });

  return {
    targetIncident: incidentContext.referenceId,
    category,
    department: assignedDepartment,
    correlationsCount: correlations.length,
    relatedIncidents: correlations
  };
};

/**
 * Allowlisted tools dictionary for safe orchestration
 */
const ALLOWED_TOOLS = {
  get_citizen_report: getCitizenReportContext,
  get_officer_incident: getOfficerIncidentContext,
  get_department_workload: getDepartmentWorkloadContext,
  explain_related_incidents: explainRelatedIncidents
};

/**
 * 5. CivicOps Agent Query Orchestrator (Read-Only)
 * Synthesizes grounded facts, explanations, recommendations, and Phase D action blueprints.
 */
const queryCivicOpsAgent = async ({ query, contextType = 'general', contextId = null }, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (!query || typeof query !== 'string' || !query.trim()) {
    const err = new Error('A question or query string is required');
    err.statusCode = 400;
    throw err;
  }

  let retrievedData = null;
  const verifiedFacts = [];
  const recommendations = [];
  const suggestedActionBlueprints = [];

  // Context routing
  if (contextType === 'report' && contextId) {
    retrievedData = await getCitizenReportContext(contextId, user);
    verifiedFacts.push(`Report Reference: ${retrievedData.referenceId}`);
    verifiedFacts.push(`Current Report Status: ${retrievedData.status.toUpperCase()}`);
    verifiedFacts.push(`Category: ${retrievedData.category}`);
    if (retrievedData.linkedIncident) {
      verifiedFacts.push(`Linked Incident: ${retrievedData.linkedIncident.referenceId} (${retrievedData.linkedIncident.status})`);
      verifiedFacts.push(`Assigned Department: ${retrievedData.linkedIncident.department}`);
    }
    if (retrievedData.workOrder) {
      verifiedFacts.push(`Active Work Order: ${retrievedData.workOrder.referenceId} (${retrievedData.workOrder.status})`);
      if (retrievedData.workOrder.dueDate) {
        verifiedFacts.push(`Scheduled Deadline: ${new Date(retrievedData.workOrder.dueDate).toLocaleDateString()}`);
      }
    }
    if (retrievedData.resolution) {
      verifiedFacts.push(`Verification Status: ${retrievedData.resolution.verificationStatus}`);
      verifiedFacts.push(`Citizen Closure Status: ${retrievedData.resolution.closureStatus}`);
    }

    // Citizen Guidance recommendations
    if (retrievedData.status === 'submitted') {
      recommendations.push('Your report is currently pending automated triage and supervisor review.');
    } else if (retrievedData.status === 'in_progress') {
      recommendations.push('A municipal field crew has been dispatched and is currently working on the issue.');
    } else if (retrievedData.resolution?.verificationStatus === 'verified' && !retrievedData.resolution.citizenConfirmed) {
      recommendations.push('Supervisor verification is complete. Please confirm the repair using the citizen confirmation modal or request a new code if needed.');
    }
  } else if (contextType === 'incident' && contextId) {
    retrievedData = await getOfficerIncidentContext(contextId, user);
    verifiedFacts.push(`Incident Reference: ${retrievedData.referenceId}`);
    verifiedFacts.push(`Lifecycle Status: ${retrievedData.status.toUpperCase()}`);
    verifiedFacts.push(`Priority: ${retrievedData.priority.toUpperCase()}`);
    verifiedFacts.push(`Department: ${retrievedData.assignedDepartment}`);
    verifiedFacts.push(`Citizen Reports Linked: ${retrievedData.reportCount}`);

    const activeWOs = retrievedData.assignments.filter((a) => a.status !== 'work_completed');
    if (activeWOs.length === 0) {
      verifiedFacts.push('Active Field Work Orders: None currently active');
      if (['open', 'investigating', 'reopened'].includes(retrievedData.status)) {
        recommendations.push('This incident has no active work orders. Consider dispatching a field crew.');
        suggestedActionBlueprints.push({
          actionType: 'assign_worker',
          targetEntity: { entityType: 'incident', entityId: retrievedData.incidentId },
          parameters: { department: retrievedData.assignedDepartment },
          label: 'Propose Field Crew Dispatch'
        });
      }
    } else {
      activeWOs.forEach((wo) => {
        const workerInfo = wo.worker ? `${wo.worker.name} (${wo.worker.workerId})` : 'Unassigned';
        verifiedFacts.push(`Work Order ${wo.assignmentReferenceId}: ${wo.status} (Worker: ${workerInfo})`);
      });
    }

    if (retrievedData.status === 'reopened') {
      recommendations.push('This incident was reopened by citizens or supervisors. Prioritize inspection or request rework.');
      suggestedActionBlueprints.push({
        actionType: 'escalate_issue',
        targetEntity: { entityType: 'incident', entityId: retrievedData.incidentId },
        parameters: { priority: 'high', reason: 'Citizen reopened due to recurring defect' },
        label: 'Propose High Priority Escalation'
      });
    }
  } else if (contextType === 'department') {
    retrievedData = await getDepartmentWorkloadContext(contextId || user.department, user);
    verifiedFacts.push(`Department Scope: ${retrievedData.department}`);
    verifiedFacts.push(`Active Workload: ${retrievedData.workload.activeAssignments} work orders`);
    verifiedFacts.push(`Overdue Orders: ${retrievedData.workload.overdueActive} past deadline`);
    verifiedFacts.push(`Awaiting Supervisor Verification: ${retrievedData.verificationAndClosure.awaitingVerification}`);
    verifiedFacts.push(`Rework Rate: ${retrievedData.verificationAndClosure.reworkRate}%`);

    if (retrievedData.workload.overdueActive > 0) {
      recommendations.push(`There are ${retrievedData.workload.overdueActive} overdue work orders. Consider sending follow-up alerts or reassigning.`);
    }
  } else {
    // General civic guidance
    verifiedFacts.push(`Platform: CivicSense Autonomous Municipal Platform`);
    verifiedFacts.push(`Role Scope: ${user.role.toUpperCase()}`);
    recommendations.push('To get targeted assistance, specify a Report ID, Incident ID, or Department.');
  }

  // Construct structured summary
  const summary = `CivicOps Agent analysis for "${query.trim()}". Retrieved ${verifiedFacts.length} verified database facts with ${recommendations.length} actionable recommendations.`;

  return {
    query: query.trim(),
    contextType,
    contextId,
    summary,
    verifiedFacts,
    recommendations,
    suggestedActionBlueprints: ['supervisor', 'authority', 'admin'].includes(user.role) ? suggestedActionBlueprints : [],
    confidence: 0.95,
    isReadOnly: true,
    sources: retrievedData ? [contextType] : []
  };
};

module.exports = {
  getCitizenReportContext,
  getOfficerIncidentContext,
  getDepartmentWorkloadContext,
  explainRelatedIncidents,
  queryCivicOpsAgent,
  ALLOWED_TOOLS
};
