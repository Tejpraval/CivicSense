/**
 * CivicSense Report Statuses
 * Minimal status contract aligned with backend expectations
 */
export const REPORT_STATUSES = {
  SUBMITTED: {
    key: 'submitted',
    label: 'Submitted',
    description: 'Report received and recorded in CivicSense engine',
    badgeVariant: 'warning',
    step: 1
  },
  ACKNOWLEDGED: {
    key: 'acknowledged',
    label: 'Acknowledged',
    description: 'Acknowledged by municipal authority desk',
    badgeVariant: 'info',
    step: 2
  },
  UNDER_REVIEW: {
    key: 'under_review',
    label: 'Under Review',
    description: 'Under assessment and incident grouping',
    badgeVariant: 'info',
    step: 2
  },
  ASSIGNED: {
    key: 'assigned',
    label: 'Assigned',
    description: 'Assigned to jurisdictional department or team',
    badgeVariant: 'primary',
    step: 3
  },
  IN_PROGRESS: {
    key: 'in_progress',
    label: 'In Progress',
    description: 'Active resolution work underway on-site',
    badgeVariant: 'primary',
    step: 3
  },
  RESOLVED: {
    key: 'resolved',
    label: 'Resolved',
    description: 'Resolution completed and verified',
    badgeVariant: 'success',
    step: 4
  },
  REJECTED: {
    key: 'rejected',
    label: 'Rejected / Closed',
    description: 'Report closed or not actionable',
    badgeVariant: 'danger',
    step: 0
  }
};

export const getStatusMeta = (statusKey) => {
  if (!statusKey) return REPORT_STATUSES.SUBMITTED;
  const normalized = statusKey.toLowerCase().replace(/\s+/g, '_');
  for (const key of Object.keys(REPORT_STATUSES)) {
    if (REPORT_STATUSES[key].key === normalized) {
      return REPORT_STATUSES[key];
    }
  }
  return {
    key: statusKey,
    label: statusKey.charAt(0).toUpperCase() + statusKey.slice(1).replace(/_/g, ' '),
    description: '',
    badgeVariant: 'neutral',
    step: 1
  };
};
