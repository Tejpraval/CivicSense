import React, { useState } from 'react';
import { resolutionService } from '../../services/resolutionService';
import {
  Sparkles,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Eye,
  Info,
  ShieldAlert,
  Loader2
} from 'lucide-react';

export default function VisionAdvisoryPanel({
  resolutionId,
  aiAssistance,
  onAnalysisUpdated,
  disabled = false
}) {
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState(null);

  const handleRunAnalysis = async () => {
    if (analyzing || disabled) return;
    setAnalyzing(true);
    setError(null);

    try {
      const response = await resolutionService.analyzeResolutionVision(resolutionId);
      if (onAnalysisUpdated && response?.aiVerificationAssistance) {
        onAnalysisUpdated(response.aiVerificationAssistance);
      }
    } catch (err) {
      setError(err.message || 'Vision analysis failed or is unavailable at this time.');
    } finally {
      setAnalyzing(false);
    }
  };

  const hasAnalysis = Boolean(aiAssistance && aiAssistance.status && aiAssistance.status !== 'pending');
  const isDegraded = aiAssistance?.status === 'degraded' || aiAssistance?.status === 'failed';
  const confidencePercent = aiAssistance?.confidence !== null && aiAssistance?.confidence !== undefined
    ? Math.round(aiAssistance.confidence * 100)
    : null;

  return (
    <div
      className="card"
      style={{
        borderRadius: 'var(--radius-lg)',
        border: '2px solid var(--color-primary-border)',
        backgroundColor: 'var(--color-surface)',
        overflow: 'hidden',
        marginBottom: '1.75rem',
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      {/* Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '1rem 1.25rem',
          backgroundColor: 'var(--color-primary-light)',
          borderBottom: '1px solid var(--color-primary-border)',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
          <div
            style={{
              width: '32px',
              height: '32px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-primary)',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Sparkles size={18} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0, color: 'var(--color-text-primary)' }}>
                AI-Assisted Visual Assessment
              </h3>
              <span
                className="badge"
                style={{
                  backgroundColor: '#ffffff',
                  color: 'var(--color-primary)',
                  border: '1px solid var(--color-primary-border)',
                  fontSize: '0.65rem',
                  fontWeight: 700
                }}
              >
                Advisory Only
              </span>
            </div>
            <span style={{ fontSize: '0.75rem', color: 'var(--color-text-secondary)' }}>
              Multimodal Vision AI comparison of Before & After photographic evidence
            </span>
          </div>
        </div>

        {/* Re-Analyze Action Button */}
        {!disabled && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleRunAnalysis}
            disabled={analyzing}
            style={{ minHeight: '44px', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}
          >
            {analyzing ? (
              <>
                <Loader2 size={14} className="animate-spin" />
                <span>Analyzing Evidence...</span>
              </>
            ) : (
              <>
                <RefreshCw size={14} />
                <span>{hasAnalysis ? 'Re-Analyze with Vision AI' : 'Run Vision AI Assessment'}</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Advisory Mandatory Notice Banner */}
      <div
        style={{
          padding: '0.6rem 1.25rem',
          backgroundColor: 'var(--color-surface-muted)',
          borderBottom: '1px solid var(--color-border)',
          fontSize: 'var(--font-size-xs)',
          color: 'var(--color-text-secondary)',
          display: 'flex',
          alignItems: 'center',
          gap: '0.5rem'
        }}
      >
        <Info size={15} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
        <span>
          <strong>Human verification is required.</strong> AI findings are advisory aids and do not constitute an official municipal approval, verification, or resolution.
        </span>
      </div>

      {/* Error / Degraded Notification */}
      {error && (
        <div
          style={{
            margin: '1rem 1.25rem 0',
            padding: '0.75rem 1rem',
            backgroundColor: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid var(--color-danger-border)',
            borderRadius: 'var(--radius-md)',
            fontSize: 'var(--font-size-xs)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.4rem'
          }}
        >
          <AlertTriangle size={15} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Main Body Content */}
      <div style={{ padding: '1.25rem' }}>
        {!hasAnalysis ? (
          <div style={{ textAlign: 'center', padding: '1.5rem 0', color: 'var(--color-text-muted)' }}>
            <Eye size={32} style={{ margin: '0 auto 0.5rem', opacity: 0.5 }} />
            <p style={{ fontSize: 'var(--font-size-sm)', margin: '0 0 0.5rem 0', fontWeight: 600 }}>
              No Vision AI analysis has been run for this submission yet.
            </p>
            <p style={{ fontSize: 'var(--font-size-xs)', margin: 0, color: 'var(--color-text-muted)' }}>
              Click "Run Vision AI Assessment" above to generate a comparative perception report on the attached evidence.
            </p>
          </div>
        ) : isDegraded ? (
          <div
            style={{
              padding: '1rem',
              backgroundColor: 'var(--color-warning-bg)',
              border: '1px solid var(--color-warning-border)',
              borderRadius: 'var(--radius-md)',
              fontSize: 'var(--font-size-sm)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: 'var(--color-warning)', fontWeight: 700, marginBottom: '0.35rem' }}>
              <AlertTriangle size={18} />
              <span>Vision AI Service Degraded / Unavailable</span>
            </div>
            <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)', lineHeight: 1.5 }}>
              The automated vision comparison could not complete with standard confidence. You may continue manual human review of the photographic evidence below to verify or reject this resolution.
            </p>
            {aiAssistance.uncertaintyNotes && (
              <div style={{ marginTop: '0.5rem', fontSize: '0.75rem', color: 'var(--color-text-secondary)', fontStyle: 'italic' }}>
                Technical Note: {aiAssistance.uncertaintyNotes}
              </div>
            )}
          </div>
        ) : (
          <div>
            {/* Finding Overview Pill Box */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))',
                gap: '0.75rem',
                marginBottom: '1rem'
              }}
            >
              {/* Plausibility Assessment */}
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: aiAssistance.isPlausibleFix ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                  border: `1px solid ${aiAssistance.isPlausibleFix ? 'var(--color-success-border)' : 'var(--color-warning-border)'}`,
                  borderRadius: 'var(--radius-md)'
                }}
              >
                <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                  Visual Assessment
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontWeight: 800, fontSize: 'var(--font-size-sm)', color: aiAssistance.isPlausibleFix ? 'var(--color-success)' : 'var(--color-warning)', flexWrap: 'wrap' }}>
                  {aiAssistance.isPlausibleFix ? <CheckCircle2 size={16} /> : <AlertTriangle size={16} />}
                  <span style={{ wordBreak: 'break-word' }}>
                    {aiAssistance.isPlausibleFix ? 'Potential visual improvement detected' : 'Inconclusive / Visual check required'}
                  </span>
                </div>
              </div>

              {/* Confidence */}
              {confidencePercent !== null && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: 'var(--color-surface-muted)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)'
                  }}
                >
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                    Model Confidence
                  </span>
                  <div style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
                    {confidencePercent}%
                  </div>
                </div>
              )}

              {/* Image Usability Quality */}
              {aiAssistance.quality && (
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: 'var(--color-surface-muted)',
                    border: '1px solid var(--color-border)',
                    borderRadius: 'var(--radius-md)'
                  }}
                >
                  <span style={{ fontSize: '0.7rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.2rem' }}>
                    Photographic Quality
                  </span>
                  <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 700, color: 'var(--color-text-primary)', flexWrap: 'wrap', display: 'flex', alignItems: 'center' }}>
                    <span>{aiAssistance.quality.usability || 'USABLE'}</span>
                    {(aiAssistance.quality.isBlurry || aiAssistance.quality.isLowLight || aiAssistance.quality.isObstructed) && (
                      <span style={{ fontSize: '0.7rem', color: 'var(--color-warning)', fontWeight: 600, marginLeft: '0.35rem' }}>
                        ({[
                          aiAssistance.quality.isBlurry && 'Blurry',
                          aiAssistance.quality.isLowLight && 'Low Light',
                          aiAssistance.quality.isObstructed && 'Obstructed'
                        ].filter(Boolean).join(', ')})
                      </span>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* AI Summary Observation Text */}
            {aiAssistance.summary && (
              <div style={{ marginBottom: '1rem' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'block', marginBottom: '0.3rem' }}>
                  Visual Summary of Observations
                </span>
                <div
                  style={{
                    padding: '0.75rem 1rem',
                    backgroundColor: 'var(--color-surface-muted)',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    fontSize: 'var(--font-size-sm)',
                    lineHeight: 1.5,
                    color: 'var(--color-text-primary)',
                    wordBreak: 'break-word'
                  }}
                >
                  {aiAssistance.summary}
                </div>
              </div>
            )}

            {/* Detected Issue & Detected Fix Grid */}
            {(aiAssistance.detectedIssue || aiAssistance.detectedFix) && (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
                {aiAssistance.detectedIssue && (
                  <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-muted)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#b45309', textTransform: 'uppercase', display: 'block', marginBottom: '0.2rem' }}>
                      Detected Initial Condition (Before)
                    </span>
                    <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)', lineHeight: 1.4, wordBreak: 'break-word', display: 'block' }}>
                      {aiAssistance.detectedIssue}
                    </span>
                  </div>
                )}

                {aiAssistance.detectedFix && (
                  <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-muted)', borderRadius: 'var(--radius-md)', border: '1px solid var(--color-border)' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#15803d', textTransform: 'uppercase', display: 'block', marginBottom: '0.2rem' }}>
                      Detected Remediation (After)
                    </span>
                    <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)', lineHeight: 1.4, wordBreak: 'break-word', display: 'block' }}>
                      {aiAssistance.detectedFix}
                    </span>
                  </div>
                )}
              </div>
            )}

            {/* Contradiction Alert if flagged */}
            {aiAssistance.contradictionDetected && (
              <div
                style={{
                  padding: '0.75rem 1rem',
                  backgroundColor: 'var(--color-danger-bg)',
                  border: '1px solid var(--color-danger-border)',
                  borderRadius: 'var(--radius-md)',
                  marginBottom: '1rem',
                  display: 'flex',
                  alignItems: 'flex-start',
                  gap: '0.5rem'
                }}
              >
                <ShieldAlert size={18} style={{ color: 'var(--color-danger)', flexShrink: 0, marginTop: '2px' }} />
                <div>
                  <strong style={{ color: 'var(--color-danger)', fontSize: 'var(--font-size-xs)' }}>
                    Potential Contradiction Flagged by Vision AI:
                  </strong>
                  <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)', marginTop: '0.2rem', lineHeight: 1.4, wordBreak: 'break-word' }}>
                    {aiAssistance.contradictionReason || 'Discrepancy detected between reported civic problem and visual evidence.'}
                  </div>
                </div>
              </div>
            )}

            {/* Uncertainty Notes if present */}
            {aiAssistance.uncertaintyNotes && (
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', fontStyle: 'italic', marginBottom: '0.75rem', wordBreak: 'break-word' }}>
                Uncertainty Note: {aiAssistance.uncertaintyNotes}
              </div>
            )}

            {/* Model Metadata Footer */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', fontSize: '0.7rem', color: 'var(--color-text-muted)', paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)', wordBreak: 'break-word' }}>
              <span className="text-break-ref">Model: {aiAssistance.model || 'llava:7b'} ({aiAssistance.promptVersion || 'm4c5-resolution-v1'})</span>
              {aiAssistance.analyzedAt && (
                <span>Analyzed on {new Date(aiAssistance.analyzedAt).toLocaleString()}</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
