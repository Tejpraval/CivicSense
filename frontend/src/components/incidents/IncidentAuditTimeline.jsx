import React from 'react';
import {
  ShieldCheck,
  Link as LinkIcon,
  Unlink,
  PlayCircle,
  Flag,
  CheckCircle2,
  XCircle,
  Building,
  Clock,
  User
} from 'lucide-react';

export default function IncidentAuditTimeline({ audits = [] }) {
  if (!audits || audits.length === 0) {
    return (
      <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-sm)' }}>
        No audit log events recorded yet.
      </div>
    );
  }

  const getActionMeta = (action) => {
    switch (action) {
      case 'incident_created':
        return { label: 'Incident Established', color: '#1e40af', bg: '#eff6ff', border: '#bfdbfe', icon: ShieldCheck };
      case 'report_linked':
        return { label: 'Report Linked', color: '#0f766e', bg: '#f0fdfa', border: '#99f6e4', icon: LinkIcon };
      case 'report_unlinked':
        return { label: 'Report Unlinked', color: '#d97706', bg: '#fffbeb', border: '#fde68a', icon: Unlink };
      case 'status_changed':
        return { label: 'Status Updated', color: '#7c3aed', bg: '#f5f3ff', border: '#ddd6fe', icon: PlayCircle };
      case 'priority_changed':
        return { label: 'Priority Changed', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa', icon: Flag };
      case 'incident_resolved':
        return { label: 'Incident Resolved', color: '#059669', bg: '#ecfdf5', border: '#a7f3d0', icon: CheckCircle2 };
      case 'incident_rejected':
        return { label: 'Incident Rejected', color: '#dc2626', bg: '#fef2f2', border: '#fecaca', icon: XCircle };
      case 'department_assigned':
        return { label: 'Department Assigned', color: '#0284c7', bg: '#f0f9ff', border: '#bae6fd', icon: Building };
      default:
        return { label: action.replace(/_/g, ' '), color: '#64748b', bg: '#f1f5f9', border: '#cbd5e1', icon: Clock };
    }
  };

  return (
    <div style={{ position: 'relative', paddingLeft: '1.5rem', marginTop: '0.5rem' }}>
      {/* Vertical line indicator */}
      <div
        style={{
          position: 'absolute',
          top: '12px',
          bottom: '12px',
          left: '11px',
          width: '2px',
          backgroundColor: 'var(--color-border)',
          zIndex: 1
        }}
      />

      {audits.map((item, index) => {
        const meta = getActionMeta(item.action);
        const Icon = meta.icon;
        const actorName = item.actorId?.name || 'Authority Officer';
        const actorRole = item.actorRole || item.actorId?.role || 'authority';
        const formattedDate = new Date(item.timestamp).toLocaleString(undefined, {
          month: 'short',
          day: 'numeric',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit'
        });

        return (
          <div
            key={item._id || index}
            style={{
              position: 'relative',
              marginBottom: index === audits.length - 1 ? 0 : '1.5rem',
              zIndex: 2
            }}
          >
            {/* Timeline icon node */}
            <div
              style={{
                position: 'absolute',
                left: '-1.5rem',
                top: '2px',
                width: '24px',
                height: '24px',
                borderRadius: '50%',
                backgroundColor: meta.bg,
                border: `2px solid ${meta.color}`,
                color: meta.color,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                zIndex: 3
              }}
            >
              <Icon size={12} />
            </div>

            {/* Timeline Card */}
            <div
              style={{
                backgroundColor: 'var(--color-surface)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                padding: '0.85rem 1rem',
                boxShadow: 'var(--shadow-sm)'
              }}
            >
              {/* Top metadata */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <span
                    style={{
                      fontSize: 'var(--font-size-xs)',
                      fontWeight: 700,
                      color: meta.color,
                      backgroundColor: meta.bg,
                      border: `1px solid ${meta.border}`,
                      padding: '0.15rem 0.45rem',
                      borderRadius: 'var(--radius-sm)',
                      textTransform: 'uppercase'
                    }}
                  >
                    {meta.label}
                  </span>
                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                    {formattedDate}
                  </span>
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
                  <User size={12} />
                  <strong>{actorName}</strong> ({actorRole})
                </div>
              </div>

              {/* Affected report if present */}
              {item.affectedReportId && (
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginBottom: '0.25rem' }}>
                  Target Report:{' '}
                  <span style={{ fontFamily: 'monospace', fontWeight: 600, color: 'var(--color-primary)' }}>
                    {item.affectedReportId.referenceId || item.affectedReportId._id || item.affectedReportId}
                  </span>
                  {item.affectedReportId.title ? ` — ${item.affectedReportId.title}` : ''}
                </div>
              )}

              {/* State diffs */}
              {item.beforeState && item.afterState && (
                <div
                  style={{
                    fontSize: '0.75rem',
                    fontFamily: 'monospace',
                    backgroundColor: 'var(--color-surface-muted)',
                    padding: '0.35rem 0.5rem',
                    borderRadius: 'var(--radius-sm)',
                    margin: '0.35rem 0',
                    color: 'var(--color-text-secondary)'
                  }}
                >
                  {item.beforeState.status && item.afterState.status && (
                    <div>Status: {item.beforeState.status} &rarr; {item.afterState.status}</div>
                  )}
                  {item.beforeState.priority && item.afterState.priority && (
                    <div>Priority: {item.beforeState.priority} &rarr; {item.afterState.priority}</div>
                  )}
                </div>
              )}

              {/* Reason / note */}
              {item.reason && (
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontStyle: 'italic', marginTop: '0.25rem' }}>
                  &ldquo;{item.reason}&rdquo;
                </div>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
