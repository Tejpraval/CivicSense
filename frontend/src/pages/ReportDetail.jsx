import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { reportService } from '../services/reportService';
import { ROUTES } from '../constants/routes';
import { getStatusMeta } from '../constants/reportStatus';
import { getCategoryById } from '../constants/categories';
import StatusBadge from '../components/common/StatusBadge';
import CategoryBadge from '../components/common/CategoryBadge';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorAlert from '../components/common/ErrorAlert';
import Button from '../components/common/Button';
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
  Sparkles,
  RotateCcw,
  Info,
  AlertTriangle,
  Cpu,
  CheckCheck
} from 'lucide-react';

export default function ReportDetail() {
  const { id } = useParams();

  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  // AI Analysis State
  const [analyzing, setAnalyzing] = useState(false);
  const [aiError, setAiError] = useState(null);
  const [aiErrorDetails, setAiErrorDetails] = useState(null);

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

  const handleCopyReference = () => {
    const textToCopy = report?.referenceId || report?._id || '';
    if (!textToCopy) return;
    navigator.clipboard.writeText(textToCopy);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleAnalyze = async () => {
    if (analyzing || !report?._id) return;
    setAnalyzing(true);
    setAiError(null);
    setAiErrorDetails(null);

    try {
      const updatedReport = await reportService.analyzeReport(report._id);
      // Data Integrity: Never overwrite citizen category!
      setReport(updatedReport);
    } catch (err) {
      console.error('AI Analysis request failed', err);
      let friendlyMessage = err.message || 'AI Analysis request failed.';

      if (err.status === 401) {
        friendlyMessage = 'Authentication required. Please log in again to analyze reports.';
      } else if (err.status === 403) {
        friendlyMessage = 'Access denied. You do not have permission to analyze this report.';
      } else if (err.status === 404) {
        friendlyMessage = 'Report not found.';
      } else if (err.status === 422) {
        friendlyMessage = 'The AI model output could not be validated against canonical categories.';
      } else if (err.status === 503) {
        friendlyMessage = 'AI Classification Service is currently unavailable. Please verify the AI backend service is running or retry.';
      } else if (err.status === 504) {
        friendlyMessage = 'AI Classification request timed out. Please try again.';
      } else if (err.isConnectionError) {
        friendlyMessage = 'Unable to connect to CivicSense backend. Please ensure the server is running.';
      }

      setAiError(friendlyMessage);
      setAiErrorDetails(err.details || null);

      // If backend returned report with status=failed, preserve it
      if (err.report) {
        setReport(err.report);
      } else {
        // Mark local report aiMetadata status as failed so error UI is shown
        setReport((prev) => ({
          ...prev,
          aiMetadata: {
            ...(prev?.aiMetadata || {}),
            status: 'failed',
            errorMessage: friendlyMessage
          }
        }));
      }
    } finally {
      setAnalyzing(false);
    }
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

  // AI Metadata resolution
  const aiMetadata = report.aiMetadata || {};
  const currentAiStatus = analyzing ? 'processing' : (aiMetadata.status || 'not_analyzed');
  const classification = aiMetadata.classification || null;

  const citizenCategory = report.category || 'roads';
  const aiCategory = classification?.category || null;
  const isCategoryMatch = Boolean(
    aiCategory && citizenCategory.toLowerCase() === aiCategory.toLowerCase()
  );

  const confidenceValue = classification?.confidence != null ? classification.confidence : null;
  const confidencePercent = confidenceValue != null ? Math.round(confidenceValue * 100) : null;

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
              {currentAiStatus === 'completed' && (
                <span className="ai-advisory-badge" title="AI Analysis completed">
                  <Sparkles size={11} />
                  <span>AI Evaluated</span>
                </span>
              )}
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

      {/* ==========================================================================
          AI Report Analysis Section (Phase 2 Feature)
          Advisory AI evaluation with strict citizen category preservation
         ========================================================================== */}
      <section className="ai-analysis-card" aria-label="AI Report Analysis">
        {/* Section Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.25rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <div
              style={{
                width: '34px',
                height: '34px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: '#f5f3ff',
                color: '#7c3aed',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid #ddd6fe'
              }}
            >
              <Sparkles size={18} />
            </div>
            <div>
              <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, margin: 0 }}>
                AI Report Analysis
              </h2>
              <span style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                Automated NLP classification via Ollama ({classification?.model || 'llama3.2:3b'})
              </span>
            </div>
          </div>

          <div className="ai-advisory-badge">
            <Info size={13} />
            <span>AI-generated analysis — advisory and subject to review</span>
          </div>
        </div>

        {/* State 1: PROCESSING */}
        {currentAiStatus === 'processing' && (
          <div
            style={{
              padding: '2.5rem 1.5rem',
              textAlign: 'center',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px dashed #c4b5fd'
            }}
          >
            <LoadingSpinner
              size={32}
              text="Analyzing civic report with AI model..."
            />
            <p style={{ maxWidth: '480px', margin: '0.5rem auto 0 auto', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
              The local AI classification service is evaluating the problem description, normalizing civic terminology, and predicting category alignment.
            </p>
          </div>
        )}

        {/* State 2: FAILED */}
        {currentAiStatus === 'failed' && (
          <div>
            <div
              style={{
                padding: '1.25rem',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger-border)',
                borderRadius: 'var(--radius-md)',
                marginBottom: '1rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
                <AlertTriangle size={20} style={{ color: 'var(--color-danger)', flexShrink: 0, marginTop: '2px' }} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 700, color: '#991b1b', fontSize: 'var(--font-size-sm)' }}>
                    AI Analysis Could Not Complete
                  </div>
                  <p style={{ marginTop: '0.25rem', fontSize: 'var(--font-size-xs)', color: '#b91c1c', lineHeight: 1.5 }}>
                    {aiError || aiMetadata.errorMessage || 'The AI service encountered an error while analyzing this report.'}
                  </p>
                  {aiErrorDetails && (
                    <div style={{ marginTop: '0.35rem', fontSize: 'var(--font-size-xs)', color: '#991b1b', backgroundColor: '#fee2e2', padding: '0.4rem 0.6rem', borderRadius: 'var(--radius-sm)' }}>
                      {typeof aiErrorDetails === 'string' ? aiErrorDetails : JSON.stringify(aiErrorDetails)}
                    </div>
                  )}
                  <p style={{ marginTop: '0.5rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
                    <strong>Note:</strong> Your submitted report, citizen category, and municipal resolution workflow remain completely valid and intact.
                  </p>
                </div>
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
              <Button
                variant="primary"
                onClick={handleAnalyze}
                disabled={analyzing}
                icon={RotateCcw}
              >
                Retry AI Analysis
              </Button>
            </div>
          </div>
        )}

        {/* State 3: NOT ANALYZED */}
        {currentAiStatus === 'not_analyzed' && (
          <div
            style={{
              padding: '1.5rem',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '1.25rem'
            }}
          >
            <div style={{ flex: '1 1 300px' }}>
              <div style={{ fontWeight: 600, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                Report Not Yet Analyzed by AI
              </div>
              <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginTop: '0.25rem', lineHeight: 1.5 }}>
                Run an on-demand AI analysis to generate a normalized problem summary and verify category alignment using the local AI model.
              </p>
            </div>

            <Button
              variant="primary"
              onClick={handleAnalyze}
              loading={analyzing}
              icon={Sparkles}
              style={{ backgroundColor: '#7c3aed', borderColor: '#6d28d9' }}
            >
              Analyze with AI
            </Button>
          </div>
        )}

        {/* State 4: COMPLETED */}
        {currentAiStatus === 'completed' && classification && (
          <div>
            {/* Category Comparison Banner */}
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.6rem',
                padding: '0.75rem 1rem',
                borderRadius: 'var(--radius-md)',
                backgroundColor: isCategoryMatch ? 'var(--color-success-bg)' : '#fffbeb',
                border: `1px solid ${isCategoryMatch ? 'var(--color-success-border)' : '#fde68a'}`,
                marginBottom: '1rem',
                fontSize: 'var(--font-size-xs)'
              }}
            >
              {isCategoryMatch ? (
                <>
                  <CheckCheck size={16} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
                  <span style={{ color: '#065f46', fontWeight: 600 }}>
                    Category Agreement: The AI model concurred with the citizen-selected category ({getCategoryById(citizenCategory).label}).
                  </span>
                </>
              ) : (
                <>
                  <AlertTriangle size={16} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
                  <span style={{ color: '#92400e', fontWeight: 600 }}>
                    Category Discrepancy: The AI model suggested "{getCategoryById(aiCategory).label}" based on problem description. The citizen-selected category is preserved.
                  </span>
                </>
              )}
            </div>

            {/* Side-by-Side Category Boxes */}
            <div className="ai-category-comparison-grid">
              {/* Citizen Category Box (Primary/Authoritative) */}
              <div className="ai-category-box citizen">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                    Citizen Selected Category
                  </span>
                  <span className="badge badge-primary text-xs" style={{ fontSize: '0.65rem' }}>
                    Authoritative
                  </span>
                </div>
                <div style={{ marginTop: '0.35rem' }}>
                  <CategoryBadge category={citizenCategory} />
                </div>
                <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.4rem' }}>
                  Category assigned by citizen upon initial report submission.
                </p>
              </div>

              {/* AI Suggested Category Box (Advisory) */}
              <div className="ai-category-box ai-suggested">
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                  <span className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                    AI Suggested Category
                  </span>
                  <span className="ai-advisory-badge" style={{ fontSize: '0.65rem', padding: '0.1rem 0.45rem' }}>
                    Advisory
                  </span>
                </div>
                <div style={{ marginTop: '0.35rem' }}>
                  <CategoryBadge category={aiCategory} />
                </div>
                <p style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.4rem' }}>
                  Derived from problem description via semantic classification.
                </p>
              </div>
            </div>

            {/* Confidence Score Meter */}
            {confidencePercent != null && (
              <div
                style={{
                  padding: '1rem 1.25rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  marginBottom: '1rem'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, color: 'var(--color-text-primary)', textTransform: 'uppercase' }}>
                    Model Confidence Score
                  </span>
                  <span
                    style={{
                      fontSize: 'var(--font-size-base)',
                      fontWeight: 800,
                      color: confidencePercent >= 80 ? 'var(--color-success)' : confidencePercent >= 50 ? 'var(--color-warning)' : 'var(--color-info)'
                    }}
                  >
                    {confidencePercent}%
                  </span>
                </div>

                <div className="ai-confidence-track">
                  <div
                    className="ai-confidence-fill"
                    style={{
                      width: `${confidencePercent}%`,
                      backgroundColor: confidencePercent >= 80 ? 'var(--color-success)' : confidencePercent >= 50 ? 'var(--color-warning)' : 'var(--color-info)'
                    }}
                  />
                </div>

                <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.4rem' }}>
                  Advisory statistical probability score from the local model. Not a guarantee of factual correctness.
                </div>
              </div>
            )}

            {/* Normalized Description Box */}
            {classification.normalizedDescription && (
              <div style={{ marginBottom: '1.25rem' }}>
                <span className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                  AI Normalized Understanding
                </span>
                <div className="ai-normalized-quote">
                  "{classification.normalizedDescription}"
                </div>
              </div>
            )}

            {/* Footer Metadata & Re-run Button */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '0.75rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--color-border)'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span className="ai-meta-tag" title="Inference model">
                  <Cpu size={12} />
                  <span>Model: {classification.model || 'llama3.2:3b'}</span>
                </span>
                {classification.promptVersion && (
                  <span className="ai-meta-tag" title="Prompt version">
                    <span>Prompt: {classification.promptVersion}</span>
                  </span>
                )}
                {aiMetadata.analyzedAt && (
                  <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                    Analyzed: {new Date(aiMetadata.analyzedAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}
                  </span>
                )}
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={handleAnalyze}
                disabled={analyzing}
                icon={RotateCcw}
              >
                Re-run AI Analysis
              </Button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
