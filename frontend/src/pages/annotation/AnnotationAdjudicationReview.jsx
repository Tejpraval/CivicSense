import React, { useState, useEffect } from 'react';
import { useParams, Link, useNavigate } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { annotationClient } from '../../services/annotationClient';
import {
  Shield,
  Lock,
  Unlock,
  CheckCircle2,
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Database,
  FileText,
  UserCheck,
  MapPin,
  Clock,
  Layers,
  Send,
  HelpCircle,
  AlertOctagon
} from 'lucide-react';

export default function AnnotationAdjudicationReview() {
  const { caseId } = useParams();
  const navigate = useNavigate();
  const { annotator, isAdjudicator } = useAnnotationAuth();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isGated, setIsGated] = useState(false);
  const [gatedMessage, setGatedMessage] = useState('');
  const [caseData, setCaseData] = useState(null);

  // Form State
  const [consensusDecision, setConsensusDecision] = useState('');
  const [matchedCandidateId, setMatchedCandidateId] = useState('');
  const [agreementType, setAgreementType] = useState('MAJORITY_2_1');
  const [disagreementReason, setDisagreementReason] = useState('NONE');
  const [panelNotes, setPanelNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [showConfirmModal, setShowConfirmModal] = useState(false);

  useEffect(() => {
    const fetchStageBCase = async () => {
      try {
        setLoading(true);
        setError(null);
        setIsGated(false);
        const res = await annotationClient.getStageBCase(caseId);
        if (res.success && res.case) {
          setCaseData(res.case);
          // If already adjudicated, populate form
          const existing = res.case.adjudication_panel_consensus;
          if (existing && existing.consensus_decision) {
            setConsensusDecision(existing.consensus_decision);
            setMatchedCandidateId(existing.matched_candidate_id || '');
            setAgreementType(existing.agreement_type || 'UNANIMOUS_3_0');
            setDisagreementReason(existing.disagreement_reason_logged || 'NONE');
            setPanelNotes(existing.panel_notes || '');
          } else {
            // Default agreement type based on pattern
            if (res.case.agreement_pattern === 'UNANIMOUS_3_0') {
              setAgreementType('UNANIMOUS_3_0');
              const r1Dec = res.case.locked_human_ratings?.rater_1?.decision;
              if (r1Dec) setConsensusDecision(r1Dec);
            } else if (res.case.agreement_pattern === 'MAJORITY_2_1') {
              setAgreementType('MAJORITY_2_1');
            } else {
              setAgreementType('SPLIT_RESOLVED_BY_LEAD');
            }
          }
        }
      } catch (err) {
        if (err.status === 422 || err.errorType === 'StageBNotPermittedError') {
          setIsGated(true);
          setGatedMessage(err.message || 'Stage B is gated pending completion of Stage A submissions.');
        } else {
          setError(err.message || 'Failed to load case data');
        }
      } finally {
        setLoading(false);
      }
    };

    fetchStageBCase();
  }, [caseId]);

  const handleSubmitConsensus = async () => {
    setSubmitError('');
    if (!consensusDecision) {
      setSubmitError('Please select a consensus decision.');
      return;
    }
    if (consensusDecision === 'SAME_INCIDENT' && !matchedCandidateId.trim()) {
      setSubmitError('Please specify the matched parent candidate ID.');
      return;
    }
    if (!panelNotes.trim()) {
      setSubmitError('Please provide qualitative panel consensus rationale/notes.');
      return;
    }

    try {
      setSubmitting(true);
      const payload = {
        consensus_decision: consensusDecision,
        matched_candidate_id: consensusDecision === 'SAME_INCIDENT' ? matchedCandidateId.trim() : null,
        agreement_type: agreementType,
        disagreement_reason_logged: disagreementReason !== 'NONE' ? disagreementReason : null,
        panel_notes: panelNotes.trim()
      };

      const res = await annotationClient.submitConsensus(caseId, payload);
      if (res.success) {
        setShowConfirmModal(false);
        // Refresh case data
        const updated = await annotationClient.getStageBCase(caseId);
        if (updated.success) {
          setCaseData(updated.case);
        }
      }
    } catch (err) {
      setSubmitError(err.message || 'Failed to submit consensus decision');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: '1000px', margin: '60px auto', textAlign: 'center', fontFamily: 'system-ui, sans-serif' }}>
        <p style={{ color: '#475569', fontSize: '1.1rem' }}>Verifying Stage B Access Permission & Loading Reference Evidence...</p>
      </div>
    );
  }

  // Gated State Presentation
  if (isGated) {
    return (
      <div style={{ maxWidth: '900px', margin: '40px auto', padding: '0 20px', fontFamily: 'system-ui, sans-serif' }}>
        <div style={{
          background: '#ffffff',
          border: '2px solid #ef4444',
          borderRadius: '12px',
          padding: '32px',
          boxShadow: '0 4px 16px rgba(239,68,68,0.12)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '16px', marginBottom: '16px' }}>
            <div style={{ background: '#fee2e2', color: '#b91c1c', padding: '12px', borderRadius: '12px' }}>
              <Lock size={32} />
            </div>
            <div>
              <h2 style={{ margin: 0, fontSize: '1.4rem', color: '#991b1b', fontWeight: '800' }}>
                ACCESS RESTRICTED: Stage B Reference Evidence Is Gated
              </h2>
              <p style={{ margin: '4px 0 0 0', color: '#7f1d1d', fontSize: '0.9rem' }}>
                Protocol Access Control Gate: Case <strong>{caseId}</strong>
              </p>
            </div>
          </div>

          <div style={{
            background: '#fff5f5',
            border: '1px solid #fecaca',
            borderRadius: '8px',
            padding: '16px',
            marginBottom: '24px'
          }}>
            <p style={{ margin: 0, color: '#991b1b', fontSize: '0.9rem', lineHeight: '1.5' }}>
              <strong>Access Denied Reason:</strong> {gatedMessage}
            </p>
          </div>

          <div style={{ background: '#f8fafc', padding: '16px 20px', borderRadius: '8px', marginBottom: '24px', border: '1px solid #e2e8f0' }}>
            <h3 style={{ margin: '0 0 8px 0', fontSize: '0.95rem', color: '#0f172a', fontWeight: '700' }}>
              Research Integrity Safeguard
            </h3>
            <p style={{ margin: 0, color: '#475569', fontSize: '0.85rem', lineHeight: '1.5' }}>
              To ensure zero ground-truth leakage and maintain strict inter-rater independence, administrative reference evidence
              (including official municipal duplicate IDs, ground-truth labels, and resolution texts) is cryptographically gated.
              The adjudication panel cannot inspect or resolve this case until all three independent raters (<code>rater_1</code>, <code>rater_2</code>, and <code>rater_3</code>) have completed and locked their Stage A ratings.
            </p>
          </div>

          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <Link
              to="/annotation/adjudication"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: '#0f172a',
                color: '#ffffff',
                padding: '10px 18px',
                borderRadius: '8px',
                textDecoration: 'none',
                fontWeight: '600',
                fontSize: '0.9rem'
              }}
            >
              <ArrowLeft size={16} /> Return to Adjudication Dashboard
            </Link>

            <Link
              to="/annotation/audit"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                color: '#64748b',
                textDecoration: 'none',
                fontSize: '0.85rem'
              }}
            >
              <FileText size={14} /> View Gate Violation Audit Record
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (error || !caseData) {
    return (
      <div style={{ maxWidth: '800px', margin: '40px auto', padding: '0 20px', textAlign: 'center' }}>
        <p style={{ color: '#dc2626' }}>{error || 'Unable to retrieve case.'}</p>
        <Link to="/annotation/adjudication" style={{ color: '#2563eb' }}>Back to Dashboard</Link>
      </div>
    );
  }

  const target = caseData.target_report || {};
  const ratings = caseData.locked_human_ratings || {};
  const refView = caseData.adjudication_reference_view || {};
  const existingConsensus = caseData.adjudication_panel_consensus || {};
  const isFinalized = Boolean(existingConsensus.consensus_decision);

  return (
    <div style={{ maxWidth: '1360px', margin: '20px auto', padding: '0 20px', fontFamily: 'system-ui, -apple-system, sans-serif' }}>
      {/* Top Header & Navigation */}
      <div style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        padding: '14px 20px',
        marginBottom: '20px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
          <Link
            to="/annotation/adjudication"
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '6px',
              color: '#475569',
              textDecoration: 'none',
              fontSize: '0.85rem',
              fontWeight: '600',
              padding: '6px 12px',
              borderRadius: '6px',
              background: '#f1f5f9'
            }}
          >
            <ArrowLeft size={14} /> Dashboard
          </Link>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{ fontSize: '1.15rem', fontWeight: '800', color: '#0f172a' }}>
                Case {caseData.case_id}
              </span>
              <span style={{
                background: '#e0e7ff',
                color: '#3730a3',
                fontSize: '0.75rem',
                fontWeight: '700',
                padding: '2px 8px',
                borderRadius: '12px'
              }}>
                {caseData.urban_locality} ({caseData.source_portal})
              </span>
              <span style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '4px',
                background: '#dcfce7',
                color: '#15803d',
                fontSize: '0.75rem',
                fontWeight: '700',
                padding: '2px 8px',
                borderRadius: '12px'
              }}>
                <Unlock size={12} /> Stage B Unlocked
              </span>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <span style={{
            fontSize: '0.85rem',
            fontWeight: '700',
            padding: '4px 10px',
            borderRadius: '6px',
            background:
              caseData.agreement_pattern === 'UNANIMOUS_3_0'
                ? '#f3e8ff'
                : caseData.agreement_pattern === 'MAJORITY_2_1'
                ? '#e0e7ff'
                : '#fef3c7',
            color:
              caseData.agreement_pattern === 'UNANIMOUS_3_0'
                ? '#6b21a8'
                : caseData.agreement_pattern === 'MAJORITY_2_1'
                ? '#3730a3'
                : '#92400e'
          }}>
            Agreement Pattern: {caseData.agreement_pattern}
          </span>
          {isFinalized && (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              background: '#16a34a',
              color: '#ffffff',
              fontSize: '0.8rem',
              fontWeight: '700',
              padding: '6px 12px',
              borderRadius: '6px'
            }}>
              <CheckCircle2 size={14} /> Consensus Finalized ({existingConsensus.consensus_decision})
            </span>
          )}
        </div>
      </div>

      {/* Main Grid: Target Complaint & Reference Evidence */}
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px', marginBottom: '20px' }}>
        {/* Target Complaint Summary */}
        <div style={{
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '12px', borderBottom: '1px solid #f1f5f9', paddingBottom: '8px' }}>
            <FileText size={18} color="#2563eb" />
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: '#0f172a' }}>
              Target Municipal Complaint
            </h2>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px', fontSize: '0.85rem' }}>
            <div>
              <span style={{ color: '#64748b' }}>Original SR ID:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '700', color: '#0f172a' }}>
                {target.source_service_request_id || target.service_request_id || 'N/A'}
              </p>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Primary Category:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '700', color: '#0f172a' }}>
                {target.primary_category || target.category || 'N/A'}
              </p>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Reported Timestamp:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '600', color: '#334155' }}>
                {target.reported_at || target.created_date || 'N/A'}
              </p>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Coordinates:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '600', color: '#334155' }}>
                {target.latitude?.toFixed(5)}, {target.longitude?.toFixed(5)}
              </p>
            </div>
          </div>

          <div style={{ background: '#f8fafc', padding: '12px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
            <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#64748b', textTransform: 'uppercase' }}>
              Citizen Complaint Description:
            </span>
            <p style={{ margin: '4px 0 0 0', fontSize: '0.9rem', color: '#1e293b', whiteSpace: 'pre-wrap', lineHeight: '1.4' }}>
              {target.description || 'No description text provided.'}
            </p>
          </div>
        </div>

        {/* Revealed Administrative Reference View (Stage B Ground Truth) */}
        <div style={{
          background: '#ffffff',
          border: '2px solid #818cf8',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 2px 8px rgba(99,102,241,0.08)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '12px', borderBottom: '1px solid #ede9fe', paddingBottom: '8px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Database size={18} color="#4f46e5" />
              <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: '#312e81' }}>
                Revealed Administrative Reference Evidence
              </h2>
            </div>
            <span style={{
              background: '#e0e7ff',
              color: '#4338ca',
              fontSize: '0.7rem',
              fontWeight: '700',
              padding: '2px 8px',
              borderRadius: '10px'
            }}>
              CONFIDENTIAL PANEL VIEW
            </span>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '12px', marginBottom: '12px', fontSize: '0.85rem' }}>
            <div>
              <span style={{ color: '#64748b' }}>Evidence Type:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '700', color: '#1e293b' }}>
                {refView.administrative_evidence_type}
              </p>
            </div>
            <div>
              <span style={{ color: '#64748b' }}>Evidence Stratum:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '700', color: '#1e293b' }}>
                {refView.evidence_stratum}
              </p>
            </div>
            <div style={{ gridColumn: 'span 2' }}>
              <span style={{ color: '#64748b' }}>True Parent in Algorithm Candidate Pool:</span>
              <p style={{ margin: '2px 0 0 0', fontWeight: '700' }}>
                {refView.true_parent_retrieved_in_candidate_pool ? (
                  <span style={{ color: '#16a34a' }}>YES (Algorithm Successfully Retrieved Parent)</span>
                ) : (
                  <span style={{ color: '#dc2626' }}>NO (Excluded by 30-day temporal window or 500m distance filter)</span>
                )}
              </p>
            </div>
          </div>

          {/* Verified Administrative Parent Details if present */}
          {refView.verified_administrative_parent && (
            <div style={{
              background: '#f5f3ff',
              border: '1px solid #ddd6fe',
              borderRadius: '8px',
              padding: '12px',
              marginBottom: '12px'
            }}>
              <div style={{ fontSize: '0.75rem', fontWeight: '700', color: '#5b21b6', textTransform: 'uppercase', marginBottom: '6px' }}>
                Verified Official Parent Record
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px', fontSize: '0.8rem', color: '#3730a3' }}>
                <div>Parent SR: <strong>{refView.verified_administrative_parent.source_service_request_id}</strong></div>
                <div>Created: {refView.verified_administrative_parent.created_date}</div>
                <div>Distance: <strong>{refView.verified_administrative_parent.distance_meters}m</strong></div>
                <div>Reporting Lag: <strong>{refView.verified_administrative_parent.reporting_lag_hours}h</strong></div>
              </div>
              {refView.verified_administrative_parent.temporal_exclusion_note && (
                <div style={{ marginTop: '6px', fontSize: '0.75rem', color: '#b91c1c', fontWeight: '600' }}>
                  Notice: {refView.verified_administrative_parent.temporal_exclusion_note}
                </div>
              )}
              {refView.verified_administrative_parent.description && (
                <div style={{ marginTop: '6px', fontSize: '0.8rem', color: '#1e1b4b' }}>
                  Parent Desc: "{refView.verified_administrative_parent.description}"
                </div>
              )}
            </div>
          )}

          {/* Closure Resolution Text */}
          {refView.closure_resolution_text && (
            <div style={{ background: '#f8fafc', padding: '10px 12px', borderRadius: '8px', border: '1px solid #e2e8f0', marginBottom: '8px' }}>
              <span style={{ fontSize: '0.75rem', fontWeight: '700', color: '#64748b' }}>Closure Resolution Text:</span>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.85rem', color: '#334155', fontStyle: 'italic' }}>
                "{refView.closure_resolution_text}"
              </p>
            </div>
          )}

          {/* Adjudication Guidance */}
          {refView.adjudication_guidance && (
            <div style={{ fontSize: '0.8rem', color: '#475569', lineHeight: '1.4' }}>
              <strong>Panel Guidance:</strong> {refView.adjudication_guidance}
            </div>
          )}
        </div>
      </div>

      {/* 3 Blinded Human Rater Submissions Side-by-Side */}
      <div style={{
        background: '#ffffff',
        border: '1px solid #e2e8f0',
        borderRadius: '12px',
        padding: '20px',
        marginBottom: '20px',
        boxShadow: '0 1px 3px rgba(0,0,0,0.05)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', borderBottom: '1px solid #f1f5f9', paddingBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <UserCheck size={18} color="#2563eb" />
            <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: '700', color: '#0f172a' }}>
              Independent Human Rater Ratings (Stage A Blinded Submissions)
            </h2>
          </div>
          <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
            Submitted independently under randomized presentation sequences
          </span>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '16px' }}>
          {['rater_1', 'rater_2', 'rater_3'].map((rId) => {
            const rData = ratings[rId];
            if (!rData) {
              return (
                <div key={rId} style={{ background: '#f8fafc', padding: '16px', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  <p style={{ margin: 0, color: '#94a3b8' }}>No submission recorded for {rId}</p>
                </div>
              );
            }

            const isSame = rData.decision === 'SAME_INCIDENT';
            const isDiff = rData.decision === 'DIFFERENT_INCIDENT';
            const isUncertain = rData.decision === 'INSUFFICIENT_EVIDENCE';

            const badgeColor = isSame ? '#dcfce7' : isDiff ? '#f1f5f9' : '#fef3c7';
            const badgeTextColor = isSame ? '#15803d' : isDiff ? '#475569' : '#b45309';

            return (
              <div
                key={rId}
                style={{
                  background: '#f8fafc',
                  border: '1px solid #cbd5e1',
                  borderRadius: '10px',
                  padding: '16px'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px' }}>
                  <span style={{ fontWeight: '800', color: '#0f172a', fontSize: '0.9rem' }}>
                    {rId.toUpperCase()}
                  </span>
                  <span style={{
                    fontSize: '0.75rem',
                    fontWeight: '700',
                    padding: '3px 8px',
                    borderRadius: '6px',
                    background: badgeColor,
                    color: badgeTextColor
                  }}>
                    {rData.decision}
                  </span>
                </div>

                <div style={{ fontSize: '0.8rem', color: '#475569', marginBottom: '8px' }}>
                  Confidence: <strong>{rData.confidence}</strong>
                </div>

                {rData.matched_candidate_id && (
                  <div style={{ fontSize: '0.8rem', color: '#2563eb', marginBottom: '8px' }}>
                    Matched Candidate: <strong>{rData.matched_candidate_id}</strong>
                  </div>
                )}

                {rData.uncertainty_or_disagreement_reason && rData.uncertainty_or_disagreement_reason !== 'NONE' && (
                  <div style={{ fontSize: '0.75rem', color: '#92400e', marginBottom: '8px', background: '#fffbeb', padding: '4px 8px', borderRadius: '4px' }}>
                    Uncertainty: {rData.uncertainty_or_disagreement_reason}
                  </div>
                )}

                <div style={{ background: '#ffffff', padding: '10px', borderRadius: '6px', border: '1px solid #e2e8f0', minHeight: '60px' }}>
                  <span style={{ fontSize: '0.7rem', color: '#94a3b8', fontWeight: '700' }}>NOTES:</span>
                  <p style={{ margin: '2px 0 0 0', fontSize: '0.8rem', color: '#334155', fontStyle: rData.supporting_evidence ? 'normal' : 'italic' }}>
                    {rData.supporting_evidence || 'No notes provided.'}
                  </p>
                </div>

                <div style={{ marginTop: '8px', fontSize: '0.7rem', color: '#94a3b8', textAlign: 'right' }}>
                  Locked: {new Date(rData.submitted_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Adjudication Panel Consensus Form */}
      <div style={{
        background: '#ffffff',
        border: isFinalized ? '2px solid #16a34a' : '2px solid #2563eb',
        borderRadius: '12px',
        padding: '24px',
        boxShadow: '0 4px 12px rgba(0,0,0,0.06)'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '16px', borderBottom: '1px solid #f1f5f9', paddingBottom: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Shield size={20} color={isFinalized ? '#16a34a' : '#2563eb'} />
            <h2 style={{ margin: 0, fontSize: '1.1rem', fontWeight: '800', color: '#0f172a' }}>
              {isFinalized ? 'Finalized Panel Consensus Decision' : 'Adjudication Panel Consensus Resolution'}
            </h2>
          </div>
          {isFinalized && (
            <span style={{ fontSize: '0.8rem', color: '#16a34a', fontWeight: '600' }}>
              Locked at {new Date(existingConsensus.adjudicated_at).toLocaleString()}
            </span>
          )}
        </div>

        {submitError && (
          <div style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            color: '#dc2626',
            padding: '10px 14px',
            borderRadius: '8px',
            marginBottom: '16px',
            fontSize: '0.85rem'
          }}>
            {submitError}
          </div>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: '20px', marginBottom: '20px' }}>
          {/* Decision Selection */}
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
              Consensus Incident Decision <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {[
                { val: 'SAME_INCIDENT', label: 'SAME_INCIDENT (Confirmed Duplicate Incident)' },
                { val: 'DIFFERENT_INCIDENT', label: 'DIFFERENT_INCIDENT (Distinct Incident)' },
                { val: 'INSUFFICIENT_EVIDENCE', label: 'INSUFFICIENT_EVIDENCE (Ambiguous / Inconclusive)' }
              ].map((opt) => (
                <label
                  key={opt.val}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '10px',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    border: consensusDecision === opt.val ? '2px solid #2563eb' : '1px solid #cbd5e1',
                    background: consensusDecision === opt.val ? '#eff6ff' : '#ffffff',
                    cursor: isFinalized ? 'default' : 'pointer',
                    fontSize: '0.85rem',
                    fontWeight: consensusDecision === opt.val ? '700' : '500'
                  }}
                >
                  <input
                    type="radio"
                    name="consensusDecision"
                    value={opt.val}
                    checked={consensusDecision === opt.val}
                    onChange={(e) => setConsensusDecision(e.target.value)}
                    disabled={isFinalized}
                  />
                  {opt.label}
                </label>
              ))}
            </div>
          </div>

          {/* Agreement Type Selection */}
          <div>
            <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
              Panel Agreement Classification <span style={{ color: '#dc2626' }}>*</span>
            </label>
            <select
              value={agreementType}
              onChange={(e) => setAgreementType(e.target.value)}
              disabled={isFinalized}
              style={{
                width: '100%',
                padding: '10px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '0.85rem',
                marginBottom: '12px'
              }}
            >
              <option value="UNANIMOUS_3_0">UNANIMOUS_3_0 (All 3 raters agreed)</option>
              <option value="MAJORITY_2_1">MAJORITY_2_1 (2-1 majority accepted)</option>
              <option value="SPLIT_RESOLVED_BY_LEAD">SPLIT_RESOLVED_BY_LEAD (Split 1-1-1 resolved with reference evidence)</option>
            </select>

            {/* Matched Candidate ID (if SAME_INCIDENT) */}
            {consensusDecision === 'SAME_INCIDENT' && (
              <div style={{ marginBottom: '12px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
                  Matched Candidate ID <span style={{ color: '#dc2626' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder="e.g. cand_01 or official parent ID"
                  value={matchedCandidateId}
                  onChange={(e) => setMatchedCandidateId(e.target.value)}
                  disabled={isFinalized}
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    boxSizing: 'border-box'
                  }}
                />
              </div>
            )}

            {/* Disagreement Reason */}
            <div>
              <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
                Root Cause of Disagreement (if applicable)
              </label>
              <select
                value={disagreementReason}
                onChange={(e) => setDisagreementReason(e.target.value)}
                disabled={isFinalized}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  fontSize: '0.85rem'
                }}
              >
                <option value="NONE">None (Full Consensus)</option>
                <option value="VAGUE_DESCRIPTION">VAGUE_DESCRIPTION (Ambiguous text in complaint)</option>
                <option value="BORDERLINE_DISTANCE_SPATIAL">BORDERLINE_DISTANCE_SPATIAL (Spatial proximity near 500m threshold)</option>
                <option value="TEMPORAL_SEPARATION_AMBIGUITY">TEMPORAL_SEPARATION_AMBIGUITY (Reporting lag near 30d threshold)</option>
                <option value="CATEGORY_CROSS_REPORTING">CATEGORY_CROSS_REPORTING (Different municipal categories for same issue)</option>
                <option value="ADMINISTRATIVE_CLOSURE_CONTRADICTION">ADMINISTRATIVE_CLOSURE_CONTRADICTION (Municipal notes contradict citizen text)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Panel Notes */}
        <div style={{ marginBottom: '20px' }}>
          <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: '700', color: '#0f172a', marginBottom: '6px' }}>
            Lead Adjudicator Consensus Rationale & Notes <span style={{ color: '#dc2626' }}>*</span>
          </label>
          <textarea
            rows={3}
            placeholder="Explain how the panel arrived at this consensus decision, synthesizing rater evaluations and administrative reference evidence..."
            value={panelNotes}
            onChange={(e) => setPanelNotes(e.target.value)}
            disabled={isFinalized}
            style={{
              width: '100%',
              padding: '10px 12px',
              borderRadius: '8px',
              border: '1px solid #cbd5e1',
              fontSize: '0.85rem',
              boxSizing: 'border-box',
              fontFamily: 'inherit'
            }}
          />
        </div>

        {/* Action Button */}
        {!isFinalized ? (
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
            <button
              onClick={() => setShowConfirmModal(true)}
              disabled={submitting}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                padding: '12px 24px',
                borderRadius: '8px',
                fontSize: '0.9rem',
                fontWeight: '700',
                cursor: submitting ? 'not-allowed' : 'pointer'
              }}
            >
              <Send size={16} /> Submit & Seal Panel Consensus
            </button>
          </div>
        ) : (
          <div style={{
            background: '#f0fdf4',
            border: '1px solid #bbf7d0',
            color: '#166534',
            padding: '12px 16px',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between'
          }}>
            <span style={{ fontSize: '0.85rem', fontWeight: '600' }}>
              This consensus adjudication has been permanently recorded and timestamped in the audit log.
            </span>
            <Link
              to="/annotation/audit"
              style={{
                fontSize: '0.8rem',
                color: '#15803d',
                fontWeight: '700',
                textDecoration: 'none'
              }}
            >
              Verify Audit Entry &rarr;
            </Link>
          </div>
        )}
      </div>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.6)',
          backdropFilter: 'blur(2px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: '12px',
            maxWidth: '500px',
            width: '90%',
            padding: '24px',
            boxShadow: '0 20px 25px -5px rgba(0,0,0,0.2)'
          }}>
            <h3 style={{ margin: '0 0 10px 0', fontSize: '1.2rem', color: '#0f172a' }}>
              Confirm Consensus Adjudication
            </h3>
            <p style={{ margin: '0 0 16px 0', fontSize: '0.9rem', color: '#475569', lineHeight: '1.5' }}>
              You are recording the final ground-truth consensus decision for <strong>{caseId}</strong> as:
            </p>
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              padding: '12px',
              borderRadius: '8px',
              marginBottom: '16px'
            }}>
              <div>Decision: <strong>{consensusDecision}</strong></div>
              <div>Agreement: <strong>{agreementType}</strong></div>
              {consensusDecision === 'SAME_INCIDENT' && <div>Candidate: <strong>{matchedCandidateId}</strong></div>}
            </div>
            <p style={{ margin: '0 0 20px 0', fontSize: '0.8rem', color: '#dc2626' }}>
              Note: This action is permanent and creates an immutable entry in the audit trail.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
              <button
                onClick={() => setShowConfirmModal(false)}
                disabled={submitting}
                style={{
                  background: '#f1f5f9',
                  border: '1px solid #cbd5e1',
                  color: '#475569',
                  padding: '8px 16px',
                  borderRadius: '6px',
                  fontWeight: '600',
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                onClick={handleSubmitConsensus}
                disabled={submitting}
                style={{
                  background: '#2563eb',
                  border: 'none',
                  color: '#ffffff',
                  padding: '8px 18px',
                  borderRadius: '6px',
                  fontWeight: '700',
                  cursor: submitting ? 'not-allowed' : 'pointer'
                }}
              >
                {submitting ? 'Recording...' : 'Confirm & Seal'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
