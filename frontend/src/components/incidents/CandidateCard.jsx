import React, { useState } from 'react';
import CategoryBadge from '../common/CategoryBadge';
import StatusBadge from '../common/StatusBadge';
import SimilarityTierBadge from './SimilarityTierBadge';
import SimilarityEvidenceDrawer from './SimilarityEvidenceDrawer';
import AuthenticatedImage from '../common/AuthenticatedImage';
import Button from '../common/Button';
import {
  MapPin,
  Clock,
  Link as LinkIcon,
  ShieldAlert,
  PlusCircle
} from 'lucide-react';

export default function CandidateCard({
  candidate,
  _targetReport = null,
  activeIncidentId = null,
  onLink = null,
  onCreateIncident = null,
  linking = false
}) {
  const [drawerOpen, setDrawerOpen] = useState(false);
  const rep = candidate.report || {};
  const isCandidateAlreadyLinked = Boolean(rep.incidentId);

  // Time delta text
  const formatDeltaDays = (days) => {
    if (days == null) return null;
    if (days < 0.05) return 'Within the hour';
    if (days < 1) return `${Math.round(days * 24)}h difference`;
    return `${days.toFixed(1)}d difference`;
  };

  const deltaText = formatDeltaDays(candidate.delta_days);

  return (
    <div
      className="card candidate-card"
      style={{
        padding: '1.25rem',
        marginBottom: '1rem',
        border: '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-sm)'
      }}
    >
      {/* Top Meta Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '0.75rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <span
            style={{
              fontFamily: 'monospace',
              fontSize: 'var(--font-size-xs)',
              fontWeight: 800,
              color: 'var(--color-primary)',
              backgroundColor: 'var(--color-primary-light)',
              padding: '0.2rem 0.5rem',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--color-primary-border)'
            }}
          >
            {rep.referenceId || rep._id || candidate.candidate_id}
          </span>
          <CategoryBadge category={rep.category} />
          <StatusBadge status={rep.status} />

          {candidate.distance_meters != null && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: 'var(--font-size-xs)',
                fontWeight: 600,
                color: 'var(--color-text-secondary)',
                backgroundColor: 'var(--color-surface-muted)',
                padding: '0.15rem 0.45rem',
                borderRadius: 'var(--radius-sm)'
              }}
            >
              <MapPin size={12} />
              {candidate.distance_meters.toFixed(1)}m away
            </span>
          )}

          {deltaText && (
            <span
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.25rem',
                fontSize: 'var(--font-size-xs)',
                color: 'var(--color-text-muted)'
              }}
            >
              <Clock size={12} />
              {deltaText}
            </span>
          )}
        </div>

        {/* Advisory Tier Badge */}
        <SimilarityTierBadge tier={candidate.tier} score={candidate.composite_score} />
      </div>

      {/* Title & Description */}
      <h4 style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, margin: '0 0 0.4rem 0', color: 'var(--color-text-primary)' }}>
        {rep.title || 'Untitled Candidate Report'}
      </h4>

      <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', margin: '0 0 0.75rem 0', lineHeight: 1.4 }}>
        {rep.description || 'No description provided.'}
      </p>

      {/* Address */}
      {rep.location?.address && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginBottom: '0.75rem' }}>
          <MapPin size={12} style={{ flexShrink: 0 }} />
          <span>{rep.location.address}</span>
        </div>
      )}

      {/* Photo Preview if attached */}
      {rep.images && rep.images.length > 0 && (
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.75rem', overflowX: 'auto', paddingBottom: '0.25rem' }}>
          {rep.images.slice(0, 3).map((img, i) => (
            <div
              key={i}
              style={{
                width: '72px',
                height: '72px',
                borderRadius: 'var(--radius-sm)',
                overflow: 'hidden',
                border: '1px solid var(--color-border)',
                backgroundColor: 'var(--color-surface-muted)',
                flexShrink: 0
              }}
            >
              <AuthenticatedImage
                src={img.url}
                reportId={rep._id}
                alt={`Candidate evidence ${i + 1}`}
                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
              />
            </div>
          ))}
          {rep.images.length > 3 && (
            <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
              +{rep.images.length - 3} more
            </span>
          )}
        </div>
      )}

      {/* Evidence Drawer */}
      <SimilarityEvidenceDrawer
        candidate={candidate}
        isOpen={drawerOpen}
        onToggle={() => setDrawerOpen(!drawerOpen)}
      />

      {/* Footer Actions */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          marginTop: '1rem',
          paddingTop: '0.75rem',
          borderTop: '1px solid var(--color-border)',
          flexWrap: 'wrap',
          gap: '0.75rem'
        }}
      >
        <div style={{ fontSize: 'var(--font-size-xs)' }}>
          {isCandidateAlreadyLinked ? (
            <span style={{ color: 'var(--color-warning)', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}>
              <ShieldAlert size={14} />
              Already linked to another incident
            </span>
          ) : (
            <span style={{ color: 'var(--color-text-muted)' }}>
              Unlinked citizen report
            </span>
          )}
        </div>

        <div className="candidate-card-actions">
          {/* Target already has incident -> Link action */}
          {activeIncidentId && onLink && (
            <Button
              size="sm"
              variant="primary"
              icon={LinkIcon}
              onClick={() => onLink(candidate)}
              disabled={isCandidateAlreadyLinked || linking}
              loading={linking}
              title={isCandidateAlreadyLinked ? 'Candidate is already attached to an active incident' : 'Link this report to active incident'}
              style={{ minHeight: '40px' }}
            >
              Link to Incident
            </Button>
          )}

          {/* Target is unlinked -> Offer both Create and Attach options */}
          {!activeIncidentId && (
            <>
              {onLink && (
                <Button
                  size="sm"
                  variant="outline"
                  icon={LinkIcon}
                  onClick={() => onLink(candidate)}
                  disabled={isCandidateAlreadyLinked}
                  title="Attach this candidate report to an existing incident by Reference ID"
                  style={{ minHeight: '40px' }}
                >
                  Attach to Existing
                </Button>
              )}
              {onCreateIncident && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={PlusCircle}
                  onClick={() => onCreateIncident(candidate)}
                  disabled={isCandidateAlreadyLinked}
                  style={{ minHeight: '40px' }}
                >
                  Create Incident
                </Button>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
