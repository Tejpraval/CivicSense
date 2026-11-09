import React, { useState, useEffect } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { useAnnotationAuth } from '../../context/AnnotationAuthContext';
import { annotationClient } from '../../services/annotationClient';
import {
  Shield,
  Lock,
  ArrowLeft,
  ArrowRight,
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Clock,
  Calendar,
  FileText,
  AlertCircle,
  HelpCircle,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

export default function AnnotationCaseReview() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { annotator, isAdjudicator } = useAnnotationAuth();

  const [caseData, setCaseData] = useState(null);
  const [sequence, setSequence] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [confirmModalOpen, setConfirmModalOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  // Form State
  const [decision, setDecision] = useState('');
  const [matchedCandidateId, setMatchedCandidateId] = useState('');
  const [confidence, setConfidence] = useState('HIGH');
  const [uncertaintyReason, setUncertaintyReason] = useState('NONE');
  const [supportingEvidence, setSupportingEvidence] = useState('');

  useEffect(() => {
    if (isAdjudicator) {
      navigate('/annotation/adjudication');
      return;
    }

    const loadCaseAndSequence = async () => {
      try {
        setLoading(true);
        setError('');

        const [caseRes, seqRes] = await Promise.all([
          annotationClient.getCase(id),
          annotationClient.getSequence()
        ]);

        if (caseRes.success) {
          setCaseData(caseRes.data);
          const currentSub = caseRes.data.current_submission;
          if (currentSub && currentSub.decision) {
            setDecision(currentSub.decision);
            setMatchedCandidateId(currentSub.matched_candidate_id || '');
            setConfidence(currentSub.confidence || 'HIGH');
            setUncertaintyReason(currentSub.uncertainty_or_disagreement_reason || 'NONE');
            setSupportingEvidence(currentSub.supporting_evidence || '');
          } else {
            // Reset form for fresh case
            setDecision('');
            setMatchedCandidateId('');
            setConfidence('HIGH');
            setUncertaintyReason('NONE');
            setSupportingEvidence('');
          }
        }

        if (seqRes.success) {
          setSequence(seqRes.cases);
        }
      } catch (err) {
        setError(err.message || 'Failed loading case data.');
      } finally {
        setLoading(false);
      }
    };

    loadCaseAndSequence();
  }, [id, isAdjudicator, navigate]);

  const currentIndex = sequence.findIndex((s) => s.case_id === id);
  const prevCaseId = currentIndex > 0 ? sequence[currentIndex - 1].case_id : null;
  const nextCaseId = currentIndex < sequence.length - 1 ? sequence[currentIndex + 1].case_id : null;

  const isLocked = caseData?.is_locked;

  const handleDecisionChange = (newDecision) => {
    if (isLocked) return;
    setDecision(newDecision);
    if (newDecision !== 'SAME_INCIDENT') {
      setMatchedCandidateId('');
    }
  };

  const handleCandidateSelect = (candId) => {
    if (isLocked) return;
    setDecision('SAME_INCIDENT');
    setMatchedCandidateId(candId);
  };

  const validateForm = () => {
    if (!decision) {
      setError('Please select an incident relationship decision (SAME, DIFFERENT, or INSUFFICIENT).');
      return false;
    }
    if (decision === 'SAME_INCIDENT' && !matchedCandidateId) {
      setError('When selecting SAME_INCIDENT, you must select the matching candidate from the pool.');
      return false;
    }
    if (!confidence) {
      setError('Please indicate your confidence level.');
      return false;
    }
    return true;
  };

  const handleSubmitClick = (e) => {
    e.preventDefault();
    setError('');
    if (!validateForm()) return;
    setConfirmModalOpen(true);
  };

  const handleConfirmSubmit = async () => {
    setSubmitting(true);
    try {
      const payload = {
        decision,
        matched_candidate_id: decision === 'SAME_INCIDENT' ? matchedCandidateId : null,
        confidence,
        uncertainty_or_disagreement_reason: uncertaintyReason,
        supporting_evidence: supportingEvidence.trim()
      };

      const res = await annotationClient.submitRating(id, payload);
      if (res.success) {
        setConfirmModalOpen(false);
        // Refresh case view to show locked state
        const refreshed = await annotationClient.getCase(id);
        if (refreshed.success) {
          setCaseData(refreshed.data);
        }
      }
    } catch (err) {
      setError(err.message || 'Submission failed.');
      setConfirmModalOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div style={{ maxWidth: '1200px', margin: '40px auto', padding: '0 20px', textAlign: 'center' }}>
        <p>Loading case and candidate pool...</p>
      </div>
    );
  }

  if (error && !caseData) {
    return (
      <div style={{ maxWidth: '800px', margin: '40px auto', padding: '0 20px' }}>
        <div style={{
          background: 'var(--color-danger-bg, #fef2f2)',
          border: '1px solid var(--color-danger-border, #fecaca)',
          color: 'var(--color-danger, #dc2626)',
          padding: '16px',
          borderRadius: '8px'
        }}>
          {error}
        </div>
        <div style={{ marginTop: '16px' }}>
          <Link to="/annotation/dashboard" style={{ textDecoration: 'none', color: 'var(--color-primary)' }}>
            &larr; Back to Dashboard
          </Link>
        </div>
      </div>
    );
  }

  const target = caseData?.target_report;
  const candidates = caseData?.candidate_pool || [];

  return (
    <div style={{ maxWidth: '1400px', margin: '16px auto', padding: '0 20px' }}>
      {/* Top Breadcrumb & Sequence Bar */}
      <div style={{
        background: 'var(--color-surface, #ffffff)',
        border: '1px solid var(--color-border, #e2e8f0)',
        borderRadius: '10px',
        padding: '12px 20px',
        marginBottom: '16px',
        display: 'flex',
        flexWrap: 'wrap',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '12px'
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          <Link
            to="/annotation/dashboard"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '4px',
              textDecoration: 'none',
              color: 'var(--color-text-secondary)',
              fontSize: '0.85rem',
              fontWeight: 500
            }}
          >
            <ArrowLeft size={16} /> Dashboard
          </Link>
          <span style={{ color: 'var(--color-border-strong)' }}>|</span>
          <span style={{ fontWeight: 700, fontSize: '1.05rem', fontFamily: 'monospace' }}>
            {caseData?.case_id}
          </span>
          <span style={{
            background: 'var(--color-primary-light, #eff6ff)',
            color: 'var(--color-primary, #1e40af)',
            padding: '2px 8px',
            borderRadius: '4px',
            fontSize: '0.75rem',
            fontWeight: 600
          }}>
            {caseData?.urban_locality}
          </span>
          <span style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem' }}>
            Position {currentIndex + 1} of {sequence.length}
          </span>
        </div>

        {/* Lock Status & Sequence Navigation */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
          {isLocked ? (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'var(--color-success-bg, #ecfdf5)',
              color: 'var(--color-success, #059669)',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 700
            }}>
              <Lock size={14} /> LOCKED & IMMUTABLE
            </span>
          ) : (
            <span style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px',
              background: 'var(--color-warning-bg, #fffbeb)',
              color: 'var(--color-warning, #d97706)',
              padding: '4px 10px',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 700
            }}>
              <Clock size={14} /> ACTIVE EVALUATION
            </span>
          )}

          <div style={{ display: 'flex', gap: '6px' }}>
            <button
              onClick={() => prevCaseId && navigate(`/annotation/case/${prevCaseId}`)}
              disabled={!prevCaseId}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                cursor: prevCaseId ? 'pointer' : 'not-allowed',
                opacity: prevCaseId ? 1 : 0.4,
                fontSize: '0.8rem',
                fontWeight: 600
              }}
            >
              <ChevronLeft size={16} /> Prev
            </button>
            <button
              onClick={() => nextCaseId && navigate(`/annotation/case/${nextCaseId}`)}
              disabled={!nextCaseId}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '2px',
                padding: '6px 10px',
                borderRadius: '6px',
                border: '1px solid var(--color-border)',
                background: 'var(--color-surface)',
                cursor: nextCaseId ? 'pointer' : 'not-allowed',
                opacity: nextCaseId ? 1 : 0.4,
                fontSize: '0.8rem',
                fontWeight: 600
              }}
            >
              Next <ChevronRight size={16} />
            </button>
          </div>
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div style={{
          background: 'var(--color-danger-bg, #fef2f2)',
          border: '1px solid var(--color-danger-border, #fecaca)',
          color: 'var(--color-danger, #dc2626)',
          padding: '12px 16px',
          borderRadius: '8px',
          marginBottom: '16px',
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          fontSize: '0.875rem'
        }}>
          <AlertCircle size={18} /> {error}
        </div>
      )}

      {/* Main Two-Column Work Area */}
      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(340px, 420px) 1fr', gap: '20px', alignItems: 'start' }}>
        {/* Left Column: Target Complaint Information */}
        <div style={{
          background: 'var(--color-surface, #ffffff)',
          border: '1px solid var(--color-border, #cbd5e1)',
          borderRadius: '12px',
          padding: '20px',
          boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
        }}>
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            borderBottom: '1px solid var(--color-border, #e2e8f0)',
            paddingBottom: '12px',
            marginBottom: '14px'
          }}>
            <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
              <FileText size={18} color="var(--color-primary)" /> Target Municipal Complaint
            </h2>
            <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-text-muted)' }}>
              {target?.id}
            </span>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 600 }}>
              Service Request Type
            </div>
            <div style={{ fontSize: '1.15rem', fontWeight: 700, color: 'var(--color-text-primary)' }}>
              {target?.title}
            </div>
            <div style={{ display: 'inline-block', background: 'var(--color-surface-muted)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.75rem', marginTop: '4px' }}>
              Standard Category: <strong>{target?.category}</strong>
            </div>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 600 }}>
              Original Ticket ID
            </div>
            <div style={{ fontSize: '0.9rem', fontFamily: 'monospace', fontWeight: 600 }}>
              {target?.original_sr_number}
            </div>
          </div>

          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <MapPin size={13} /> Reported Address & Coordinates
            </div>
            <div style={{ fontSize: '0.9rem', fontWeight: 500, marginTop: '2px' }}>
              {target?.address || 'NO STREET ADDRESS RECORDED'}
            </div>
            {target?.coordinates ? (
              <div style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                Lat: {target.coordinates.latitude?.toFixed(6)}, Lon: {target.coordinates.longitude?.toFixed(6)}
              </div>
            ) : (
              <div style={{ fontSize: '0.75rem', color: 'var(--color-danger)', fontWeight: 600, marginTop: '2px' }}>
                TELEMETRY DEFECT: NULL COORDINATES
              </div>
            )}
          </div>

          <div style={{ marginBottom: '14px' }}>
            <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '4px' }}>
              <Calendar size={13} /> Intake Timestamp
            </div>
            <div style={{ fontSize: '0.85rem', fontFamily: 'monospace', marginTop: '2px' }}>
              {target?.timestamp}
            </div>
          </div>

          {target?.municipal_intake_notes && (
            <div style={{ marginBottom: '14px', background: 'var(--color-bg, #f8fafc)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--color-border)' }}>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                Municipal Intake Notes
              </div>
              <div style={{ fontSize: '0.82rem', marginTop: '4px', whiteSpace: 'pre-wrap' }}>
                {target.municipal_intake_notes}
              </div>
            </div>
          )}

          {target?.description ? (
            <div>
              <div style={{ fontSize: '0.75rem', textTransform: 'uppercase', color: 'var(--color-text-muted)', fontWeight: 600 }}>
                Citizen Description Prose
              </div>
              <div style={{ fontSize: '0.88rem', background: 'var(--color-bg)', padding: '10px 12px', borderRadius: '6px', border: '1px solid var(--color-border)', marginTop: '4px', fontStyle: 'italic' }}>
                "{target.description}"
              </div>
            </div>
          ) : (
            <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
              (No citizen description narrative in source municipal record)
            </div>
          )}
        </div>

        {/* Right Column: Retrieved Candidates Pool */}
        <div>
          <div style={{
            background: 'var(--color-surface, #ffffff)',
            border: '1px solid var(--color-border, #cbd5e1)',
            borderRadius: '12px',
            padding: '20px',
            marginBottom: '20px',
            boxShadow: '0 2px 4px rgba(0,0,0,0.02)'
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid var(--color-border, #e2e8f0)',
              paddingBottom: '12px',
              marginBottom: '16px'
            }}>
              <div>
                <h2 style={{ fontSize: '1.05rem', fontWeight: 700, margin: 0 }}>
                  Algorithmically Retrieved Candidate Pool
                </h2>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.8rem', margin: '2px 0 0' }}>
                  Retrieved within spatial radius (500m) and temporal window (30 days) • Sorted by proximity
                </p>
              </div>
              <span style={{
                background: candidates.length > 0 ? 'var(--color-primary-light)' : 'var(--color-surface-muted)',
                color: candidates.length > 0 ? 'var(--color-primary)' : 'var(--color-text-muted)',
                padding: '4px 10px',
                borderRadius: '20px',
                fontSize: '0.8rem',
                fontWeight: 700
              }}>
                {candidates.length} {candidates.length === 1 ? 'Candidate' : 'Candidates'}
              </span>
            </div>

            {candidates.length === 0 ? (
              <div style={{
                textAlign: 'center',
                padding: '40px 20px',
                background: 'var(--color-bg, #f8fafc)',
                borderRadius: '8px',
                border: '1px dashed var(--color-border)'
              }}>
                <AlertCircle size={28} style={{ color: 'var(--color-text-muted)', marginBottom: '8px' }} />
                <div style={{ fontWeight: 600, fontSize: '0.95rem' }}>No Candidates Found Within 500m / 30-Day Window</div>
                <p style={{ color: 'var(--color-text-muted)', fontSize: '0.85rem', maxWidth: '420px', margin: '6px auto 0' }}>
                  The candidate retrieval stage found 0 active preceding complaints in the municipal corpus.
                  This typically indicates a novel, distinct incident or missing geographic coordinates.
                </p>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                {candidates.map((cand, idx) => {
                  const isSelected = matchedCandidateId === cand.candidate_id;
                  return (
                    <div
                      key={cand.candidate_id}
                      onClick={() => handleCandidateSelect(cand.candidate_id)}
                      style={{
                        border: isSelected
                          ? '2px solid var(--color-primary, #1e40af)'
                          : '1px solid var(--color-border, #e2e8f0)',
                        background: isSelected
                          ? 'var(--color-primary-light, #eff6ff)'
                          : 'var(--color-surface, #ffffff)',
                        borderRadius: '8px',
                        padding: '14px 16px',
                        cursor: isLocked ? 'default' : 'pointer',
                        transition: 'all 0.15s ease'
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '12px' }}>
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: '10px' }}>
                          <input
                            type="radio"
                            name="matched_candidate"
                            checked={isSelected}
                            onChange={() => handleCandidateSelect(cand.candidate_id)}
                            disabled={isLocked}
                            style={{ marginTop: '4px', cursor: isLocked ? 'default' : 'pointer' }}
                          />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                              <span style={{ fontWeight: 700, fontSize: '0.95rem' }}>
                                #{idx + 1}. {cand.title}
                              </span>
                              <span style={{
                                background: 'var(--color-surface-muted)',
                                padding: '1px 6px',
                                borderRadius: '4px',
                                fontSize: '0.72rem',
                                color: 'var(--color-text-secondary)'
                              }}>
                                {cand.category}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.85rem', color: 'var(--color-text-secondary)', marginTop: '4px' }}>
                              <MapPin size={12} style={{ display: 'inline', marginRight: '3px' }} />
                              {cand.address || 'Address not listed'}
                            </div>
                            {cand.description && (
                              <div style={{ fontSize: '0.8rem', color: 'var(--color-text-muted)', marginTop: '4px', fontStyle: 'italic' }}>
                                "{cand.description}"
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Spatiotemporal Lag Badge */}
                        <div style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            color: cand.distance_meters <= 50 ? 'var(--color-success)' : 'var(--color-text-primary)'
                          }}>
                            {cand.distance_meters?.toFixed(1)} m away
                          </div>
                          <div style={{ fontSize: '0.72rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                            {cand.delta_days?.toFixed(3)} days lag
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Decision Form Card */}
          <div style={{
            background: 'var(--color-surface, #ffffff)',
            border: isLocked ? '1px solid var(--color-success-border)' : '2px solid var(--color-border-strong, #cbd5e1)',
            borderRadius: '12px',
            padding: '24px',
            boxShadow: '0 4px 6px -1px rgba(0, 0, 0, 0.05)'
          }}>
            <div style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              borderBottom: '1px solid var(--color-border)',
              paddingBottom: '12px',
              marginBottom: '16px'
            }}>
              <h3 style={{ fontSize: '1.1rem', fontWeight: 700, margin: 0 }}>
                {isLocked ? 'Evaluator Decision Record (Locked)' : 'Evaluator Duplicate Decision'}
              </h3>
              {isLocked && (
                <span style={{ fontSize: '0.8rem', color: 'var(--color-success)', fontWeight: 600 }}>
                  Submitted: {caseData?.current_submission?.submitted_at || 'Recorded'}
                </span>
              )}
            </div>

            <form onSubmit={handleSubmitClick}>
              {/* Decision Radio Options */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '0.875rem', fontWeight: 700, marginBottom: '8px' }}>
                  1. Incident Duplication Decision:
                </label>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '10px' }}>
                  <label style={{
                    border: decision === 'SAME_INCIDENT' ? '2px solid var(--color-primary)' : '1px solid var(--color-border)',
                    background: decision === 'SAME_INCIDENT' ? 'var(--color-primary-light)' : 'var(--color-surface)',
                    padding: '12px',
                    borderRadius: '8px',
                    cursor: isLocked ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px'
                  }}>
                    <input
                      type="radio"
                      name="decision_group"
                      value="SAME_INCIDENT"
                      checked={decision === 'SAME_INCIDENT'}
                      onChange={() => handleDecisionChange('SAME_INCIDENT')}
                      disabled={isLocked}
                      style={{ marginTop: '3px' }}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-primary)' }}>
                        SAME_INCIDENT
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        Reports identical physical defect/incident as a candidate ticket.
                      </div>
                    </div>
                  </label>

                  <label style={{
                    border: decision === 'DIFFERENT_INCIDENT' ? '2px solid var(--color-success)' : '1px solid var(--color-border)',
                    background: decision === 'DIFFERENT_INCIDENT' ? 'var(--color-success-bg)' : 'var(--color-surface)',
                    padding: '12px',
                    borderRadius: '8px',
                    cursor: isLocked ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px'
                  }}>
                    <input
                      type="radio"
                      name="decision_group"
                      value="DIFFERENT_INCIDENT"
                      checked={decision === 'DIFFERENT_INCIDENT'}
                      onChange={() => handleDecisionChange('DIFFERENT_INCIDENT')}
                      disabled={isLocked}
                      style={{ marginTop: '3px' }}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-success)' }}>
                        DIFFERENT_INCIDENT
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        Distinct, novel physical defect not matched in candidate pool.
                      </div>
                    </div>
                  </label>

                  <label style={{
                    border: decision === 'INSUFFICIENT_EVIDENCE' ? '2px solid var(--color-warning)' : '1px solid var(--color-border)',
                    background: decision === 'INSUFFICIENT_EVIDENCE' ? 'var(--color-warning-bg)' : 'var(--color-surface)',
                    padding: '12px',
                    borderRadius: '8px',
                    cursor: isLocked ? 'default' : 'pointer',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '8px'
                  }}>
                    <input
                      type="radio"
                      name="decision_group"
                      value="INSUFFICIENT_EVIDENCE"
                      checked={decision === 'INSUFFICIENT_EVIDENCE'}
                      onChange={() => handleDecisionChange('INSUFFICIENT_EVIDENCE')}
                      disabled={isLocked}
                      style={{ marginTop: '3px' }}
                    />
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.9rem', color: 'var(--color-warning)' }}>
                        INSUFFICIENT_EVIDENCE
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '2px' }}>
                        Telemetry or description inadequate to confirm/refute duplicate.
                      </div>
                    </div>
                  </label>
                </div>
              </div>

              {/* Matched Candidate Reminder if SAME_INCIDENT */}
              {decision === 'SAME_INCIDENT' && (
                <div style={{
                  marginBottom: '16px',
                  padding: '10px 14px',
                  borderRadius: '6px',
                  background: matchedCandidateId ? 'var(--color-primary-light)' : 'var(--color-danger-bg)',
                  border: matchedCandidateId ? '1px solid var(--color-primary-border)' : '1px solid var(--color-danger-border)',
                  fontSize: '0.85rem'
                }}>
                  {matchedCandidateId ? (
                    <span>Matched Parent Candidate: <strong>{matchedCandidateId}</strong></span>
                  ) : (
                    <span style={{ color: 'var(--color-danger)', fontWeight: 600 }}>
                      Please click on the matching candidate card above to link this report.
                    </span>
                  )}
                </div>
              )}

              {/* Confidence and Uncertainty Selectors */}
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', marginBottom: '16px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
                    2. Decision Confidence:
                  </label>
                  <select
                    value={confidence}
                    onChange={(e) => setConfidence(e.target.value)}
                    disabled={isLocked}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--color-border)',
                      fontSize: '0.9rem',
                      background: 'var(--color-surface)'
                    }}
                  >
                    <option value="HIGH">HIGH (Certain)</option>
                    <option value="MEDIUM">MEDIUM (Probable)</option>
                    <option value="LOW">LOW (Uncertain)</option>
                  </select>
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
                    3. Uncertainty / Failure Reason:
                  </label>
                  <select
                    value={uncertaintyReason}
                    onChange={(e) => setUncertaintyReason(e.target.value)}
                    disabled={isLocked}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '6px',
                      border: '1px solid var(--color-border)',
                      fontSize: '0.9rem',
                      background: 'var(--color-surface)'
                    }}
                  >
                    <option value="NONE">NONE (High Confidence / Clear Case)</option>
                    <option value="TEMPORAL_LAG_EXCEEDS_WINDOW">TEMPORAL_LAG_EXCEEDS_WINDOW</option>
                    <option value="VAGUE_DESCRIPTION">VAGUE_DESCRIPTION</option>
                    <option value="MISSING_COORDINATES">MISSING_COORDINATES</option>
                    <option value="MULTIPLE_PLAUSIBLE_CANDIDATES">MULTIPLE_PLAUSIBLE_CANDIDATES</option>
                    <option value="NO_MATCHING_CANDIDATE">NO_MATCHING_CANDIDATE</option>
                    <option value="OUTSIDE_SPATIAL_RADIUS">OUTSIDE_SPATIAL_RADIUS</option>
                    <option value="INSUFFICIENT_CONTEXT">INSUFFICIENT_CONTEXT</option>
                    <option value="CROSS_CATEGORY_AMBIGUITY">CROSS_CATEGORY_AMBIGUITY</option>
                  </select>
                </div>
              </div>

              {/* Supporting Evidence Notes */}
              <div style={{ marginBottom: '20px' }}>
                <label style={{ display: 'block', fontSize: '0.85rem', fontWeight: 600, marginBottom: '6px' }}>
                  4. Supporting Evidence / Qualitative Notes:
                </label>
                <textarea
                  rows={3}
                  value={supportingEvidence}
                  onChange={(e) => setSupportingEvidence(e.target.value)}
                  disabled={isLocked}
                  placeholder="Record justification (e.g. physical co-location, infrastructure details, timing lag, reason for marking insufficient)..."
                  style={{
                    width: '100%',
                    padding: '8px 12px',
                    borderRadius: '6px',
                    border: '1px solid var(--color-border)',
                    fontSize: '0.85rem',
                    fontFamily: 'inherit',
                    resize: 'vertical'
                  }}
                />
              </div>

              {/* Submit Button or Locked Indicator */}
              {isLocked ? (
                <div style={{
                  background: 'var(--color-bg, #f8fafc)',
                  border: '1px solid var(--color-border)',
                  padding: '14px',
                  borderRadius: '8px',
                  textAlign: 'center',
                  color: 'var(--color-text-secondary)',
                  fontSize: '0.9rem',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px'
                }}>
                  <Lock size={16} color="var(--color-success)" />
                  This case submission is permanently locked and cryptographically registered.
                </div>
              ) : (
                <button
                  type="submit"
                  style={{
                    width: '100%',
                    padding: '12px',
                    borderRadius: '8px',
                    border: 'none',
                    background: 'var(--color-primary, #1e40af)',
                    color: '#ffffff',
                    fontSize: '1rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    boxShadow: '0 2px 4px rgba(30, 64, 175, 0.2)'
                  }}
                >
                  Submit & Permanently Lock Review
                </button>
              )}
            </form>
          </div>
        </div>
      </div>

      {/* Confirmation Modal */}
      {confirmModalOpen && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          bottom: 0,
          background: 'rgba(15, 23, 42, 0.6)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          zIndex: 1000,
          padding: '20px'
        }}>
          <div style={{
            background: 'var(--color-surface, #ffffff)',
            borderRadius: '12px',
            maxWidth: '520px',
            width: '100%',
            padding: '28px',
            boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', color: 'var(--color-warning, #d97706)', marginBottom: '14px' }}>
              <AlertTriangle size={24} />
              <h3 style={{ fontSize: '1.25rem', fontWeight: 700, margin: 0, color: 'var(--color-text-primary)' }}>
                Confirm Permanent Submission
              </h3>
            </div>

            <p style={{ color: 'var(--color-text-secondary)', fontSize: '0.9rem', lineHeight: '1.5', margin: '0 0 16px' }}>
              You are about to lock your evaluation for <strong>{caseData?.case_id}</strong>:
            </p>

            <div style={{ background: 'var(--color-bg)', padding: '12px 16px', borderRadius: '8px', fontSize: '0.85rem', marginBottom: '20px' }}>
              <div>Decision: <strong>{decision}</strong></div>
              {decision === 'SAME_INCIDENT' && <div>Matched Candidate: <code>{matchedCandidateId}</code></div>}
              <div>Confidence: <strong>{confidence}</strong></div>
              <div>Uncertainty Reason: <strong>{uncertaintyReason}</strong></div>
            </div>

            <div style={{
              background: 'var(--color-warning-bg, #fffbeb)',
              border: '1px solid var(--color-warning-border, #fde68a)',
              color: 'var(--color-warning, #d97706)',
              padding: '10px 14px',
              borderRadius: '6px',
              fontSize: '0.8rem',
              fontWeight: 600,
              marginBottom: '20px'
            }}>
              WARNING: Once submitted, this decision is permanently locked. You will not be able to edit or retract this submission.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '12px' }}>
              <button
                type="button"
                onClick={() => setConfirmModalOpen(false)}
                disabled={submitting}
                style={{
                  padding: '8px 16px',
                  borderRadius: '6px',
                  border: '1px solid var(--color-border)',
                  background: 'var(--color-surface)',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmSubmit}
                disabled={submitting}
                style={{
                  padding: '8px 18px',
                  borderRadius: '6px',
                  border: 'none',
                  background: 'var(--color-primary, #1e40af)',
                  color: '#ffffff',
                  fontWeight: 700,
                  cursor: submitting ? 'not-allowed' : 'pointer'
                }}
              >
                {submitting ? 'Locking Submission...' : 'Confirm & Lock Submission'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
