import React, { useState, useEffect } from 'react';
import { getAiStatusMeta } from '../../constants/aiStatus';
import AiRecommendationBadge from '../common/AiRecommendationBadge';
import CategoryBadge from '../common/CategoryBadge';
import Button from '../common/Button';
import ErrorAlert from '../common/ErrorAlert';
import LoadingSpinner from '../common/LoadingSpinner';
import VisionAnalysisSection from './VisionAnalysisSection';
import {
  Sparkles,
  ShieldCheck,
  FileSearch,
  CheckCircle2,
  FileText,
  Layers,
  Clock,
  ArrowRight,
  SearchCheck,
  AlertCircle,
  AlertTriangle,
  Eye
} from 'lucide-react';

export default function AiAnalysisSection({
  report,
  isAnalyzing,
  activeAnalysisType = 'comprehensive',
  analysisError,
  rateLimitCooldown = 0,
  onAnalyze,
  onImageClick = null
}) {
  const aiMetadata = report?.aiMetadata;
  const statusKey = aiMetadata?.status || 'not_analyzed';
  const statusMeta = getAiStatusMeta(statusKey);
  const civicfix = aiMetadata?.civicfix;
  const vision = aiMetadata?.vision;
  const analysisMode = aiMetadata?.analysisMode;

  const hasCivicfix = Boolean(civicfix && civicfix.recommendation);
  const hasVision = Boolean(vision && (vision.status === 'completed' || vision.status === 'failed' || vision.status === 'unavailable'));
  const isPartialSuccess = statusKey === 'partial_success' || (hasCivicfix && (vision?.status === 'failed' || vision?.status === 'unavailable')) || (!hasCivicfix && vision?.status === 'completed');
  const isFailed = (statusKey === 'failed' || Boolean(analysisError)) && !hasCivicfix && !(vision?.status === 'completed');
  const isNotAnalyzed = statusKey === 'not_analyzed' && !isAnalyzing && !isFailed && !hasVision && !hasCivicfix;
  const hasImages = Boolean(report?.images && report?.images.length > 0);

  // Failure & Degradation state detection
  const isDegraded = !isPartialSuccess && (
    civicfix?.executionMetadata?.visualEvidenceMode === 'degraded_text_only' ||
    ((vision?.status === 'failed' || vision?.status === 'unavailable') && hasCivicfix)
  );

  // Existing contradiction fields detection:
  // - vision.contradictionDetected
  // - civicfix.complaintUnderstanding.unsupportedClaimDetected
  // - civicfix.evidenceAssessment.conflictingInformation
  const hasContradiction = Boolean(
    vision?.contradictionDetected ||
    civicfix?.complaintUnderstanding?.unsupportedClaimDetected ||
    (civicfix?.evidenceAssessment?.conflictingInformation && civicfix.evidenceAssessment.conflictingInformation.length > 0)
  );

  return (
    <div className="card ai-analysis-section" style={{ marginTop: '2rem' }}>
      {/* Top Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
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
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              border: '1px solid var(--color-primary-border)'
            }}
          >
            <Sparkles size={20} />
          </div>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
              <h2 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, margin: 0 }}>
                AI Analysis & Decision Intelligence
              </h2>
              <span className={`badge badge-${statusMeta.badgeVariant}`}>
                {statusMeta.label}
              </span>
              {analysisMode && (
                <span
                  style={{
                    fontSize: '0.7rem',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    padding: '0.2rem 0.55rem',
                    borderRadius: 'var(--radius-sm)',
                    backgroundColor: 'var(--color-surface-muted)',
                    color: 'var(--color-text-secondary)',
                    border: '1px solid var(--color-border)'
                  }}
                >
                  Mode: {analysisMode === 'comprehensive' ? 'Comprehensive' : analysisMode === 'vision' ? 'Vision Perception' : 'CivicFix Workflow'}
                </span>
              )}
            </div>
            <p className="text-xs text-muted" style={{ margin: '0.2rem 0 0 0' }}>
              Multi-Agent Perception & Policy Decision Support (Desktop Operational Review)
            </p>
          </div>
        </div>

        {/* 3 Explicit Analysis Actions (Always accessible in header) */}
        <div className="ai-header-actions">
          {/* Action 1: Comprehensive */}
          <Button
            variant="primary"
            size="sm"
            onClick={() => onAnalyze('comprehensive')}
            loading={isAnalyzing && activeAnalysisType === 'comprehensive'}
            disabled={isAnalyzing || rateLimitCooldown > 0}
            icon={Sparkles}
            title={rateLimitCooldown > 0 ? `Rate limit cooldown: ${rateLimitCooldown}s remaining` : 'Comprehensive Analysis: Visual evidence + CivicFix workflow analysis'}
          >
            Comprehensive
          </Button>

          {/* Action 2: Vision Evidence */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => onAnalyze('vision')}
            loading={isAnalyzing && activeAnalysisType === 'vision'}
            disabled={isAnalyzing || rateLimitCooldown > 0 || !hasImages}
            icon={Eye}
            title={rateLimitCooldown > 0 ? `Rate limit cooldown: ${rateLimitCooldown}s remaining` : (hasImages ? 'Vision: Visual evidence analysis' : 'Report contains no image evidence')}
          >
            Vision Evidence
          </Button>

          {/* Action 3: CivicFix Workflow */}
          <Button
            variant="outline"
            size="sm"
            onClick={() => onAnalyze('civicfix')}
            loading={isAnalyzing && activeAnalysisType === 'civicfix'}
            disabled={isAnalyzing || rateLimitCooldown > 0}
            icon={FileText}
            title={rateLimitCooldown > 0 ? `Rate limit cooldown: ${rateLimitCooldown}s remaining` : 'CivicFix: Text/policy workflow analysis'}
          >
            CivicFix Workflow
          </Button>
        </div>
      </div>

      {/* Rate Limit Cooldown Active Banner */}
      {rateLimitCooldown > 0 && (
        <div
          data-testid="ai-ratelimit-banner"
          style={{
            marginTop: '0.75rem',
            marginBottom: '0.75rem',
            padding: '0.75rem 1rem',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            borderRadius: 'var(--radius-md)',
            display: 'flex',
            alignItems: 'center',
            gap: '0.75rem',
            color: '#92400e',
            fontSize: 'var(--font-size-xs)',
            fontWeight: 500
          }}
        >
          <Clock size={16} style={{ color: '#d97706', flexShrink: 0 }} />
          <div>
            <strong>AI Rate Limit Active:</strong> Upstream AI service quota cooldown in progress. Please wait{' '}
            <strong>{rateLimitCooldown}s</strong> before initiating another analysis.
          </div>
        </div>
      )}

      {/* Independent Component Status Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: '1.5rem',
          flexWrap: 'wrap',
          padding: '0.75rem 1rem',
          backgroundColor: 'var(--color-surface-muted, #f8fafc)',
          borderRadius: 'var(--radius-md)',
          marginTop: '1rem',
          marginBottom: '0.75rem',
          border: '1px solid var(--color-border)',
          fontSize: '0.8rem'
        }}
      >
        <span style={{ fontWeight: 700, color: 'var(--color-text-secondary)' }}>Component Status:</span>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: 'var(--color-text-muted)' }}>Vision Perception:</span>
          {!hasImages ? (
            <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>N/A (No Photos)</span>
          ) : vision?.status === 'completed' ? (
            <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>Completed</span>
          ) : vision?.status === 'unavailable' ? (
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Temporarily Unavailable</span>
          ) : vision?.status === 'failed' ? (
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Unavailable</span>
          ) : isAnalyzing && activeAnalysisType !== 'civicfix' ? (
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Processing...</span>
          ) : (
            <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>Not Analyzed</span>
          )}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <span style={{ color: 'var(--color-text-muted)' }}>CivicFix Policy Decision:</span>
          {hasCivicfix ? (
            <span className="badge badge-success" style={{ fontSize: '0.7rem' }}>Completed</span>
          ) : isAnalyzing && activeAnalysisType !== 'vision' ? (
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Processing...</span>
          ) : statusKey === 'failed' && !hasCivicfix ? (
            <span className="badge badge-danger" style={{ fontSize: '0.7rem' }}>Failed</span>
          ) : statusKey === 'partial_success' && !hasCivicfix ? (
            <span className="badge badge-warning" style={{ fontSize: '0.7rem' }}>Unavailable</span>
          ) : (
            <span className="badge badge-neutral" style={{ fontSize: '0.7rem' }}>Not Analyzed</span>
          )}
        </div>
      </div>

      {/* Prominent Human Review Disclaimer Banner */}
      <div
        style={{
          marginTop: '1.25rem',
          marginBottom: '1rem',
          padding: '0.875rem 1.25rem',
          borderRadius: 'var(--radius-md)',
          backgroundColor: '#f8fafc',
          border: '1px solid #cbd5e1',
          borderLeft: '4px solid var(--color-primary)',
          display: 'flex',
          alignItems: 'flex-start',
          gap: '0.75rem'
        }}
      >
        <ShieldCheck
          size={20}
          style={{ color: 'var(--color-primary)', flexShrink: 0, marginTop: '2px' }}
        />
        <div style={{ fontSize: 'var(--font-size-sm)', lineHeight: 1.5 }}>
          <strong style={{ color: 'var(--color-text-primary)', display: 'block', marginBottom: '0.2rem' }}>
            AI Intelligence — Human Review Required
          </strong>
          <span style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-xs)' }}>
            CivicSense AI outputs provide automated perception and decision-support intelligence for municipal authorities.
            AI classification and recommendations do <strong>not</strong> replace human discretion, alter citizen-submitted data, or automatically change official report status.
          </span>
        </div>
      </div>

      {/* Distinction Explainer Bar */}
      <div
        style={{
          padding: '0.5rem 0.85rem',
          backgroundColor: 'var(--color-surface-muted, #f8fafc)',
          borderRadius: 'var(--radius-sm)',
          border: '1px solid var(--color-border)',
          marginBottom: '1.25rem',
          fontSize: '0.75rem',
          color: 'var(--color-text-muted)',
          display: 'flex',
          alignItems: 'center',
          gap: '1.25rem',
          flexWrap: 'wrap'
        }}
      >
        <div>
          <strong style={{ color: 'var(--color-text-secondary)' }}>Vision: </strong>
          <span>Visual evidence analysis</span>
        </div>
        <div>
          <strong style={{ color: 'var(--color-text-secondary)' }}>CivicFix: </strong>
          <span>Text/policy workflow analysis</span>
        </div>
        <div>
          <strong style={{ color: 'var(--color-primary)' }}>Comprehensive: </strong>
          <span>Visual evidence + CivicFix workflow analysis</span>
        </div>
      </div>

      {/* Partial Success Alert Banner */}
      {isPartialSuccess && (
        <div
          role="status"
          style={{
            marginBottom: '1.25rem',
            padding: '0.85rem 1.25rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            borderLeft: '4px solid #d97706',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem'
          }}
        >
          <AlertTriangle size={18} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: 'var(--font-size-sm)' }}>
            <strong style={{ color: '#92400e', display: 'block', marginBottom: '0.15rem' }}>
              Partial AI Intelligence Available
            </strong>
            <span style={{ color: '#78350f', fontSize: 'var(--font-size-xs)', lineHeight: 1.5 }}>
              {hasCivicfix && (vision?.status === 'failed' || vision?.status === 'unavailable') ? (
                <>Vision AI service was temporarily unavailable or busy. CivicSense successfully completed full CivicFix policy and workflow recommendations. All citizen evidence photos remain intact for manual review. <strong>Citizen report status is unaffected.</strong></>
              ) : vision?.status === 'completed' && !hasCivicfix ? (
                <>Photographic evidence analysis completed successfully. CivicFix policy workflow was temporarily unavailable. <strong>Citizen report status is unaffected.</strong></>
              ) : (
                <>One or more intelligence components completed while others were unavailable. Citizen report submission remains fully active.</>
              )}
            </span>
          </div>
        </div>
      )}

      {/* Graceful Degradation Warning Banner */}
      {isDegraded && (
        <div
          role="status"
          style={{
            marginBottom: '1.25rem',
            padding: '0.85rem 1.25rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: '#fffbeb',
            border: '1px solid #fde68a',
            borderLeft: '4px solid #d97706',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem'
          }}
        >
          <AlertTriangle size={18} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
          <div style={{ fontSize: 'var(--font-size-sm)' }}>
            <strong style={{ color: '#92400e', display: 'block', marginBottom: '0.15rem' }}>
              Comprehensive Mode Note: Visual Analysis Degraded
            </strong>
            <span style={{ color: '#78350f', fontSize: 'var(--font-size-xs)', lineHeight: 1.5 }}>
              Visual evidence analysis encountered an issue or could not process attached photos. The system safely and automatically degraded to resilient text-only CivicFix workflow analysis. Citizen report data remains complete.
            </span>
          </div>
        </div>
      )}

      {/* Contradiction Warning Alert */}
      {hasContradiction && (
        <div
          role="alert"
          style={{
            marginBottom: '1.25rem',
            padding: '1rem 1.25rem',
            borderRadius: 'var(--radius-md)',
            backgroundColor: '#fffbeb',
            border: '1px solid #fcd34d',
            borderLeft: '5px solid #d97706',
            display: 'flex',
            alignItems: 'flex-start',
            gap: '0.75rem'
          }}
        >
          <AlertTriangle size={20} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
          <div style={{ flex: 1, fontSize: 'var(--font-size-sm)' }}>
            <strong style={{ color: '#92400e', display: 'block', fontSize: 'var(--font-size-base)', marginBottom: '0.2rem' }}>
              Potential Discrepancy / Contradiction Flagged — Human Review Required
            </strong>
            <div style={{ color: '#78350f', fontSize: 'var(--font-size-xs)', lineHeight: 1.5 }}>
              {vision?.contradictionDetected && (
                <p style={{ margin: '0 0 0.35rem 0' }}>
                  <strong>Visual Evidence Contradiction:</strong> {vision.contradictionReason || 'Observable visual features contradict the reported issue description.'}
                </p>
              )}
              {civicfix?.complaintUnderstanding?.unsupportedClaimDetected && (
                <p style={{ margin: '0 0 0.35rem 0' }}>
                  <strong>Complaint Integrity:</strong> Citizen complaint contains unsupported claims or physical description discrepancies.
                </p>
              )}
              {civicfix?.evidenceAssessment?.conflictingInformation && civicfix.evidenceAssessment.conflictingInformation.length > 0 && (
                <p style={{ margin: '0 0 0.35rem 0' }}>
                  <strong>Conflicting Information:</strong> {civicfix.evidenceAssessment.conflictingInformation.join(', ')}
                </p>
              )}
            </div>
            <div
              style={{
                marginTop: '0.4rem',
                fontSize: '0.75rem',
                color: '#92400e',
                fontWeight: 600,
                backgroundColor: 'rgba(255, 255, 255, 0.7)',
                padding: '0.35rem 0.6rem',
                borderRadius: 'var(--radius-sm)',
                display: 'inline-block'
              }}
            >
              ⚠ <strong>Policy Rule:</strong> The report has NOT been automatically rejected. Official municipal review is required to resolve this discrepancy.
            </div>
          </div>
        </div>
      )}

      {/* STATE B: Actively Analyzing (Staged Sequential Process) */}
      {isAnalyzing && (
        <StagedAnalysisLoading activeAnalysisType={activeAnalysisType} />
      )}

      {/* STATE D: Overall Pipeline Error (Neither Vision nor Civicfix could run) */}
      {!isAnalyzing && isFailed && !hasVision && !hasCivicfix && (
        <div style={{ marginTop: '1rem' }}>
          <ErrorAlert
            message="AI analysis could not be completed"
            details={
              analysisError?.message ||
              aiMetadata?.errorMessage ||
              'Processing failed or timed out. Authorities may review the report directly.'
            }
            onRetry={rateLimitCooldown > 0 ? null : () => onAnalyze('comprehensive')}
          />
        </div>
      )}

      {/* STATE A: Not Analyzed (Selection Cards for 3 Modes) */}
      {isNotAnalyzed && (
        <div style={{ marginTop: '1rem' }}>
          <div style={{ textAlign: 'center', marginBottom: '1.5rem' }}>
            <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, marginBottom: '0.35rem' }}>
              Choose Analysis Mode to Evaluate Report
            </h3>
            <p className="text-xs text-muted" style={{ maxWidth: '560px', margin: '0 auto' }}>
              Select a specialized intelligence pipeline. Comprehensive analysis evaluates both photographic evidence and civic workflow policies.
            </p>
          </div>

          <div className="ai-mode-cards-grid">
            {/* Card 1: Comprehensive Analysis (Recommended) */}
            <div
              style={{
                border: '2px solid var(--color-primary)',
                borderRadius: 'var(--radius-md)',
                padding: '1.5rem',
                backgroundColor: 'var(--color-surface)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                position: 'relative',
                boxShadow: 'var(--shadow-sm)'
              }}
            >
              <div
                style={{
                  position: 'absolute',
                  top: '-10px',
                  right: '16px',
                  backgroundColor: 'var(--color-primary)',
                  color: '#ffffff',
                  fontSize: '0.65rem',
                  fontWeight: 800,
                  textTransform: 'uppercase',
                  padding: '2px 8px',
                  borderRadius: 'var(--radius-full)',
                  letterSpacing: '0.05em'
                }}
              >
                Recommended
              </div>

              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <Sparkles size={18} style={{ color: 'var(--color-primary)' }} />
                  <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, margin: 0 }}>
                    Comprehensive Analysis
                  </h4>
                </div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '0.5rem' }}>
                  Visual evidence + CivicFix workflow analysis
                </div>
                <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  Sequentially analyzes photo evidence, normalizes perceptions, and executes CivicFix policy reasoning with SOP retrieval.
                </p>
              </div>

              <div style={{ marginTop: '1.25rem' }}>
                <Button
                  variant="primary"
                  size="md"
                  onClick={() => onAnalyze('comprehensive')}
                  loading={isAnalyzing}
                  disabled={isAnalyzing || rateLimitCooldown > 0}
                  icon={Sparkles}
                  style={{ width: '100%' }}
                >
                  Run Comprehensive
                </Button>
              </div>
            </div>

            {/* Card 2: Vision Evidence Only */}
            <div
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '1.5rem',
                backgroundColor: 'var(--color-surface)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <Eye size={18} style={{ color: '#059669' }} />
                  <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, margin: 0 }}>
                    Analyze Vision Evidence
                  </h4>
                </div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: '#059669', marginBottom: '0.5rem' }}>
                  Visual evidence analysis
                </div>
                <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  Extracts visual summary, observable physical attributes, defect classification, and image quality metrics without dispatch decisions.
                </p>
              </div>

              <div style={{ marginTop: '1.25rem' }}>
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => onAnalyze('vision')}
                  loading={isAnalyzing}
                  disabled={isAnalyzing || rateLimitCooldown > 0 || !hasImages}
                  icon={Eye}
                  style={{ width: '100%' }}
                  title={hasImages ? 'Analyze visual evidence' : 'Report contains no image evidence'}
                >
                  {hasImages ? 'Analyze Vision' : 'No Images Available'}
                </Button>
                {!hasImages && (
                  <span className="text-xs text-muted" style={{ display: 'block', textAlign: 'center', marginTop: '0.35rem', fontSize: '0.7rem' }}>
                    Requires uploaded photo evidence
                  </span>
                )}
              </div>
            </div>

            {/* Card 3: CivicFix Workflow Only */}
            <div
              style={{
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-md)',
                padding: '1.5rem',
                backgroundColor: 'var(--color-surface)',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between'
              }}
            >
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <FileText size={18} style={{ color: 'var(--color-primary)' }} />
                  <h4 style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, margin: 0 }}>
                    CivicFix Workflow Analysis
                  </h4>
                </div>
                <div style={{ fontSize: '0.75rem', fontWeight: 600, color: 'var(--color-primary)', marginBottom: '0.5rem' }}>
                  Text/policy workflow analysis
                </div>
                <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', lineHeight: 1.5, margin: 0 }}>
                  Performs jurisdiction boundary checks, municipal standard operating procedure (SOP) retrieval, and dispatch readiness evaluation.
                </p>
              </div>

              <div style={{ marginTop: '1.25rem' }}>
                <Button
                  variant="outline"
                  size="md"
                  onClick={() => onAnalyze('civicfix')}
                  loading={isAnalyzing}
                  disabled={isAnalyzing || rateLimitCooldown > 0}
                  icon={FileText}
                  style={{ width: '100%' }}
                >
                  Run CivicFix
                </Button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* STATE C: Completed Intelligence (Vision Perception and/or CivicFix Workflow) */}
      {!isAnalyzing && (hasVision || hasCivicfix) && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem', marginTop: '1rem' }}>
          {/* 1. Vision Perception Section (if vision analyzed or comprehensive) */}
          {hasVision && (
            <VisionAnalysisSection
              report={report}
              visionData={vision}
              onImageClick={onImageClick}
            />
          )}

          {/* 2. CivicFix Multi-Agent Decision Intelligence (if civicfix analyzed or comprehensive) */}
          {hasCivicfix && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
              {/* Executive Recommendation & Taxonomy Card */}
              <div
                style={{
                  backgroundColor: 'var(--color-surface-muted)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.5rem'
                }}
              >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'flex-start',
                flexWrap: 'wrap',
                gap: '1rem',
                marginBottom: '1rem'
              }}
            >
              <div>
                <span className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
                  Recommended Action
                </span>
                <div style={{ marginTop: '0.4rem' }}>
                  <AiRecommendationBadge
                    recommendation={civicfix.recommendation}
                    size="md"
                  />
                </div>
              </div>

              {/* Category Alignment / Taxonomy Mapping */}
              <div
                className="category-alignment-responsive"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.75rem',
                  backgroundColor: 'var(--color-surface)',
                  padding: '0.5rem 0.85rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)',
                  flexWrap: 'wrap'
                }}
              >
                <div>
                  <div className="text-xs text-muted" style={{ fontSize: '0.65rem', textTransform: 'uppercase', fontWeight: 600 }}>
                    Citizen Category
                  </div>
                  <CategoryBadge category={report.category} />
                </div>

                <ArrowRight size={14} className="alignment-arrow" style={{ color: 'var(--color-text-muted)' }} />

                <div>
                  <div className="text-xs text-muted" style={{ fontSize: '0.65rem', textTransform: 'uppercase', fontWeight: 600 }}>
                    CivicFix Classification
                  </div>
                  <CategoryBadge category={civicfix.category || civicfix.taxonomyMapping?.civicfixCategory || report.category} />
                </div>

                <span
                  className={`badge ${civicfix.taxonomyMapping?.isExactMatch ? 'badge-success' : 'badge-warning'}`}
                  style={{ fontSize: '0.7rem', padding: '0.2rem 0.5rem', alignSelf: 'center' }}
                >
                  {civicfix.taxonomyMapping?.isExactMatch ? 'Exact Match' : 'Divergent'}
                </span>
              </div>
            </div>

            {/* Final Reason Callout */}
            {civicfix.finalReason && (
              <div
                style={{
                  backgroundColor: 'var(--color-surface)',
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '0.85rem 1rem',
                  marginTop: '0.75rem'
                }}
              >
                <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
                  Final Reason & Justification
                </div>
                <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)', lineHeight: 1.6 }}>
                  {civicfix.finalReason}
                </div>
              </div>
            )}
          </div>

          {/* Detailed 2-Column Grid */}
          <div className="grid-2col" style={{ gap: '1.25rem', alignItems: 'stretch' }}>
            {/* Column 1: Complaint Understanding & Boundaries */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* 1. Complaint Understanding Card */}
              <div
                style={{
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface)'
                }}
              >
                <h4
                  style={{
                    fontSize: 'var(--font-size-sm)',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--color-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    marginBottom: '1rem'
                  }}
                >
                  <FileText size={16} />
                  <span>Complaint Understanding</span>
                </h4>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Summary</span>
                    <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                      {civicfix.complaintUnderstanding?.summary || 'N/A'}
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Identified Location</span>
                    <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                      {civicfix.complaintUnderstanding?.location || 'N/A'}
                    </div>
                  </div>

                  <div>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Extracted Core Issue</span>
                    <div style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                      {civicfix.complaintUnderstanding?.issue || 'N/A'}
                    </div>
                  </div>

                  {/* Integrity Checklist */}
                  <div style={{ marginTop: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--color-border)' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600, display: 'block', marginBottom: '0.5rem' }}>
                      Integrity & Ambiguity Checks
                    </span>

                    <div className="integrity-checks-grid">
                      <CheckItem
                        label="Previous Complaint"
                        flag={civicfix.complaintUnderstanding?.previousComplaintMentioned}
                        positiveWhenFalse
                        truthyLabel="Mentioned"
                        falsyLabel="None Mentioned"
                      />
                      <CheckItem
                        label="Prior Unresolved"
                        flag={civicfix.complaintUnderstanding?.previousComplaintUnresolved}
                        positiveWhenFalse
                        truthyLabel="Unresolved"
                        falsyLabel="Clear"
                      />
                      <CheckItem
                        label="Ambiguity"
                        flag={civicfix.complaintUnderstanding?.ambiguityDetected}
                        positiveWhenFalse
                        truthyLabel="Detected"
                        falsyLabel="Unambiguous"
                      />
                      <CheckItem
                        label="Unsupported Claim"
                        flag={civicfix.complaintUnderstanding?.unsupportedClaimDetected}
                        positiveWhenFalse
                        truthyLabel="Detected"
                        falsyLabel="Supported"
                      />
                    </div>
                  </div>

                  {/* Missing Information */}
                  {civicfix.complaintUnderstanding?.missingInformation && (
                    <div style={{ marginTop: '0.25rem' }}>
                      <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Missing Information</span>
                      {civicfix.complaintUnderstanding.missingInformation.length > 0 ? (
                        <ul style={{ margin: '0.25rem 0 0 1.25rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-warning)' }}>
                          {civicfix.complaintUnderstanding.missingInformation.map((item, idx) => (
                            <li key={idx}>{item}</li>
                          ))}
                        </ul>
                      ) : (
                        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-success)', marginTop: '0.2rem' }}>
                          ✓ No critical information missing
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* 2. Workflow Boundary & Retrieval Card */}
              <div
                style={{
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface)'
                }}
              >
                <h4
                  style={{
                    fontSize: 'var(--font-size-sm)',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--color-secondary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    marginBottom: '1rem'
                  }}
                >
                  <SearchCheck size={16} />
                  <span>Workflow Boundary & Retrieval</span>
                </h4>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Boundary Status</span>
                    <span className="badge badge-primary">
                      {civicfix.boundary?.status || 'N/A'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Boundary Action</span>
                    <span className="badge badge-neutral">
                      {civicfix.boundary?.action || 'N/A'}
                    </span>
                  </div>

                  {civicfix.boundary?.reason && (
                    <div>
                      <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Boundary Reason</span>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>
                        {civicfix.boundary.reason}
                      </div>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.5rem', borderTop: '1px solid var(--color-border)' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>RAG Retrieval Allowed</span>
                    <span className={`badge ${civicfix.boundary?.allowRag ? 'badge-success' : 'badge-neutral'}`}>
                      {civicfix.boundary?.allowRag ? 'Allowed' : 'Disabled'}
                    </span>
                  </div>

                  {civicfix.retrieval && (
                    <div style={{ backgroundColor: 'var(--color-surface-muted)', padding: '0.75rem', borderRadius: 'var(--radius-sm)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                        <span className="text-xs text-muted" style={{ fontWeight: 600 }}>SOP Workflow Document</span>
                        {civicfix.retrieval.score != null && (
                          <span className="badge badge-info" style={{ fontSize: '0.65rem' }}>
                            Score: {(civicfix.retrieval.score * 100).toFixed(0)}%
                          </span>
                        )}
                      </div>
                      <code style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-primary)', wordBreak: 'break-all' }}>
                        {civicfix.retrieval.workflowDocument || 'None'}
                      </code>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Column 2: Evidence Assessment & Decision Engine */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* 3. Evidence Assessment & Evidence Guard Card */}
              <div
                style={{
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface)'
                }}
              >
                <h4
                  style={{
                    fontSize: 'var(--font-size-sm)',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--color-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    marginBottom: '1rem'
                  }}
                >
                  <FileSearch size={16} />
                  <span>Evidence Assessment & Guard</span>
                </h4>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Sufficiency</span>
                    <span
                      className={`badge ${
                        civicfix.evidenceAssessment?.sufficiency === 'SUFFICIENT'
                          ? 'badge-success'
                          : 'badge-warning'
                      }`}
                    >
                      {civicfix.evidenceAssessment?.sufficiency || 'N/A'}
                    </span>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Evidence Supported</span>
                    <span
                      className={`badge ${
                        civicfix.evidenceAssessment?.evidenceSupported ? 'badge-success' : 'badge-danger'
                      }`}
                    >
                      {civicfix.evidenceAssessment?.evidenceSupported ? 'Supported' : 'Unsupported'}
                    </span>
                  </div>

                  {civicfix.evidenceAssessment?.rationale && (
                    <div>
                      <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Evidence Rationale</span>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>
                        {civicfix.evidenceAssessment.rationale}
                      </div>
                    </div>
                  )}

                  {/* Evidence Guard Audit */}
                  <div
                    style={{
                      marginTop: '0.5rem',
                      padding: '0.75rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: civicfix.evidenceGuard?.applied ? 'var(--color-warning-bg)' : 'var(--color-surface-muted)',
                      border: `1px solid ${civicfix.evidenceGuard?.applied ? 'var(--color-warning-border)' : 'var(--color-border)'}`
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                      <span className="text-xs" style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                        Evidence Guardrail
                      </span>
                      <span className={`badge ${civicfix.evidenceGuard?.applied ? 'badge-warning' : 'badge-neutral'}`} style={{ fontSize: '0.65rem' }}>
                        {civicfix.evidenceGuard?.applied ? 'Guard Override Applied' : 'Passed Cleanly'}
                      </span>
                    </div>

                    {civicfix.evidenceGuard?.reason && (
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginBottom: '0.3rem' }}>
                        {civicfix.evidenceGuard.reason}
                      </div>
                    )}

                    <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                      Transition: <strong>{civicfix.evidenceGuard?.originalSufficiency || 'N/A'}</strong> → <strong>{civicfix.evidenceGuard?.finalSufficiency || 'N/A'}</strong>
                    </div>
                  </div>
                </div>
              </div>

              {/* 4. Decision & Decision Guard Card */}
              <div
                style={{
                  border: '1px solid var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface)'
                }}
              >
                <h4
                  style={{
                    fontSize: 'var(--font-size-sm)',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.04em',
                    color: 'var(--color-primary)',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    marginBottom: '1rem'
                  }}
                >
                  <Layers size={16} />
                  <span>Decision Agent & Decision Guard</span>
                </h4>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Synthesized Action</span>
                    <span className="badge badge-primary">
                      {civicfix.decision?.action || civicfix.recommendation || 'N/A'}
                    </span>
                  </div>

                  {civicfix.decision?.rationale && (
                    <div>
                      <span className="text-xs text-muted" style={{ fontWeight: 600 }}>Decision Rationale</span>
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginTop: '0.15rem' }}>
                        {civicfix.decision.rationale}
                      </div>
                    </div>
                  )}

                  {/* Decision Guard Audit */}
                  <div
                    style={{
                      marginTop: '0.5rem',
                      padding: '0.75rem',
                      borderRadius: 'var(--radius-sm)',
                      backgroundColor: civicfix.decisionGuard?.applied ? 'var(--color-warning-bg)' : 'var(--color-surface-muted)',
                      border: `1px solid ${civicfix.decisionGuard?.applied ? 'var(--color-warning-border)' : 'var(--color-border)'}`
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.3rem' }}>
                      <span className="text-xs" style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                        Decision Guardrail
                      </span>
                      <span className={`badge ${civicfix.decisionGuard?.applied ? 'badge-warning' : 'badge-neutral'}`} style={{ fontSize: '0.65rem' }}>
                        {civicfix.decisionGuard?.applied ? 'Safety Override Applied' : 'Passed Cleanly'}
                      </span>
                    </div>

                    {civicfix.decisionGuard?.reason && (
                      <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginBottom: '0.3rem' }}>
                        {civicfix.decisionGuard.reason}
                      </div>
                    )}

                    <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
                      Transition: <strong>{civicfix.decisionGuard?.originalAction || 'N/A'}</strong> → <strong>{civicfix.decisionGuard?.finalAction || 'N/A'}</strong>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Execution & Pipeline Metadata Footer */}
          <div
            style={{
              padding: '0.875rem 1.25rem',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '1rem',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-muted)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1.25rem', flexWrap: 'wrap' }}>
              <div>
                <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>Model: </span>
                <span style={{ fontFamily: 'monospace' }}>
                  {civicfix.executionMetadata?.model || aiMetadata?.classification?.model || 'llama3.2:3b'}
                </span>
              </div>

              <div>
                <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>Pipeline: </span>
                <span>v{civicfix.executionMetadata?.pipelineVersion || '1.0.0'}</span>
              </div>

              <div>
                <span style={{ fontWeight: 600, color: 'var(--color-text-secondary)' }}>Latency: </span>
                <span>
                  {civicfix.executionMetadata?.latencyMs != null
                    ? `${civicfix.executionMetadata.latencyMs} ms`
                    : 'N/A'}
                </span>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <Clock size={13} />
              <span>
                Analyzed:{' '}
                {civicfix.executionMetadata?.analyzedAt || aiMetadata?.analyzedAt
                  ? new Date(
                      civicfix.executionMetadata?.analyzedAt || aiMetadata?.analyzedAt
                    ).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })
                  : 'Recently'}
              </span>
            </div>
          </div>
        </div>
      )}
        </div>
      )}
    </div>
  );
}

/**
 * Reusable helper component for Boolean audit checklist items
 */
function CheckItem({ label, flag, positiveWhenFalse = false, truthyLabel = 'Yes', falsyLabel = 'No' }) {
  const isHealthy = positiveWhenFalse ? !flag : Boolean(flag);

  return (
    <div
      style={{
        display: 'flex',
        alignItems: 'center',
        gap: '0.4rem',
        padding: '0.35rem 0.5rem',
        borderRadius: 'var(--radius-sm)',
        backgroundColor: isHealthy ? 'var(--color-surface-muted)' : 'var(--color-warning-bg)',
        border: `1px solid ${isHealthy ? 'var(--color-border)' : 'var(--color-warning-border)'}`,
        fontSize: '0.75rem'
      }}
    >
      {isHealthy ? (
        <CheckCircle2 size={13} style={{ color: 'var(--color-success)', flexShrink: 0 }} />
      ) : (
        <AlertCircle size={13} style={{ color: 'var(--color-warning)', flexShrink: 0 }} />
      )}
      <span style={{ color: 'var(--color-text-secondary)' }}>{label}:</span>
      <strong style={{ color: isHealthy ? 'var(--color-text-primary)' : '#92400e' }}>
        {flag ? truthyLabel : falsyLabel}
      </strong>
    </div>
  );
}

/**
 * StagedAnalysisLoading Component
 * Communicates the staged process of the sequential comprehensive pipeline:
 * Step 1 — Analyzing evidence images
 * Step 2 — Normalizing visual evidence
 * Step 3 — Running CivicFix workflow analysis
 * Note: Clearly framed as a UI staged indicator based on known sequential workflow.
 */
function StagedAnalysisLoading({ activeAnalysisType }) {
  const [currentStep, setCurrentStep] = useState(1);

  useEffect(() => {
    if (activeAnalysisType !== 'comprehensive') return;

    const timer1 = setTimeout(() => setCurrentStep(2), 1800);
    const timer2 = setTimeout(() => setCurrentStep(3), 3600);

    return () => {
      clearTimeout(timer1);
      clearTimeout(timer2);
    };
  }, [activeAnalysisType]);

  if (activeAnalysisType === 'vision') {
    return (
      <div style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
        <LoadingSpinner text="Analyzing photo evidence with Vision AI perception model (llava:7b)..." size={32} />
        <p className="text-xs text-muted" style={{ marginTop: '0.75rem' }}>
          Extracting visual summary, observable physical attributes, defect classification, and image usability metrics.
        </p>
      </div>
    );
  }

  if (activeAnalysisType === 'civicfix') {
    return (
      <div style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
        <LoadingSpinner text="Evaluating report with CivicFix Multi-Agent pipeline..." size={32} />
        <p className="text-xs text-muted" style={{ marginTop: '0.75rem' }}>
          Executing complaint understanding, boundary validation, SOP retrieval, evidence assessment, and guardrails.
        </p>
      </div>
    );
  }

  // Comprehensive staged process
  const STAGES = [
    {
      step: 1,
      title: 'Step 1 — Analyzing evidence images',
      desc: 'Extracting visual summary, detected defects, and image quality metrics'
    },
    {
      step: 2,
      title: 'Step 2 — Normalizing visual evidence',
      desc: 'Structuring perceptual observations and category alignment for workflow engine'
    },
    {
      step: 3,
      title: 'Step 3 — Running CivicFix workflow analysis',
      desc: 'Retrieving SOPs, evaluating jurisdiction boundaries, and synthesizing dispatch recommendation'
    }
  ];

  return (
    <div className="staged-loading-container">
      <div style={{ textAlign: 'center', marginBottom: '2rem' }}>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.5rem',
            padding: '0.35rem 0.85rem',
            borderRadius: 'var(--radius-full, 9999px)',
            backgroundColor: 'var(--color-primary-light)',
            color: 'var(--color-primary)',
            fontSize: 'var(--font-size-xs, 0.75rem)',
            fontWeight: 700,
            marginBottom: '0.75rem'
          }}
        >
          <Sparkles size={14} />
          <span>Sequential Comprehensive Pipeline</span>
        </div>
        <h3 style={{ fontSize: 'var(--font-size-lg, 1.125rem)', fontWeight: 800, margin: '0 0 0.35rem 0' }}>
          Comprehensive AI Analysis in Progress
        </h3>
        <p className="text-xs text-muted" style={{ maxWidth: '560px', margin: '0 auto' }}>
          Executing sequential multi-stage evaluation (Vision Perception → Evidence Normalization → CivicFix Policy Workflow).
        </p>
      </div>

      {/* Sequential Stages List */}
      <div style={{ maxWidth: '580px', margin: '0 auto', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
        {STAGES.map((s) => {
          const isDone = currentStep > s.step;
          const isActive = currentStep === s.step;

          return (
            <div
              key={s.step}
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '1rem',
                padding: '1rem 1.25rem',
                borderRadius: 'var(--radius-md, 8px)',
                backgroundColor: isActive
                  ? '#ffffff'
                  : isDone
                  ? 'rgba(236, 253, 245, 0.6)'
                  : 'transparent',
                border: isActive
                  ? '2px solid var(--color-primary)'
                  : isDone
                  ? '1px solid #a7f3d0'
                  : '1px solid var(--color-border)',
                boxShadow: isActive ? 'var(--shadow-md)' : 'none',
                transition: 'all 0.3s ease'
              }}
            >
              <div
                style={{
                  width: '28px',
                  height: '28px',
                  borderRadius: '50%',
                  backgroundColor: isDone
                    ? 'var(--color-success)'
                    : isActive
                    ? 'var(--color-primary)'
                    : 'var(--color-surface-muted)',
                  color: isDone || isActive ? '#ffffff' : 'var(--color-text-muted)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontWeight: 700,
                  fontSize: 'var(--font-size-xs)',
                  flexShrink: 0,
                  marginTop: '2px'
                }}
              >
                {isDone ? <CheckCircle2 size={16} /> : s.step}
              </div>

              <div style={{ flex: 1 }}>
                <div
                  className="staged-step-header"
                  style={{
                    color: isActive
                      ? 'var(--color-primary)'
                      : isDone
                      ? 'var(--color-text-primary)'
                      : 'var(--color-text-muted)'
                  }}
                >
                  <span>{s.title}</span>
                  {isActive && (
                    <span
                      style={{
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: 'var(--color-primary)',
                        backgroundColor: 'var(--color-primary-light)',
                        padding: '0.15rem 0.45rem',
                        borderRadius: 'var(--radius-sm)'
                      }}
                    >
                      In Progress...
                    </span>
                  )}
                  {isDone && (
                    <span
                      style={{
                        fontSize: '0.65rem',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        color: 'var(--color-success)',
                        backgroundColor: '#ecfdf5',
                        padding: '0.15rem 0.45rem',
                        borderRadius: 'var(--radius-sm)'
                      }}
                    >
                      Completed
                    </span>
                  )}
                </div>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  {s.desc}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <div style={{ textAlign: 'center', marginTop: '1.5rem', fontSize: '0.7rem', color: 'var(--color-text-muted)' }}>
        <em>Staged UI indicator based on known sequential workflow.</em>
      </div>
    </div>
  );
}
