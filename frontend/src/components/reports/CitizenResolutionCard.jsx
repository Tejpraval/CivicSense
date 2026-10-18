import React, { useState, useEffect } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  Star,
  Clock,
  ShieldCheck,
  Image as ImageIcon,
  X,
  Send,
  Loader2,
  KeyRound,
  RotateCcw,
  UploadCloud,
  Copy,
  Check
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
  const [showReopenModal, setShowReopenModal] = useState(false);
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [comments, setComments] = useState('');
  const [disputeReason, setDisputeReason] = useState('');
  const [reopenReason, setReopenReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);

  // OTP State for Repair Confirmation
  const [confirmationCode, setConfirmationCode] = useState(resolution?.confirmationCode || null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [otpRequested, setOtpRequested] = useState(false);
  const [isRequestingOtp, setIsRequestingOtp] = useState(false);
  const [otpCode, setOtpCode] = useState(resolution?.confirmationCode || '');
  const [otpMessage, setOtpMessage] = useState(null);
  const [devOtpCode, setDevOtpCode] = useState(resolution?.confirmationCode || null);
  const [isDevMode, setIsDevMode] = useState(false);
  const [smsUnavailable, setSmsUnavailable] = useState(false);

  // Photo attachments for Dispute and Reopening
  const [disputeImages, setDisputeImages] = useState([]);
  const [disputePreviews, setDisputePreviews] = useState([]);
  const [reopenImages, setReopenImages] = useState([]);
  const [reopenPreviews, setReopenPreviews] = useState([]);

  if (!resolution) return null;

  const {
    _id: resolutionId,
    summary,
    verificationStatus,
    verifiedAt,
    citizenFeedback = {},
    closureStatus = 'open',
    currentSubmission = {},
    beforeImages: legacyBefore = [],
    afterImages: legacyAfter = []
  } = resolution;

  const incident = resolution.incident || (typeof resolution.incidentId === 'object' ? resolution.incidentId : null);
  const reopenCount = incident?.reopenCount || 0;

  const beforeImages = currentSubmission.beforeImages || legacyBefore || [];
  const afterImages = currentSubmission.afterImages || legacyAfter || [];
  const isVerified = verificationStatus === 'verified';
  const isPendingFeedback = isVerified && closureStatus === 'open' && citizenFeedback.status === 'pending';
  const isConfirmed = citizenFeedback.status === 'confirmed' || closureStatus === 'closed';
  const isDisputed = citizenFeedback.status === 'disputed';
  const isReopened = citizenFeedback.status === 'reopened';

  // Synchronize confirmation code from resolution prop updates
  useEffect(() => {
    if (resolution?.confirmationCode) {
      setConfirmationCode(resolution.confirmationCode);
      setDevOtpCode(resolution.confirmationCode);
      setOtpCode(resolution.confirmationCode);
    }
  }, [resolution?.confirmationCode]);

  // Request Confirmation OTP Code
  const handleRequestOtp = async () => {
    setIsRequestingOtp(true);
    setErrorMessage(null);
    try {
      const res = await resolutionService.requestConfirmationOtp(resolutionId);
      const returnedCode =
        res.data?.confirmationCode ||
        res.confirmationCode ||
        res.data?.devOtpCode ||
        res.devOtpCode;

      if (returnedCode) {
        setConfirmationCode(returnedCode);
        setDevOtpCode(returnedCode);
        setOtpCode(returnedCode);
      }

      if (res.code === 'SMS_UNAVAILABLE') {
        setSmsUnavailable(true);
        setOtpMessage(res.message);
        setOtpRequested(true);
      } else if (res.success) {
        setOtpRequested(true);
        setOtpMessage(res.message);
        setIsDevMode(Boolean(res.data?.isDevMode || res.isDevMode));
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to request verification code.');
    } finally {
      setIsRequestingOtp(false);
    }
  };

  // Submit Confirmation (with OTP or direct authenticated)
  const handleConfirm = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSubmitting) return;

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await resolutionService.confirmResolution(resolutionId, {
        feedbackRating: feedbackRating || null,
        comments: comments.trim(),
        otpCode: otpCode.trim() || undefined
      });
      setShowConfirmModal(false);
      setOtpCode('');
      setOtpRequested(false);
      if (onResolutionUpdated) {
        onResolutionUpdated(res.resolution);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to confirm resolution. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Handle Photo selection for dispute/reopening
  const handleFileSelect = (e, type) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    const validFiles = [];
    const validPreviews = [];
    for (const file of files) {
      if (file.size > 5 * 1024 * 1024) {
        setErrorMessage(`File ${file.name} exceeds 5MB limit.`);
        continue;
      }
      validFiles.push(file);
      validPreviews.push(URL.createObjectURL(file));
    }

    if (type === 'dispute') {
      const combined = [...disputeImages, ...validFiles].slice(0, 3);
      const combinedPreviews = [...disputePreviews, ...validPreviews].slice(0, 3);
      setDisputeImages(combined);
      setDisputePreviews(combinedPreviews);
    } else {
      const combined = [...reopenImages, ...validFiles].slice(0, 3);
      const combinedPreviews = [...reopenPreviews, ...validPreviews].slice(0, 3);
      setReopenImages(combined);
      setReopenPreviews(combinedPreviews);
    }
  };

  const removeImage = (index, type) => {
    if (type === 'dispute') {
      setDisputeImages((prev) => prev.filter((_, i) => i !== index));
      setDisputePreviews((prev) => prev.filter((_, i) => i !== index));
    } else {
      setReopenImages((prev) => prev.filter((_, i) => i !== index));
      setReopenPreviews((prev) => prev.filter((_, i) => i !== index));
    }
  };

  // Submit Dispute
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
        disputeReason: disputeReason.trim(),
        images: disputeImages
      });
      setShowDisputeModal(false);
      setDisputeReason('');
      setDisputeImages([]);
      setDisputePreviews([]);
      if (onResolutionUpdated) {
        onResolutionUpdated(res.resolution);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to submit dispute. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  // Submit Reopening
  const handleReopen = async (e) => {
    e.preventDefault();
    if (isSubmitting) return;

    if (!reopenReason.trim() || reopenReason.trim().length < 10) {
      setErrorMessage('Reopening reason must be at least 10 characters long.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage(null);
    try {
      const res = await resolutionService.reopenResolution(resolutionId, {
        reopenReason: reopenReason.trim(),
        images: reopenImages
      });
      setShowReopenModal(false);
      setReopenReason('');
      setReopenImages([]);
      setReopenPreviews([]);
      if (onResolutionUpdated) {
        onResolutionUpdated(res.resolution);
      }
    } catch (err) {
      setErrorMessage(err.message || 'Failed to reopen resolution. Please try again.');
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
        border: isReopened
          ? '2px solid var(--color-warning, #d97706)'
          : isConfirmed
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
          {isReopened ? (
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
              <RotateCcw size={15} />
              <span>Under Re-investigation</span>
            </span>
          ) : isVerified ? (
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

      {/* Reopened State Panel */}
      {isReopened && (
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
            <RotateCcw size={20} />
            <span style={{ fontSize: '1rem' }}>Ticket Reopened — Returned to Municipal Investigation</span>
          </div>
          <div style={{ fontSize: 'var(--font-size-sm, 0.875rem)', color: 'var(--color-text-primary, #1e293b)' }}>
            You reported recurring or unaddressed issues. Municipal operations and supervisory staff have been notified for re-assessment.
          </div>
          {citizenFeedback.disputeReason && (
            <div style={{ marginTop: '0.75rem', padding: '0.75rem', backgroundColor: '#ffffff', borderRadius: '6px', border: '1px solid rgba(217, 119, 6, 0.2)', fontSize: '0.85rem' }}>
              <strong>Reopening Reason:</strong> {citizenFeedback.disputeReason}
            </div>
          )}
          {citizenFeedback.reopeningEvidence?.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', marginBottom: '0.5rem' }}>
                Attached Reopening Evidence ({citizenFeedback.reopeningEvidence.length})
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {citizenFeedback.reopeningEvidence.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage({ url: img.url, name: `Reopening Evidence ${idx + 1}` })}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      padding: 0,
                      background: 'none',
                      cursor: 'pointer',
                      height: '80px',
                      width: '80px'
                    }}
                    title="Click to view full size"
                  >
                    <AuthenticatedImage
                      src={img.url}
                      alt={`Reopening evidence ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
          {citizenFeedback.respondedAt && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', marginTop: '0.4rem' }}>
              Reopened on {new Date(citizenFeedback.respondedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}
            </div>
          )}
        </div>
      )}

      {/* Confirmed State Panel */}
      {isConfirmed && !isReopened && (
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
          {citizenFeedback.comments && (
            <div style={{ marginTop: '0.5rem', fontSize: '0.85rem', color: '#334155' }}>
              <strong>Your Feedback:</strong> {citizenFeedback.comments}
            </div>
          )}
          {citizenFeedback.confirmationMethod && (
            <div style={{ fontSize: '0.75rem', color: '#64748b', marginTop: '0.25rem' }}>
              Confirmation method: {citizenFeedback.confirmationMethod === 'otp_verified' ? 'Verified by SMS OTP' : citizenFeedback.confirmationMethod === 'demo_otp' ? 'Verified via Demo OTP' : 'Authenticated Citizen Account'}
            </div>
          )}
          {citizenFeedback.respondedAt && (
            <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted, #94a3b8)', marginTop: '0.35rem' }}>
              Confirmed on {new Date(citizenFeedback.respondedAt).toLocaleDateString(undefined, { dateStyle: 'long' })}
            </div>
          )}

          {/* Controlled Reopening Trigger */}
          {isOwner && (
            <div style={{ marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid rgba(22, 163, 74, 0.2)' }}>
              {reopenCount < 3 ? (
                <Button
                  variant="outline"
                  onClick={() => {
                    setErrorMessage(null);
                    setShowReopenModal(true);
                  }}
                  icon={RotateCcw}
                  style={{
                    color: '#d97706',
                    borderColor: '#d97706',
                    minHeight: '40px',
                    fontSize: '0.85rem'
                  }}
                >
                  Report Recurring Defect / Request Reopening
                </Button>
              ) : (
                <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  Maximum reopening limit reached (3). For recurring concerns, please contact municipal authorities or submit a new report.
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Disputed State Panel */}
      {isDisputed && !isReopened && (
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
          {citizenFeedback.reopeningEvidence?.length > 0 && (
            <div style={{ marginTop: '1rem' }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: '#64748b', marginBottom: '0.5rem' }}>
                Attached Evidence ({citizenFeedback.reopeningEvidence.length})
              </div>
              <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                {citizenFeedback.reopeningEvidence.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setSelectedImage({ url: img.url, name: `Dispute Evidence ${idx + 1}` })}
                    style={{
                      border: '1px solid #e2e8f0',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      padding: 0,
                      background: 'none',
                      cursor: 'pointer',
                      height: '80px',
                      width: '80px'
                    }}
                    title="Click to view full size"
                  >
                    <AuthenticatedImage
                      src={img.url}
                      alt={`Dispute evidence ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                    />
                  </button>
                ))}
              </div>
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

          {/* On-Site Repair Confirmation Code Card */}
          <div
            style={{
              marginBottom: '1.25rem',
              padding: '1.25rem',
              backgroundColor: '#eff6ff',
              borderRadius: 'var(--radius-md, 8px)',
              border: '1.5px solid #bfdbfe'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#1d4ed8', fontWeight: 700, fontSize: '0.9rem' }}>
                <KeyRound size={18} />
                <span>On-Site Repair Confirmation Code</span>
              </div>
              {!confirmationCode && !devOtpCode && (
                <button
                  type="button"
                  onClick={handleRequestOtp}
                  disabled={isRequestingOtp}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #2563eb',
                    color: '#2563eb',
                    borderRadius: '4px',
                    padding: '0.25rem 0.6rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer'
                  }}
                >
                  {isRequestingOtp ? 'Generating...' : 'Get Confirmation Code'}
                </button>
              )}
            </div>

            <p style={{ margin: '0 0 0.75rem 0', fontSize: '0.825rem', color: '#334155', lineHeight: 1.45 }}>
              Please inspect the repaired site in person. Only share this 6-digit confirmation code with the municipal field worker after you have confirmed the repair was completed satisfactorily.
            </p>

            {(confirmationCode || devOtpCode) && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
                <code
                  style={{
                    fontSize: '1.4rem',
                    fontWeight: 800,
                    fontFamily: 'monospace',
                    letterSpacing: '0.25rem',
                    color: '#1e3a8a',
                    backgroundColor: '#ffffff',
                    padding: '0.35rem 0.85rem',
                    borderRadius: '6px',
                    border: '1.5px solid #93c5fd'
                  }}
                >
                  {confirmationCode || devOtpCode}
                </code>
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(confirmationCode || devOtpCode);
                    setCopiedCode(true);
                    setTimeout(() => setCopiedCode(false), 2000);
                  }}
                  style={{
                    background: '#ffffff',
                    border: '1px solid #93c5fd',
                    color: '#2563eb',
                    borderRadius: '6px',
                    padding: '0.35rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.25rem'
                  }}
                >
                  {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                  <span>{copiedCode ? 'Copied' : 'Copy Code'}</span>
                </button>
              </div>
            )}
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
                <span>Confirm Repair Resolution</span>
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
                Confirming resolution will officially mark this issue as <strong>Closed</strong>. You can rate repair quality and optionally verify via SMS code.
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
              <div style={{ marginBottom: '1.25rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.5rem' }}>
                  Comments / Feedback (Optional)
                </label>
                <textarea
                  value={comments}
                  onChange={(e) => setComments(e.target.value)}
                  maxLength={2000}
                  rows={2}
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

              {/* Repair Confirmation OTP Section */}
              <div
                style={{
                  marginBottom: '1.25rem',
                  padding: '1rem',
                  backgroundColor: 'var(--color-surface-muted, #f8fafc)',
                  borderRadius: 'var(--radius-md, 8px)',
                  border: '1px solid var(--color-border, #e2e8f0)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <KeyRound size={15} />
                    <span>Repair Confirmation Code (Optional)</span>
                  </label>
                  {!otpRequested && (
                    <button
                      type="button"
                      onClick={handleRequestOtp}
                      disabled={isRequestingOtp || isSubmitting}
                      style={{
                        background: 'none',
                        border: '1px solid var(--color-primary, #2563eb)',
                        color: 'var(--color-primary, #2563eb)',
                        borderRadius: '4px',
                        padding: '0.2rem 0.5rem',
                        fontSize: '0.75rem',
                        fontWeight: 600,
                        cursor: 'pointer'
                      }}
                    >
                      {isRequestingOtp ? 'Sending...' : 'Request Code via SMS'}
                    </button>
                  )}
                </div>

                {/* 6-Digit Repair Confirmation Code Banner */}
                {(confirmationCode || devOtpCode) && (
                  <div
                    style={{
                      padding: '0.85rem 1rem',
                      backgroundColor: 'rgba(37, 99, 235, 0.08)',
                      border: '1.5px solid rgba(37, 99, 235, 0.3)',
                      color: '#1e40af',
                      borderRadius: '8px',
                      fontSize: '0.85rem',
                      marginBottom: '0.85rem'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.35rem' }}>
                      <span style={{ fontWeight: 700, fontSize: '0.8rem', textTransform: 'uppercase', letterSpacing: '0.05rem', color: '#1d4ed8' }}>
                        Repair Confirmation Code
                      </span>
                      {isDevMode && (
                        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#047857', backgroundColor: 'rgba(16, 185, 129, 0.15)', padding: '0.1rem 0.4rem', borderRadius: '4px' }}>
                          DEMO MODE
                        </span>
                      )}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', margin: '0.5rem 0' }}>
                      <code style={{ fontSize: '1.35rem', fontWeight: 800, fontFamily: 'monospace', letterSpacing: '0.25rem', color: '#1e3a8a', backgroundColor: '#ffffff', padding: '0.25rem 0.75rem', borderRadius: '6px', border: '1px solid #bfdbfe' }}>
                        {confirmationCode || devOtpCode}
                      </code>
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(confirmationCode || devOtpCode);
                          setCopiedCode(true);
                          setTimeout(() => setCopiedCode(false), 2000);
                        }}
                        style={{
                          background: '#ffffff',
                          border: '1px solid #93c5fd',
                          color: '#2563eb',
                          borderRadius: '6px',
                          padding: '0.35rem 0.6rem',
                          fontSize: '0.75rem',
                          fontWeight: 600,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.25rem'
                        }}
                      >
                        {copiedCode ? <Check size={14} /> : <Copy size={14} />}
                        <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                      </button>
                    </div>
                    <div style={{ fontSize: '0.78rem', color: '#334155', lineHeight: 1.4 }}>
                      Inspect the repair on-site first. Share this 6-digit code with the field worker after inspecting the repair, or confirm directly below.
                    </div>
                  </div>
                )}

                {/* SMS Unavailable Notice */}
                {smsUnavailable && (
                  <div
                    style={{
                      padding: '0.5rem 0.75rem',
                      backgroundColor: 'rgba(100, 116, 139, 0.1)',
                      border: '1px solid rgba(100, 116, 139, 0.25)',
                      color: '#475569',
                      borderRadius: '6px',
                      fontSize: '0.8rem',
                      marginBottom: '0.75rem'
                    }}
                  >
                    SMS delivery is currently unavailable. Your 6-digit confirmation code is displayed above for on-site sharing with the field worker, or you may confirm directly using your citizen session.
                  </div>
                )}

                {otpMessage && !smsUnavailable && (
                  <div style={{ fontSize: '0.8rem', color: '#16a34a', marginBottom: '0.5rem' }}>
                    {otpMessage}
                  </div>
                )}

                {otpRequested && (
                  <div>
                    <input
                      type="text"
                      value={otpCode}
                      onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                      maxLength={6}
                      placeholder="Enter 6-digit confirmation code"
                      style={{
                        width: '100%',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '6px',
                        border: '1px solid var(--color-border, #e2e8f0)',
                        fontSize: '1rem',
                        letterSpacing: '0.25rem',
                        textAlign: 'center',
                        fontFamily: 'monospace',
                        boxSizing: 'border-box'
                      }}
                    />
                  </div>
                )}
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
                      <span>{otpCode ? 'Verify & Close' : 'Confirm & Close'}</span>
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

              <div style={{ marginBottom: '1.25rem' }}>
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
                  rows={3}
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

              {/* Dispute Photo Attachment */}
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.5rem' }}>
                  Attach Evidence Photos (Optional, max 3)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {disputePreviews.map((preview, idx) => (
                    <div key={idx} style={{ position: 'relative', width: '70px', height: '70px', borderRadius: '6px', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                      <img src={preview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <button
                        type="button"
                        onClick={() => removeImage(idx, 'dispute')}
                        style={{
                          position: 'absolute',
                          top: '2px',
                          right: '2px',
                          background: 'rgba(0,0,0,0.6)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '50%',
                          width: '18px',
                          height: '18px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  {disputeImages.length < 3 && (
                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '70px',
                        height: '70px',
                        border: '2px dashed #cbd5e1',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        color: '#64748b'
                      }}
                    >
                      <UploadCloud size={20} />
                      <span style={{ fontSize: '0.65rem', marginTop: '2px' }}>Upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(e) => handleFileSelect(e, 'dispute')}
                        style={{ display: 'none' }}
                      />
                    </label>
                  )}
                </div>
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

      {/* Controlled Reopening Modal */}
      {showReopenModal && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => !isSubmitting && setShowReopenModal(false)}
        >
          <div className="vision-modal-content" onClick={(e) => e.stopPropagation()} style={{ maxWidth: '520px', padding: '1.75rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem', color: '#d97706' }}>
                <RotateCcw size={20} />
                <span>Request Ticket Reopening</span>
              </h3>
              <button
                type="button"
                onClick={() => setShowReopenModal(false)}
                disabled={isSubmitting}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleReopen}>
              <p style={{ fontSize: '0.875rem', color: 'var(--color-text-secondary, #64748b)', marginBottom: '1.25rem' }}>
                If the reported defect has recurred or was not completely remedied, you may request reopening. This returns the incident to municipal operations under <strong>Investigating</strong> status.
              </p>

              <div style={{ marginBottom: '1.25rem' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
                  <label style={{ fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)' }}>
                    Reopening Reason <span style={{ color: '#dc2626' }}>*</span>
                  </label>
                  <span style={{ fontSize: '0.75rem', color: reopenReason.trim().length < 10 ? '#dc2626' : 'var(--color-text-muted, #94a3b8)' }}>
                    {reopenReason.trim().length}/2000 (min 10)
                  </span>
                </div>
                <textarea
                  value={reopenReason}
                  onChange={(e) => setReopenReason(e.target.value)}
                  maxLength={2000}
                  rows={3}
                  required
                  placeholder="Describe the recurrence or defect (e.g. road surface sank again after rain, water pipe leaking again)..."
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

              {/* Reopening Photo Attachment */}
              <div style={{ marginBottom: '1.5rem' }}>
                <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-secondary, #64748b)', marginBottom: '0.5rem' }}>
                  Attach Current Defect Photos (Optional, max 3)
                </label>
                <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', alignItems: 'center' }}>
                  {reopenPreviews.map((preview, idx) => (
                    <div key={idx} style={{ position: 'relative', width: '70px', height: '70px', borderRadius: '6px', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                      <img src={preview} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <button
                        type="button"
                        onClick={() => removeImage(idx, 'reopen')}
                        style={{
                          position: 'absolute',
                          top: '2px',
                          right: '2px',
                          background: 'rgba(0,0,0,0.6)',
                          color: '#ffffff',
                          border: 'none',
                          borderRadius: '50%',
                          width: '18px',
                          height: '18px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer'
                        }}
                      >
                        <X size={12} />
                      </button>
                    </div>
                  ))}
                  {reopenImages.length < 3 && (
                    <label
                      style={{
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        width: '70px',
                        height: '70px',
                        border: '2px dashed #cbd5e1',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        color: '#64748b'
                      }}
                    >
                      <UploadCloud size={20} />
                      <span style={{ fontSize: '0.65rem', marginTop: '2px' }}>Upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(e) => handleFileSelect(e, 'reopen')}
                        style={{ display: 'none' }}
                      />
                    </label>
                  )}
                </div>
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
                  onClick={() => setShowReopenModal(false)}
                  disabled={isSubmitting}
                  style={{ minHeight: '44px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={isSubmitting || reopenReason.trim().length < 10}
                  style={{ minHeight: '44px', minWidth: '150px', backgroundColor: '#d97706', borderColor: '#d97706' }}
                >
                  {isSubmitting ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Submitting...</span>
                    </>
                  ) : (
                    <>
                      <RotateCcw size={16} />
                      <span>Reopen Incident</span>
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
