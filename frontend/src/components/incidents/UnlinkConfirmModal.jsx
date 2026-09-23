import React, { useState } from 'react';
import { incidentService } from '../../services/incidentService';
import Button from '../common/Button';
import { Unlink, AlertTriangle, X, ShieldAlert } from 'lucide-react';

export default function UnlinkConfirmModal({
  isOpen = false,
  onClose,
  report,
  incident,
  onUnlinked
}) {
  if (!isOpen || !report || !incident) return null;

  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const reportId = report._id || report.id;
  const isPrimary = incident.primaryReportId === reportId ||
    (typeof incident.primaryReportId === 'object' && (incident.primaryReportId?._id === reportId || incident.primaryReportId?.id === reportId));
  const isSoleReport = Array.isArray(incident.reportIds) && incident.reportIds.length <= 1;

  const handleUnlink = async (e) => {
    e.preventDefault();
    if (isSoleReport) return;

    setIsSubmitting(true);
    setError(null);

    try {
      await incidentService.unlinkReport(incident._id, reportId, reason.trim() || null);
      if (onUnlinked) onUnlinked();
      onClose();
    } catch (err) {
      console.error('Failed to unlink report', err);
      setError(err.message || 'Failed to unlink report from incident.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Confirm Unlinking Report"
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
                backgroundColor: 'var(--color-danger-bg)',
                color: 'var(--color-danger)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--color-danger-border)'
              }}
            >
              <Unlink size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0 }}>
                Unlink Report from Incident
              </h3>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                {incident.referenceId || incident._id}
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
        <form onSubmit={handleUnlink} style={{ padding: '1.5rem' }}>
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

          {/* Sole Report Warning */}
          {isSoleReport ? (
            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--color-warning-bg)',
                border: '1px solid var(--color-warning-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-warning)',
                fontSize: 'var(--font-size-sm)',
                marginBottom: '1.25rem'
              }}
            >
              <strong>Cannot Unlink Sole Report:</strong> This incident only has one linked report. An incident must have at least one report. If this incident is invalid or out of jurisdiction, update its status to <em>Rejected</em> or <em>Resolved</em> instead.
            </div>
          ) : (
            <>
              {/* Primary Report Warning */}
              {isPrimary && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: 'var(--color-warning-bg)',
                    border: '1px solid var(--color-warning-border)',
                    borderRadius: 'var(--radius-md)',
                    color: 'var(--color-warning)',
                    fontSize: 'var(--font-size-xs)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    marginBottom: '1rem'
                  }}
                >
                  <ShieldAlert size={16} style={{ flexShrink: 0 }} />
                  <div>
                    <strong>Primary Anchor Warning:</strong> You are unlinking the primary report for this incident. Another remaining linked report will automatically be promoted to primary anchor.
                  </div>
                </div>
              )}

              <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
                Are you sure you want to unlink report{' '}
                <strong style={{ fontFamily: 'monospace' }}>{report.referenceId || report._id}</strong> ({report.title}) from incident{' '}
                <strong>{incident.referenceId}</strong>?
              </p>

              <div style={{ marginBottom: '1.25rem' }}>
                <label
                  htmlFor="unlink-reason"
                  style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
                >
                  Reason for Unlinking (Audit Log)
                </label>
                <textarea
                  id="unlink-reason"
                  className="input"
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Report erroneously grouped; distinct location verified by operator"
                  disabled={isSubmitting}
                  style={{ width: '100%', resize: 'vertical' }}
                />
              </div>

              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginBottom: '1rem' }}>
                <strong>Product Invariant:</strong> Unlinking disassociates the report and returns it to unlinked status. The citizen submission is NOT deleted.
              </div>
            </>
          )}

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
              {isSoleReport ? 'Close' : 'Cancel'}
            </Button>
            {!isSoleReport && (
              <Button
                type="submit"
                variant="danger"
                size="sm"
                icon={Unlink}
                loading={isSubmitting}
              >
                Confirm Unlink
              </Button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
