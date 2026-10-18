import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { assignmentService } from '../../services/assignmentService';
import { resolutionService } from '../../services/resolutionService';
import { ROUTES } from '../../constants/routes';
import { getAssignmentStatusMeta } from '../../constants/assignmentStatus';
import CategoryBadge from '../../components/common/CategoryBadge';
import IncidentPriorityBadge from '../../components/incidents/IncidentPriorityBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import AuthenticatedImage from '../../components/common/AuthenticatedImage';
import FieldEvidenceUploader from '../../components/field/FieldEvidenceUploader';
import FieldSubmitResolutionModal from '../../components/field/FieldSubmitResolutionModal';
import {
  ArrowLeft,
  MapPin,
  User,
  AlertTriangle,
  CheckCircle2,
  Play,
  Send,
  Loader2,
  RefreshCw,
  FileText,
  Navigation,
  ExternalLink,
  KeyRound
} from 'lucide-react';
import { normalizeCoordinates, getDirectionsMapUrl, formatCoordinates } from '../../utils/mapUtils';

export default function FieldTaskDetail() {
  const { id: assignmentId } = useParams();

  const [assignment, setAssignment] = useState(null);
  const [resolution, setResolution] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [actionLoading, setActionLoading] = useState(false);
  const [actionMessage, setActionMessage] = useState(null);
  const [showSubmitModal, setShowSubmitModal] = useState(false);
  const [showCitizenCodeModal, setShowCitizenCodeModal] = useState(false);
  const [citizenOtpCode, setCitizenOtpCode] = useState('');
  const [workerConfirmNotes, setWorkerConfirmNotes] = useState('');
  const [confirmSubmitting, setConfirmSubmitting] = useState(false);
  const [confirmError, setConfirmError] = useState(null);

  const fetchTaskDetails = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const result = await assignmentService.getAssignment(assignmentId);
      setAssignment(result.assignment);
      setResolution(result.resolution);
    } catch (err) {
      setError(err.message || 'Failed to load assignment details.');
    } finally {
      setLoading(false);
    }
  }, [assignmentId]);

  useEffect(() => {
    fetchTaskDetails();
  }, [fetchTaskDetails]);

  // Handle Accept Work Order
  const handleAccept = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    setError(null);
    setActionMessage(null);
    try {
      const updated = await assignmentService.acceptAssignment(assignmentId);
      setAssignment(updated);
      setActionMessage('Work order accepted successfully. You can now start on-site work when ready.');
    } catch (err) {
      setError(err.message || 'Failed to accept work order.');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Start Work Execution
  const handleStart = async () => {
    if (actionLoading) return;
    setActionLoading(true);
    setError(null);
    setActionMessage(null);
    try {
      const updated = await assignmentService.startAssignment(assignmentId);
      setAssignment(updated);
      setActionMessage('On-site work started. You can now capture and upload photographic evidence.');
    } catch (err) {
      setError(err.message || 'Failed to start on-site work.');
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Evidence Upload callback
  const handleEvidenceUploaded = () => {
    fetchTaskDetails();
    setActionMessage('Evidence uploaded successfully.');
  };

  // Handle Resolution Submission callback
  const handleResolutionSubmitted = (result) => {
    if (result?.assignment) setAssignment(result.assignment);
    if (result?.resolution) setResolution(result.resolution);
    setActionMessage('Work completed and resolution submitted for supervisor verification.');
    fetchTaskDetails();
  };

  // Handle Worker Confirm with Citizen Code
  const handleWorkerConfirmWithCitizenCode = async (e) => {
    e.preventDefault();
    if (!citizenOtpCode || !citizenOtpCode.trim()) {
      setConfirmError('Please enter the 6-digit confirmation code provided by the citizen.');
      return;
    }
    setConfirmSubmitting(true);
    setConfirmError(null);
    try {
      await resolutionService.workerConfirmResolution(resolution._id, {
        otpCode: citizenOtpCode.trim(),
        comments: workerConfirmNotes.trim() || 'Confirmed on-site with citizen-presented code'
      });
      setShowCitizenCodeModal(false);
      setCitizenOtpCode('');
      setWorkerConfirmNotes('');
      setActionMessage('Repair confirmed and work order closed using citizen verification code!');
      fetchTaskDetails();
    } catch (err) {
      setConfirmError(err.message || 'Failed to confirm resolution with code.');
    } finally {
      setConfirmSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="container" style={{ padding: '4rem 1rem' }}>
        <LoadingSpinner message="Loading task details..." />
      </div>
    );
  }

  if (error && !assignment) {
    return (
      <div className="container" style={{ padding: '2rem 1rem', maxWidth: 'var(--container-max-width)' }}>
        <div style={{ marginBottom: '1.5rem' }}>
          <Link to={ROUTES.FIELD_TASKS} className="btn btn-secondary btn-sm">
            <ArrowLeft size={16} />
            <span>Back to Tasks</span>
          </Link>
        </div>
        <ErrorAlert message={error} />
      </div>
    );
  }

  if (!assignment) return null;

  const {
    assignmentReferenceId,
    incidentId,
    department,
    priority = 'medium',
    status = 'assigned',
    instructions,
    scheduledDate,
    dueDate,
    assignedBy,
    acceptedAt,
    completedAt,
    evidenceDraft = { beforeImages: [], afterImages: [] },
    createdAt
  } = assignment;

  const statusMeta = getAssignmentStatusMeta(status);
  const incidentTitle = incidentId?.title || 'Civic Incident Work Order';
  const incidentRef = incidentId?.referenceId || null;
  const category = incidentId?.category || 'General';
  const address =
    (typeof incidentId?.location?.address === 'string' && incidentId.location.address.trim()) ||
    (typeof incidentId?.address === 'string' && incidentId.address.trim()) ||
    (typeof assignment?.location?.address === 'string' && assignment.location.address.trim()) ||
    'Location provided in task instructions';
  const normalizedCoords = normalizeCoordinates(incidentId?.location || incidentId);
  const directionsUrl = getDirectionsMapUrl(normalizedCoords);
  const formattedCoords = formatCoordinates(normalizedCoords);

  // Extract rework rejection reason if present
  // Resolution submissionHistory has previous rejection details
  const lastRejection = resolution?.submissionHistory?.slice(-1)[0] || null;
  const reworkReason = resolution?.verificationNotes || lastRejection?.rejectionReason || null;

  const isAssigned = status === 'assigned';
  const isAccepted = status === 'accepted';
  const isInProgress = status === 'in_progress';
  const isReworkRequired = status === 'rework_required';
  const isCompleted = status === 'work_completed';

  const hasAction = isAssigned || isAccepted || isInProgress || isReworkRequired;

  return (
    <div
      className={`container ${hasAction ? 'field-page-with-sticky' : ''}`}
      style={{ padding: '2rem 1rem', maxWidth: 'var(--container-max-width)' }}
    >
      {/* Top Navigation */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
        <Link
          to={ROUTES.FIELD_TASKS}
          className="btn btn-secondary btn-sm"
          style={{ textDecoration: 'none', display: 'flex', alignItems: 'center', gap: '0.4rem', minHeight: '44px' }}
        >
          <ArrowLeft size={16} />
          <span>Back to Field Tasks</span>
        </Link>

        <button
          type="button"
          onClick={fetchTaskDetails}
          disabled={loading || actionLoading}
          className="btn btn-outline btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minHeight: '44px' }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Action Success / Error Notifications */}
      {actionMessage && (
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
          <span>{actionMessage}</span>
        </div>
      )}

      {error && (
        <div style={{ marginBottom: '1.5rem' }}>
          <ErrorAlert message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {/* Rework Banner if rework_required */}
      {isReworkRequired && (
        <div
          style={{
            backgroundColor: 'var(--color-danger-bg)',
            border: '2px solid var(--color-danger)',
            borderRadius: 'var(--radius-lg)',
            padding: '1.25rem',
            marginBottom: '1.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-danger)', fontWeight: 800, marginBottom: '0.4rem', flexWrap: 'wrap' }}>
            <AlertTriangle size={20} />
            <span style={{ fontSize: 'var(--font-size-base)' }}>Rework Required by Municipal Supervisor</span>
          </div>
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)', marginBottom: '0.75rem' }}>
            The supervisor reviewed the resolution submission and requested corrective on-site remediation before verification can proceed.
          </p>
          {reworkReason && (
            <div
              style={{
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-danger-border)',
                borderRadius: 'var(--radius-md)',
                padding: '0.75rem 1rem',
                fontSize: 'var(--font-size-sm)'
              }}
            >
              <strong style={{ color: 'var(--color-danger)' }}>Supervisor Rejection Reason:</strong>
              <div style={{ marginTop: '0.25rem', color: 'var(--color-text-primary)', lineHeight: 1.5, wordBreak: 'break-word' }}>
                {reworkReason}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Main Header Card */}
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
              <span className="text-break-ref" style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, color: 'var(--color-primary)', fontFamily: 'monospace' }}>
                {assignmentReferenceId}
              </span>
              {incidentRef && (
                <span className="text-break-ref" style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                  ({incidentRef})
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
            <span
              className="badge"
              style={{
                backgroundColor: `${statusMeta.color}15`,
                color: statusMeta.color,
                border: `1px solid ${statusMeta.color}40`,
                fontSize: 'var(--font-size-sm)',
                fontWeight: 700,
                padding: '0.35rem 0.75rem'
              }}
            >
              {statusMeta.label}
            </span>
          </div>
        </div>

        {/* Location & Details Strip */}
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
            {normalizedCoords ? (
              <div style={{ marginTop: '0.35rem' }}>
                <span style={{ color: 'var(--color-text-muted)', fontSize: '0.72rem', fontFamily: 'monospace', display: 'block' }}>
                  GPS: {formattedCoords}
                </span>
                {directionsUrl && (
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-outline btn-sm"
                    style={{
                      marginTop: '0.35rem',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                      fontSize: 'var(--font-size-xs)',
                      padding: '0.25rem 0.6rem',
                      textDecoration: 'none'
                    }}
                  >
                    <Navigation size={12} style={{ color: 'var(--color-primary)' }} />
                    <span>Navigate to Site</span>
                    <ExternalLink size={11} style={{ color: 'var(--color-text-muted)' }} />
                  </a>
                )}
              </div>
            ) : (
              <span style={{ color: 'var(--color-text-muted)', fontSize: '0.72rem', display: 'block', marginTop: '0.2rem', fontStyle: 'italic' }}>
                GPS coordinates not available
              </span>
            )}
          </div>

          <div>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>Dispatcher</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
              <User size={14} style={{ color: 'var(--color-text-muted)' }} />
              <span style={{ color: 'var(--color-text-primary)' }}>{assignedBy?.name || 'Municipal Authority'}</span>
            </div>
          </div>

          <div>
            <span style={{ color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>Timeline</span>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
              {scheduledDate && (
                <span>Scheduled: {new Date(scheduledDate).toLocaleDateString()}</span>
              )}
              {dueDate && (
                <span style={{ color: 'var(--color-warning)', fontWeight: 600 }}>
                  Due: {new Date(dueDate).toLocaleDateString()}
                </span>
              )}
              {!scheduledDate && !dueDate && (
                <span>Created {new Date(createdAt).toLocaleDateString()}</span>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Dispatch Instructions */}
      <div
        className="card"
        style={{
          padding: '1.25rem 1.5rem',
          borderRadius: 'var(--radius-lg)',
          border: '1px solid var(--color-border)',
          marginBottom: '1.5rem'
        }}
      >
        <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, textTransform: 'uppercase', color: 'var(--color-text-secondary)', marginBottom: '0.5rem', display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <FileText size={16} />
          <span>Work Order Instructions</span>
        </h4>
        <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', lineHeight: 1.6, color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>
          {instructions || 'Follow municipal field safety standards and execute remediation according to dispatched assignment.'}
        </p>
      </div>

      {/* Contextual Action Bar depending on Lifecycle Status */}
      {isAssigned && (
        <div className="field-action-card">
          <div>
            <h4 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, color: 'var(--color-primary)', margin: '0 0 0.25rem 0' }}>
              Accept Work Order
            </h4>
            <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              Confirm that you have reviewed the work instructions and are taking ownership of this assignment.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleAccept}
            disabled={actionLoading}
            style={{ minHeight: '44px', minWidth: '160px' }}
          >
            {actionLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Accepting...</span>
              </>
            ) : (
              <>
                <Play size={16} />
                <span>Accept Task</span>
              </>
            )}
          </button>
        </div>
      )}

      {isAccepted && (
        <div className="field-action-card">
          <div>
            <h4 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, color: 'var(--color-primary)', margin: '0 0 0.25rem 0' }}>
              Start On-Site Work Execution
            </h4>
            <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
              Accepted on {acceptedAt ? new Date(acceptedAt).toLocaleDateString() : 'today'}. Click to record arrival on-site and begin field work.
            </p>
          </div>

          <button
            type="button"
            className="btn btn-primary"
            onClick={handleStart}
            disabled={actionLoading}
            style={{ minHeight: '44px', minWidth: '160px' }}
          >
            {actionLoading ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                <span>Starting...</span>
              </>
            ) : (
              <>
                <Play size={16} />
                <span>Start Work</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* In Progress or Rework Required: Draft Evidence Studio & Submission */}
      {(isInProgress || isReworkRequired) && (
        <div style={{ marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
            <div>
              <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, margin: 0 }}>
                Field Photographic Evidence & Submission
              </h3>
              <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', margin: '0.2rem 0 0 0' }}>
                Capture up to 3 Before photos and 3 After photos documenting the remediation.
              </p>
            </div>

            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowSubmitModal(true)}
              style={{ minHeight: '44px', minWidth: '180px' }}
            >
              <Send size={16} />
              <span>Submit Resolution</span>
            </button>
          </div>

          {/* Evidence Uploaders */}
          <div className="field-evidence-grid">
            <FieldEvidenceUploader
              assignmentId={assignmentId}
              type="before"
              existingImages={evidenceDraft?.beforeImages || []}
              onUploadSuccess={handleEvidenceUploaded}
            />

            <FieldEvidenceUploader
              assignmentId={assignmentId}
              type="after"
              existingImages={evidenceDraft?.afterImages || []}
              onUploadSuccess={handleEvidenceUploaded}
            />
          </div>
        </div>
      )}

      {/* Completed State: Display submitted resolution & evidence */}
      {isCompleted && (
        <div
          className="card"
          style={{
            padding: '1.5rem',
            borderRadius: 'var(--radius-lg)',
            border: '2px solid var(--color-success-border)',
            backgroundColor: 'var(--color-success-bg)',
            marginBottom: '2rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-success)', fontWeight: 800, marginBottom: '0.5rem', flexWrap: 'wrap' }}>
            <CheckCircle2 size={22} />
            <span style={{ fontSize: 'var(--font-size-base)' }}>
              {resolution?.verificationStatus === 'verified'
                ? resolution?.closureStatus === 'closed'
                  ? 'Work Verified & Closed by Citizen'
                  : 'Supervisor Verified — Citizen Confirmation Open'
                : 'Work Completed — Awaiting Supervisor Verification'}
            </span>
          </div>
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', margin: '0 0 1rem 0' }}>
            {resolution?.verificationStatus === 'verified'
              ? resolution?.closureStatus === 'closed'
                ? `Officially closed following citizen verification (${resolution?.citizenFeedback?.confirmationMethod || 'confirmed'}).`
                : 'Supervisor has verified repair evidence. The citizen may inspect and provide their 6-digit confirmation code on-site.'
              : `Submitted on ${completedAt ? new Date(completedAt).toLocaleString() : 'recently'}. Your work is in the municipal supervisor queue.`}
          </p>

          {resolution && (
            <div style={{ backgroundColor: 'var(--color-surface)', padding: '1rem', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
              <strong style={{ fontSize: 'var(--font-size-xs)', textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.35rem' }}>
                Submitted Work Summary
              </strong>
              <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', lineHeight: 1.5, color: 'var(--color-text-primary)', wordBreak: 'break-word' }}>
                {resolution.summary || 'Work completed in accordance with assignment instructions.'}
              </p>

              {/* Submitted Images Gallery */}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '1rem', marginTop: '1rem' }}>
                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#b45309', display: 'block', marginBottom: '0.35rem' }}>
                    Before Evidence ({resolution.beforeImages?.length || 0})
                  </span>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {(resolution.beforeImages || []).map((img, idx) => (
                      <div key={idx} style={{ width: '80px', height: '80px', borderRadius: '4px', overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                        <AuthenticatedImage src={img.url} alt={`Before ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#15803d', display: 'block', marginBottom: '0.35rem' }}>
                    After Evidence ({resolution.afterImages?.length || 0})
                  </span>
                  <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap' }}>
                    {(resolution.afterImages || []).map((img, idx) => (
                      <div key={idx} style={{ width: '80px', height: '80px', borderRadius: '4px', overflow: 'hidden', border: '1px solid var(--color-border)' }}>
                        <AuthenticatedImage src={img.url} alt={`After ${idx + 1}`} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* On-Site Citizen Code Confirmation Option for Worker */}
              {resolution?.verificationStatus === 'verified' && resolution?.closureStatus !== 'closed' && (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem', marginTop: '1.25rem', padding: '1rem', backgroundColor: '#eff6ff', borderRadius: 'var(--radius-md)', border: '1px solid #bfdbfe' }}>
                  <div>
                    <strong style={{ display: 'block', color: '#1e40af', fontSize: '0.9rem' }}>
                      Citizen On-Site Confirmation
                    </strong>
                    <span style={{ fontSize: '0.8rem', color: '#475569' }}>
                      If the reporting citizen has inspected the repair and provided their 6-digit code, confirm it here.
                    </span>
                  </div>
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => { setConfirmError(null); setCitizenOtpCode(''); setShowCitizenCodeModal(true); }}
                    style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <KeyRound size={16} />
                    <span>Enter Citizen Code</span>
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mobile Sticky Bottom Action Bar */}
      {hasAction && (
        <div className="field-mobile-sticky-action">
          {isAssigned && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleAccept}
              disabled={actionLoading}
            >
              {actionLoading ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />}
              <span>Accept Work Order</span>
            </button>
          )}

          {isAccepted && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={handleStart}
              disabled={actionLoading}
            >
              {actionLoading ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />}
              <span>Start On-Site Work</span>
            </button>
          )}

          {(isInProgress || isReworkRequired) && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setShowSubmitModal(true)}
            >
              <Send size={18} />
              <span>Submit Resolution</span>
            </button>
          )}
        </div>
      )}

      {/* Resolution Submission Modal */}
      {showSubmitModal && (
        <FieldSubmitResolutionModal
          assignment={assignment}
          resolution={resolution}
          isOpen={showSubmitModal}
          onClose={() => setShowSubmitModal(false)}
          onSubmitted={handleResolutionSubmitted}
        />
      )}

      {/* Worker Confirmation Modal */}
      {showCitizenCodeModal && (
        <div
          className="modal-backdrop"
          onClick={() => !confirmSubmitting && setShowCitizenCodeModal(false)}
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(0,0,0,0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 1000,
            padding: '1rem'
          }}
        >
          <div
            className="card"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '440px', width: '100%', padding: '1.5rem', borderRadius: 'var(--radius-lg)' }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '1rem' }}>
              <KeyRound size={22} color="var(--color-primary, #2563eb)" />
              <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 700 }}>
                Confirm Repair with Citizen Code
              </h3>
            </div>
            <form onSubmit={handleWorkerConfirmWithCitizenCode}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {confirmError && <ErrorAlert message={confirmError} />}
                <p style={{ margin: 0, fontSize: '0.85rem', color: 'var(--color-text-secondary, #64748b)' }}>
                  Enter the 6-digit confirmation code provided by the reporting citizen after on-site inspection.
                </p>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 700, marginBottom: '0.35rem' }}>
                    Citizen 6-Digit Code *
                  </label>
                  <input
                    type="text"
                    maxLength={6}
                    placeholder="e.g. 123456"
                    value={citizenOtpCode}
                    onChange={(e) => setCitizenOtpCode(e.target.value.replace(/\D/g, ''))}
                    className="form-control"
                    style={{ fontSize: '1.25rem', letterSpacing: '0.25rem', textAlign: 'center', fontWeight: 700, padding: '0.5rem' }}
                    autoFocus
                    required
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.8rem', fontWeight: 600, marginBottom: '0.35rem' }}>
                    On-Site Notes (Optional)
                  </label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Citizen inspected pavement and verified work on-site"
                    value={workerConfirmNotes}
                    onChange={(e) => setWorkerConfirmNotes(e.target.value)}
                    className="form-control"
                    style={{ fontSize: '0.85rem' }}
                  />
                </div>
              </div>
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => setShowCitizenCodeModal(false)}
                  disabled={confirmSubmitting}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary btn-sm"
                  disabled={confirmSubmitting || citizenOtpCode.length < 6}
                >
                  {confirmSubmitting ? <Loader2 size={16} className="animate-spin" /> : <CheckCircle2 size={16} />}
                  <span>Confirm & Close</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
