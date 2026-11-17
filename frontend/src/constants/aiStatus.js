/**
 * CivicSense AI Analysis Status Constants & Helpers
 * Strictly aligned with server/src/models/Report.js (aiMetadata schema)
 */
export const AI_STATUSES = {
  NOT_ANALYZED: {
    key: 'not_analyzed',
    label: 'Not Analyzed',
    badgeVariant: 'neutral',
    description: 'This report has not yet been processed by CivicFix AI.'
  },
  PROCESSING: {
    key: 'processing',
    label: 'Analyzing Issue...',
    badgeVariant: 'warning',
    description: 'CivicFix AI engine is currently processing the report.'
  },
  COMPLETED: {
    key: 'completed',
    label: 'AI Analyzed',
    badgeVariant: 'success',
    description: 'CivicFix AI intelligence evaluation is complete.'
  },
  PARTIAL_SUCCESS: {
    key: 'partial_success',
    label: 'Partial Success',
    badgeVariant: 'warning',
    description: 'One or more AI intelligence components completed successfully while others were unavailable.'
  },
  FAILED: {
    key: 'failed',
    label: 'Analysis Failed',
    badgeVariant: 'danger',
    description: 'AI analysis encountered an error or timed out.'
  }
};

export const CIVICFIX_RECOMMENDATIONS = {
  PROCEED: {
    key: 'PROCEED',
    label: 'Proceed',
    badgeVariant: 'success',
    description: 'Evidence and boundary checks passed; ready for action.'
  },
  REQUEST_CLARIFICATION: {
    key: 'REQUEST_CLARIFICATION',
    label: 'Clarification Needed',
    badgeVariant: 'warning',
    description: 'Key details or location info are missing or ambiguous.'
  },
  ABSTAIN: {
    key: 'ABSTAIN',
    label: 'Abstain',
    badgeVariant: 'neutral',
    description: 'Issue is out of scope or cannot be verified.'
  },
  ESCALATE: {
    key: 'ESCALATE',
    label: 'Escalate',
    badgeVariant: 'danger',
    description: 'High risk or urgent situation requiring manual supervisor intervention.'
  }
};

export const getAiStatusMeta = (statusKey) => {
  if (!statusKey) return AI_STATUSES.NOT_ANALYZED;
  const normalized = statusKey.toLowerCase().trim();
  for (const key of Object.keys(AI_STATUSES)) {
    if (AI_STATUSES[key].key === normalized) {
      return AI_STATUSES[key];
    }
  }
  return {
    key: statusKey,
    label: statusKey.charAt(0).toUpperCase() + statusKey.slice(1).replace(/_/g, ' '),
    badgeVariant: 'neutral',
    description: ''
  };
};

export const getRecommendationMeta = (recKey) => {
  if (!recKey) return null;
  const normalized = recKey.toUpperCase().trim();
  return CIVICFIX_RECOMMENDATIONS[normalized] || {
    key: recKey,
    label: recKey,
    badgeVariant: 'neutral',
    description: ''
  };
};
