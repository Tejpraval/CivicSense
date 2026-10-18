import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { resolutionService } from '../../services/resolutionService';
import { ROUTES } from '../../constants/routes';
import { getResolutionVerificationMeta } from '../../constants/resolutionStatus';
import CategoryBadge from '../../components/common/CategoryBadge';
import IncidentPriorityBadge from '../../components/incidents/IncidentPriorityBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import AuthenticatedImage from '../../components/common/AuthenticatedImage';
import VisionAdvisoryPanel from '../../components/supervisor/VisionAdvisoryPanel';
import SupervisorDecisionModal from '../../components/supervisor/SupervisorDecisionModal';
import { useAuth } from '../../context/AuthContext';
import {
  ArrowLeft,
  MapPin,
  Clock,
  User,
  CheckCircle2,
  AlertTriangle,
  FileText,
  Image as ImageIcon,
  History,
  ShieldCheck,
  RefreshCw,
  X
} from 'lucide-react';

export default function SupervisorVerificationDetail() {
  const { id: resolutionId } = useParams();
  const { user } = useAuth();

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);
  const [modalMode, setModalMode] = useState(null); // 'verify' | 'reject' | null
  const [lightboxImage, setLightboxImage] = useState(null);

  const fetchDetail = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await resolutionService.getResolution(resolutionId);
      setData(result);
    } catch (err) {
      setError(err.message || 'Failed to load resolution details.');
    } finally {
      setLoading(false);
    }
  }, [resolutionId]);

  useEffect(() => {
    fetchDetail();
  }, [fetchDetail]);

  const handleDecisionSubmitted = () => {
    setActionSuccess(
      modalMode === 'verify'
        ? 'Resolution successfully verified! Incident marked as Resolved.'
        : 'Resolution rejected. Assignment dispatched back to field worker for rework.'
    );
    fetchDetail();
  };

  const handleAnalysisUpdated = (updatedAssistance) => {
    if (data?.resolution) {
      setData((prev) => ({
        ...prev,
        resolution: {
          ...prev.resolution,
          aiVerificationAssistance: updatedAssistance
        }
      }));
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ padding: '4rem 1rem' }}>
        <LoadingSpinner message="Loading verification details..." />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="container" style={{ padding: '2rem 1rem', maxWidth: 'var(--container-max-width)' }}>
        <div style={{ marginBottom: '1.5rem' }}>
          <Link to={ROUTES.SUPERVISOR_VERIFICATIONS} className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
            <span>Back to Queue</span>
          </Link>
        </div>
        <ErrorAlert message={error} />
      </div>
    );
  }

  if (!data?.resolution) return null;

  const { resolution, incident, assignment } = data;

  const {
    summary,
    beforeImages = [],
    afterImages = [],
    currentCycle = 1,
    verificationStatus = 'pending_supervisor',
    verifiedBy,
    verifiedAt,
    verificationNotes,
    submissionHistory = [],
    aiVerificationAssistance,
    submittedBy,
    createdAt
  } = resolution;

  const statusMeta = getResolutionVerificationMeta(verificationStatus);
  const isPendingVerification = verificationStatus === 'pending_supervisor';
  const isVerified = verificationStatus === 'verified';
  const isRejected = verificationStatus === 'rejected_by_supervisor';

  const currentUserId = (user?._id || user?.id || user?.userId || '').toString();
  const submitterId = (submittedBy?._id || submittedBy || '').toString();
  const assignedWorkerId = (assignment?.assignedWorkerId?._id || assignment?.assignedWorkerId || '').toString();
  const isSubmitterOrWorker = Boolean(
    currentUserId && (currentUserId === submitterId || currentUserId === assignedWorkerId)
  );

  const incidentTitle = incident?.title || 'Civic Incident';
  const incidentRef = incident?.referenceId || null;
  const category = incident?.category || 'General';
  const priority = incident?.priority || assignment?.priority || 'medium';
  const address = incident?.location?.address || 'Location provided in ticket';
  const department = assignment?.department || incident?.assignedDepartment || 'Municipal Operations';
  const workerName = submittedBy?.name || 'Field Technician';
  const workerEmail = submittedBy?.email || '';

  return (
    <div className="container" style={{ padding: '2rem 1rem', maxWidth: 'var(--container-max-width)' }}>
      {/* Top Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem' }}>
        <Link
          to={ROUTES.SUPERVISOR_VERIFICATIONS}
          className="btn btn-secondary btn-sm"
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <ArrowLeft size={16} />
          <span>Back to Verification Queue</span>
        </Link>

        <button
          type="button"
          onClick={fetchDetail}
          disabled={loading}
          className="btn btn-outline btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Success Notification */}
      {actionSuccess && (
        <div
          style={{
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--color-success-bg)',
            color: 'var(--color-success)',
            border: '1px solid var(--color-success-border)',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-sm)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          <CheckCircle2 size={18} />
          <span>{actionSuccess}</span>
        </div>
      )}

      {error && (
        <div style={{ marginBottom: '1.5rem' }}>
          <ErrorAlert message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {/* Verification Status Banner */}
      <div
        className="card"
        style={{
          padding: '1.5rem',
          borderRadius: 'var(--radius-lg)',
          border: isVerified
            ? '2px solid var(--color-success)'
            : isRejected
            ? '2px solid var(--color-danger)'
            : '2px solid var(--color-warning)',
          backgroundColor: isVerified
            ? 'var(--color-success-bg)'
            : isRejected
            ? 'var(--color-danger-bg)'
            : 'var(--color-warning-bg)',
          marginBottom: '1.75rem',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.25rem' }}>
            {isVerified ? (
              <CheckCircle2 size={22} style={{ color: 'var(--color-success)' }} />
            ) : isRejected ? (
              <AlertTriangle size={22} style={{ color: 'var(--color-danger)' }} />
            ) : (
              <Clock size={22} style={{ color: 'var(--color-warning)' }} />
            )}
            <h3 style={{ fontSize: '1.125rem', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)' }}>
              Verification Status: {statusMeta.label}
            </h3>
          </div>

          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', lineHeight: 1.4 }}>
            {isVerified ? (
              <span>
                Verified on {verifiedAt ? new Date(verifiedAt).toLocaleString() : 'recently'}
                {verifiedBy?.name ? ` by ${verifiedBy.name}` : ''}. Incident marked as Resolved.
              </span>
            ) : isRejected ? (
              <span>
                Rejected and dispatched back for on-site rework. Work order status is currently Rework Required.
              </span>
            ) : (
              <span>
                Work completion submitted on {new Date(createdAt).toLocaleString()}. Awaiting municipal supervisor decision.
              </span>
            )}
          </div>

          {verificationNotes && (
            <div
              style={{
                marginTop: '0.5rem',
                padding: '0.5rem 0.75rem',
                backgroundColor: 'var(--color-surface)',
                borderRadius: 'var(--radius-sm)',
                border: '1px solid var(--color-border)',
                fontSize: 'var(--font-size-xs)'
              }}
            >
              <strong>{isVerified ? 'Verification Notes:' : 'Rejection Reason:'}</strong> {verificationNotes}
            </div>
          )}
        </div>

        {/* Verification Action Buttons (when pending) */}
        {isPendingVerification && (
          isSubmitterOrWorker ? (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-warning-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-warning)',
                fontSize: 'var(--font-size-xs)',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                maxWidth: '420px'
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0 }} />
              <span>Anti-Self-Verification Policy: You submitted or worked on this repair order. A different municipal supervisor or administrator must verify this resolution.</span>
            </div>
          ) : (
            <div className="supervisor-action-buttons">
              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setModalMode('verify')}
                style={{
                  minHeight: '44px',
                  minWidth: '150px',
                  backgroundColor: 'var(--color-success)',
                  borderColor: 'var(--color-success)'
                }}
              >
                <CheckCircle2 size={16} />
                <span>Verify Resolution</span>
              </button>

              <button
                type="button"
                className="btn btn-danger"
                onClick={() => setModalMode('reject')}
                style={{ minHeight: '44px', minWidth: '150px' }}
              >
                <AlertTriangle size={16} />
                <span>Request Rework</span>
              </button>
            </div>
          )
        )}
      </div>

      {/* Incident & Assignment Summary Card */}
      <div
        className="card"
        style={{
          padding: '1.5rem',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--color-border)',
          marginBottom: '1.5rem',
          boxShadow: 'var(--shadow-sm)'
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.4rem' }}>
              {incidentRef && (
                <span className="text-break-ref" style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, color: 'var(--color-primary)', fontFamily: 'monospace' }}>
                  {incidentRef}
                </span>
              )}
              {assignment?.assignmentReferenceId && (
                <span className="text-break-ref" style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                  ({assignment.assignmentReferenceId})
                </span>
              )}
              <CategoryBadge category={category} size="md" />
            </div>
            <h2 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>
              {incidentTitle}
            </h2>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <IncidentPriorityBadge priority={priority} size="md" />
            {currentCycle > 1 && (
              <span
                className="badge"
                style={{
                  backgroundColor: 'var(--color-warning-bg)',
                  color: 'var(--color-warning)',
                  border: '1px solid var(--color-warning-border)',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700
                }}
              >
                Submission Cycle {currentCycle}
              </span>
            )}
          </div>
        </div>

        {/* Info Grid */}
        <div className="field-detail-strip">
          <div>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>Department</span>
            <strong style={{ color: 'var(--color-text-primary)', fontSize: 'var(--font-size-sm)' }}>{department}</strong>
          </div>

          <div>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>Location / Address</span>
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.3rem' }}>
              <MapPin size={14} style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: '2px' }} />
              <strong style={{ color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>{address}</strong>
            </div>
          </div>

          <div>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>Field Technician</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
              <User size={14} style={{ color: 'var(--color-text-muted)' }} />
              <strong style={{ color: 'var(--color-text-primary)' }}>{workerName}</strong>
            </div>
            {workerEmail && <span className="text-break-ref" style={{ color: 'var(--color-text-muted)' }}>{workerEmail}</span>}
          </div>

          <div>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>Submitted At</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <Clock size={14} style={{ color: 'var(--color-text-muted)' }} />
              <span style={{ color: 'var(--color-text-primary)' }}>{new Date(createdAt).toLocaleString()}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Field Worker Summary & Work Order Instructions */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '1.25rem', marginBottom: '1.75rem' }}>
        {/* Work Completion Notes */}
        <div
          className="card"
          style={{
            padding: '1.25rem',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-border)'
          }}
        >
          <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, textTransform: 'uppercase', color: 'var(--color-text-secondary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <FileText size={16} />
            <span>Field Work Completion Notes</span>
          </h4>
          <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', lineHeight: 1.6, color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>
            {summary || 'No written summary provided by field technician.'}
          </p>
        </div>

        {/* Original Dispatch Instructions */}
        <div
          className="card"
          style={{
            padding: '1.25rem',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-border)'
          }}
        >
          <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, textTransform: 'uppercase', color: 'var(--color-text-secondary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <ShieldCheck size={16} />
            <span>Dispatcher Instructions</span>
          </h4>
          <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', lineHeight: 1.6, color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>
            {assignment?.instructions || 'Standard municipal field remediation protocol.'}
          </p>
        </div>
      </div>

      {/* Side-by-Side Before & After Photographic Evidence Gallery */}
      <div
        className="card"
        style={{
          padding: '1.5rem',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--color-border)',
          marginBottom: '1.75rem',
          boxShadow: 'var(--shadow-sm)'
        }}
      >
        <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: '0 0 1rem 0' }}>
          Photographic Evidence Review (Before & After)
        </h3>

        <div className="supervisor-evidence-gallery">
          {/* Before Photos */}
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)'
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 800, color: '#b45309', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <ImageIcon size={15} />
              <span>BEFORE Remediation ({beforeImages.length})</span>
            </div>

            {beforeImages.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '0.5rem' }}>
                {beforeImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setLightboxImage({ url: img.url, name: `Before Photo ${idx + 1}` })}
                    style={{
                      border: '1px solid var(--color-border)',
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
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontStyle: 'italic', padding: '1rem 0', textAlign: 'center' }}>
                No initial before photos attached to this resolution.
              </div>
            )}
          </div>

          {/* After Photos */}
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)'
            }}
          >
            <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 800, color: '#15803d', marginBottom: '0.75rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <CheckCircle2 size={15} />
              <span>AFTER Remediation ({afterImages.length})</span>
            </div>

            {afterImages.length > 0 ? (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(100px, 1fr))', gap: '0.5rem' }}>
                {afterImages.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setLightboxImage({ url: img.url, name: `After Photo ${idx + 1}` })}
                    style={{
                      border: '1px solid var(--color-border)',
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
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontStyle: 'italic', padding: '1rem 0', textAlign: 'center' }}>
                No completion after photos attached.
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Vision AI Advisory Panel */}
      <VisionAdvisoryPanel
        resolutionId={resolutionId}
        aiAssistance={aiVerificationAssistance}
        onAnalysisUpdated={handleAnalysisUpdated}
        disabled={!isPendingVerification}
      />

      {/* Submission History Timeline (For rework cycles) */}
      {submissionHistory.length > 0 && (
        <div
          className="card"
          style={{
            padding: '1.5rem',
            borderRadius: 'var(--radius-lg)',
            border: '1px solid var(--color-border)',
            marginBottom: '1.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
            <History size={18} style={{ color: 'var(--color-primary)' }} />
            <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0 }}>
              Prior Rework Cycles & Supervisor Decisions ({submissionHistory.length})
            </h3>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {submissionHistory.map((item, idx) => (
              <div
                key={idx}
                style={{
                  padding: '1rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  borderLeft: '4px solid var(--color-danger)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 800, color: 'var(--color-danger)' }}>
                    Cycle {item.cycle} &bull; Rejected by Supervisor
                  </span>
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                    {item.reviewedAt ? new Date(item.reviewedAt).toLocaleString() : ''}
                  </span>
                </div>

                <div style={{ fontSize: 'var(--font-size-xs)', marginBottom: '0.5rem' }}>
                  <strong>Supervisor Feedback:</strong> {item.rejectionReason}
                </div>

                {item.summary && (
                  <div style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)', fontStyle: 'italic', marginBottom: '0.5rem' }}>
                    Worker Summary: "{item.summary}"
                  </div>
                )}

                {/* Evidence thumbnails */}
                {((item.beforeImages && item.beforeImages.length > 0) || (item.afterImages && item.afterImages.length > 0)) && (
                  <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.5rem' }}>
                    {[...(item.beforeImages || []), ...(item.afterImages || [])].map((img, i) => (
                      <div key={i} style={{ width: '48px', height: '48px', borderRadius: '4px', overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                        <AuthenticatedImage src={img.url} alt={`History img ${i + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Decision Modal */}
      {modalMode && (
        <SupervisorDecisionModal
          resolutionId={resolutionId}
          mode={modalMode}
          incidentTitle={incidentTitle}
          isOpen={Boolean(modalMode)}
          onClose={() => setModalMode(null)}
          onDecisionSubmitted={handleDecisionSubmitted}
        />
      )}

      {/* Lightbox / Full Size Photo Modal */}
      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => setLightboxImage(null)}
        >
          <div className="vision-modal-content" onClick={(e) => e.stopPropagation()}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '0.75rem 1rem',
                borderBottom: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface-muted)',
                gap: '0.75rem'
              }}
            >
              <span style={{ fontSize: '0.875rem', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                {lightboxImage.name}
              </span>
              <button
                type="button"
                onClick={() => setLightboxImage(null)}
                className="vision-modal-close-btn"
                aria-label="Close image preview"
              >
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '0.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundColor: '#000000' }}>
              <AuthenticatedImage
                src={lightboxImage.url}
                alt={lightboxImage.name}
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
