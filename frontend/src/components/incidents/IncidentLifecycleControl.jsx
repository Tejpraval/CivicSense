import React, { useState } from 'react';
import { INCIDENT_STATUSES, getIncidentStatusMeta } from '../../constants/incidentStatus';
import IncidentStatusBadge from './IncidentStatusBadge';
import Button from '../common/Button';
import {
  PlayCircle,
  Search,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Clock,
  AlertTriangle,
  ChevronDown
} from 'lucide-react';

export default function IncidentLifecycleControl({
  currentStatus = 'open',
  resolvedAt = null,
  rejectedAt = null,
  onStatusChange,
  loading = false
}) {
  const [modalOpen, setModalOpen] = useState(false);
  const [targetStatus, setTargetStatus] = useState(null);
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  const currentMeta = getIncidentStatusMeta(currentStatus);

  const openConfirmation = (status) => {
    setTargetStatus(status);
    setReason('');
    setError(null);
    setModalOpen(true);
  };

  const handleConfirm = async (e) => {
    e.preventDefault();
    if (!targetStatus) return;

    setIsSubmitting(true);
    setError(null);
    try {
      await onStatusChange(targetStatus, reason.trim() || null);
      setModalOpen(false);
    } catch (err) {
      setError(err.message || 'Failed to update incident lifecycle status');
    } finally {
      setIsSubmitting(false);
    }
  };

  const isClosed = currentStatus === 'resolved' || currentStatus === 'rejected';

  return (
    <div className="card" style={{ padding: '1.25rem' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.5rem' }}>
        <div>
          <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
            Municipal Lifecycle Status
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <IncidentStatusBadge status={currentStatus} />
            {currentStatus === 'resolved' && resolvedAt && (
              <span className="text-xs text-muted">
                Closed {new Date(resolvedAt).toLocaleDateString()}
              </span>
            )}
            {currentStatus === 'rejected' && rejectedAt && (
              <span className="text-xs text-muted">
                Rejected {new Date(rejectedAt).toLocaleDateString()}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Action Controls */}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '0.75rem' }}>
        {currentStatus === 'open' && (
          <>
            <Button
              size="sm"
              variant="outline"
              icon={Search}
              onClick={() => openConfirmation('investigating')}
              disabled={loading}
            >
              Start Investigation
            </Button>
            <Button
              size="sm"
              variant="primary"
              icon={PlayCircle}
              onClick={() => openConfirmation('in_progress')}
              disabled={loading}
            >
              Mark In Progress
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={CheckCircle2}
              onClick={() => openConfirmation('resolved')}
              disabled={loading}
            >
              Resolve
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={XCircle}
              onClick={() => openConfirmation('rejected')}
              disabled={loading}
            >
              Reject
            </Button>
          </>
        )}

        {currentStatus === 'investigating' && (
          <>
            <Button
              size="sm"
              variant="primary"
              icon={PlayCircle}
              onClick={() => openConfirmation('in_progress')}
              disabled={loading}
            >
              Mark In Progress
            </Button>
            <Button
              size="sm"
              variant="secondary"
              icon={CheckCircle2}
              onClick={() => openConfirmation('resolved')}
              disabled={loading}
            >
              Resolve Incident
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={RotateCcw}
              onClick={() => openConfirmation('open')}
              disabled={loading}
            >
              Revert to Open
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={XCircle}
              onClick={() => openConfirmation('rejected')}
              disabled={loading}
            >
              Reject
            </Button>
          </>
        )}

        {currentStatus === 'in_progress' && (
          <>
            <Button
              size="sm"
              variant="primary"
              icon={CheckCircle2}
              onClick={() => openConfirmation('resolved')}
              disabled={loading}
            >
              Mark Resolved
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={Search}
              onClick={() => openConfirmation('investigating')}
              disabled={loading}
            >
              Return to Investigating
            </Button>
            <Button
              size="sm"
              variant="danger"
              icon={XCircle}
              onClick={() => openConfirmation('rejected')}
              disabled={loading}
            >
              Reject Incident
            </Button>
          </>
        )}

        {isClosed && (
          <>
            <Button
              size="sm"
              variant="primary"
              icon={RotateCcw}
              onClick={() => openConfirmation('investigating')}
              disabled={loading}
            >
              Reopen (Investigate)
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={PlayCircle}
              onClick={() => openConfirmation('in_progress')}
              disabled={loading}
            >
              Reopen (In Progress)
            </Button>
            <Button
              size="sm"
              variant="outline"
              icon={Clock}
              onClick={() => openConfirmation('open')}
              disabled={loading}
            >
              Reopen (Open)
            </Button>
            {currentStatus === 'resolved' && (
              <Button
                size="sm"
                variant="danger"
                icon={XCircle}
                onClick={() => openConfirmation('rejected')}
                disabled={loading}
              >
                Reclassify as Rejected
              </Button>
            )}
            {currentStatus === 'rejected' && (
              <Button
                size="sm"
                variant="secondary"
                icon={CheckCircle2}
                onClick={() => openConfirmation('resolved')}
                disabled={loading}
              >
                Mark Resolved
              </Button>
            )}
          </>
        )}
      </div>

      <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', lineHeight: 1.3 }}>
        <strong>Product Invariant:</strong> Updating incident lifecycle tracks municipal resolution. Citizen submission statuses remain independent.
      </div>

      {/* Confirmation & Reason Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => !isSubmitting && setModalOpen(false)}
        >
          <div
            className="vision-modal-content"
            style={{ maxWidth: '480px', padding: '1.5rem', backgroundColor: 'var(--color-surface)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '1rem' }}>
              <AlertTriangle size={20} style={{ color: 'var(--color-primary)' }} />
              <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, margin: 0 }}>
                Confirm Lifecycle Transition
              </h3>
            </div>

            <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
              Transition incident from <strong style={{ textTransform: 'capitalize' }}>{currentStatus}</strong> to{' '}
              <strong style={{ color: 'var(--color-primary)', textTransform: 'capitalize' }}>{targetStatus}</strong>.
            </p>

            {error && (
              <div style={{ color: 'var(--color-danger)', fontSize: 'var(--font-size-xs)', marginBottom: '1rem' }}>
                {error}
              </div>
            )}

            <form onSubmit={handleConfirm}>
              <div style={{ marginBottom: '1.25rem' }}>
                <label
                  htmlFor="status-reason"
                  style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 600, marginBottom: '0.35rem' }}
                >
                  Audit Reason / Operational Note
                </label>
                <textarea
                  id="status-reason"
                  className="input"
                  rows={3}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="e.g. Field inspection confirmed pothole repaired by contractor"
                  style={{ width: '100%', resize: 'vertical' }}
                  disabled={isSubmitting}
                />
              </div>

              <div className="modal-action-bar">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setModalOpen(false)}
                  disabled={isSubmitting}
                  style={{ minHeight: '40px' }}
                >
                  Cancel
                </Button>
                <Button
                  type="submit"
                  variant="primary"
                  size="sm"
                  loading={isSubmitting}
                  style={{ minHeight: '40px' }}
                >
                  Confirm Transition
                </Button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
