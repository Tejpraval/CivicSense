import React, { useState } from 'react';
import { incidentService } from '../../services/incidentService';
import CategoryBadge from '../common/CategoryBadge';
import Button from '../common/Button';
import { Link as LinkIcon, X, AlertTriangle } from 'lucide-react';

export default function LinkToIncidentModal({
  isOpen = false,
  onClose,
  candidateReport,
  incidentId,
  onLinked
}) {
  if (!isOpen || !candidateReport || !incidentId) return null;

  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const handleLink = async (e) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError(null);

    const reportId = candidateReport._id || candidateReport.id;

    try {
      await incidentService.linkReport(incidentId, reportId, reason.trim() || null);
      if (onLinked) onLinked();
      onClose();
    } catch (err) {
      console.error('Failed to link report to incident', err);
      if (err.status === 409) {
        setError('This report is already linked to another incident.');
      } else if (err.status === 400) {
        setError(err.message || 'Cannot link reports to a closed or rejected incident.');
      } else {
        setError(err.message || 'Failed to link report. Please check your network connection.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Link Report to Incident"
      className="vision-modal-overlay"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="vision-modal-content"
        style={{
          maxWidth: '500px',
          width: '95%',
          backgroundColor: 'var(--color-surface)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--color-primary-border)'
              }}
            >
              <LinkIcon size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0 }}>
                Link Report to Incident
              </h3>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                Target Incident: <strong>{incidentId}</strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="vision-modal-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleLink} style={{ padding: '1.5rem' }}>
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-danger)',
                fontSize: 'var(--font-size-xs)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '1.25rem'
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <div>{error}</div>
            </div>
          )}

          {/* Candidate Report Summary */}
          <div
            style={{
              padding: '0.75rem',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              marginBottom: '1.25rem'
            }}
          >
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
              Report to Attach
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
              <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 'var(--font-size-xs)', color: 'var(--color-primary)' }}>
                {candidateReport.referenceId || candidateReport._id}
              </span>
              <CategoryBadge category={candidateReport.category} />
            </div>
            <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
              {candidateReport.title}
            </div>
          </div>

          {/* Justification Reason */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="link-reason"
              style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
            >
              Reason / Justification for Association
            </label>
            <textarea
              id="link-reason"
              className="input"
              rows={3}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Verified duplicate report describing identical defect at same street intersection"
              disabled={isSubmitting}
              style={{ width: '100%', resize: 'vertical' }}
            />
          </div>

          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '1.25rem', lineHeight: 1.3 }}>
            <strong>Note:</strong> Linking associates this citizen submission with the municipal incident. The citizen report lifecycle status remains independent.
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              paddingTop: '1rem',
              borderTop: '1px solid var(--color-border)'
            }}
          >
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon={LinkIcon}
              loading={isSubmitting}
            >
              Confirm Linking
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
