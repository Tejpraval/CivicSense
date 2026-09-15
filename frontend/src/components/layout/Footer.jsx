import React from 'react';

export default function Footer() {
  return (
    <footer
      style={{
        borderTop: '1px solid var(--color-border)',
        backgroundColor: 'var(--color-surface)',
        paddingTop: '1.5rem',
        paddingBottom: '1.5rem',
        marginTop: 'auto'
      }}
    >
      <div className="container" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
            CivicSense Platform
          </div>
          <p className="text-xs text-muted" style={{ marginTop: '0.2rem' }}>
            AI-Powered Civic Issue Intelligence & Resolution Platform • Academic Capstone Project
          </p>
        </div>

        <div className="text-xs text-muted" style={{ textAlign: 'right' }}>
          <span>Phase 1 — Citizen Incident Reporting Slice</span>
        </div>
      </div>
    </footer>
  );
}
