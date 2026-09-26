/**
 * CivicSense Resolution Verification & Feedback Statuses
 * Strictly aligns with server/src/models/Resolution.js
 */

export const RESOLUTION_VERIFICATION_STATUSES = {
  PENDING_SUPERVISOR: {
    key: 'pending_supervisor',
    label: 'Pending Supervisor',
    description: 'Work submitted by field technician; awaiting supervisor review and verification',
    badgeVariant: 'warning',
    color: '#d97706'
  },
  VERIFIED: {
    key: 'verified',
    label: 'Verified',
    description: 'Resolution verified and approved by municipal supervisor or authority',
    badgeVariant: 'success',
    color: '#059669'
  },
  REJECTED_BY_SUPERVISOR: {
    key: 'rejected_by_supervisor',
    label: 'Rework Required',
    description: 'Resolution rejected by supervisor; returned to field crew for remediation',
    badgeVariant: 'danger',
    color: '#dc2626'
  }
};

export const getResolutionVerificationMeta = (statusKey) => {
  if (!statusKey) return RESOLUTION_VERIFICATION_STATUSES.PENDING_SUPERVISOR;
  const normalized = statusKey.toLowerCase().trim();
  for (const key of Object.keys(RESOLUTION_VERIFICATION_STATUSES)) {
    if (RESOLUTION_VERIFICATION_STATUSES[key].key === normalized) {
      return RESOLUTION_VERIFICATION_STATUSES[key];
    }
  }
  return {
    key: statusKey,
    label: statusKey.charAt(0).toUpperCase() + statusKey.slice(1).replace(/_/g, ' '),
    description: '',
    badgeVariant: 'neutral',
    color: '#64748b'
  };
};
