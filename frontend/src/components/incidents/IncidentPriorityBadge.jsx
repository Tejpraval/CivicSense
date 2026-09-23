import React from 'react';
import { getIncidentPriorityMeta } from '../../constants/incidentStatus';
import { AlertOctagon, AlertTriangle, AlertCircle, Minus } from 'lucide-react';

export default function IncidentPriorityBadge({ priority, className = '', size = 'md' }) {
  const meta = getIncidentPriorityMeta(priority);

  const renderIcon = () => {
    const iconSize = size === 'sm' ? 12 : 14;
    switch (meta.key) {
      case 'critical':
        return <AlertOctagon size={iconSize} />;
      case 'high':
        return <AlertTriangle size={iconSize} />;
      case 'medium':
        return <AlertCircle size={iconSize} />;
      case 'low':
      default:
        return <Minus size={iconSize} />;
    }
  };

  return (
    <span
      className={`badge ${className}`}
      title={meta.description}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        backgroundColor: meta.bg,
        color: meta.color,
        border: `1px solid ${meta.border}`,
        padding: size === 'sm' ? '0.15rem 0.5rem' : '0.25rem 0.65rem',
        fontSize: size === 'sm' ? 'var(--font-size-xs)' : '0.8125rem',
        fontWeight: 700,
        textTransform: 'uppercase',
        letterSpacing: '0.03em'
      }}
    >
      {renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}
