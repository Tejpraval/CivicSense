import React from 'react';
import { getSimilarityTierMeta } from '../../constants/similarityTiers';
import { Sparkles, CheckCircle2, AlertTriangle, HelpCircle } from 'lucide-react';

export default function SimilarityTierBadge({ tier, score = null, className = '', showScore = true }) {
  const meta = getSimilarityTierMeta(tier);

  const renderIcon = () => {
    switch (meta.key) {
      case 'HIGH_CONFIDENCE_CANDIDATE':
        return <CheckCircle2 size={13} />;
      case 'POSSIBLE_RELATIONSHIP':
        return <AlertTriangle size={13} />;
      case 'LOW_CONFIDENCE':
      default:
        return <HelpCircle size={13} />;
    }
  };

  return (
    <div
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.4rem',
        flexWrap: 'wrap'
      }}
    >
      <span
        className={`badge ${className}`}
        title={`${meta.description} (Advisory AI Evidence)`}
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '0.35rem',
          backgroundColor: meta.bg,
          color: meta.color,
          border: `1px solid ${meta.border}`,
          padding: '0.2rem 0.6rem',
          fontSize: 'var(--font-size-xs)',
          fontWeight: 700,
          textTransform: 'uppercase',
          letterSpacing: '0.03em'
        }}
      >
        {renderIcon()}
        <span>{meta.label}</span>
      </span>

      {showScore && typeof score === 'number' && (
        <span
          style={{
            fontFamily: 'monospace',
            fontSize: 'var(--font-size-xs)',
            fontWeight: 700,
            color: 'var(--color-text-secondary)',
            backgroundColor: 'var(--color-surface-muted)',
            padding: '0.15rem 0.45rem',
            borderRadius: 'var(--radius-sm)',
            border: '1px solid var(--color-border)'
          }}
          title="Weighted Composite Similarity Score [0.0 - 1.0]"
        >
          Score: {score.toFixed(2)}
        </span>
      )}
    </div>
  );
}
