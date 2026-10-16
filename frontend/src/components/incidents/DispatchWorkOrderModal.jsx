import React, { useState, useEffect } from 'react';
import { incidentService } from '../../services/incidentService';
import { assignmentService } from '../../services/assignmentService';
import { INCIDENT_PRIORITIES } from '../../constants/incidentStatus';
import Button from '../common/Button';
import LoadingSpinner from '../common/LoadingSpinner';
import {
  Wrench,
  X,
  AlertTriangle,
  Send,
  Calendar,
  UserCheck,
  Building2,
  FileText,
  AlertCircle
} from 'lucide-react';

const MUNICIPAL_DEPARTMENTS = [
  'Roads & Infrastructure',
  'Solid Waste Management',
  'Water Supply & Drainage',
  'Electrical & Street Lighting',
  'Parks & Recreation',
  'Traffic Management',
  'Public Facilities & Buildings',
  'Health & Sanitation'
];

export default function DispatchWorkOrderModal({
  isOpen = false,
  onClose,
  incident,
  onDispatched
}) {
  const [department, setDepartment] = useState(
    incident?.assignedDepartment || 'Roads & Infrastructure'
  );
  const [assignedWorkerId, setAssignedWorkerId] = useState('');
  const [priority, setPriority] = useState(incident?.priority || 'medium');
  const [instructions, setInstructions] = useState(
    'Inspect on-site civic issue, execute necessary repairs to municipal standard, and upload Before & After photographic evidence upon completion.'
  );

  // Default dates: tomorrow for scheduled date, +3 days for due date
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toISOString().split('T')[0];

  const inThreeDays = new Date();
  inThreeDays.setDate(inThreeDays.getDate() + 3);
  const inThreeDaysStr = inThreeDays.toISOString().split('T')[0];

  const [scheduledDate, setScheduledDate] = useState(tomorrowStr);
  const [dueDate, setDueDate] = useState(inThreeDaysStr);

  const [workers, setWorkers] = useState([]);
  const [loadingWorkers, setLoadingWorkers] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState(null);

  // Fetch field workers on modal open
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const fetchWorkers = async () => {
      setLoadingWorkers(true);
      setError(null);
      try {
        const workerList = await assignmentService.getFieldWorkers();
        if (isMounted) {
          setWorkers(workerList || []);
          if (workerList && workerList.length > 0) {
            setAssignedWorkerId(workerList[0]._id);
          } else {
            setAssignedWorkerId('');
          }
        }
      } catch (err) {
        console.error('Failed to load field workers directory', err);
        if (isMounted) {
          setError('Could not load field workers directory: ' + (err.message || 'Network error'));
        }
      } finally {
        if (isMounted) {
          setLoadingWorkers(false);
        }
      }
    };

    fetchWorkers();
    return () => {
      isMounted = false;
    };
  }, [isOpen]);

  if (!isOpen || !incident) return null;

  const handleSubmit = async (e) => {
    e.preventDefault();

    if (!department.trim()) {
      setError('Municipal department is required.');
      return;
    }

    if (!instructions.trim()) {
      setError('Work order instructions are required.');
      return;
    }

    if (instructions.length > 2000) {
      setError('Instructions cannot exceed 2000 characters.');
      return;
    }

    // Safety guard: if there are no field workers, prevent creating an unactionable assignment
    if (workers.length === 0 && !assignedWorkerId) {
      setError(
        'Cannot dispatch work order: No eligible field workers exist. The field worker execution workflow requires an assigned worker to accept, start, and resolve work orders.'
      );
      return;
    }

    setIsSubmitting(true);
    setError(null);

    const payload = {
      department: department.trim(),
      assignedWorkerId: assignedWorkerId || null,
      priority,
      instructions: instructions.trim(),
      scheduledDate: scheduledDate ? new Date(scheduledDate).toISOString() : null,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null
    };

    try {
      const response = await incidentService.createAssignment(incident._id, payload);
      const createdAssignment = response?.data || response;
      if (onDispatched) {
        onDispatched(createdAssignment);
      }
      onClose();
    } catch (err) {
      console.error('Failed to dispatch work order assignment', err);
      if (err.status === 409) {
        setError(
          err.message ||
            'This incident already has an active work order assignment. Complete or cancel the active assignment before dispatching a new one.'
        );
      } else {
        setError(err.message || 'Failed to dispatch work order assignment.');
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const hasNoWorkers = !loadingWorkers && workers.length === 0;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="dispatch-work-order-title"
      className="vision-modal-overlay"
      onClick={() => !isSubmitting && onClose()}
    >
      <div
        className="vision-modal-content"
        style={{
          maxWidth: '620px',
          width: '95%',
          backgroundColor: 'var(--color-surface)',
          borderRadius: 'var(--radius-lg)',
          overflow: 'hidden',
          boxShadow: 'var(--shadow-xl)'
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
            alignItems: 'center',
            backgroundColor: 'var(--color-surface)'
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
              <Wrench size={20} />
            </div>
            <div>
              <h3
                id="dispatch-work-order-title"
                style={{ fontSize: 'var(--font-size-base)', fontWeight: 800, margin: 0 }}
              >
                Dispatch Work Order
              </h3>
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                Target Incident: <strong style={{ fontFamily: 'monospace' }}>{incident.referenceId}</strong>
              </div>
            </div>
          </div>

          <button
            type="button"
            className="vision-modal-close-btn"
            onClick={onClose}
            disabled={isSubmitting}
            aria-label="Close modal"
          >
            <X size={18} />
          </button>
        </div>

        {/* Form Body */}
        <form onSubmit={handleSubmit} style={{ padding: '1.5rem' }}>
          {error && (
            <div
              className="alert alert-danger"
              style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '0.65rem',
                marginBottom: '1.25rem',
                fontSize: 'var(--font-size-xs)'
              }}
            >
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '1px' }} />
              <div>{error}</div>
            </div>
          )}

          {/* Warning banner if 0 field workers exist */}
          {hasNoWorkers && (
            <div
              style={{
                backgroundColor: '#fffbeb',
                border: '1px solid #fef3c7',
                borderRadius: 'var(--radius-md)',
                padding: '1rem',
                marginBottom: '1.25rem',
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'flex-start'
              }}
            >
              <AlertCircle size={20} style={{ color: '#d97706', flexShrink: 0, marginTop: '2px' }} />
              <div style={{ fontSize: 'var(--font-size-xs)', color: '#92400e', lineHeight: 1.5 }}>
                <strong style={{ display: 'block', marginBottom: '0.25rem', fontSize: 'var(--font-size-sm)' }}>
                  No Active Field Workers Available
                </strong>
                There are currently <strong>0 registered field workers</strong> in the municipal directory.
                Under the CivicSense workflow, an assigned field worker is required to accept, log on-site repair progress, and submit photo evidence for supervisor verification.
                <div style={{ marginTop: '0.4rem', color: '#b45309' }}>
                  Please provision a user with the <code>field_worker</code> role to enable task execution.
                </div>
              </div>
            </div>
          )}

          {/* Department and Priority Row */}
          <div className="grid-2col" style={{ gap: '1rem', marginBottom: '1.25rem' }}>
            <div>
              <label
                htmlFor="dispatch-department"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700,
                  marginBottom: '0.4rem'
                }}
              >
                <Building2 size={14} style={{ color: 'var(--color-primary)' }} />
                <span>Assigned Department *</span>
              </label>
              <select
                id="dispatch-department"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="form-control"
                disabled={isSubmitting}
                required
              >
                {MUNICIPAL_DEPARTMENTS.map((dept) => (
                  <option key={dept} value={dept}>
                    {dept}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="dispatch-priority"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700,
                  marginBottom: '0.4rem'
                }}
              >
                <AlertTriangle size={14} style={{ color: 'var(--color-warning)' }} />
                <span>Work Order Priority</span>
              </label>
              <select
                id="dispatch-priority"
                value={priority}
                onChange={(e) => setPriority(e.target.value)}
                className="form-control"
                disabled={isSubmitting}
              >
                {Object.keys(INCIDENT_PRIORITIES).map((key) => {
                  const p = INCIDENT_PRIORITIES[key];
                  return (
                    <option key={p.key} value={p.key}>
                      {p.label} Priority
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Field Worker Selection */}
          <div style={{ marginBottom: '1.25rem' }}>
            <label
              htmlFor="dispatch-worker"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.4rem',
                fontSize: 'var(--font-size-xs)',
                fontWeight: 700,
                marginBottom: '0.4rem'
              }}
            >
              <UserCheck size={14} style={{ color: 'var(--color-primary)' }} />
              <span>Assigned Field Worker *</span>
            </label>

            {loadingWorkers ? (
              <div style={{ padding: '0.5rem 0' }}>
                <LoadingSpinner text="Checking field staff directory..." size={16} />
              </div>
            ) : hasNoWorkers ? (
              <div
                style={{
                  padding: '0.75rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  border: '1px dashed var(--color-border)',
                  borderRadius: 'var(--radius-md)',
                  fontSize: 'var(--font-size-xs)',
                  color: 'var(--color-text-muted)'
                }}
              >
                No field workers registered. Work order cannot be assigned.
              </div>
            ) : (
              <select
                id="dispatch-worker"
                value={assignedWorkerId}
                onChange={(e) => setAssignedWorkerId(e.target.value)}
                className="form-control"
                disabled={isSubmitting}
                required
              >
                {workers.map((w) => (
                  <option key={w._id} value={w._id}>
                    {w.name} ({w.email})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Schedule & Due Dates */}
          <div className="grid-2col" style={{ gap: '1rem', marginBottom: '1.25rem' }}>
            <div>
              <label
                htmlFor="dispatch-scheduled-date"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700,
                  marginBottom: '0.4rem'
                }}
              >
                <Calendar size={14} style={{ color: 'var(--color-text-muted)' }} />
                <span>Scheduled Date</span>
              </label>
              <input
                id="dispatch-scheduled-date"
                type="date"
                className="form-control"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                disabled={isSubmitting}
              />
            </div>

            <div>
              <label
                htmlFor="dispatch-due-date"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700,
                  marginBottom: '0.4rem'
                }}
              >
                <Calendar size={14} style={{ color: 'var(--color-text-muted)' }} />
                <span>Target Due Date</span>
              </label>
              <input
                id="dispatch-due-date"
                type="date"
                className="form-control"
                value={dueDate}
                onChange={(e) => setDueDate(e.target.value)}
                disabled={isSubmitting}
              />
            </div>
          </div>

          {/* Instructions */}
          <div style={{ marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
              <label
                htmlFor="dispatch-instructions"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700
                }}
              >
                <FileText size={14} style={{ color: 'var(--color-primary)' }} />
                <span>Field Instructions & Scope *</span>
              </label>
              <span style={{ fontSize: '0.65rem', color: 'var(--color-text-muted)' }}>
                {instructions.length} / 2000
              </span>
            </div>
            <textarea
              id="dispatch-instructions"
              rows={4}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              className="form-control"
              placeholder="Provide clear technical repair directives, required materials, and site safety instructions..."
              disabled={isSubmitting}
              maxLength={2000}
              required
            />
          </div>

          {/* Action Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              gap: '0.75rem',
              borderTop: '1px solid var(--color-border)',
              paddingTop: '1.25rem'
            }}
          >
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              icon={Send}
              loading={isSubmitting}
              disabled={isSubmitting || hasNoWorkers}
              title={hasNoWorkers ? 'Cannot dispatch: No field workers available' : 'Dispatch work order'}
            >
              {hasNoWorkers ? 'Field Worker Required' : 'Dispatch Work Order'}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
