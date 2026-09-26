import React from 'react';
import { Link } from 'react-router-dom';
import {
  Clock,
  User,
  ArrowRight,
  Sparkles,
  AlertTriangle
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import CategoryBadge from '../common/CategoryBadge';
import IncidentPriorityBadge from '../incidents/IncidentPriorityBadge';

export default function SupervisorVerificationCard({ resolution }) {
  if (!resolution) return null;

  const {
    _id: resolutionId,
    incidentId,
    assignmentId,
    submittedBy,
    summary,
    currentCycle = 1,
    aiVerificationAssistance,
    createdAt
  } = resolution;

  const incidentTitle = incidentId?.title || 'Civic Remediation';
  const incidentRef = incidentId?.referenceId || null;
  const category = incidentId?.category || 'General';
  const priority = incidentId?.priority || assignmentId?.priority || 'medium';
  const department = assignmentId?.department || incidentId?.assignedDepartment || 'Municipal Operations';
  const assignmentRef = assignmentId?.assignmentReferenceId || null;
  const workerName = submittedBy?.name || 'Field Technician';
  const workerEmail = submittedBy?.email || '';

  // Vision AI Advisory preview helper
  const renderVisionBadge = () => {
    if (!aiVerificationAssistance || !aiVerificationAssistance.status || aiVerificationAssistance.status === 'pending') {
      return (
        <span
          className="badge"
          style={{
            backgroundColor: 'var(--color-surface-muted)',
            color: 'var(--color-text-muted)',
            border: '1px solid var(--color-border)',
            fontSize: '0.7rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.25rem'
          }}
        >
          <Sparkles size={11} />
          <span>AI Advisory: Pending</span>
        </span>
      );
    }

    if (aiVerificationAssistance.status === 'degraded' || aiVerificationAssistance.status === 'failed') {
      return (
        <span
          className="badge"
          style={{
            backgroundColor: 'var(--color-warning-bg)',
            color: 'var(--color-warning)',
            border: '1px solid var(--color-warning-border)',
            fontSize: '0.7rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.25rem'
          }}
        >
          <AlertTriangle size={11} />
          <span>AI Advisory: Degraded</span>
        </span>
      );
    }

    if (aiVerificationAssistance.isPlausibleFix === true) {
      return (
        <span
          className="badge"
          style={{
            backgroundColor: 'var(--color-success-bg)',
            color: 'var(--color-success)',
            border: '1px solid var(--color-success-border)',
            fontSize: '0.7rem',
            display: 'flex',
            alignItems: 'center',
            gap: '0.25rem'
          }}
        >
          <Sparkles size={11} />
          <span>AI Advisory: Fix Detected</span>
        </span>
      );
    }

    return (
      <span
        className="badge"
        style={{
          backgroundColor: 'var(--color-info-bg)',
          color: 'var(--color-info)',
          border: '1px solid var(--color-info-border)',
          fontSize: '0.7rem',
          display: 'flex',
          alignItems: 'center',
          gap: '0.25rem'
        }}
      >
        <Sparkles size={11} />
        <span>AI Advisory: Inconclusive</span>
      </span>
    );
  };

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '1.25rem',
        borderRadius: 'var(--radius-lg)',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-sm)',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease'
      }}
    >
      <div>
        {/* Header: References, Cycle & Badges */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {incidentRef && (
              <span className="text-break-ref" style={{ fontSize: 'var(--font-size-sm)', fontWeight: 800, color: 'var(--color-primary)', fontFamily: 'monospace' }}>
                {incidentRef}
              </span>
            )}
            {assignmentRef && (
              <span className="text-break-ref" style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                ({assignmentRef})
              </span>
            )}
            <CategoryBadge category={category} size="sm" />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <IncidentPriorityBadge priority={priority} size="sm" />
            {currentCycle > 1 && (
              <span
                className="badge"
                style={{
                  backgroundColor: 'var(--color-warning-bg)',
                  color: 'var(--color-warning)',
                  border: '1px solid var(--color-warning-border)',
                  fontSize: '0.7rem',
                  fontWeight: 700
                }}
              >
                Cycle {currentCycle}
              </span>
            )}
          </div>
        </div>

        {/* Incident Title */}
        <h3
          style={{
            fontSize: 'var(--font-size-base)',
            fontWeight: 700,
            color: 'var(--color-text-primary)',
            marginBottom: '0.5rem',
            lineHeight: 1.3,
            wordBreak: 'break-word'
          }}
        >
          {incidentTitle}
        </h3>

        {/* Submitting Technician & Department Info */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '0.5rem',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-text-secondary)',
            marginBottom: '0.75rem'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
            <User size={13} style={{ color: 'var(--color-text-muted)' }} />
            <span style={{ fontWeight: 600 }}>{workerName}</span>
            {workerEmail && <span className="text-break-ref" style={{ color: 'var(--color-text-muted)' }}>({workerEmail})</span>}
          </div>

          <span style={{ color: 'var(--color-text-muted)' }}>
            Dept: <strong>{department}</strong>
          </span>
        </div>

        {/* Work Summary Snippet */}
        {summary && (
          <div
            style={{
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              padding: '0.625rem 0.75rem',
              marginBottom: '0.75rem',
              fontSize: 'var(--font-size-xs)',
              border: '1px solid var(--color-border)',
              color: 'var(--color-text-primary)',
              lineHeight: 1.4,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
              wordBreak: 'break-word'
            }}
          >
            {summary}
          </div>
        )}

        {/* Vision AI Advisory Banner */}
        <div style={{ marginBottom: '0.75rem' }}>
          {renderVisionBadge()}
        </div>
      </div>

      {/* Footer Strip */}
      <div className="field-card-footer">
        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <Clock size={12} />
          <span>Submitted {new Date(createdAt).toLocaleString(undefined, { dateStyle: 'short', timeStyle: 'short' })}</span>
        </div>

        <Link
          to={ROUTES.SUPERVISOR_VERIFICATION_DETAIL(resolutionId)}
          className="btn btn-primary btn-sm"
          style={{ textDecoration: 'none', minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
        >
          <span>Review & Verify</span>
          <ArrowRight size={14} />
        </Link>
      </div>
    </div>
  );
}
