/**
 * CivicSense AI Similarity Tiers & Safety Constants
 * Strictly aligns with ai-services/api/similarity/schemas.py
 */

export const SIMILARITY_TIERS = {
  HIGH_CONFIDENCE_CANDIDATE: {
    key: 'HIGH_CONFIDENCE_CANDIDATE',
    label: 'High-Confidence Candidate',
    description: 'Strong multi-signal evidence suggesting these reports describe the same municipal issue',
    badgeVariant: 'success',
    color: '#059669',
    bg: '#ecfdf5',
    border: '#a7f3d0'
  },
  POSSIBLE_RELATIONSHIP: {
    key: 'POSSIBLE_RELATIONSHIP',
    label: 'Possible Relationship',
    description: 'Moderate spatial or textual similarity requiring careful human verification',
    badgeVariant: 'warning',
    color: '#d97706',
    bg: '#fffbeb',
    border: '#fde68a'
  },
  LOW_CONFIDENCE: {
    key: 'LOW_CONFIDENCE',
    label: 'Low Confidence',
    description: 'Weak similarity signals; unlikely to represent the same underlying defect',
    badgeVariant: 'neutral',
    color: '#64748b',
    bg: '#f1f5f9',
    border: '#cbd5e1'
  }
};

export const VISION_CONTRIBUTION_STATUS = {
  CONTRIBUTED: {
    key: 'CONTRIBUTED',
    label: 'Vision Corroborated',
    description: 'Visual defect features from photos corroborated semantic similarity',
    color: '#059669',
    iconName: 'Eye'
  },
  EXCLUDED_UNUSABLE: {
    key: 'EXCLUDED_UNUSABLE',
    label: 'Vision Excluded (Unusable Image)',
    description: 'Image quality was blurred, obstructed, or low-light',
    color: '#d97706',
    iconName: 'EyeOff'
  },
  EXCLUDED_IRRELEVANT: {
    key: 'EXCLUDED_IRRELEVANT',
    label: 'Vision Excluded (Irrelevant Scene)',
    description: 'Visual perception found no recognizable municipal defect',
    color: '#dc2626',
    iconName: 'AlertCircle'
  },
  EXCLUDED_LOW_CONFIDENCE: {
    key: 'EXCLUDED_LOW_CONFIDENCE',
    label: 'Vision Excluded (Low Confidence)',
    description: 'Vision perception confidence fell below gating threshold',
    color: '#64748b',
    iconName: 'MinusCircle'
  },
  ABSENT: {
    key: 'ABSENT',
    label: 'No Photo Evidence',
    description: 'No photo evidence provided for one or both reports',
    color: '#94a3b8',
    iconName: 'Image'
  }
};

export const getSimilarityTierMeta = (tierKey) => {
  if (!tierKey) return SIMILARITY_TIERS.LOW_CONFIDENCE;
  const normalized = tierKey.toUpperCase().trim();
  return SIMILARITY_TIERS[normalized] || {
    key: tierKey,
    label: tierKey.replace(/_/g, ' '),
    description: 'Advisory similarity assessment',
    badgeVariant: 'neutral',
    color: '#64748b',
    bg: '#f1f5f9',
    border: '#cbd5e1'
  };
};

export const getVisionStatusMeta = (statusKey) => {
  if (!statusKey) return VISION_CONTRIBUTION_STATUS.ABSENT;
  const normalized = statusKey.toUpperCase().trim();
  return VISION_CONTRIBUTION_STATUS[normalized] || VISION_CONTRIBUTION_STATUS.ABSENT;
};
