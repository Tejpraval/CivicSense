import React from 'react';
import { getVisionStatusMeta } from '../../constants/similarityTiers';
import {
  ChevronDown,
  ChevronUp,
  FileText,
  MapPin,
  Clock,
  Layers,
  Eye,
  Info,
  CheckCircle2
} from 'lucide-react';

export default function SimilarityEvidenceDrawer({
  candidate,
  isOpen = false,
  onToggle
}) {
  if (!candidate) return null;

  const { component_scores = {}, distance_meters, delta_days, reasons = [], vision_contribution_status } = candidate;
  const visionMeta = getVisionStatusMeta(vision_contribution_status);

  const scoreBars = [
    { label: 'Semantic Text', score: component_scores.text_score, icon: FileText, weight: '40%' },
    { label: 'Geospatial Proximity', score: component_scores.geo_score, icon: MapPin, weight: '30%', extra: distance_meters != null ? `${distance_meters.toFixed(1)}m` : null },
    { label: 'Category Match', score: component_scores.category_score, icon: Layers, weight: '10%' },
    { label: 'Temporal Decay', score: component_scores.time_score, icon: Clock, weight: '10%', extra: delta_days != null ? `${delta_days.toFixed(1)}d` : null },
    { label: 'Vision Corroboration', score: component_scores.vision_score, icon: Eye, weight: '10%' }
  ];

  return (
    <div
      style={{
        marginTop: '0.75rem',
        border: '1px solid var(--color-border)',
        borderRadius: 'var(--radius-md)',
        overflow: 'hidden',
        backgroundColor: 'var(--color-surface)'
      }}
    >
      <button
        type="button"
        onClick={onToggle}
        style={{
          width: '100%',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          padding: '0.5rem 0.85rem',
          backgroundColor: isOpen ? 'var(--color-primary-light)' : 'var(--color-surface-muted)',
          border: 'none',
          cursor: 'pointer',
          fontSize: 'var(--font-size-xs)',
          fontWeight: 600,
          color: 'var(--color-text-primary)'
        }}
        aria-expanded={isOpen}
      >
        <span style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          <Info size={14} style={{ color: 'var(--color-primary)' }} />
          <span>Multi-Signal Similarity Evidence Breakdown</span>
        </span>
        {isOpen ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>

      {isOpen && (
        <div style={{ padding: '0.85rem', borderTop: '1px solid var(--color-border)' }}>
          {/* Signal Score Bars */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '0.75rem', marginBottom: '1rem' }}>
            {scoreBars.map((bar) => {
              const Icon = bar.icon;
              const val = typeof bar.score === 'number' ? bar.score : 0;
              return (
                <div
                  key={bar.label}
                  style={{
                    backgroundColor: 'var(--color-surface-muted)',
                    padding: '0.5rem 0.65rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-border)'
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem', color: 'var(--color-text-secondary)', marginBottom: '0.25rem' }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 600 }}>
                      <Icon size={12} />
                      {bar.label}
                    </span>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>
                      {(val * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div
                    style={{
                      height: '6px',
                      backgroundColor: 'var(--color-border)',
                      borderRadius: 'var(--radius-full)',
                      overflow: 'hidden'
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        width: `${Math.min(100, Math.max(0, val * 100))}%`,
                        backgroundColor: val > 0.7 ? 'var(--color-success)' : val > 0.4 ? 'var(--color-warning)' : 'var(--color-text-muted)'
                      }}
                    />
                  </div>
                  {bar.extra && (
                    <div style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)', marginTop: '0.2rem', textAlign: 'right' }}>
                      {bar.extra}
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          {/* Visual Evidence Status Callout */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '0.5rem',
              padding: '0.45rem 0.65rem',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--color-surface-muted)',
              border: '1px solid var(--color-border)',
              fontSize: 'var(--font-size-xs)',
              marginBottom: '0.75rem'
            }}
          >
            <Eye size={14} style={{ color: visionMeta.color }} />
            <div>
              <strong style={{ color: visionMeta.color }}>{visionMeta.label}:</strong>{' '}
              <span style={{ color: 'var(--color-text-secondary)' }}>{visionMeta.description}</span>
            </div>
          </div>

          {/* Human-Readable Match Reasons */}
          {reasons && reasons.length > 0 && (
            <div>
              <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.35rem' }}>
                Algorithmic Match Factors:
              </div>
              <ul style={{ margin: 0, paddingLeft: '1.25rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
                {reasons.map((r, i) => (
                  <li key={i} style={{ marginBottom: '0.2rem' }}>
                    {r}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
