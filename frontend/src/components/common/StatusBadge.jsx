import React from 'react';
import { getStatusMeta } from '../../constants/reportStatus';
import { Clock, CheckCircle2, AlertTriangle, PlayCircle, XCircle } from 'lucide-react';

export default function StatusBadge({ status, label, badgeVariant, className = '' }) {
  const meta = getStatusMeta(status);
  const displayLabel = label || meta.label;
  const variant = badgeVariant || meta.badgeVariant;

  const renderIcon = () => {
    switch (meta.key) {
      case 'resolved':
        return <CheckCircle2 size={12} />;
      case 'in_progress':
      case 'assigned':
        return <PlayCircle size={12} />;
      case 'rejected':
        return <XCircle size={12} />;
      case 'under_review':
      case 'acknowledged':
        return <AlertTriangle size={12} />;
      case 'submitted':
      default:
        return <Clock size={12} />;
    }
  };

  return (
    <span className={`badge badge-${variant} ${className}`} title={meta.description}>
      {renderIcon()}
      <span>{displayLabel}</span>
    </span>
  );
}
