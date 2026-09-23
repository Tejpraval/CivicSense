import React from 'react';
import { AlertCircle, RefreshCw } from 'lucide-react';

export default function ErrorAlert({ message, details = null, onRetry = null, className = '' }) {
  if (!message) return null;

  return (
    <div
      className={`card ${className}`}
      style={{
        backgroundColor: 'var(--color-danger-bg)',
        borderColor: 'var(--color-danger-border)',
        padding: '1rem 1.25rem',
        marginBottom: '1.25rem',
        borderRadius: 'var(--radius-md)'
      }}
      role="alert"
    >
      <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
        <AlertCircle
          size={20}
          style={{ color: 'var(--color-danger)', flexShrink: 0, marginTop: '2px' }}
        />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 600, color: '#991b1b', fontSize: 'var(--font-size-sm)' }}>
            {message}
          </div>

          {Array.isArray(details) && details.length > 0 && (
            <ul style={{ marginTop: '0.5rem', paddingLeft: '1.25rem', fontSize: 'var(--font-size-xs)', color: '#b91c1c' }}>
              {details.map((detail, index) => (
                <li key={index} style={{ marginBottom: '0.2rem' }}>
                  {typeof detail === 'string' ? detail : detail?.msg || JSON.stringify(detail)}
                </li>
              ))}
            </ul>
          )}
        </div>

        {onRetry && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={onRetry}
            style={{ marginLeft: 'auto', flexShrink: 0 }}
          >
            <RefreshCw size={14} />
            <span>Retry</span>
          </button>
        )}
      </div>
    </div>
  );
}
