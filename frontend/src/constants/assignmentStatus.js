/**
 * CivicSense Work Order Assignment Statuses & Priorities Constants
 * Strictly aligns with server/src/models/Assignment.js
 */

export const ASSIGNMENT_STATUSES = {
  ASSIGNED: {
    key: 'assigned',
    label: 'Assigned',
    description: 'Work order dispatched by municipal authority, awaiting field worker acceptance',
    badgeVariant: 'warning',
    color: '#d97706',
    step: 1
  },
  ACCEPTED: {
    key: 'accepted',
    label: 'Accepted',
    description: 'Field worker accepted assignment; preparation or transit underway',
    badgeVariant: 'info',
    color: '#0284c7',
    step: 2
  },
  IN_PROGRESS: {
    key: 'in_progress',
    label: 'In Progress',
    description: 'Field remediation or repair work actively underway on-site',
    badgeVariant: 'primary',
    color: '#1e40af',
    step: 3
  },
  WORK_COMPLETED: {
    key: 'work_completed',
    label: 'Work Completed',
    description: 'Field work finished and resolution evidence submitted; pending supervisor verification',
    badgeVariant: 'success',
    color: '#059669',
    step: 4
  },
  REWORK_REQUIRED: {
    key: 'rework_required',
    label: 'Rework Required',
    description: 'Supervisor rejected submission; corrective remediation required by field worker',
    badgeVariant: 'danger',
    color: '#dc2626',
    step: 3
  },
  CANCELLED: {
    key: 'cancelled',
    label: 'Cancelled',
    description: 'Assignment revoked or cancelled by municipal authority',
    badgeVariant: 'neutral',
    color: '#64748b',
    step: 0
  }
};

export const getAssignmentStatusMeta = (statusKey) => {
  if (!statusKey) return ASSIGNMENT_STATUSES.ASSIGNED;
  const normalized = statusKey.toLowerCase().trim();
  for (const key of Object.keys(ASSIGNMENT_STATUSES)) {
    if (ASSIGNMENT_STATUSES[key].key === normalized) {
      return ASSIGNMENT_STATUSES[key];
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
