import React from 'react';
import { getRecommendationMeta } from '../../constants/aiStatus';
import { CheckCircle2, HelpCircle, MinusCircle, AlertTriangle } from 'lucide-react';

export default function AiRecommendationBadge({ recommendation, className = '', size = 'md' }) {
  const meta = getRecommendationMeta(recommendation);

  if (!meta) return null;

  const renderIcon = () => {
    const iconSize = size === 'sm' ? 12 : 14;
    switch (meta.key) {
      case 'PROCEED':
        return <CheckCircle2 size={iconSize} />;
      case 'REQUEST_CLARIFICATION':
        return <HelpCircle size={iconSize} />;
      case 'ABSTAIN':
        return <MinusCircle size={iconSize} />;
      case 'ESCALATE':
        return <AlertTriangle size={iconSize} />;
      default:
        return <CheckCircle2 size={iconSize} />;
    }
  };

  return (
    <span
      className={`badge badge-${meta.badgeVariant} ${className}`}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        padding: size === 'sm' ? '0.2rem 0.55rem' : '0.35rem 0.8rem',
        fontSize: size === 'sm' ? 'var(--font-size-xs)' : '0.8125rem',
        fontWeight: 700,
        letterSpacing: '0.03em',
        textTransform: 'uppercase'
      }}
      title={meta.description}
    >
      {renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}
