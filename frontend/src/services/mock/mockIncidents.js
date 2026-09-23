/**
 * In-Memory Local Mock Incidents Store & Operations
 * Strictly mirrors server/src/controllers/incidentController.js
 */
import { getStoredUser } from '../apiClient';
import { getMockReports } from './mockStorage';

const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms));

const STORAGE_KEY = 'civicsense_mock_incidents';
const AUDIT_STORAGE_KEY = 'civicsense_mock_incident_audits';

const getInitialIncidents = () => {
  return [
    {
      _id: 'inc_mock_1',
      referenceId: 'INC-2026-0001',
      title: 'Pavement Failure & Sinkhole on Main St',
      category: 'roads',
      status: 'open',
      priority: 'high',
      location: {
        address: '100 Main St, Springfield',
        coordinates: { latitude: 37.7749, longitude: -122.4194 },
        geo: { type: 'Point', coordinates: [-122.4194, 37.7749] }
      },
      primaryReportId: 'rep_1',
      reportIds: ['rep_1'],
      assignedDepartment: 'Road Maintenance Dept',
      createdBy: {
        _id: 'usr_mock_auth',
        name: 'Officer Smith',
        email: 'officer@springfield.gov',
        role: 'authority'
      },
      confirmedAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      resolvedAt: null,
      rejectedAt: null,
      createdAt: new Date(Date.now() - 3600000 * 24).toISOString(),
      updatedAt: new Date(Date.now() - 3600000 * 24).toISOString()
    }
  ];
};

const getInitialAudits = () => {
  return [
    {
      _id: 'audit_mock_1',
      incidentId: 'inc_mock_1',
      actorId: {
        _id: 'usr_mock_auth',
        name: 'Officer Smith',
        email: 'officer@springfield.gov',
        role: 'authority'
      },
      actorRole: 'authority',
      action: 'incident_created',
      affectedReportId: {
        _id: 'rep_1',
        referenceId: 'REP-2026-1001',
        title: 'Massive pothole near corner'
      },
      beforeState: null,
      afterState: {
        referenceId: 'INC-2026-0001',
        status: 'open',
        priority: 'high',
        category: 'roads'
      },
      reason: 'Initial incident creation from primary citizen report',
      timestamp: new Date(Date.now() - 3600000 * 24).toISOString()
    }
  ];
};

export const getStoredIncidents = () => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      const initial = getInitialIncidents();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw);
  } catch (err) {
    return getInitialIncidents();
  }
};

export const saveStoredIncidents = (incidents) => {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(incidents));
};

export const getStoredAudits = () => {
  try {
    const raw = localStorage.getItem(AUDIT_STORAGE_KEY);
    if (!raw) {
      const initial = getInitialAudits();
      localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(initial));
      return initial;
    }
    return JSON.parse(raw);
  } catch (err) {
    return getInitialAudits();
  }
};

export const saveStoredAudits = (audits) => {
  localStorage.setItem(AUDIT_STORAGE_KEY, JSON.stringify(audits));
};

// ==========================================
// Mock Service Methods
// ==========================================

export const mockGetIncidents = async (filters = {}, pagination = {}) => {
  await delay(200);
  let incidents = getStoredIncidents();

  if (filters.status) {
    incidents = incidents.filter((i) => i.status?.toLowerCase() === filters.status.toLowerCase());
  }
  if (filters.category) {
    incidents = incidents.filter((i) => i.category?.toLowerCase() === filters.category.toLowerCase());
  }
  if (filters.priority) {
    incidents = incidents.filter((i) => i.priority?.toLowerCase() === filters.priority.toLowerCase());
  }
  if (filters.referenceId) {
    incidents = incidents.filter((i) => i.referenceId?.toLowerCase().includes(filters.referenceId.toLowerCase()));
  }

  const page = Number(pagination.page) || 1;
  const limit = Number(pagination.limit) || 20;
  const total = incidents.length;
  const pages = Math.ceil(total / limit) || 1;
  const start = (page - 1) * limit;
  const paginated = incidents.slice(start, start + limit);

  // Add reportCount
  const enriched = paginated.map((inc) => ({
    ...inc,
    reportCount: Array.isArray(inc.reportIds) ? inc.reportIds.length : 1
  }));

  return {
    success: true,
    data: enriched,
    pagination: {
      total,
      page,
      pages
    }
  };
};

export const mockGetIncidentById = async (id) => {
  await delay(200);
  const incidents = getStoredIncidents();
  const incident = incidents.find((i) => i._id === id || i.referenceId === id);

  if (!incident) {
    const err = new Error(`Incident not found with ID: ${id}`);
    err.status = 404;
    throw err;
  }

  const reports = getMockReports();
  const populatedReports = (incident.reportIds || []).map((repId) => {
    const r = reports.find((item) => (item._id || item.id) === repId);
    return r || { _id: repId, referenceId: `REP-${repId}`, title: 'Report Details' };
  });

  const primaryRep = populatedReports.find(
    (r) => (r._id || r.id) === incident.primaryReportId
  ) || populatedReports[0] || null;

  const audits = getStoredAudits().filter((a) => a.incidentId === incident._id);

  return {
    success: true,
    data: {
      ...incident,
      reportIds: populatedReports,
      primaryReportId: primaryRep,
      reportCount: populatedReports.length
    },
    auditTrail: audits
  };
};

export const mockGetCandidates = async (reportId) => {
  await delay(350);
  const reports = getMockReports();
  const target = reports.find((r) => (r._id || r.id) === reportId);

  if (!target) {
    const err = new Error(`Report not found with ID: ${reportId}`);
    err.status = 404;
    throw err;
  }

  const otherReports = reports.filter((r) => (r._id || r.id) !== reportId);

  const rankedCandidates = otherReports.slice(0, 3).map((cand, idx) => {
    const score = Math.max(0.4, 0.92 - idx * 0.15);
    const tier = score > 0.8 ? 'HIGH_CONFIDENCE_CANDIDATE' : score > 0.6 ? 'POSSIBLE_RELATIONSHIP' : 'LOW_CONFIDENCE';
    return {
      candidate_id: cand._id || cand.id,
      composite_score: Number(score.toFixed(2)),
      tier,
      component_scores: {
        text_score: Number((score * 0.95).toFixed(2)),
        geo_score: Number((score * 1.02 > 1 ? 1 : score * 1.02).toFixed(2)),
        category_score: cand.category === target.category ? 1.0 : 0.0,
        time_score: 0.88,
        vision_score: cand.images?.length > 0 ? 0.85 : 0.0,
        composite_score: Number(score.toFixed(2))
      },
      distance_meters: Number((25.5 + idx * 45).toFixed(1)),
      delta_days: Number((0.2 + idx * 1.5).toFixed(1)),
      reasons: [
        `Proximity: ${(25.5 + idx * 45).toFixed(1)}m from primary report`,
        cand.category === target.category ? `Matching category: '${cand.category}'` : 'Category differs',
        'Strong semantic textual match in resident complaint description'
      ],
      safety_flags: {
        vision_status: cand.images?.length > 0 ? 'CONTRIBUTED' : 'ABSENT',
        vision_excluded_reason: null,
        geo_fallback_used: false,
        is_null_island_rejected: false,
        temporal_decay_applied: true
      },
      vision_contribution_status: cand.images?.length > 0 ? 'CONTRIBUTED' : 'ABSENT',
      report: cand
    };
  });

  return {
    success: true,
    target_report: {
      id: target._id || target.id,
      referenceId: target.referenceId || `REP-${target._id}`,
      title: target.title,
      category: target.category,
      address: target.location?.address,
      coordinates: target.location?.coordinates || null,
      createdAt: target.createdAt || new Date().toISOString(),
      incidentId: target.incidentId || null
    },
    total_candidates: otherReports.length,
    matched_candidates_count: rankedCandidates.length,
    ranked_candidates: rankedCandidates
  };
};

export const mockCreateIncident = async (data) => {
  await delay(300);
  const { primaryReportId, title, category, priority, assignedDepartment, address, coordinates } = data;

  const reports = getMockReports();
  const targetReport = reports.find((r) => (r._id || r.id) === primaryReportId);
  if (!targetReport) {
    const err = new Error('Primary report not found');
    err.status = 404;
    throw err;
  }

  if (targetReport.incidentId) {
    const err = new Error(`Report is already linked to incident ${targetReport.incidentId}`);
    err.status = 409;
    throw err;
  }

  const incidents = getStoredIncidents();
  const year = new Date().getFullYear();
  const seq = String(incidents.length + 1).padStart(4, '0');
  const referenceId = `INC-${year}-${seq}`;
  const currentUser = getStoredUser() || {
    _id: 'usr_curr',
    name: 'Authority Officer',
    email: 'officer@springfield.gov',
    role: 'authority'
  };

  const newIncident = {
    _id: `inc_${Date.now()}`,
    referenceId,
    title: title || targetReport.title,
    category: category || targetReport.category,
    status: 'open',
    priority: priority || 'medium',
    location: {
      address: address || targetReport.location?.address || 'Municipal Location',
      coordinates: coordinates || targetReport.location?.coordinates || null
    },
    primaryReportId: targetReport._id || targetReport.id,
    reportIds: [targetReport._id || targetReport.id],
    assignedDepartment: assignedDepartment || null,
    createdBy: currentUser,
    confirmedAt: new Date().toISOString(),
    resolvedAt: null,
    rejectedAt: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString()
  };

  incidents.unshift(newIncident);
  saveStoredIncidents(incidents);

  // Update mock report with incidentId
  targetReport.incidentId = newIncident._id;

  // Add audit record
  const audits = getStoredAudits();
  audits.unshift({
    _id: `audit_${Date.now()}`,
    incidentId: newIncident._id,
    actorId: currentUser,
    actorRole: currentUser.role || 'authority',
    action: 'incident_created',
    affectedReportId: {
      _id: targetReport._id || targetReport.id,
      referenceId: targetReport.referenceId,
      title: targetReport.title
    },
    beforeState: null,
    afterState: {
      referenceId: newIncident.referenceId,
      status: 'open',
      priority: newIncident.priority,
      category: newIncident.category
    },
    reason: 'Initial incident creation from primary report',
    timestamp: new Date().toISOString()
  });
  saveStoredAudits(audits);

  return newIncident;
};

export const mockLinkReport = async (incidentId, reportId, reason = null) => {
  await delay(250);
  const incidents = getStoredIncidents();
  const incident = incidents.find((i) => i._id === incidentId);

  if (!incident) {
    const err = new Error('Incident not found');
    err.status = 404;
    throw err;
  }

  if (incident.status === 'resolved' || incident.status === 'rejected') {
    const err = new Error(`Cannot link reports to an incident that is already ${incident.status}`);
    err.status = 400;
    throw err;
  }

  const reports = getMockReports();
  const report = reports.find((r) => (r._id || r.id) === reportId);
  if (!report) {
    const err = new Error('Report not found');
    err.status = 404;
    throw err;
  }

  if (report.incidentId && report.incidentId !== incident._id) {
    const err = new Error(`Report is already linked to another incident (${report.incidentId})`);
    err.status = 409;
    throw err;
  }

  if (!incident.reportIds.includes(reportId)) {
    incident.reportIds.push(reportId);
  }
  report.incidentId = incident._id;
  saveStoredIncidents(incidents);

  const currentUser = getStoredUser() || { _id: 'usr_curr', name: 'Authority Officer', role: 'authority' };
  const audits = getStoredAudits();
  audits.unshift({
    _id: `audit_${Date.now()}`,
    incidentId: incident._id,
    actorId: currentUser,
    actorRole: currentUser.role || 'authority',
    action: 'report_linked',
    affectedReportId: {
      _id: report._id || report.id,
      referenceId: report.referenceId,
      title: report.title
    },
    afterState: {
      reportIds: incident.reportIds,
      reportCount: incident.reportIds.length
    },
    reason: reason || 'Report linked to incident by authority',
    timestamp: new Date().toISOString()
  });
  saveStoredAudits(audits);

  return incident;
};

export const mockUnlinkReport = async (incidentId, reportId, reason = null) => {
  await delay(250);
  const incidents = getStoredIncidents();
  const incident = incidents.find((i) => i._id === incidentId);

  if (!incident) {
    const err = new Error('Incident not found');
    err.status = 404;
    throw err;
  }

  if (incident.reportIds.length <= 1) {
    const err = new Error('Cannot unlink the only remaining report from an incident. Delete or reject the incident instead.');
    err.status = 400;
    throw err;
  }

  incident.reportIds = incident.reportIds.filter((id) => id !== reportId);
  if (incident.primaryReportId === reportId) {
    incident.primaryReportId = incident.reportIds[0];
  }

  const reports = getMockReports();
  const report = reports.find((r) => (r._id || r.id) === reportId);
  if (report) {
    report.incidentId = null;
  }
  saveStoredIncidents(incidents);

  const currentUser = getStoredUser() || { _id: 'usr_curr', name: 'Authority Officer', role: 'authority' };
  const audits = getStoredAudits();
  audits.unshift({
    _id: `audit_${Date.now()}`,
    incidentId: incident._id,
    actorId: currentUser,
    actorRole: currentUser.role || 'authority',
    action: 'report_unlinked',
    affectedReportId: report ? { _id: report._id || report.id, referenceId: report.referenceId } : null,
    afterState: {
      reportIds: incident.reportIds,
      primaryReportId: incident.primaryReportId,
      reportCount: incident.reportIds.length
    },
    reason: reason || 'Report unlinked from incident by authority',
    timestamp: new Date().toISOString()
  });
  saveStoredAudits(audits);

  return incident;
};

export const mockUpdateStatus = async (incidentId, status, reason = null) => {
  await delay(200);
  const incidents = getStoredIncidents();
  const incident = incidents.find((i) => i._id === incidentId);

  if (!incident) {
    const err = new Error('Incident not found');
    err.status = 404;
    throw err;
  }

  const oldStatus = incident.status;
  incident.status = status;
  if (status === 'resolved') incident.resolvedAt = new Date().toISOString();
  if (status === 'rejected') incident.rejectedAt = new Date().toISOString();
  saveStoredIncidents(incidents);

  const currentUser = getStoredUser() || { _id: 'usr_curr', name: 'Authority Officer', role: 'authority' };
  const audits = getStoredAudits();
  audits.unshift({
    _id: `audit_${Date.now()}`,
    incidentId: incident._id,
    actorId: currentUser,
    actorRole: currentUser.role || 'authority',
    action: status === 'resolved' ? 'incident_resolved' : status === 'rejected' ? 'incident_rejected' : 'status_changed',
    beforeState: { status: oldStatus },
    afterState: { status, resolvedAt: incident.resolvedAt, rejectedAt: incident.rejectedAt },
    reason: reason || `Incident status updated from ${oldStatus} to ${status}`,
    timestamp: new Date().toISOString()
  });
  saveStoredAudits(audits);

  return incident;
};

export const mockUpdatePriority = async (incidentId, priority, reason = null) => {
  await delay(200);
  const incidents = getStoredIncidents();
  const incident = incidents.find((i) => i._id === incidentId);

  if (!incident) {
    const err = new Error('Incident not found');
    err.status = 404;
    throw err;
  }

  const oldPriority = incident.priority;
  incident.priority = priority;
  saveStoredIncidents(incidents);

  const currentUser = getStoredUser() || { _id: 'usr_curr', name: 'Authority Officer', role: 'authority' };
  const audits = getStoredAudits();
  audits.unshift({
    _id: `audit_${Date.now()}`,
    incidentId: incident._id,
    actorId: currentUser,
    actorRole: currentUser.role || 'authority',
    action: 'priority_changed',
    beforeState: { priority: oldPriority },
    afterState: { priority },
    reason: reason || `Incident priority changed from ${oldPriority} to ${priority}`,
    timestamp: new Date().toISOString()
  });
  saveStoredAudits(audits);

  return incident;
};
