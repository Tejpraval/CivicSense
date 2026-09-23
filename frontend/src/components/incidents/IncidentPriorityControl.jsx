import React, { useState } from 'react';
import { INCIDENT_PRIORITIES, getIncidentPriorityMeta } from '../../constants/incidentStatus';
import IncidentPriorityBadge from './IncidentPriorityBadge';
import Button from '../common/Button';
import { Flag, Loader2 } from 'lucide-react';

export default function IncidentPriorityControl({
  currentPriority = 'medium',
  onPriorityChange,
  loading = false
}) {
  const [selected, setSelected] = useState(currentPriority);
  const [isUpdating, setIsUpdating] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState(null);

  const handleSelect = (e) => {
    const nextPrio = e.target.value;
    if (nextPrio === currentPriority) return;
    setSelected(nextPrio);
    setShowConfirm(true);
    setReason('');
    setError(null);
  };

  const handleSave = async () => {
    setIsUpdating(true);
    setError(null);
    try {
      await onPriorityChange(selected, reason.trim() || null);
      setShowConfirm(false);
    } catch (err) {
      setError(err.message || 'Failed to update priority');
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCancel = () => {
    setSelected(currentPriority);
    setShowConfirm(false);
  };

  return (
    <div className="card" style={{ padding: '1.25rem' }}>
      <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.5rem' }}>
        Authority Priority Assignment
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
        <IncidentPriorityBadge priority={currentPriority} />

        <div style={{ position: 'relative', flex: 1, minWidth: '140px' }}>
          <select
            className="input"
            value={selected}
            onChange={handleSelect}
            disabled={loading || isUpdating}
            style={{
              padding: '0.35rem 0.65rem',
              fontSize: 'var(--font-size-sm)',
              textTransform: 'capitalize'
            }}
          >
            {Object.values(INCIDENT_PRIORITIES).map((p) => (
              <option key={p.key} value={p.key}>
                {p.label} Priority
              </option>
            ))}
          </select>
        </div>
      </div>

      {showConfirm && (
        <div
          style={{
            marginTop: '0.75rem',
            padding: '0.75rem',
            backgroundColor: 'var(--color-surface-muted)',
            borderRadius: 'var(--radius-md)',
            border: '1px solid var(--color-border)'
          }}
        >
          <div style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, marginBottom: '0.35rem' }}>
            Reason for priority update (optional):
          </div>
          <input
            type="text"
            className="input"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="e.g. High traffic density route or public safety hazard"
            style={{ width: '100%', fontSize: 'var(--font-size-xs)', padding: '0.35rem 0.5rem', marginBottom: '0.5rem' }}
            disabled={isUpdating}
          />
          {error && (
            <div style={{ color: 'var(--color-danger)', fontSize: '0.7rem', marginBottom: '0.35rem' }}>
              {error}
            </div>
          )}
          <div className="modal-action-bar" style={{ marginTop: '0.5rem' }}>
            <Button size="sm" variant="outline" onClick={handleCancel} disabled={isUpdating} style={{ minHeight: '38px' }}>
              Cancel
            </Button>
            <Button size="sm" variant="primary" onClick={handleSave} loading={isUpdating} style={{ minHeight: '38px' }}>
              Save Priority
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
