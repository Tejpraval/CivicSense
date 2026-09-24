import React, { useState } from 'react';
import { incidentService } from '../../services/incidentService';
import { REPORT_CATEGORIES } from '../../constants/categories';
import { INCIDENT_PRIORITIES } from '../../constants/incidentStatus';
import CategoryBadge from '../common/CategoryBadge';
import Button from '../common/Button';
import {
  ShieldAlert,
  X,
  AlertTriangle
} from 'lucide-react';

export default function CreateIncidentModal({
  isOpen = false,
  onClose,
  primaryReport,
  onCreated
}) {
  const [title, setTitle] = useState(primaryReport?.title || '');
  const [category, setCategory] = useState(primaryReport?.category || 'roads');
  const [priority, setPriority] = useState('medium');
  const [assignedDepartment, setAssignedDepartment] = useState('');
  const [address, setAddress] = useState(primaryReport?.location?.address || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  if (!isOpen || !primaryReport) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim()) {
      setError('Incident title is required');
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const payload = {
      primaryReportId: primaryReport._id || primaryReport.id,
      title: title.trim(),
      category: category.toLowerCase().trim(),
      priority,
      assignedDepartment: assignedDepartment.trim() || null,
      address: address.trim() || primaryReport.location?.address || 'Municipal Location',
      coordinates: primaryReport.location?.coordinates || null
    };

    try {
      const response = await incidentService.createIncident(payload);
      const newIncident = response?.data || response;
      if (onCreated) {
        onCreated(newIncident);
      }
      onClose();
    } catch (err) {
      console.error('Failed to create incident', err);
      if (err.status === 409) {
        setError('This report has already been linked to an active incident.');
      } else {
        setError(err.message || 'Failed to create incident. Please verify your connection.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Create Confirmed Municipal Incident"
      className="vision-modal-overlay"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="vision-modal-content"
        style={{
          maxWidth: '580px',
          width: '95%',
          backgroundColor: 'var(--color-surface)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.25rem 1.5rem',
            borderBottom: '1px solid var(--color-border)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: '32px',
                height: '32px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '1px solid var(--color-primary-border)'
              }}
            >
              <ShieldAlert size={18} />
            </div>
            <div>
              <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0 }}>
                Establish Confirmed Incident
              </h3>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                Human Authority Action
              </div>
            </div>
          </div>

          <button
            type="button"
            className="vision-modal-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close"
          >
            <X size={18} />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} style={{ padding: '1.5rem' }}>
          {error && (
            <div
              style={{
                padding: '0.75rem 1rem',
                backgroundColor: 'var(--color-danger-bg)',
                border: '1px solid var(--color-danger-border)',
                borderRadius: 'var(--radius-md)',
                color: 'var(--color-danger)',
                fontSize: 'var(--font-size-xs)',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                marginBottom: '1.25rem'
              }}
            >
              <AlertTriangle size={16} style={{ flexShrink: 0 }} />
              <div>{error}</div>
            </div>
          )}

          {/* Primary Report Anchor Card */}
          <div
            style={{
              padding: '0.75rem',
              backgroundColor: 'var(--color-surface-muted)',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              marginBottom: '1.25rem'
            }}
          >
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.25rem' }}>
              Primary Anchor Report
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
              <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 'var(--font-size-xs)', color: 'var(--color-primary)' }}>
                {primaryReport.referenceId || primaryReport._id}
              </span>
              <CategoryBadge category={primaryReport.category} />
              <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                {primaryReport.title}
              </span>
            </div>
          </div>

          {/* Incident Title */}
          <div style={{ marginBottom: '1rem' }}>
            <label
              htmlFor="inc-title"
              style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
            >
              Incident Title *
            </label>
            <input
              id="inc-title"
              type="text"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Major Structural Pothole & Road Collapse"
              maxLength={150}
              required
              disabled={isSubmitting}
              style={{ width: '100%' }}
            />
            <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', marginTop: '0.2rem', textAlign: 'right' }}>
              {title.length}/150
            </div>
          </div>

          {/* Category & Priority Grid */}
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: '1rem', marginBottom: '1rem' }}>
            <div>
              <label
                htmlFor="inc-category"
                style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
              >
                Category *
              </label>
              <select
                id="inc-category"
                className="input"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                disabled={isSubmitting}
                style={{ width: '100%', textTransform: 'capitalize', minHeight: '40px' }}
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="inc-priority"
                style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
              >
                Initial Priority *
              </label>
              <select
                id="inc-priority"
                className="input"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                disabled={isSubmitting}
                style={{ width: '100%', textTransform: 'capitalize', minHeight: '40px' }}
              >
                {Object.values(INCIDENT_PRIORITIES).map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Assigned Department */}
          <div style={{ marginBottom: '1rem' }}>
            <label
              htmlFor="inc-department"
              style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
            >
              Assigned Municipal Department (Optional)
            </label>
            <input
              id="inc-department"
              type="text"
              className="input"
              value={assignedDepartment}
              onChange={(e) => setAssignedDepartment(e.target.value)}
              placeholder="e.g. Department of Public Works, Road Maintenance Division"
              disabled={isSubmitting}
              style={{ width: '100%', minHeight: '40px' }}
            />
          </div>

          {/* Location Address */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="inc-address"
              style={{ display: 'block', fontSize: 'var(--font-size-xs)', fontWeight: 700, marginBottom: '0.35rem' }}
            >
              Incident Location Address *
            </label>
            <input
              id="inc-address"
              type="text"
              className="input"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Address or intersection"
              required
              disabled={isSubmitting}
              style={{ width: '100%', minHeight: '40px' }}
            />
          </div>

          {/* Action Buttons */}
          <div className="modal-action-bar" style={{ paddingTop: '1rem', borderTop: '1px solid var(--color-border)' }}>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={isSubmitting}
              style={{ minHeight: '40px' }}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              size="sm"
              icon={ShieldAlert}
              loading={isSubmitting}
              style={{ minHeight: '40px' }}
            >
              Confirm & Establish Incident
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
