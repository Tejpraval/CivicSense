import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { reportService } from '../services/reportService';
import { ROUTES } from '../constants/routes';
import { getStatusMeta } from '../constants/reportStatus';
import StatusBadge from '../components/common/StatusBadge';
import CategoryBadge from '../components/common/CategoryBadge';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorAlert from '../components/common/ErrorAlert';
import AiAnalysisSection from '../components/reports/AiAnalysisSection';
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
  Image as ImageIcon
} from 'lucide-react';

const SERVER_BASE_URL = (import.meta.env.VITE_API_BASE_URL || 'http://localhost:5000/api').replace(/\/api\/?$/, '');

const getImageUrl = (url) => {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('blob:') || url.startsWith('data:')) {
    return url;
  }
  return `${SERVER_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
};

export default function ReportDetail() {
  const { id } = useParams();

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState(null);

  const fetchReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await reportService.getReportById(id);
      setReport(data);
    } catch (err) {
      console.error('Failed to load report detail', err);
      setError(err.message || `Unable to load report details for ID: ${id}`);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchReport();
  }, [fetchReport]);

  const handleAnalyze = async () => {
    if (isAnalyzing || !report?._id) return;
    setIsAnalyzing(true);
    setAnalysisError(null);
    try {
      const updatedReport = await reportService.analyzeReport(report._id);
      setReport(updatedReport);
    } catch (err) {
      console.error('Failed to analyze report with AI', err);
      setAnalysisError(err);
    } finally {
      setIsAnalyzing(false);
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

  const currentStatusMeta = getStatusMeta(report.status);
  const currentStep = currentStatusMeta.step || 1;

  const STEPS = [
    { step: 1, label: 'Submitted', desc: 'Received & Logged' },
    { step: 2, label: 'Under Review', desc: 'Triage & Assessment' },
    { step: 3, label: 'Assigned', desc: 'Field Team Dispatched' },
    { step: 4, label: 'Resolved', desc: 'Verified & Closed' }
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
              <StatusBadge status={report.status} />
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

      {/* Photo Evidence Gallery */}
      {report.images && report.images.length > 0 && (
        <div className="card" style={{ padding: '1.75rem', marginBottom: '2rem' }}>
          <h3 style={{ fontSize: 'var(--font-size-lg)', marginBottom: '1rem', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <ImageIcon size={18} style={{ color: 'var(--color-primary)' }} />
            <span>Photo Evidence ({report.images.length})</span>
          </h3>

          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
              gap: '1rem'
            }}
          >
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
                <a
                  href={getImageUrl(img.url)}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'block', textDecoration: 'none' }}
                  title="Click to view full image in new tab"
                >
                  <img
                    src={getImageUrl(img.url)}
                    alt={img.originalName || `Evidence photo ${idx + 1}`}
                    style={{
                      width: '100%',
                      height: '170px',
                      objectFit: 'cover',
                      display: 'block'
                    }}
                  />
                </a>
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

      {/* CivicFix AI Analysis Section */}
      <AiAnalysisSection
        report={report}
        isAnalyzing={isAnalyzing}
        analysisError={analysisError}
        onAnalyze={handleAnalyze}
      />
    </div>
  );
}
