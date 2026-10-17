import React from 'react';
import { Link } from 'react-router-dom';
import {
  MapPin,
  Calendar,
  Clock,
  ArrowRight,
  AlertCircle,
  CheckCircle2,
  Play,
  Navigation,
  ExternalLink
} from 'lucide-react';
import { ROUTES } from '../../constants/routes';
import { getAssignmentStatusMeta } from '../../constants/assignmentStatus';
import CategoryBadge from '../common/CategoryBadge';
import IncidentPriorityBadge from '../incidents/IncidentPriorityBadge';
import { normalizeCoordinates, getDirectionsMapUrl } from '../../utils/mapUtils';

export default function FieldTaskCard({ assignment }) {
  if (!assignment) return null;

  const {
    _id,
    assignmentReferenceId,
    incidentId,
    department,
    priority = 'medium',
    status = 'assigned',
    instructions,
    dueDate,
    createdAt
  } = assignment;

  const statusMeta = getAssignmentStatusMeta(status);
  const incidentTitle = incidentId?.title || 'Civic Incident Task';
  const incidentRef = incidentId?.referenceId || null;
  const category = incidentId?.category || 'General';
  const address = incidentId?.location?.address || 'Location provided in task instructions';
  const normalizedCoords = normalizeCoordinates(incidentId?.location || incidentId);
  const directionsUrl = getDirectionsMapUrl(normalizedCoords);

  const getActionInfo = () => {
    switch (status) {
      case 'assigned':
        return { label: 'Review & Accept', icon: Play, variant: 'btn-primary' };
      case 'accepted':
        return { label: 'Start On-Site Work', icon: Play, variant: 'btn-primary' };
      case 'in_progress':
        return { label: 'Evidence & Submit', icon: ArrowRight, variant: 'btn-primary' };
      case 'rework_required':
        return { label: 'Address Rework', icon: AlertCircle, variant: 'btn-danger' };
      case 'work_completed':
        return { label: 'View Submitted Work', icon: CheckCircle2, variant: 'btn-secondary' };
      default:
        return { label: 'View Task Details', icon: ArrowRight, variant: 'btn-secondary' };
    }
  };

  const action = getActionInfo();
  const ActionIcon = action.icon;

  return (
    <div
      className="card"
      style={{
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '1.25rem',
        borderRadius: 'var(--radius-lg)',
        border: status === 'rework_required'
          ? '2px solid var(--color-danger)'
          : '1px solid var(--color-border)',
        boxShadow: 'var(--shadow-sm)',
        transition: 'transform 0.15s ease, box-shadow 0.15s ease'
      }}
    >
      <div>
        {/* Top Header: References & Badges */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span
              className="text-break-ref"
              style={{
                fontSize: 'var(--font-size-sm)',
                fontWeight: 800,
                color: 'var(--color-primary)',
                fontFamily: 'monospace'
              }}
            >
              {assignmentReferenceId}
            </span>
            {incidentRef && (
              <span
                className="text-break-ref"
                style={{
                  fontSize: 'var(--font-size-xs)',
                  color: 'var(--color-text-muted)',
                  fontFamily: 'monospace'
                }}
              >
                ({incidentRef})
              </span>
            )}
            <CategoryBadge category={category} size="sm" />
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
            <IncidentPriorityBadge priority={priority} size="sm" />
            <span
              className="badge"
              style={{
                backgroundColor: `${statusMeta.color}15`,
                color: statusMeta.color,
                border: `1px solid ${statusMeta.color}40`,
                fontSize: 'var(--font-size-xs)',
                fontWeight: 700,
                padding: '0.2rem 0.6rem'
              }}
            >
              {statusMeta.label}
            </span>
          </div>
        </div>

        {/* Task / Incident Title */}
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

        {/* Location & Navigation */}
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            justifyContent: 'space-between',
            gap: '0.5rem',
            fontSize: 'var(--font-size-xs)',
            color: 'var(--color-text-secondary)',
            marginBottom: '0.75rem',
            flexWrap: 'wrap'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.4rem', flex: 1, minWidth: '180px' }}>
            <MapPin size={14} style={{ color: 'var(--color-text-muted)', flexShrink: 0, marginTop: '2px' }} />
            <span style={{ lineHeight: 1.4, wordBreak: 'break-word' }}>{address}</span>
          </div>
          {directionsUrl && (
            <a
              href={directionsUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="btn btn-outline btn-sm"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.3rem',
                fontSize: '0.72rem',
                padding: '0.2rem 0.55rem',
                textDecoration: 'none',
                flexShrink: 0
              }}
              title="Open directions in Google Maps"
              aria-label="Navigate to site in Google Maps"
            >
              <Navigation size={12} style={{ color: 'var(--color-primary)' }} />
              <span>Navigate</span>
              <ExternalLink size={10} style={{ color: 'var(--color-text-muted)' }} />
            </a>
          )}
        </div>

        {/* Dispatch Department & Instructions Snippet */}
        <div
          style={{
            backgroundColor: 'var(--color-surface-muted)',
            borderRadius: 'var(--radius-md)',
            padding: '0.625rem 0.75rem',
            marginBottom: '1rem',
            fontSize: 'var(--font-size-xs)',
            border: '1px solid var(--color-border)'
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.35rem', marginBottom: '0.25rem' }}>
            <span style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
              Dept: {department}
            </span>
            {dueDate && (
              <span style={{ color: 'var(--color-warning)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                <Clock size={12} />
                Due: {new Date(dueDate).toLocaleDateString()}
              </span>
            )}
          </div>
          {instructions && (
            <p
              style={{
                color: 'var(--color-text-secondary)',
                margin: 0,
                display: '-webkit-box',
                WebkitLineClamp: 2,
                WebkitBoxOrient: 'vertical',
                overflow: 'hidden',
                lineHeight: 1.4,
                wordBreak: 'break-word'
              }}
            >
              {instructions}
            </p>
          )}
        </div>
      </div>

      {/* Footer & Primary Action */}
      <div className="field-card-footer">
        <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
          <Calendar size={12} />
          <span>Assigned {new Date(createdAt).toLocaleDateString()}</span>
        </div>

        <Link
          to={ROUTES.FIELD_TASK_DETAIL(_id)}
          className={`btn ${action.variant} btn-sm`}
          style={{ textDecoration: 'none', minHeight: '44px', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem' }}
        >
          <ActionIcon size={15} />
          <span>{action.label}</span>
        </Link>
      </div>
    </div>
  );
}
