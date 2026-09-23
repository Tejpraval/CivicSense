import React from 'react';
import { getIncidentStatusMeta } from '../../constants/incidentStatus';
import {
  AlertTriangle,
  Search,
  PlayCircle,
  CheckCircle2,
  XCircle,
  Clock
} from 'lucide-react';

export default function IncidentStatusBadge({ status, className = '' }) {
  const meta = getIncidentStatusMeta(status);

  const renderIcon = () => {
    switch (meta.key) {
      case 'resolved':
        return <CheckCircle2 size={13} />;
      case 'in_progress':
        return <PlayCircle size={13} />;
      case 'investigating':
        return <Search size={13} />;
      case 'rejected':
        return <XCircle size={13} />;
      case 'open':
      default:
        return <AlertTriangle size={13} />;
    }
  };

  return (
    <span
      className={`badge badge-${meta.badgeVariant} ${className}`}
      title={meta.description}
      style={{
        display: 'inline-flex',
        alignItems: 'center',
        gap: '0.35rem',
        textTransform: 'capitalize',
        fontWeight: 600
      }}
    >
      {renderIcon()}
      <span>{meta.label}</span>
    </span>
  );
}
