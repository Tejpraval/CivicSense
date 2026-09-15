import React from 'react';
import { Inbox } from 'lucide-react';
import { Link } from 'react-router-dom';

export default function EmptyState({
  icon: Icon = Inbox,
  title = 'No records found',
  description = 'There are currently no items to display.',
  actionLabel = null,
  actionTo = null,
  onAction = null
}) {
  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        textAlign: 'center',
        padding: '3.5rem 1.5rem',
        backgroundColor: 'var(--color-surface)',
        borderStyle: 'dashed'
      }}
    >
      <div
        style={{
          width: '56px',
          height: '56px',
          borderRadius: '50%',
          backgroundColor: 'var(--color-surface-muted)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          marginBottom: '1rem',
          color: 'var(--color-text-muted)'
        }}
      >
        <Icon size={28} />
      </div>

      <h3 style={{ fontSize: 'var(--font-size-lg)', marginBottom: '0.5rem' }}>{title}</h3>
      <p style={{ maxWidth: '420px', marginBottom: actionLabel ? '1.5rem' : 0, color: 'var(--color-text-muted)' }}>
        {description}
      </p>

      {actionLabel && actionTo && (
        <Link to={actionTo} className="btn btn-primary">
          {actionLabel}
        </Link>
      )}

      {actionLabel && onAction && !actionTo && (
        <button type="button" onClick={onAction} className="btn btn-primary">
          {actionLabel}
        </button>
      )}
    </div>
  );
}
