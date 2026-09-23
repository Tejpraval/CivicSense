/**
 * CivicSense Incident Statuses & Priorities Constants
 * Strictly aligns with server/src/models/Incident.js
 */

export const INCIDENT_STATUSES = {
  OPEN: {
    key: 'open',
    label: 'Open',
    description: 'Incident confirmed by authority, awaiting investigation',
    badgeVariant: 'warning',
    color: '#d97706',
    step: 1
  },
  INVESTIGATING: {
    key: 'investigating',
    label: 'Investigating',
    description: 'Assessment or municipal investigation currently active',
    badgeVariant: 'info',
    color: '#0284c7',
    step: 2
  },
  IN_PROGRESS: {
    key: 'in_progress',
    label: 'In Progress',
    description: 'Active field remediation or engineering work underway',
    badgeVariant: 'primary',
    color: '#1e40af',
    step: 3
  },
  RESOLVED: {
    key: 'resolved',
    label: 'Resolved',
    description: 'Remediation completed and verified by municipal authority',
    badgeVariant: 'success',
    color: '#059669',
    step: 4
  },
  REJECTED: {
    key: 'rejected',
    label: 'Rejected',
    description: 'Incident dismissed or not actionable under municipal jurisdiction',
    badgeVariant: 'danger',
    color: '#dc2626',
    step: 0
  }
};

export const INCIDENT_PRIORITIES = {
  LOW: {
    key: 'low',
    label: 'Low',
    description: 'Minor civic defect with low immediate public impact',
    color: '#64748b',
    bg: '#f1f5f9',
    border: '#cbd5e1'
  },
  MEDIUM: {
    key: 'medium',
    label: 'Medium',
    description: 'Standard issue requiring scheduled municipal maintenance',
    color: '#0284c7',
    bg: '#f0f9ff',
    border: '#bae6fd'
  },
  HIGH: {
    key: 'high',
    label: 'High',
    description: 'Significant hazard causing public disruption or safety risks',
    color: '#d97706',
    bg: '#fffbeb',
    border: '#fde68a'
  },
  CRITICAL: {
    key: 'critical',
    label: 'Critical',
    description: 'Emergency municipal condition requiring immediate dispatch',
    color: '#dc2626',
    bg: '#fef2f2',
    border: '#fecaca'
  }
};

export const VALID_INCIDENT_STATUS_KEYS = Object.values(INCIDENT_STATUSES).map((s) => s.key);
export const VALID_INCIDENT_PRIORITY_KEYS = Object.values(INCIDENT_PRIORITIES).map((p) => p.key);

export const getIncidentStatusMeta = (statusKey) => {
  if (!statusKey) return INCIDENT_STATUSES.OPEN;
  const normalized = statusKey.toLowerCase().trim();
  for (const key of Object.keys(INCIDENT_STATUSES)) {
    if (INCIDENT_STATUSES[key].key === normalized) {
      return INCIDENT_STATUSES[key];
    }
  }
  return {
    key: statusKey,
    label: statusKey.charAt(0).toUpperCase() + statusKey.slice(1).replace(/_/g, ' '),
    description: '',
    badgeVariant: 'neutral',
    color: '#64748b',
    step: 1
  };
};

export const getIncidentPriorityMeta = (priorityKey) => {
  if (!priorityKey) return INCIDENT_PRIORITIES.MEDIUM;
  const normalized = priorityKey.toLowerCase().trim();
  for (const key of Object.keys(INCIDENT_PRIORITIES)) {
    if (INCIDENT_PRIORITIES[key].key === normalized) {
      return INCIDENT_PRIORITIES[key];
    }
  }
  return {
    key: priorityKey,
    label: priorityKey.charAt(0).toUpperCase() + priorityKey.slice(1),
    description: '',
    color: '#64748b',
    bg: '#f1f5f9',
    border: '#cbd5e1'
  };
};
