import React, { useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Star,
  MessageSquare,
  Clock,
  ShieldCheck,
  Image as ImageIcon,
  X,
  Send,
  Loader2
} from 'lucide-react';
import AuthenticatedImage from '../common/AuthenticatedImage';
import Button from '../common/Button';
import { resolutionService } from '../../services/resolutionService';

export default function CitizenResolutionCard({
  resolution,
  onResolutionUpdated,
  isOwner = true
}) {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [showDisputeModal, setShowDisputeModal] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [comments, setComments] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);

  if (!resolution) return null;

  const {
    _id: resolutionId,
    summary,
    verificationStatus,
    verifiedAt,
    verificationNotes,
    citizenFeedback = {},
    closureStatus = 'open',
    currentSubmission = {},
    beforeImages: legacyBefore = [],
    afterImages: legacyAfter = []
  } = resolution;

  const beforeImages = currentSubmission.beforeImages || legacyBefore || [];
  const afterImages = currentSubmission.afterImages || legacyAfter || [];
  const isVerified = verificationStatus === 'verified';
  const isPendingFeedback = isVerified && closureStatus === 'open' && citizenFeedback.status === 'pending';
  const isConfirmed = citizenFeedback.status === 'confirmed' || closureStatus === 'closed';
  const isDisputed = citizenFeedback.status === 'disputed';

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await resolutionService.confirmResolution(resolutionId, {
        feedbackRating: feedbackRating || null,
        comments: comments.trim()
      });
      setShowConfirmModal(false);
      if (onResolutionUpdated) {
        onResolutionUpdated(res.resolution);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to confirm resolution. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDispute = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!disputeReason.trim() || disputeReason.trim().length < 10) {
      setErrorMessage('Dispute reason must be at least 10 characters long.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await resolutionService.disputeResolution(resolutionId, {
        disputeReason: disputeReason.trim()
      });
      setShowDisputeModal(false);
      if (onResolutionUpdated) {
        onResolutionUpdated(res.resolution);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to submit dispute. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      className="card citizen-resolution-card"
      style={{
        padding: '1.75rem',
        marginTop: '2rem',
        marginBottom: '2rem',
        border: isConfirmed
          ? '2px solid var(--color-success, #16a34a)'
          : isDisputed
          ? '2px solid var(--color-warning, #d97706)'
          : '2px solid var(--color-primary, #2563eb)',
        boxShadow: 'var(--shadow-md, 0 4px 6px -1px rgba(0, 0, 0, 0.1))'
      }}
    >
      {/* Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1.25rem',
          borderBottom: '1px solid var(--color-border, #e2e8f0)',
          marginBottom: '1.5rem'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem' }}>
            <ShieldCheck size={22} style={{ color: 'var(--color-primary, #2563eb)' }} />
            <h2 style={{ fontSize: 'var(--font-size-xl, 1.25rem)', fontWeight: 800, margin: 0 }}>
              Field Work Resolution & Evidence
            </h2>
          </div>
          <div style={{ fontSize: 'var(--font-size-xs, 0.75rem)', color: 'var(--color-text-secondary, #64748b)' }}>
            Official field work record submitted by assigned municipal operational crew.
          </div>
        </div>

        {/* Verification Status Badge */}
        <div>
          {isVerified ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                backgroundColor: 'rgba(22, 163, 74, 0.12)',
                color: '#16a34a',
                border: '1px solid rgba(22, 163, 74, 0.3)',
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.8rem',
                fontWeight: 700
              }}
            >
              <CheckCircle2 size={15} />
              <span>Verified by Supervisor</span>
            </span>
          ) : verificationStatus === 'rejected_by_supervisor' ? (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                backgroundColor: 'rgba(220, 38, 38, 0.12)',
                color: '#dc2626',
                border: '1px solid rgba(220, 38, 38, 0.3)',
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.8rem',
                fontWeight: 700
              }}
            >
              <AlertTriangle size={15} />
              <span>Rework Required by Supervisor</span>
            </span>
          ) : (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                backgroundColor: 'rgba(217, 119, 6, 0.12)',
                color: '#d97706',
                border: '1px solid rgba(217, 119, 6, 0.3)',
                padding: '0.35rem 0.75rem',
                borderRadius: '9999px',
                fontSize: '0.8rem',
                fontWeight: 700
              }}
            >
              <Clock size={15} />
              <span>Pending Supervisor Verification</span>
            </span>
          )}
        </div>
      </div>

      {/* Field Work Summary */}
      <div style={{ marginBottom: '1.5rem' }}>
        <h4 style={{ fontSize: 'var(--font-size-sm, 0.875rem)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.5rem' }}>
          Work Completion Summary
        </h4>
        <div
          style={{
            backgroundColor: 'var(--color-surface-muted, #f8fafc)',
            padding: '1rem',
            borderRadius: 'var(--radius-md, 8px)',
            border: '1px solid var(--color-border, #e2e8f0)',
            fontSize: 'var(--font-size-sm, 0.875rem)',
            lineHeight: 1.6,
            color: 'var(--color-text-primary, #1e293b)'
          }}
        >
          {summary || 'Field work completed in accordance with municipal dispatch instructions.'}
        </div>
        {verifiedAt && (
          <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', marginTop: '0.4rem', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
            <Clock size={13} />
            <span>Verified on {new Date(verifiedAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' })}</span>
          </div>
        )}
      </div>

      {/* Before / After Evidence Gallery */}
      <div style={{ marginBottom: '1.75rem' }}>
        <h4 style={{ fontSize: 'var(--font-size-sm, 0.875rem)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.75rem' }}>
          Field Photographic Evidence (Before & After)
        </h4>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem' }}>
          {/* Before Images */}
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--color-surface-muted, #f8fafc)',
              borderRadius: 'var(--radius-md, 8px)',
              border: '1px solid var(--color-border, #e2e8f0)'
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#b45309', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <ImageIcon size={15} />
              <span>BEFORE Work ({beforeImages.length})</span>
            </div>
            {beforeImages.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.5rem' }}>
                {beforeImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage({ url: img.url, name: `Before Evidence ${idx + 1}` })}
                    style={{
                      border: '1px solid var(--color-border, #e2e8f0)',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      padding: 0,
                      background: 'none',
                      cursor: 'pointer',
                      height: '110px'
                    }}
                    title="Click to view full size"
                  >
                    <AuthenticatedImage
                      src={img.url}
                      alt={`Before work photo ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', fontStyle: 'italic', padding: '1rem 0' }}>
                No initial before photos attached.
              </div>
            )}
          </div>

          {/* After Images */}
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--color-surface-muted, #f8fafc)',
              borderRadius: 'var(--radius-md, 8px)',
              border: '1px solid var(--color-border, #e2e8f0)'
            }}
          >
            <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#15803d', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <CheckCircle2 size={15} />
              <span>AFTER Work ({afterImages.length})</span>
            </div>
            {afterImages.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))', gap: '0.5rem' }}>
                {afterImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage({ url: img.url, name: `After Evidence ${idx + 1}` })}
                    style={{
                      border: '1px solid var(--color-border, #e2e8f0)',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      padding: 0,
                      background: 'none',
                      cursor: 'pointer',
                      height: '110px'
                    }}
                    title="Click to view full size"
                  >
                    <AuthenticatedImage
                      src={img.url}
                      alt={`After work photo ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </button>
                ))}
              </div>
            ) : (
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', fontStyle: 'italic', padding: '1rem 0' }}>
                No completion after photos attached.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Citizen Resolution Lifecycle State Panels */}
      {isConfirmed && (
        <div
          style={{
            backgroundColor: 'rgba(22, 163, 74, 0.08)',
            border: '1px solid rgba(22, 163, 74, 0.3)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '1.25rem',
            marginTop: '1.25rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#16a34a', fontWeight: 700, marginBottom: '0.5rem' }}>
            <CheckCircle2 size={20} />
            <span style={{ fontSize: '1rem' }}>Resolution Confirmed & Officially Closed</span>
          </div>
          <div style={{ fontSize: 'var(--font-size-sm, 0.875rem)', color: 'var(--color-text-primary, #1e293b)' }}>
            Thank you! You verified that this civic issue was resolved to your satisfaction.
          </div>
          {citizenFeedback.feedbackRating && (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', marginTop: '0.75rem' }}>
              <span style={{ fontSize: '0.8rem', fontWeight: 600, color: 'var(--color-text-secondary, #64748b)' }}>Citizen Rating:</span>
              <div style={{ display: 'flex', gap: '2px' }}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Star
                    key={star}
                    size={16}
                    style={{
                      fill: star <= citizenFeedback.feedbackRating ? '#eab308' : 'none',
                      color: star <= citizenFeedback.feedbackRating ? '#eab308' : '#cbd5e1'
                    }}
                  />
                ))}
              </div>
            </div>
          )}
          {citizenFeedback.respondedAt && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', marginTop: '0.35rem' }}>
              Confirmed on {new Date(citizenFeedback.respondedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}
            </div>
          )}
        </div>
      )}

      {isDisputed && (
        <div
          style={{
            backgroundColor: 'rgba(217, 119, 6, 0.08)',
            border: '1px solid rgba(217, 119, 6, 0.3)',
            borderRadius: 'var(--radius-md, 8px)',
            padding: '1.25rem',
            marginTop: '1.25rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#d97706', fontWeight: 700, marginBottom: '0.5rem' }}>
            <AlertTriangle size={20} />
            <span style={{ fontSize: '1rem' }}>Resolution Disputed — Returned to Municipal Investigation</span>
          </div>
          <div style={{ fontSize: 'var(--font-size-sm, 0.875rem)', color: 'var(--color-text-primary, #1e293b)' }}>
            You reported that this issue was not adequately fixed. Municipal authorities have been notified for re-investigation.
          </div>
          {citizenFeedback.disputeReason && (
            <div style={{ marginTop: '0.75rem', padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid rgba(217, 119, 6, 0.2)', fontSize: '0.85rem' }}>
              <strong>Your Dispute Note:</strong> {citizenFeedback.disputeReason}
            </div>
          )}
          {citizenFeedback.respondedAt && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', marginTop: '0.4rem' }}>
              Disputed on {new Date(citizenFeedback.respondedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}
            </div>
          )}
        </div>
      )}

      {/* Citizen Action Section: Pending Decision */}
      {isPendingFeedback && isOwner && (
        <div
          style={{
            marginTop: '1.5rem',
            paddingTop: '1.5rem',
            borderTop: '1px solid var(--color-border, #e2e8f0)'
          }}
        >
          <div style={{ marginBottom: '1rem' }}>
            <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 0.25rem 0' }}>
              Citizen Verification & Acceptance
            </h4>
            <p style={{ fontSize: 'var(--font-size-sm, 0.875rem)', color: 'var(--color-text-secondary, #64748b)', margin: 0 }}>
              Please review the photographic evidence above. If the problem has been solved, confirm resolution to officially close this ticket. If the work is incomplete or unsatisfactory, dispute it to return the ticket for re-investigation.
            </p>
          </div>

          {errorMessage && (
            <div
              style={{
                padding: '0.75rem',
                backgroundColor: 'rgba(220, 38, 38, 0.08)',
                color: '#dc2626',
                borderRadius: '6px',
                fontSize: '0.85rem',
                marginBottom: '1rem',
                border: '1px solid rgba(220, 38, 38, 0.2)'
              }}
            >
              {errorMessage}
            </div>
          )}

          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap' }}>
            <Button
              variant="primary"
              onClick={() => {
                setErrorMessage(null);
                setShowConfirmModal(true);
              }}
              icon={CheckCircle2}
              style={{ minHeight: '44px', minWidth: '160px' }}
            >
              Confirm Resolution
            </Button>

            <Button
              variant="outline"
              onClick={() => {
                setErrorMessage(null);
                setShowDisputeModal(true);
              }}
              icon={AlertTriangle}
              style={{
                minHeight: '44px',
                minWidth: '160px',
                color: 'var(--color-warning, #d97706)',
                borderColor: 'var(--color-warning, #d97706)'
              }}
            >
              Dispute Resolution
            </Button>
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => !isSubmitting && setShowConfirmModal(false)}
        >
          <div className="vision-modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <CheckCircle2 size={20} style={{ color: '#16a34a' }} />
                <span>Confirm Resolution</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowConfirmModal(false)}
                disabled={isSubmitting}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirm}>
              <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary, #64748b)', marginBottom: '1.25rem' }}>
                Confirming resolution will officially mark this issue as <strong>Closed</strong>. You can optionally rate the quality of the repair.
              </p>

              {/* Star Rating Selection */}
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.5rem' }}>
                  Satisfaction Rating
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setFeedbackRating(star)}
                      style={{
                        background: 'none',
                        border: 'none',
                        cursor: 'pointer',
                        padding: '4px',
                        minWidth: '44px',
                        minHeight: '44px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                      aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                    >
                      <Star
                        size={28}
                        style={{
                          fill: star <= feedbackRating ? '#eab308' : 'none',
                          color: star <= feedbackRating ? '#eab308' : '#cbd5e1',
                          transition: 'all 0.15s ease'
                        }}
                      />
                    </button>
                  ))}
                  <span style={{ fontSize: '0.85rem', fontWeight: 600, marginLeft: '0.5rem', color: 'var(--color-text-primary, #1e293b)' }}>
                    {feedbackRating === 5 && 'Excellent'}
                    {feedbackRating === 4 && 'Good'}
                    {feedbackRating === 3 && 'Average'}
                    {feedbackRating === 2 && 'Poor'}
                    {feedbackRating === 1 && 'Very Poor'}
                  </span>
                </div>
              </div>

              {/* Optional Comments */}
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.5rem' }}>
                  Comments / Feedback (Optional)
                </label>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  maxLength={2000}
                  rows={3}
                  placeholder="Share any additional feedback for the municipal field team..."
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md, 8px)',
                    border: '1px solid var(--color-border, #e2e8f0)',
                    fontSize: '0.875rem',
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {errorMessage && (
                <div style={{ padding: '0.5rem 0.75rem', backgroundColor: 'rgba(220, 38, 38, 0.08)', color: '#dc2626', borderRadius: '6px', fontSize: '0.8rem', marginBottom: '1rem' }}>
                  {errorMessage}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowConfirmModal(false)}
                  disabled={isSubmitting}
                  style={{ minHeight: '44px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting}
                  style={{ minHeight: '44px', minWidth: '150px' }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Confirming...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Confirm & Close</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Dispute Modal */}
      {showDisputeModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => !isSubmitting && setShowDisputeModal(false)}
        >
          <div className="vision-modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#d97706' }}>
                <AlertTriangle size={20} />
                <span>Dispute Resolution</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowDisputeModal(false)}
                disabled={isSubmitting}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleDispute}>
              <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary, #64748b)', marginBottom: '1.25rem' }}>
                Disputing this resolution will return the ticket to municipal officers under <strong>Investigating</strong> status for re-assessment.
              </p>

              <div style={{ marginBottom: '1.5rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)' }}>
                    Reason for Dispute <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <span style={{ fontSize: '0.75rem', color: disputeReason.trim().length < 10 ? '#dc2626' : 'var(--color-text-muted, #94a3b8)' }}>
                    {disputeReason.trim().length}/2000 (min 10)
                  </span>
                </div>
                <textarea
                  value={disputeReason}
                  onChange={(e) => setDisputeReason(e.target.value)}
                  maxLength={2000}
                  rows={4}
                  required
                  placeholder="Explain why this issue is not adequately resolved (e.g. pothole only partially filled, garbage still present)..."
                  style={{
                    width: '100%',
                    padding: '0.75rem',
                    borderRadius: 'var(--radius-md, 8px)',
                    border: '1px solid var(--color-border, #e2e8f0)',
                    fontSize: '0.875rem',
                    fontFamily: 'inherit',
                    resize: 'vertical',
                    boxSizing: 'border-box'
                  }}
                />
              </div>

              {errorMessage && (
                <div style={{ padding: '0.5rem 0.75rem', backgroundColor: 'rgba(220, 38, 38, 0.08)', color: '#dc2626', borderRadius: '6px', fontSize: '0.8rem', marginBottom: '1rem' }}>
                  {errorMessage}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setShowDisputeModal(false)}
                  disabled={isSubmitting}
                  style={{ minHeight: '44px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting || disputeReason.trim().length < 10}
                  style={{ minHeight: '44px', minWidth: '150px', backgroundColor: '#d97706', borderColor: '#d97706' }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Submit Dispute</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Lightbox / Full Size Photo Modal */}
      {selectedImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => setSelectedImage(null)}
        >
          <div className="vision-modal-content" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                borderBottom: '1px solid var(--color-border, #e2e8f0)',
                backgroundColor: 'var(--color-surface-muted, #f8fafc)',
                gap: '0.75rem'
              }}
            >
              <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text, #1e293b)' }}>
                {selectedImage.name}
              </span>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                className="vision-modal-close-btn"
                aria-label="Close image preview"
              >
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '0.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundColor: '#000000' }}>
              <AuthenticatedImage
                src={selectedImage.url}
                alt={selectedImage.name}
                style={{
                  maxWidth: '100%',
                  maxHeight: 'calc(80vh - 60px)',
                  objectFit: 'contain',
                  display: 'block'
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
