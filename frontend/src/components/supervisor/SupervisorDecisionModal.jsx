import React, { useState } from 'react';
import { resolutionService } from '../../services/resolutionService';
import {
  CheckCircle2,
  AlertTriangle,
  X,
  Send,
  Loader2
} from 'lucide-react';

export default function SupervisorDecisionModal({
  resolutionId,
  mode = 'verify', // 'verify' | 'reject'
  incidentTitle = '',
  isOpen,
  onClose,
  onDecisionSubmitted
}) {
  const [verificationNotes, setVerificationNotes] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  if (!isOpen) return null;

  const isVerify = mode === 'verify';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setErrorMessage(null);

    if (!isVerify) {
      if (!rejectionReason.trim() || rejectionReason.trim().length < 10) {
        setErrorMessage('Rejection reason must be at least 10 characters long to provide actionable guidance for field rework.');
        return;
      }
      if (rejectionReason.trim().length > 2000) {
        setErrorMessage('Rejection reason cannot exceed 2000 characters.');
        return;
      }
    } else {
      if (verificationNotes.trim().length > 2000) {
        setErrorMessage('Verification notes cannot exceed 2000 characters.');
        return;
      }
    }

    setIsSubmitting(true);

    try {
      let result;
      if (isVerify) {
        result = await resolutionService.verifyResolution(resolutionId, {
          verificationNotes: verificationNotes.trim()
        });
      } else {
        result = await resolutionService.rejectResolution(resolutionId, {
          reason: rejectionReason.trim()
        });
      }

      if (onDecisionSubmitted) {
        onDecisionSubmitted(result);
      }
      onClose();
    } catch (err) {
      setErrorMessage(err.message || `Failed to ${isVerify ? 'verify' : 'reject'} resolution. Please try again.`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="vision-modal-overlay"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="vision-modal-content responsive-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: '540px', padding: '1.5rem', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {isVerify ? (
              <CheckCircle2 size={22} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
            ) : (
              <AlertTriangle size={22} style={{ color: 'var(--color-danger)', flexShrink: 0 }} />
            )}
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0 }}>
              {isVerify ? 'Verify Field Resolution' : 'Request Rework / Reject'}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="vision-modal-close-btn"
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {incidentTitle && (
          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginBottom: '1rem', wordBreak: 'break-word' }}>
            Incident: <strong>{incidentTitle}</strong>
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div className="responsive-modal-body">
            {/* Explanation Banner */}
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: isVerify ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                border: `1px solid ${isVerify ? 'var(--color-success-border)' : 'var(--color-danger-border)'}`,
                borderRadius: 'var(--radius-md)',
                fontSize: 'var(--font-size-xs)',
                lineHeight: 1.5,
                marginBottom: '1.25rem',
                color: 'var(--color-text-primary)'
              }}
            >
              {isVerify ? (
                <span>
                  Verifying this resolution will mark the <strong>Incident as Resolved</strong>, verify the work order, and open the resolution for citizen confirmation/feedback.
                </span>
              ) : (
                <span>
                  Rejecting this resolution will transition the work order to <strong>Rework Required</strong> and return it to the assigned field worker with your feedback notes.
                </span>
              )}
            </div>

            {/* Input Field */}
            {isVerify ? (
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.25rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Verification Notes (Optional)
                  </label>
                  <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                    {verificationNotes.trim().length} / 2000
                  </span>
                </div>
                <textarea
                  value={verificationNotes}
                  onChange={(e) => setVerificationNotes(e.target.value)}
                  placeholder="Optional supervisory remarks (e.g. Field inspection verified; repair matches municipal grade requirements)..."
                  rows={3}
                  maxLength={2000}
                  disabled={isSubmitting}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    fontSize: 'var(--font-size-sm)',
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            ) : (
              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.25rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                    Reason for Rework / Rejection <span style={{ color: 'var(--color-danger)' }}>*</span>
                  </label>
                  <span style={{ fontSize: '0.75rem', color: rejectionReason.trim().length < 10 ? 'var(--color-danger)' : 'var(--color-text-muted)' }}>
                    {rejectionReason.trim().length} / 2000 (min 10)
                  </span>
                </div>
                <textarea
                  value={rejectionReason}
                  onChange={(e) => setRejectionReason(e.target.value)}
                  placeholder="Explain clearly what needs remediation (e.g. Debris around storm drain still visible; patch surface is uneven)..."
                  rows={4}
                  maxLength={2000}
                  required
                  disabled={isSubmitting}
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    fontSize: 'var(--font-size-sm)',
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            )}

            {/* Error Message */}
            {errorMessage && (
              <div
                style={{
                  padding: '0.625rem 0.75rem',
                  backgroundColor: 'var(--color-danger-bg)',
                  color: 'var(--color-danger)',
                  border: '1px solid var(--color-danger-border)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 'var(--font-size-xs)',
                  marginBottom: '1rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  wordBreak: 'break-word'
                }}
              >
                <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="modal-action-bar" style={{ marginTop: '1.25rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={onClose}
              disabled={isSubmitting}
              style={{ minHeight: '44px' }}
            >
              Cancel
            </button>

            <button
              type="submit"
              className={`btn ${isVerify ? 'btn-primary' : 'btn-danger'}`}
              disabled={isSubmitting || (!isVerify && rejectionReason.trim().length < 10)}
              style={{
                minHeight: '44px',
                minWidth: '160px',
                backgroundColor: isVerify ? 'var(--color-success)' : 'var(--color-danger)',
                borderColor: isVerify ? 'var(--color-success)' : 'var(--color-danger)'
              }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Processing...</span>
                </>
              ) : isVerify ? (
                <>
                  <CheckCircle2 size={16} />
                  <span>Confirm Verification</span>
                </>
              ) : (
                <>
                  <Send size={16} />
                  <span>Submit Rework Order</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
