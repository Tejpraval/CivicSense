import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { reportService } from '../services/reportService';
import { ROUTES } from '../constants/routes';
import { getStatusMeta } from '../constants/reportStatus';
import StatusBadge from '../components/common/StatusBadge';
import CategoryBadge from '../components/common/CategoryBadge';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorAlert from '../components/common/ErrorAlert';
import Button from '../components/common/Button';
import AiAnalysisSection from '../components/reports/AiAnalysisSection';
import CandidateReviewModal from '../components/incidents/CandidateReviewModal';
import CitizenResolutionCard from '../components/reports/CitizenResolutionCard';
import { resolutionService } from '../services/resolutionService';
import {
  ArrowLeft,
  Copy,
  Check,
  MapPin,
  Calendar,
  ExternalLink,
  Shield,
  FileText,
  CheckCircle2,
  Image as ImageIcon,
  X,
  ShieldAlert,
  SearchCheck,
  Layers
} from 'lucide-react';
import AuthenticatedImage from '../components/common/AuthenticatedImage';

export default function ReportDetail() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const isAuthority = user?.role === 'authority' || user?.role === 'admin';

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [activeAnalysisType, setActiveAnalysisType] = useState(null);
  const [analysisError, setAnalysisError] = useState(null);
  const [selectedImage, setSelectedImage] = useState(null);
  const [candidateModalOpen, setCandidateModalOpen] = useState(false);
  const [resolutionData, setResolutionData] = useState(null);

  useEffect(() => {
    if (!selectedImage) return;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        setSelectedImage(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [selectedImage]);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await reportService.getReportById(id);
      setReport(data);

      // Fetch resolution if available for this report's incident
      try {
        const resData = await resolutionService.getResolutionForReport(id);
        if (resData?.resolution) {
          setResolutionData({
            ...resData.resolution,
            incident: resData.incident
          });
        } else {
          setResolutionData(null);
        }
      } catch {
        setResolutionData(null);
      }
    } catch (err) {
      console.error('Failed to load report detail', err);
      setError(err.message || `Unable to load report details for ID: ${id}`);
    } finally {
      setLoading(false);
    }
  }, [id]);

  const [rateLimitCooldown, setRateLimitCooldown] = useState(0);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  useEffect(() => {
    if (rateLimitCooldown <= 0) return;
    const timer = setInterval(() => {
      setRateLimitCooldown((prev) => (prev > 0 ? prev - 1 : 0));
    }, 1000);
    return () => clearInterval(timer);
  }, [rateLimitCooldown]);

  const handleAnalyze = async (analysisType = 'comprehensive') => {
    if (isAnalyzing || rateLimitCooldown > 0 || !report?._id) return;
    setIsAnalyzing(true);
    setActiveAnalysisType(analysisType);
    setAnalysisError(null);
    try {
      const updatedReport = await reportService.analyzeReport(report._id, analysisType);
      setReport(updatedReport);
      if (updatedReport?.aiMetadata?.vision?.failureCategory === 'upstream_rate_limited') {
        setRateLimitCooldown(10);
      }
    } catch (err) {
      console.error(`Failed to analyze report with AI (${analysisType})`, err);
      setAnalysisError(err);
      const fullErrorText = `${err?.message || ''} ${err?.details || ''} ${JSON.stringify(err?.data || '')}`;
      const is429 =
        err?.status === 429 ||
        err?.statusCode === 429 ||
        err?.response?.status === 429 ||
        err?.data?.report?.aiMetadata?.vision?.failureCategory === 'upstream_rate_limited' ||
        /429|rate[ _-]?limit|too many requests|resource[ _-]?exhausted|quota/i.test(fullErrorText);
      if (is429) {
        setRateLimitCooldown(10);
      }
    } finally {
      setIsAnalyzing(false);
      setActiveAnalysisType(null);
    }
  };

  const handleCopyReference = () => {
    const textToCopy = report?.referenceId || report?._id || '';
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  if (loading) {
    return (
      <div style={{ padding: '4rem 0' }}>
        <LoadingSpinner text="Loading civic report details..." size={32} />
      </div>
    );
  }

  if (error || !report) {
    return (
      <div style={{ maxWidth: '640px', margin: '3rem auto' }}>
        <ErrorAlert message={error || 'Report could not be found.'} onRetry={fetchReport} />
        <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
          <Link to={ROUTES.REPORTS} className="btn btn-secondary">
            <ArrowLeft size={16} />
            <span>Return to My Reports</span>
          </Link>
        </div>
      </div>
    );
  }

  const currentStatusMeta = report.citizenLifecycle || getStatusMeta(report.status);
  const currentStep = currentStatusMeta.step ?? 1;

  // Stepper Lifecycle Contract:
  // Step 1 (Submitted): Recorded in engine.
  // Step 2 (Under Review): Assessed and grouped into municipal incident.
  // Step 3 (Assigned / In Progress): Work order dispatched, active repair on-site, or rework.
  // Step 4 (Resolved): Reached ONLY when incident is resolved AND supervisor verification passes.
  //   - 'Resolved': Repairs verified by supervisor; incident resolved; citizen confirmation/closure open.
  //   - 'Resolved & Closed': Verified repairs with official closure via citizen feedback or policy.
  const STEPS = [
    { step: 1, label: 'Submitted', desc: 'Received & Logged' },
    { step: 2, label: 'Under Review', desc: 'Triage & Assessment' },
    {
      step: 3,
      label: currentStep === 3 && currentStatusMeta.label !== 'Assigned' ? currentStatusMeta.label : 'Assigned',
      desc: currentStep === 3 && currentStatusMeta.description ? currentStatusMeta.description : 'Field Team Dispatched'
    },
    {
      step: 4,
      label: currentStep === 4 && currentStatusMeta.label ? currentStatusMeta.label : 'Resolved',
      desc: currentStep === 4 && currentStatusMeta.description ? currentStatusMeta.description : 'Supervisor Verified & Resolved'
    }
  ];

  const hasCoords =
    report.location?.coordinates?.latitude &&
    report.location?.coordinates?.longitude;

  const mapLink = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${report.location.coordinates.latitude},${report.location.coordinates.longitude}`
    : null;

  return (
    <div style={{ maxWidth: '960px', margin: '0 auto' }}>
      {/* Back Link */}
      <div style={{ marginBottom: '1.5rem' }}>
        <Link
          to={ROUTES.REPORTS}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            color: 'var(--color-text-secondary)',
            textDecoration: 'none',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 500
          }}
        >
          <ArrowLeft size={16} />
          <span>Back to My Reports</span>
        </Link>
      </div>

      {/* Authority Incident Action Banner */}
      {isAuthority && (
        <div
          className="card"
          style={{
            padding: '1rem 1.25rem',
            marginBottom: '1.5rem',
            backgroundColor: 'var(--color-primary-light)',
            border: '1px solid var(--color-primary-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <ShieldAlert size={20} style={{ color: 'var(--color-primary)' }} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-primary)' }}>
                Authority Incident Intelligence Desk
              </div>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
                {report.incidentId ? (
                  <span>
                    Confirmed & linked to municipal incident{' '}
                    <strong style={{ fontFamily: 'monospace' }}>
                      {typeof report.incidentId === 'object'
                        ? report.incidentId.referenceId || report.incidentId._id
                        : report.incidentId}
                    </strong>
                  </span>
                ) : (
                  <span>Unlinked citizen submission. Discover spatial & AI similarity candidates for human review.</span>
                )}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
            {report.incidentId && (
              <Link
                to={ROUTES.AUTHORITY_INCIDENT_DETAIL(
                  typeof report.incidentId === 'object' ? report.incidentId._id : report.incidentId
                )}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <Layers size={14} />
                <span>View Incident</span>
              </Link>
            )}
            <Button
              size="sm"
              variant="primary"
              icon={SearchCheck}
              onClick={() => setCandidateModalOpen(true)}
            >
              {report.incidentId ? 'Find Related Reports to Link' : 'Find Related Reports'}
            </Button>
          </div>
        </div>
      )}

      {/* Main Header Card */}
      <div className="card" style={{ padding: '2rem', marginBottom: '2rem' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '1rem', marginBottom: '1.25rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: 800,
                  color: 'var(--color-primary)',
                  backgroundColor: 'var(--color-primary-light)',
                  padding: '0.25rem 0.65rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-primary-border)',
                  letterSpacing: '0.04em'
                }}
              >
                {report.referenceId || report._id}
              </span>
              <CategoryBadge category={report.category} />
              <StatusBadge
                status={currentStatusMeta.status || report.status}
                label={currentStatusMeta.label}
                badgeVariant={currentStatusMeta.badgeVariant}
              />
            </div>

            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, marginTop: '0.5rem' }}>
              {report.title}
            </h1>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopyReference}
            title="Copy reference ID for correspondence"
          >
            {copied ? <Check size={14} style={{ color: 'var(--color-success)' }} /> : <Copy size={14} />}
            <span>{copied ? 'Copied ID' : 'Copy Ref ID'}</span>
          </button>
        </div>

        {/* Status Stepper / Progress Bar */}
        <div
          style={{
            marginTop: '2rem',
            paddingTop: '1.75rem',
            borderTop: '1px solid var(--color-border)'
          }}
        >
          <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '1.25rem' }}>
            Resolution Lifecycle Status
          </div>

          <div className="stepper-grid">
            {STEPS.map((s) => {
              const isPastOrCurrent = currentStep >= s.step;
              const isCurrent = currentStep === s.step;

              return (
                <div
                  key={s.step}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    textAlign: 'center',
                    padding: '0.75rem 0.5rem',
                    borderRadius: 'var(--radius-md)',
                    backgroundColor: isCurrent ? 'var(--color-primary-light)' : 'transparent',
                    border: isCurrent ? '1px solid var(--color-primary-border)' : '1px solid transparent'
                  }}
                >
                  <div
                    style={{
                      width: '28px',
                      height: '28px',
                      borderRadius: '50%',
                      backgroundColor: isPastOrCurrent ? 'var(--color-primary)' : 'var(--color-surface-muted)',
                      color: isPastOrCurrent ? 'var(--color-text-inverse)' : 'var(--color-text-muted)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 700,
                      fontSize: 'var(--font-size-xs)',
                      marginBottom: '0.5rem'
                    }}
                  >
                    {isPastOrCurrent && currentStep > s.step ? (
                      <CheckCircle2 size={16} />
                    ) : (
                      s.step
                    )}
                  </div>
                  <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: isCurrent ? 700 : 600, color: isPastOrCurrent ? 'var(--color-text-primary)' : 'var(--color-text-muted)' }}>
                    {s.label}
                  </div>
                  <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', marginTop: '0.15rem' }}>
                    {s.desc}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Canonical Lifecycle Explanation & State Distinction */}
          {(report.citizenLifecycle?.lifecycleExplanation || (report.incidentId && report.status !== currentStatusMeta.status)) && (
            <div
              style={{
                marginTop: '1.25rem',
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-surface-muted, #f8fafc)',
                border: '1px solid var(--color-border)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '0.75rem',
                fontSize: 'var(--font-size-xs)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-text-secondary)' }}>
                <span style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>Lifecycle Status:</span>
                <span>{report.citizenLifecycle?.lifecycleExplanation || currentStatusMeta.description}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <span style={{ color: 'var(--color-text-muted)' }}>
                  Intake Record: <strong style={{ textTransform: 'capitalize' }}>{report.status}</strong>
                </span>
                {report.citizenLifecycle?.incidentStatus && (
                  <span style={{ color: 'var(--color-text-muted)' }}>
                    Incident Ops: <strong style={{ textTransform: 'capitalize' }}>{report.citizenLifecycle.incidentStatus}</strong>
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Details Grid */}
      <div className="grid-2col">
        {/* Left Card: Detailed Description */}
        <div className="card" style={{ padding: '1.75rem' }}>
          <h3 style={{ fontSize: 'var(--font-size-lg)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <FileText size={18} style={{ color: 'var(--color-primary)' }} />
            <span>Problem Description</span>
          </h3>

          <div style={{ fontSize: 'var(--font-size-sm)', lineHeight: 1.7, color: 'var(--color-text-primary)', whiteSpace: 'pre-wrap' }}>
            {report.description}
          </div>

          <div style={{ marginTop: '1.5rem', paddingTop: '1.25rem', borderTop: '1px solid var(--color-border)' }}>
            <div className="text-xs text-muted" style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <Calendar size={14} />
              <span>
                Reported on: {report.createdAt ? new Date(report.createdAt).toLocaleString(undefined, { dateStyle: 'long', timeStyle: 'short' }) : 'Recently'}
              </span>
            </div>
          </div>
        </div>

        {/* Right Card: Location & Geographic Details */}
        <div className="card" style={{ padding: '1.75rem' }}>
          <h3 style={{ fontSize: 'var(--font-size-lg)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <MapPin size={18} style={{ color: 'var(--color-primary)' }} />
            <span>Location Information</span>
          </h3>

          <div style={{ marginBottom: '1.25rem' }}>
            <span className="text-xs text-muted" style={{ fontWeight: 600, textTransform: 'uppercase' }}>Physical Address</span>
            <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-primary)', marginTop: '0.25rem' }}>
              {report.location?.address || 'No specific address provided'}
            </div>
          </div>

          {hasCoords ? (
            <div
              style={{
                backgroundColor: 'var(--color-surface-muted)',
                padding: '1rem',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                marginBottom: '1rem'
              }}
            >
              <div className="text-xs text-muted" style={{ fontWeight: 600, textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                GPS Coordinates
              </div>
              <div style={{ fontFamily: 'monospace', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)' }}>
                Lat: {report.location.coordinates.latitude} <br />
                Lng: {report.location.coordinates.longitude}
              </div>

              {mapLink && (
                <a
                  href={mapLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="btn btn-outline btn-sm"
                  style={{ marginTop: '0.75rem', width: '100%', textDecoration: 'none' }}
                >
                  <ExternalLink size={14} />
                  <span>Open in External Maps</span>
                </a>
              )}
            </div>
          ) : (
            <div className="text-xs text-muted" style={{ fontStyle: 'italic', marginBottom: '1rem' }}>
              No GPS coordinates were logged for this submission.
            </div>
          )}

          {/* Citizen Security & Privacy Notice */}
          <div
            style={{
              display: 'flex',
              alignItems: 'flex-start',
              gap: '0.5rem',
              padding: '0.75rem',
              backgroundColor: 'var(--color-primary-light)',
              borderRadius: 'var(--radius-md)',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-primary)'
            }}
          >
            <Shield size={16} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div>
              Reports submitted by citizens are securely mapped to your verified profile.
            </div>
          </div>
        </div>
      </div>

      {/* Linked Incident & Operations Tracking */}
      {report.incidentId && (
        <div className="card" style={{ padding: '1.5rem', marginBottom: '2rem' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
            <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Layers size={18} style={{ color: 'var(--color-primary)' }} />
              <span>Municipal Operations & Resolution Workflow</span>
            </h3>

            {isAuthority && (
              <Link
                to={ROUTES.AUTHORITY_INCIDENT_DETAIL(
                  typeof report.incidentId === 'object' ? report.incidentId._id : report.incidentId
                )}
                className="btn btn-secondary btn-sm"
                style={{ textDecoration: 'none' }}
              >
                <span>View Incident Dashboard</span>
                <ExternalLink size={13} />
              </Link>
            )}
          </div>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
              gap: '1rem',
              fontSize: 'var(--font-size-xs)'
            }}
          >
            <div
              style={{
                padding: '0.85rem',
                backgroundColor: 'var(--color-surface-muted)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)'
              }}
            >
              <div style={{ color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '0.25rem' }}>
                Incident Reference
              </div>
              <div style={{ fontFamily: 'monospace', fontWeight: 800, color: 'var(--color-primary)', fontSize: 'var(--font-size-sm)' }}>
                {typeof report.incidentId === 'object'
                  ? report.incidentId.referenceId || report.incidentId._id
                  : report.incidentId}
              </div>
            </div>

            <div
              style={{
                padding: '0.85rem',
                backgroundColor: 'var(--color-surface-muted)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)'
              }}
            >
              <div style={{ color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '0.25rem' }}>
                Assigned Department
              </div>
              <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                {report.citizenLifecycle?.assignedDepartment ||
                  (typeof report.incidentId === 'object' && report.incidentId.assignedDepartment) ||
                  'Municipal Operations'}
              </div>
            </div>

            <div
              style={{
                padding: '0.85rem',
                backgroundColor: 'var(--color-surface-muted)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)'
              }}
            >
              <div style={{ color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '0.25rem' }}>
                Work Order Dispatch
              </div>
              <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                {report.citizenLifecycle?.assignmentReferenceId ? (
                  <span style={{ fontFamily: 'monospace', color: 'var(--color-primary)' }}>
                    {report.citizenLifecycle.assignmentReferenceId}
                  </span>
                ) : (
                  <span style={{ color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                    Triage Assessment (Pending Dispatch)
                  </span>
                )}
              </div>
            </div>

            <div
              style={{
                padding: '0.85rem',
                backgroundColor: 'var(--color-surface-muted)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)'
              }}
            >
              <div style={{ color: 'var(--color-text-muted)', fontWeight: 600, marginBottom: '0.25rem' }}>
                Lifecycle Stage
              </div>
              <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                {currentStatusMeta.label}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Photo Evidence Gallery */}
      {report.images && report.images.length > 0 && (
        <div className="card photo-evidence-card">
          <h3 style={{ fontSize: 'var(--font-size-lg)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ImageIcon size={18} style={{ color: 'var(--color-primary)' }} />
            <span>Photo Evidence ({report.images.length})</span>
          </h3>

          <div className="photo-evidence-grid">
            {report.images.map((img, idx) => (
              <div
                key={idx}
                style={{
                  borderRadius: 'var(--radius-md)',
                  overflow: 'hidden',
                  border: '1px solid var(--color-border)',
                  backgroundColor: 'var(--color-surface-muted)',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                <button
                  type="button"
                  onClick={() => setSelectedImage({ url: img.url, name: img.originalName || `Evidence photo ${idx + 1}` })}
                  style={{
                    display: 'block',
                    width: '100%',
                    padding: 0,
                    border: 'none',
                    background: 'none',
                    cursor: 'pointer',
                    textAlign: 'left'
                  }}
                  aria-label={`View full-size photo: ${img.originalName || `Evidence photo ${idx + 1}`}`}
                  title="Click to view full-size image"
                >
                  <AuthenticatedImage
                    src={img.url}
                    reportId={report._id}
                    alt={img.originalName || `Evidence photo ${idx + 1}`}
                    style={{
                      width: '100%',
                      height: '170px',
                      objectFit: 'cover',
                      display: 'block'
                    }}
                  />
                </button>
                {img.originalName && (
                  <div
                    style={{
                      padding: '0.5rem 0.75rem',
                      fontSize: 'var(--font-size-xs)',
                      color: 'var(--color-text-secondary)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                    title={img.originalName}
                  >
                    {img.originalName}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Authenticated Full-Size Image Preview Modal */}
      {selectedImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Full-size evidence preview"
          className="vision-modal-overlay"
          onClick={() => setSelectedImage(null)}
        >
          <div
            className="vision-modal-content"
            onClick={(e) => e.stopPropagation()}
          >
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
              <span
                style={{
                  fontSize: 'var(--font-size-sm, 0.875rem)',
                  fontWeight: 600,
                  color: 'var(--color-text, #1e293b)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  maxWidth: 'calc(100% - 48px)'
                }}
                title={selectedImage.name}
              >
                {selectedImage.name}
              </span>
              <button
                type="button"
                onClick={() => setSelectedImage(null)}
                className="vision-modal-close-btn"
                aria-label="Close image preview"
                title="Close"
              >
                <X size={20} />
              </button>
            </div>
            <div style={{ padding: '0.5rem', display: 'flex', justifyContent: 'center', alignItems: 'center', backgroundColor: '#000000', overflow: 'hidden' }}>
              <AuthenticatedImage
                src={selectedImage.url}
                reportId={report._id}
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

      {/* Citizen Resolution & Evidence Verification Card */}
      {resolutionData && (
        <CitizenResolutionCard
          resolution={resolutionData}
          isOwner={!isAuthority && (report?.userId?._id === user?._id || report?.userId === user?._id || report?.userId === user?.id)}
          onResolutionUpdated={(updatedRes) => {
            setResolutionData(updatedRes);
            fetchReport();
          }}
        />
      )}

      {/* CivicFix & Vision AI Analysis Section */}
      <AiAnalysisSection
        report={report}
        isAnalyzing={isAnalyzing}
        activeAnalysisType={activeAnalysisType}
        analysisError={analysisError}
        rateLimitCooldown={rateLimitCooldown}
        onAnalyze={handleAnalyze}
        onImageClick={(img) => setSelectedImage(img)}
      />

      {/* Candidate Review Modal */}
      {candidateModalOpen && (
        <CandidateReviewModal
          isOpen={candidateModalOpen}
          onClose={() => setCandidateModalOpen(false)}
          targetReport={report}
          activeIncidentId={
            typeof report.incidentId === 'object' ? report.incidentId?._id : report.incidentId
          }
          onCandidateLinked={fetchReport}
          onIncidentCreated={(newInc) => {
            setCandidateModalOpen(false);
            if (newInc?._id) {
              navigate(ROUTES.AUTHORITY_INCIDENT_DETAIL(newInc._id));
            } else {
              fetchReport();
            }
          }}
        />
      )}
    </div>
  );
}
