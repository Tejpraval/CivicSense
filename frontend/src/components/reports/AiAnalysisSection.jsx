import React from 'react';
import { getAiStatusMeta } from '../../constants/aiStatus';
import AiRecommendationBadge from '../common/AiRecommendationBadge';
import CategoryBadge from '../common/CategoryBadge';
import Button from '../common/Button';
import ErrorAlert from '../common/ErrorAlert';
import LoadingSpinner from '../common/LoadingSpinner';
import {
  Sparkles,
  ShieldCheck,
  FileSearch,
  CheckCircle2,
  FileText,
  Layers,
  Cpu,
  Clock,
  ArrowRight,
  RefreshCw,
  SearchCheck,
  AlertCircle
} from 'lucide-react';

export default function AiAnalysisSection({
  report,
  isAnalyzing,
  analysisError,
  onAnalyze
}) {
  const aiMetadata = report?.aiMetadata;
  const statusKey = aiMetadata?.status || 'not_analyzed';
  const statusMeta = getAiStatusMeta(statusKey);
  const civicfix = aiMetadata?.civicfix;

  const isCompleted = statusKey === 'completed' && Boolean(civicfix);
  const isFailed = statusKey === 'failed' || Boolean(analysisError);
  const isNotAnalyzed = statusKey === 'not_analyzed' && !isAnalyzing && !isFailed;

  return (
    <div className="card ai-analysis-section" style={{ marginTop: '2rem', padding: '2rem' }}>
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
              width: '36px',
              height: '36px',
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
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
              <h2 style={{ fontSize: 'var(--font-size-xl)', fontWeight: 800, margin: 0 }}>
                AI Analysis
              </h2>
              <span className={`badge badge-${statusMeta.badgeVariant}`}>
                {statusMeta.label}
              </span>
            </div>
            <p className="text-xs text-muted" style={{ margin: '0.2rem 0 0 0' }}>
              CivicFix Multi-Agent Issue Intelligence & Decision Support
            </p>
          </div>
        </div>

        {/* Action Button: Analyze / Re-analyze */}
        <div>
          {isCompleted ? (
            <Button
              variant="outline"
              size="sm"
              onClick={onAnalyze}
              loading={isAnalyzing}
              disabled={isAnalyzing}
              icon={RefreshCw}
              title="Re-run CivicFix evaluation on this report"
            >
              Re-analyze
            </Button>
          ) : (
            <Button
              variant="primary"
              size="md"
              onClick={onAnalyze}
              loading={isAnalyzing}
              disabled={isAnalyzing}
              icon={Sparkles}
            >
              {isAnalyzing ? 'Analyzing report...' : 'Analyze with AI'}
            </Button>
          )}
        </div>
      </div>

      {/* Prominent Human Review Disclaimer Banner */}
      <div
        style={{
          marginTop: '1.25rem',
          marginBottom: '1.5rem',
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
            AI Recommendation — Human Review Required
          </strong>
          <span style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-xs)' }}>
            CivicFix results provide automated decision-support intelligence for municipal authorities.
            AI classification and recommendations do <strong>not</strong> replace human discretion, alter citizen-submitted data, or automatically change official report status.
          </span>
        </div>
      </div>

      {/* STATE B: Actively Analyzing */}
      {isAnalyzing && (
        <div style={{ padding: '3rem 1rem', textAlign: 'center' }}>
          <LoadingSpinner text="Evaluating report with CivicFix Multi-Agent pipeline..." size={32} />
          <p className="text-xs text-muted" style={{ marginTop: '0.75rem' }}>
            Executing complaint understanding, boundary checks, SOP retrieval, evidence assessment, and guard validations.
          </p>
        </div>
      )}

      {/* STATE D & E: Failed or Error Alert */}
      {!isAnalyzing && isFailed && (
        <div style={{ marginTop: '1rem' }}>
          <ErrorAlert
            message="AI analysis could not be completed"
            details={
              analysisError?.message ||
              aiMetadata?.errorMessage ||
              'CivicFix processing failed or timed out. Authorities may review the report directly.'
            }
            onRetry={onAnalyze}
          />
        </div>
      )}

      {/* STATE A: Not Analyzed */}
      {isNotAnalyzed && (
        <div
          style={{
            padding: '2.5rem 1.5rem',
            textAlign: 'center',
            backgroundColor: 'var(--color-surface-muted)',
            borderRadius: 'var(--radius-md)',
            border: '1px dashed var(--color-border)'
          }}
        >
          <Cpu size={32} style={{ color: 'var(--color-text-muted)', marginBottom: '0.75rem' }} />
          <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, marginBottom: '0.35rem' }}>
            AI analysis has not been run yet.
          </h3>
          <p className="text-xs text-muted" style={{ maxWidth: '520px', margin: '0 auto 1.5rem auto' }}>
            Click below to generate a multi-agent evaluation including boundary validation, standard operating procedure (SOP) retrieval, and dispatch readiness.
          </p>
          <Button
            variant="primary"
            size="md"
            onClick={onAnalyze}
            loading={isAnalyzing}
            disabled={isAnalyzing}
            icon={Sparkles}
          >
            Analyze with AI
          </Button>
        </div>
      )}

      {/* STATE C & F: Completed Analysis Display */}
      {!isAnalyzing && isCompleted && (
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

                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem' }}>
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
