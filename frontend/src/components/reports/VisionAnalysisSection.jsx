import React from 'react';
import CategoryBadge from '../common/CategoryBadge';
import AuthenticatedImage from '../common/AuthenticatedImage';
import {
  Eye,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Clock,
  Info,
  Maximize2
} from 'lucide-react';

/**
 * VisionAnalysisSection Component
 *
 * Renders CivicSense Phase 4A Vision AI perception intelligence.
 * Strictly adheres to non-decisional evidence presentation:
 * - Visual summary & detected issue
 * - Suggested category & citizen report category match
 * - Observable physical attributes
 * - Image quality & usability assessment
 * - Contradiction alerts (flagged for human review; never rejects reports)
 * - Safe failure state (visual failure never invalidates citizen report)
 * - Reuses AuthenticatedImage for secure image retrieval
 */
export default function VisionAnalysisSection({
  report,
  visionData,
  onImageClick = null
}) {
  const vision = visionData || report?.aiMetadata?.vision;
  const isFailed = vision?.status === 'failed' || vision?.status === 'unavailable';
  const isCompleted = vision?.status === 'completed';

  if (!vision || (!isCompleted && !isFailed)) {
    return null;
  }

  // Vision Failure/Unavailable State: Clearly show visual analysis failed without invalidating report
  if (isFailed) {
    const isUnavailable = vision?.status === 'unavailable';
    return (
      <div
        className="card vision-analysis-card vision-failure-card"
        style={{
          border: '1px solid var(--color-warning-border, #fde68a)',
          backgroundColor: 'var(--color-warning-bg, #fffbeb)',
          borderRadius: 'var(--radius-md, 8px)',
          marginTop: '1.5rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.75rem' }}>
          <AlertTriangle
            size={22}
            style={{ color: 'var(--color-warning, #d97706)', flexShrink: 0, marginTop: '2px' }}
          />
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <h4 style={{ fontSize: 'var(--font-size-base, 1rem)', fontWeight: 700, margin: 0, color: '#92400e' }}>
                {isUnavailable ? 'Visual Evidence Analysis Temporarily Unavailable' : 'Visual Evidence Analysis Could Not Complete'}
              </h4>
              <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>
                {isUnavailable ? 'Vision Perception Unavailable' : 'Vision Perception Failed'}
              </span>
            </div>
            <p style={{ fontSize: 'var(--font-size-sm, 0.875rem)', color: '#78350f', margin: '0.4rem 0 0.75rem 0', lineHeight: 1.5 }}>
              {vision.errorMessage || (isUnavailable ? 'The visual perception service is temporarily busy or experiencing high demand.' : 'The visual perception model encountered an error while processing the uploaded evidence photos.')}
            </p>
            <div
              style={{
                backgroundColor: 'rgba(255, 255, 255, 0.8)',
                padding: '0.65rem 0.85rem',
                borderRadius: 'var(--radius-sm, 6px)',
                border: '1px solid #fef3c7',
                fontSize: 'var(--font-size-xs, 0.75rem)',
                color: '#92400e',
                lineHeight: 1.5
              }}
            >
              <strong>Citizen Report Remains Active & Valid:</strong> Photographic perception failure does not invalidate the citizen submission or reported issue. Municipal authorities may inspect attached images manually or evaluate the complaint using text/policy workflow analysis.
            </div>

            {/* Clearly identifies previously stored analysis if one exists */}
            {vision.summary && (
              <div
                style={{
                  marginTop: '0.75rem',
                  padding: '0.65rem 0.85rem',
                  borderRadius: 'var(--radius-sm, 6px)',
                  backgroundColor: 'rgba(255, 255, 255, 0.9)',
                  border: '1px solid #e2e8f0',
                  fontSize: 'var(--font-size-xs, 0.75rem)',
                  color: 'var(--color-text-secondary)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.25rem' }}>
                  <span className="badge badge-warning" style={{ fontSize: '0.65rem', textTransform: 'uppercase' }}>
                    Previously Stored Analysis (Pre-dates Latest Attempt)
                  </span>
                  {vision.analyzedAt && (
                    <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                      {new Date(vision.analyzedAt).toLocaleString()}
                    </span>
                  )}
                </div>
                <div>
                  <strong>Previous Observation:</strong> {vision.summary}
                </div>
                {vision.detectedIssue && (
                  <div style={{ marginTop: '0.2rem' }}>
                    <strong>Previous Detected Issue:</strong> {vision.detectedIssue}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    );
  }

  const confidencePct = vision.confidence != null ? Math.round(vision.confidence * 100) : null;
  const isMatch = vision.categoryMatchesReport;
  const quality = vision.quality || {};
  const attributes = vision.attributes || [];
  const contradictionDetected = Boolean(vision.contradictionDetected);

  // Helper for relevance badge
  const getRelevanceMeta = (rel) => {
    switch (rel) {
      case 'RELEVANT':
        return { label: 'Directly Relevant', variant: 'badge-success' };
      case 'IRRELEVANT':
        return { label: 'Irrelevant to Report', variant: 'badge-danger' };
      case 'AMBIGUOUS':
        return { label: 'Ambiguous Context', variant: 'badge-warning' };
      default:
        return { label: rel || 'Evaluated', variant: 'badge-neutral' };
    }
  };

  // Helper for usability badge
  const getUsabilityMeta = (usa) => {
    switch (usa) {
      case 'USABLE':
        return { label: 'Usable Evidence', variant: 'badge-success' };
      case 'DEGRADED':
        return { label: 'Degraded Quality', variant: 'badge-warning' };
      case 'UNUSABLE':
        return { label: 'Unusable Image', variant: 'badge-danger' };
      default:
        return { label: usa || 'Unknown', variant: 'badge-neutral' };
    }
  };

  const relevanceMeta = getRelevanceMeta(vision.relevance);
  const usabilityMeta = getUsabilityMeta(quality.usability);

  return (
    <div
      className="card vision-analysis-card"
      style={{
        marginTop: '1.75rem',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-lg, 12px)',
        backgroundColor: 'var(--color-surface, #ffffff)',
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      {/* Non-Decisional Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          paddingBottom: '1.25rem',
          borderBottom: '1px solid var(--color-border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <div
            style={{
              width: '38px',
              height: '38px',
              borderRadius: 'var(--radius-md, 8px)',
              backgroundColor: '#ecfdf5',
              color: '#059669',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid #a7f3d0'
            }}
          >
            <Eye size={22} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h3 style={{ fontSize: 'var(--font-size-lg, 1.125rem)', fontWeight: 800, margin: 0 }}>
                Visual Evidence Perception
              </h3>
              <span className={`badge ${relevanceMeta.variant}`} style={{ fontSize: '0.75rem' }}>
                {relevanceMeta.label}
              </span>
              <span className={`badge ${usabilityMeta.variant}`} style={{ fontSize: '0.75rem' }}>
                {usabilityMeta.label}
              </span>
              {confidencePct != null && (
                <span
                  style={{
                    fontSize: 'var(--font-size-xs, 0.75rem)',
                    fontWeight: 700,
                    padding: '0.2rem 0.55rem',
                    borderRadius: 'var(--radius-full, 9999px)',
                    backgroundColor: 'var(--color-surface-muted, #f1f5f9)',
                    color: 'var(--color-text-secondary, #475569)',
                    border: '1px solid var(--color-border)'
                  }}
                >
                  {confidencePct}% Perception Confidence
                </span>
              )}
            </div>
            <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
              Vision AI Automated Evidence Analysis (Non-Decisional Perceptual Intelligence)
            </p>
          </div>
        </div>

        {/* Non-decisional Tag */}
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.35rem',
            padding: '0.35rem 0.75rem',
            borderRadius: 'var(--radius-sm, 6px)',
            backgroundColor: '#f8fafc',
            border: '1px solid #cbd5e1',
            fontSize: 'var(--font-size-xs, 0.75rem)',
            color: 'var(--color-text-secondary, #475569)'
          }}
          title="Vision AI provides observational evidence and does not issue binding dispatch or resolution decisions."
        >
          <Info size={14} style={{ color: 'var(--color-text-muted)' }} />
          <span>Non-Decisional Evidence</span>
        </div>
      </div>

      {/* Human Review Contradiction Warning (Existing fields: contradictionDetected & contradictionReason) */}
      {contradictionDetected && (
        <div
          role="alert"
          style={{
            marginTop: '1.25rem',
            padding: '1rem 1.25rem',
            borderRadius: 'var(--radius-md, 8px)',
            backgroundColor: '#fffbeb',
            border: '1px solid #fcd34d',
            borderLeft: '5px solid #d97706',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.85rem'
          }}
        >
          <AlertTriangle
            size={22}
            style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }}
          />
          <div style={{ flex: 1, fontSize: 'var(--font-size-sm, 0.875rem)' }}>
            <strong style={{ color: '#92400e', display: 'block', fontSize: 'var(--font-size-base, 1rem)', marginBottom: '0.25rem' }}>
              Potential Evidence Contradiction Detected — Human Review Required
            </strong>
            <p style={{ color: '#78350f', margin: '0 0 0.5rem 0', lineHeight: 1.5 }}>
              {vision.contradictionReason || 'The visual features extracted from the photo evidence contradict the reported issue or citizen complaint description.'}
            </p>
            <div
              style={{
                fontSize: 'var(--font-size-xs, 0.75rem)',
                color: '#92400e',
                backgroundColor: 'rgba(255, 255, 255, 0.75)',
                padding: '0.4rem 0.65rem',
                borderRadius: 'var(--radius-sm, 6px)',
                display: 'inline-block',
                maxWidth: '100%',
                wordBreak: 'break-word',
                lineHeight: 1.5
              }}
            >
              ⚠ <strong>Policy Rule:</strong> CivicSense does <em>not</em> automatically reject or discard reports. A municipal officer must conduct a manual inspection to verify this discrepancy.
            </div>
          </div>
        </div>
      )}

      {/* Main 2-Column Desktop Grid for Perception Intel */}
      <div
        className="vision-content-grid"
        style={{
          display: 'grid',
          gridTemplateColumns: '1.3fr 1fr',
          gap: '1.5rem',
          marginTop: '1.5rem',
          alignItems: 'start'
        }}
      >
        {/* Left Column: Visual Summary, Detected Issue, Category Alignment, Attributes */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Card: Visual Summary & Issue */}
          <div
            style={{
              padding: '1.25rem',
              borderRadius: 'var(--radius-md, 8px)',
              backgroundColor: 'var(--color-surface-muted, #f8fafc)',
              border: '1px solid var(--color-border)'
            }}
          >
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.35rem' }}>
              Visual Evidence Summary
            </div>
            <p style={{ fontSize: 'var(--font-size-sm, 0.875rem)', color: 'var(--color-text-primary)', lineHeight: 1.6, margin: 0 }}>
              {vision.summary || 'Visual evidence evaluated cleanly by vision engine.'}
            </p>

            {vision.detectedIssue && (
              <div style={{ marginTop: '0.85rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}>
                <span className="text-xs text-muted" style={{ fontWeight: 600, display: 'block', marginBottom: '0.2rem' }}>
                  Detected Physical Issue:
                </span>
                <span style={{ fontSize: 'var(--font-size-sm, 0.875rem)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                  {vision.detectedIssue}
                </span>
              </div>
            )}
          </div>

          {/* Card: Category Alignment & Citizen Comparison */}
          <div
            style={{
              padding: '1.25rem',
              borderRadius: 'var(--radius-md, 8px)',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)'
            }}
          >
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.75rem' }}>
              Category Alignment Comparison
            </div>

            <div className="category-alignment-comparison">
              <div>
                <span className="text-xs text-muted" style={{ display: 'block', fontSize: '0.7rem', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                  Citizen Selected
                </span>
                <CategoryBadge category={report.category} />
              </div>

              <div style={{ textAlign: 'center' }}>
                <span className="text-xs text-muted" style={{ display: 'block', fontSize: '0.7rem', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                  Vision Suggested
                </span>
                <CategoryBadge category={vision.suggestedCategory || report.category} />
              </div>

              <div>
                <span className="text-xs text-muted" style={{ display: 'block', fontSize: '0.7rem', textTransform: 'uppercase', marginBottom: '0.2rem' }}>
                  Visual Match
                </span>
                {isMatch != null ? (
                  <span
                    className={`badge ${isMatch ? 'badge-success' : 'badge-warning'}`}
                    style={{ fontSize: '0.75rem', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                  >
                    {isMatch ? (
                      <>
                        <CheckCircle2 size={13} /> Consistent Match
                      </>
                    ) : (
                      <>
                        <HelpCircle size={13} /> Divergent Perception
                      </>
                    )}
                  </span>
                ) : (
                  <span className="badge badge-neutral" style={{ fontSize: '0.75rem' }}>
                    Not Compared
                  </span>
                )}
              </div>
            </div>
          </div>

          {/* Observable Physical Attributes */}
          {attributes.length > 0 && (
            <div
              style={{
                padding: '1.25rem',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface)'
              }}
            >
              <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.75rem' }}>
                Observable Physical Attributes ({attributes.length})
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                {attributes.map((attr, idx) => {
                  const confPct = attr.confidence != null ? Math.round(attr.confidence * 100) : null;
                  return (
                    <div
                      key={idx}
                      className="vision-attribute-item"
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', minWidth: 0, wordBreak: 'break-word' }}>
                        <strong style={{ color: 'var(--color-text-primary)', textTransform: 'capitalize' }}>
                          {attr.name ? attr.name.replace(/_/g, ' ') : `Attribute ${idx + 1}`}:
                        </strong>
                        <span style={{ color: 'var(--color-text-secondary)', wordBreak: 'break-word' }}>
                          {String(attr.value)}
                        </span>
                      </div>

                      {confPct != null && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexShrink: 0 }}>
                          <div
                            style={{
                              width: '50px',
                              height: '6px',
                              backgroundColor: 'var(--color-border)',
                              borderRadius: '3px',
                              overflow: 'hidden'
                            }}
                          >
                            <div
                              style={{
                                width: `${confPct}%`,
                                height: '100%',
                                backgroundColor: confPct >= 80 ? 'var(--color-success)' : 'var(--color-warning)'
                              }}
                            />
                          </div>
                          <span style={{ fontWeight: 600, color: 'var(--color-text-muted)', minWidth: '32px', textAlign: 'right' }}>
                            {confPct}%
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Uncertainty Notes Callout */}
          {vision.uncertaintyNotes && (
            <div
              style={{
                padding: '0.85rem 1rem',
                borderRadius: 'var(--radius-sm, 6px)',
                backgroundColor: 'var(--color-surface-muted, #f8fafc)',
                border: '1px dashed var(--color-border-strong, #cbd5e1)',
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.6rem'
              }}
            >
              <HelpCircle size={16} style={{ color: 'var(--color-text-muted)', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <span className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                  Model Uncertainty Notes
                </span>
                <p style={{ margin: '0.2rem 0 0 0', fontSize: 'var(--font-size-xs, 0.75rem)', color: 'var(--color-text-secondary)', lineHeight: 1.5 }}>
                  {vision.uncertaintyNotes}
                </p>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Image Quality, Usability & Evaluated Evidence Thumbnails */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
          {/* Card: Image Quality & Usability Assessment */}
          <div
            style={{
              padding: '1.25rem',
              borderRadius: 'var(--radius-md, 8px)',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)'
            }}
          >
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.75rem' }}>
              Image Quality & Usability
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Overall Usability</span>
                <span className={`badge ${usabilityMeta.variant}`} style={{ fontSize: '0.75rem' }}>
                  {quality.usability || 'USABLE'}
                </span>
              </div>

              {/* Degradation Flags */}
              <div className="quality-flags-grid">
                <QualityFlag label="Blurry" isDegraded={quality.isBlurry} />
                <QualityFlag label="Low Light" isDegraded={quality.isLowLight} />
                <QualityFlag label="Obstructed" isDegraded={quality.isObstructed} />
              </div>

              {quality.qualityNotes && (
                <div
                  style={{
                    marginTop: '0.5rem',
                    padding: '0.65rem 0.75rem',
                    borderRadius: 'var(--radius-sm, 6px)',
                    backgroundColor: 'var(--color-surface-muted, #f8fafc)',
                    fontSize: 'var(--font-size-xs, 0.75rem)',
                    color: 'var(--color-text-secondary)',
                    lineHeight: 1.5
                  }}
                >
                  <strong style={{ display: 'block', color: 'var(--color-text-primary)', marginBottom: '0.15rem' }}>
                    Quality Notes:
                  </strong>
                  {quality.qualityNotes}
                </div>
              )}
            </div>
          </div>

          {/* Card: Evaluated Evidence Photos (AuthenticatedImage) */}
          {report.images && report.images.length > 0 && (
            <div
              style={{
                padding: '1.25rem',
                borderRadius: 'var(--radius-md, 8px)',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface)'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: '0.75rem'
                }}
              >
                <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                  Evaluated Evidence Photos ({report.images.length})
                </div>
                <span className="text-xs text-muted" style={{ fontSize: '0.7rem' }}>
                  Protected by RBAC
                </span>
              </div>

              <div className="vision-evidence-grid">
                {report.images.map((img, idx) => (
                  <div
                    key={idx}
                    style={{
                      borderRadius: 'var(--radius-sm, 6px)',
                      overflow: 'hidden',
                      border: '1px solid var(--color-border)',
                      position: 'relative',
                      backgroundColor: 'var(--color-surface-muted)'
                    }}
                  >
                    <button
                      type="button"
                      onClick={() => onImageClick && onImageClick({ url: img.url, name: img.originalName || `Evidence ${idx + 1}` })}
                      style={{
                        display: 'block',
                        width: '100%',
                        padding: 0,
                        border: 'none',
                        background: 'none',
                        cursor: onImageClick ? 'pointer' : 'default',
                        textAlign: 'left'
                      }}
                      aria-label={onImageClick ? `View full photo: ${img.originalName || `Evidence ${idx + 1}`}` : `Evaluated photo evidence ${idx + 1}`}
                      title={onImageClick ? 'Click to inspect full photo' : 'Evaluated photo evidence'}
                    >
                      <AuthenticatedImage
                        src={img.url}
                        reportId={report._id}
                        alt={img.originalName || `Evaluated photo evidence ${idx + 1}`}
                        style={{
                          width: '100%',
                          height: '110px',
                          objectFit: 'cover',
                          display: 'block'
                        }}
                      />
                    </button>
                    {onImageClick && (
                      <div
                        style={{
                          position: 'absolute',
                          bottom: '6px',
                          right: '6px',
                          backgroundColor: 'rgba(0, 0, 0, 0.65)',
                          color: '#ffffff',
                          borderRadius: '4px',
                          padding: '3px 6px',
                          fontSize: '0.65rem',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '3px',
                          pointerEvents: 'none'
                        }}
                      >
                        <Maximize2 size={11} />
                        <span>Zoom</span>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Execution & Model Perception Metadata Footer */}
      <div
        style={{
          marginTop: '1.5rem',
          padding: '0.75rem 1rem',
          borderRadius: 'var(--radius-md, 8px)',
          backgroundColor: 'var(--color-surface-muted, #f8fafc)',
          border: '1px solid var(--color-border)',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          fontSize: 'var(--font-size-xs, 0.75rem)',
          color: 'var(--color-text-muted)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', flexWrap: 'wrap' }}>
          <div>
            <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>Model: </span>
            <span style={{ fontFamily: 'monospace' }}>{vision.model || 'llava:7b'}</span>
          </div>

          <div>
            <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>Prompt: </span>
            <span>{vision.promptVersion || 'vision-v1'}</span>
          </div>

          {vision.isStale && (
            <span className="badge badge-warning" style={{ fontSize: '0.65rem' }}>
              Pre-dates latest workflow
            </span>
          )}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          <Clock size={13} />
          <span>
            Observed:{' '}
            {vision.analyzedAt
              ? new Date(vision.analyzedAt).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
              : 'Recently'}
          </span>
        </div>
      </div>
    </div>
  );
}

/**
 * Small helper for image quality degradation boolean flags
 */
function QualityFlag({ label, isDegraded }) {
  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.35rem',
        padding: '0.35rem 0.5rem',
        borderRadius: 'var(--radius-sm, 6px)',
        backgroundColor: isDegraded ? 'var(--color-warning-bg, #fffbeb)' : 'var(--color-surface-muted, #f1f5f9)',
        border: `1px solid ${isDegraded ? 'var(--color-warning-border, #fde68a)' : 'var(--color-border)'}`,
        fontSize: '0.7rem'
      }}
    >
      {isDegraded ? (
        <AlertTriangle size={12} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
      ) : (
        <CheckCircle2 size={12} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
      )}
      <span style={{ color: isDegraded ? '#92400e' : 'var(--color-text-muted)' }}>
        {label}:
      </span>
      <strong style={{ color: isDegraded ? '#92400e' : 'var(--color-text-primary)' }}>
        {isDegraded ? 'Yes' : 'No'}
      </strong>
    </div>
  );
}
