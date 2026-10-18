import React, { useState } from 'react';
import { assignmentService } from '../../services/assignmentService';
import AuthenticatedImage from '../common/AuthenticatedImage';
import {
  CheckCircle2,
  X,
  Send,
  Loader2,
  AlertTriangle,
  Image as ImageIcon
} from 'lucide-react';

export default function FieldSubmitResolutionModal({
  assignment,
  resolution,
  isOpen,
  onClose,
  onSubmitted
}) {
  const [summary, setSummary] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);

  if (!isOpen || !assignment) return null;

  const {
    _id: assignmentId,
    assignmentReferenceId,
    incidentId,
    evidenceDraft = { beforeImages: [], afterImages: [] }
  } = assignment;

  const draftBefore = evidenceDraft?.beforeImages || [];
  const draftAfter = evidenceDraft?.afterImages || [];

  // In rework cycle, if new before images were not re-uploaded, carry forward existing before photos
  const beforeImages = draftBefore.length > 0
    ? draftBefore
    : (resolution?.beforeImages || resolution?.currentSubmission?.beforeImages || []);
  const afterImages = draftAfter;

  const hasRequiredEvidence = beforeImages.length > 0 && afterImages.length > 0;
  const incidentTitle = incidentId?.title || 'Civic Incident Task';

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!hasRequiredEvidence) {
      setErrorMessage('Both Before and After photos are required to submit a resolution. Please upload the required evidence before submitting.');
      return;
    }

    if (!summary.trim()) {
      setErrorMessage('Please provide a work completion summary.');
      return;
    }

    if (summary.trim().length > 2000) {
      setErrorMessage('Summary cannot exceed 2000 characters.');
      return;
    }

    if (!confirmed) {
      setErrorMessage('Please confirm that you have verified your submission details.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);

    try {
      const result = await assignmentService.submitResolution(assignmentId, {
        summary: summary.trim(),
        beforeImages,
        afterImages
      });

      if (onSubmitted) {
        onSubmitted(result);
      }
      onClose();
    } catch (err) {
      setErrorMessage(err.message || 'Failed to submit resolution. Please try again.');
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
        style={{ maxWidth: '640px', padding: '1.5rem', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}
      >
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', gap: '0.5rem' }}>
          <div>
            <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <CheckCircle2 size={22} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
              <span>Submit Work Resolution</span>
            </h3>
            <span className="text-break-ref" style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
              Work Order {assignmentReferenceId} &bull; {incidentTitle}
            </span>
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

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, overflow: 'hidden' }}>
          <div className="responsive-modal-body">
            {/* Instructions Notice */}
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-info-bg)',
                border: '1px solid var(--color-info-border)',
                borderRadius: 'var(--radius-md)',
                fontSize: 'var(--font-size-xs)',
                color: 'var(--color-text-secondary)',
                lineHeight: 1.5,
                marginBottom: '1.25rem'
              }}
            >
              Submitting this work report will transfer your draft evidence into a formal municipal resolution. Your submission will immediately enter the <strong>Supervisor Verification Queue</strong> for review.
            </div>

            {/* Required Evidence Warning Notice if before or after missing */}
            {!hasRequiredEvidence && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: 'var(--color-warning-bg)',
                  border: '1px solid var(--color-warning-border)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 'var(--font-size-xs)',
                  color: 'var(--color-warning)',
                  fontWeight: 600,
                  lineHeight: 1.5,
                  marginBottom: '1.25rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.5rem'
                }}
              >
                <AlertTriangle size={18} style={{ flexShrink: 0 }} />
                <span>
                  Evidence Required: At least one &quot;Before&quot; photo and one &quot;After&quot; photo are required to submit resolution.
                </span>
              </div>
            )}

            {/* Evidence Review Summary */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)', marginBottom: '0.5rem' }}>
                Evidence Being Submitted
              </label>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem' }}>
                {/* Before Evidence */}
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: 'var(--color-surface-muted)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)'
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#b45309', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <ImageIcon size={14} />
                    <span>Before Photos ({beforeImages.length})</span>
                  </div>
                  {beforeImages.length > 0 ? (
                    <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
                      {beforeImages.map((img, idx) => (
                        <div key={idx} style={{ width: '56px', height: '56px', borderRadius: '4px', overflow: 'hidden', flexShrink: 0 }}>
                          <AuthenticatedImage
                            src={img.url}
                            alt={`Before photo ${idx + 1}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                      No before photos attached
                    </div>
                  )}
                </div>

                {/* After Evidence */}
                <div
                  style={{
                    padding: '0.75rem',
                    backgroundColor: 'var(--color-surface-muted)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)'
                  }}
                >
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#15803d', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                    <CheckCircle2 size={14} />
                    <span>After Photos ({afterImages.length})</span>
                  </div>
                  {afterImages.length > 0 ? (
                    <div style={{ display: 'flex', gap: '0.35rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
                      {afterImages.map((img, idx) => (
                        <div key={idx} style={{ width: '56px', height: '56px', borderRadius: '4px', overflow: 'hidden', flexShrink: 0 }}>
                          <AuthenticatedImage
                            src={img.url}
                            alt={`After photo ${idx + 1}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                      No after photos attached
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Work Completion Summary */}
            <div style={{ marginBottom: '1.25rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.25rem' }}>
                <label style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary)' }}>
                  Work Completion Summary <span style={{ color: 'var(--color-danger)' }}>*</span>
                </label>
                <span style={{ fontSize: '0.75rem', color: summary.trim().length > 2000 ? 'var(--color-danger)' : 'var(--color-text-muted)' }}>
                  {summary.trim().length} / 2000
                </span>
              </div>
              <textarea
                value={summary}
                onChange={(e) => setSummary(e.target.value)}
                placeholder="Describe the remediation actions taken (e.g. Cleared storm drain blockage and reinforced grating; removed hazardous debris)..."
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

            {/* Confirmation Checkbox */}
            <div style={{ marginBottom: '1.25rem' }}>
              <label style={{ display: 'flex', alignItems: 'flex-start', gap: '0.6rem', cursor: 'pointer', minHeight: '44px' }}>
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(e) => setConfirmed(e.target.checked)}
                  disabled={isSubmitting}
                  style={{ marginTop: '3px', cursor: 'pointer', width: '18px', height: '18px', flexShrink: 0 }}
                />
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)', lineHeight: 1.4 }}>
                  I confirm that the on-site civic repair work has been carried out according to municipal standards and the attached photographic evidence accurately represents the remediation.
                </span>
              </label>
            </div>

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
              className="btn btn-primary"
              disabled={isSubmitting || !summary.trim() || !confirmed || !hasRequiredEvidence}
              style={{ minHeight: '44px', minWidth: '170px' }}
            >
              {isSubmitting ? (
                <>
                  <Loader2 size={16} className="animate-spin" />
                  <span>Submitting Work...</span>
                </>
              ) : (
                <>
                  <Send size={16} />
                  <span>Submit for Verification</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
