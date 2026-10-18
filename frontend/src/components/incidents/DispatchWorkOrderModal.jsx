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
  AlertCircle,
  Filter,
  CheckCircle2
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

  const [crossDepartmentOverride, setCrossDepartmentOverride] = useState(false);
  const [crossDepartmentReason, setCrossDepartmentReason] = useState('');
  const [filterCompatibleOnly, setFilterCompatibleOnly] = useState(false);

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
            const targetDept = incident?.assignedDepartment || department;
            const matched = workerList.find(
              (w) => w.department && w.department.trim().toLowerCase() === targetDept.trim().toLowerCase()
            );
            setAssignedWorkerId(matched ? matched._id : workerList[0]._id);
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

  const isWorkerCompatible = (w) => {
    if (!w || !w.department || !department) return false;
    return w.department.trim().toLowerCase() === department.trim().toLowerCase();
  };

  const selectedWorker = workers.find((w) => String(w._id) === String(assignedWorkerId)) || null;
  const isCrossDepartment = selectedWorker ? !isWorkerCompatible(selectedWorker) : false;

  const compatibleWorkers = workers.filter((w) => isWorkerCompatible(w));
  const otherWorkers = workers.filter((w) => !isWorkerCompatible(w));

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

    // Cross-department dispatch validation
    if (isCrossDepartment && selectedWorker) {
      if (!crossDepartmentOverride) {
        setError(
          `Worker '${selectedWorker.name}' belongs to '${selectedWorker.department || 'Unassigned'}', but this work order requires '${department}'. Please authorize the cross-department override or select a compatible worker.`
        );
        return;
      }

      if (!crossDepartmentReason || crossDepartmentReason.trim().length < 10) {
        setError('Cross-department dispatch requires an operational justification of at least 10 characters.');
        return;
      }

      if (crossDepartmentReason.trim().length > 2000) {
        setError('Cross-department override reason cannot exceed 2000 characters.');
        return;
      }
    }

    setIsSubmitting(true);
    setError(null);

    const payload = {
      department: department.trim(),
      assignedWorkerId: assignedWorkerId || null,
      priority,
      instructions: instructions.trim(),
      scheduledDate: scheduledDate ? new Date(scheduledDate).toISOString() : null,
      dueDate: dueDate ? new Date(dueDate).toISOString() : null,
      crossDepartmentOverride: isCrossDepartment ? Boolean(crossDepartmentOverride) : false,
      crossDepartmentReason: isCrossDepartment ? crossDepartmentReason.trim() : null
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
        className="vision-modal-content dispatch-work-order-modal"
        style={{
          maxWidth: '620px',
          width: '95%',
          maxHeight: 'calc(100dvh - 2rem)',
          display: 'flex',
          flexDirection: 'column',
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
            backgroundColor: 'var(--color-surface)',
            flexShrink: 0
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

        {/* Form Body and Persistent Footer */}
        <form
          onSubmit={handleSubmit}
          className="dispatch-modal-form"
          style={{
            display: 'flex',
            flexDirection: 'column',
            flex: '1 1 auto',
            minHeight: 0,
            overflow: 'hidden'
          }}
        >
          {/* Scrollable Form Body */}
          <div
            className="dispatch-modal-scrollable-body"
            data-testid="dispatch-modal-scrollable-body"
            style={{
              padding: '1.5rem',
              overflowY: 'auto',
              flex: '1 1 auto',
              minHeight: 0,
              WebkitOverflowScrolling: 'touch'
            }}
          >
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

          {/* Field Worker Selection & Compatibility */}
          <div style={{ marginBottom: '1.25rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <label
                htmlFor="dispatch-worker"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 700,
                  margin: 0
                }}
              >
                <UserCheck size={14} style={{ color: 'var(--color-primary)' }} />
                <span>Assigned Field Worker *</span>
              </label>

              {workers.length > 0 && (
                <button
                  type="button"
                  onClick={() => setFilterCompatibleOnly(!filterCompatibleOnly)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: filterCompatibleOnly ? 'var(--color-primary)' : 'var(--color-text-muted)',
                    fontSize: '0.72rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.25rem',
                    padding: '0.1rem 0.3rem',
                    textDecoration: 'underline'
                  }}
                  title={filterCompatibleOnly ? 'Show all registered workers' : 'Filter to compatible workers only'}
                >
                  <Filter size={11} />
                  <span>{filterCompatibleOnly ? `Show All Workers (${workers.length})` : `Compatible Only (${compatibleWorkers.length})`}</span>
                </button>
              )}
            </div>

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
              <>
                <select
                  id="dispatch-worker"
                  value={assignedWorkerId}
                  onChange={(e) => setAssignedWorkerId(e.target.value)}
                  className="form-control"
                  disabled={isSubmitting}
                  required
                >
                  {filterCompatibleOnly ? (
                    compatibleWorkers.length > 0 ? (
                      compatibleWorkers.map((w) => (
                        <option key={w._id} value={w._id}>
                          ✓ {w.name} {w.workerId ? `[${w.workerId}]` : ''} — {w.department || 'Unassigned'} ({w.isActive === false ? 'Inactive' : 'Active'})
                        </option>
                      ))
                    ) : (
                      <option value="" disabled>
                        No compatible workers found for {department}
                      </option>
                    )
                  ) : (
                    <>
                      {compatibleWorkers.length > 0 && (
                        <optgroup label={`Department Matches — ${department} (${compatibleWorkers.length})`}>
                          {compatibleWorkers.map((w) => (
                            <option key={w._id} value={w._id}>
                              ✓ {w.name} {w.workerId ? `[${w.workerId}]` : ''} — {w.department} ({w.isActive === false ? 'Inactive' : 'Active'})
                            </option>
                          ))}
                        </optgroup>
                      )}
                      {otherWorkers.length > 0 && (
                        <optgroup label={`Other Departments / Cross-Dispatch (${otherWorkers.length})`}>
                          {otherWorkers.map((w) => (
                            <option key={w._id} value={w._id}>
                              ⚠ {w.name} {w.workerId ? `[${w.workerId}]` : ''} — {w.department || 'Unassigned'} ({w.isActive === false ? 'Inactive' : 'Active'})
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </>
                  )}
                </select>

                {/* Selected Worker Card with Department, ID, and Active Status */}
                {selectedWorker && (
                  <div
                    style={{
                      marginTop: '0.6rem',
                      padding: '0.65rem 0.85rem',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: 'var(--color-surface-muted)',
                      border: isCrossDepartment ? '1px solid #fcd34d' : '1px solid var(--color-border)',
                      fontSize: 'var(--font-size-xs)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.35rem' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                        <strong style={{ color: 'var(--color-text-primary)' }}>{selectedWorker.name}</strong>
                        {selectedWorker.workerId ? (
                          <span
                            style={{
                              fontFamily: 'monospace',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                              padding: '0.1rem 0.35rem',
                              borderRadius: 'var(--radius-sm)',
                              backgroundColor: 'var(--color-surface)',
                              border: '1px solid var(--color-border)',
                              color: 'var(--color-text-secondary)'
                            }}
                          >
                            {selectedWorker.workerId}
                          </span>
                        ) : (
                          <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontStyle: 'italic' }}>
                            (No ID)
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap' }}>
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.68rem',
                            padding: '0.15rem 0.45rem',
                            backgroundColor: selectedWorker.isActive === false ? '#fee2e2' : '#dcfce7',
                            color: selectedWorker.isActive === false ? '#991b1b' : '#166534',
                            border: `1px solid ${selectedWorker.isActive === false ? '#f87171' : '#86efac'}`
                          }}
                        >
                          {selectedWorker.isActive === false ? 'Inactive' : 'Active'}
                        </span>
                        <span
                          className="badge"
                          style={{
                            fontSize: '0.68rem',
                            padding: '0.15rem 0.45rem',
                            backgroundColor: isCrossDepartment ? '#fef3c7' : '#dcfce7',
                            color: isCrossDepartment ? '#92400e' : '#166534',
                            border: `1px solid ${isCrossDepartment ? '#fcd34d' : '#86efac'}`,
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.2rem'
                          }}
                        >
                          {isCrossDepartment ? <AlertTriangle size={10} /> : <CheckCircle2 size={10} />}
                          <span>{isCrossDepartment ? 'Cross-Department' : 'Dept Match'}</span>
                        </span>
                      </div>
                    </div>

                    <div style={{ display: 'flex', gap: '1rem', color: 'var(--color-text-muted)', fontSize: '0.72rem', flexWrap: 'wrap' }}>
                      <span>Department: <strong style={{ color: 'var(--color-text-primary)' }}>{selectedWorker.department || 'Unassigned'}</strong></span>
                      <span>Email: <strong style={{ color: 'var(--color-text-primary)' }}>{selectedWorker.email}</strong></span>
                    </div>
                  </div>
                )}

                {/* Cross-Department Override & Justification Panel */}
                {isCrossDepartment && selectedWorker && (
                  <div
                    style={{
                      marginTop: '0.6rem',
                      padding: '0.75rem 0.9rem',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: '#fffbeb',
                      border: '1px solid #fde68a',
                      fontSize: 'var(--font-size-xs)'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', color: '#b45309', fontWeight: 700, marginBottom: '0.35rem' }}>
                      <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                      <span>Cross-Department Dispatch Notice</span>
                    </div>
                    <p style={{ margin: '0 0 0.5rem 0', color: '#92400e', lineHeight: 1.4, fontSize: '0.75rem' }}>
                      Worker <strong>{selectedWorker.name}</strong> belongs to <strong>{selectedWorker.department || 'Unassigned'}</strong>, while this work order requires <strong>{department}</strong>. An explicit authorized override and operational reason are required.
                    </p>

                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.5rem',
                        cursor: 'pointer',
                        fontWeight: 700,
                        color: '#78350f',
                        fontSize: '0.75rem',
                        marginBottom: crossDepartmentOverride ? '0.5rem' : '0'
                      }}
                    >
                      <input
                        type="checkbox"
                        id="cross-department-override-checkbox"
                        checked={crossDepartmentOverride}
                        onChange={(e) => setCrossDepartmentOverride(e.target.checked)}
                        disabled={isSubmitting}
                      />
                      <span>Authorize Cross-Department Dispatch Override</span>
                    </label>

                    {crossDepartmentOverride && (
                      <div style={{ marginTop: '0.5rem' }}>
                        <label
                          htmlFor="cross-department-reason"
                          style={{
                            display: 'block',
                            fontWeight: 700,
                            color: '#78350f',
                            marginBottom: '0.25rem',
                            fontSize: '0.72rem'
                          }}
                        >
                          Operational Justification / Reason * (min 10 characters)
                        </label>
                        <textarea
                          id="cross-department-reason"
                          rows={2}
                          className="form-control"
                          placeholder="e.g. Roads staff assigned to assist Water Supply emergency surge overflow response..."
                          value={crossDepartmentReason}
                          onChange={(e) => setCrossDepartmentReason(e.target.value)}
                          disabled={isSubmitting}
                          maxLength={2000}
                          required
                          style={{ backgroundColor: '#ffffff', fontSize: '0.75rem' }}
                        />
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.68rem', color: '#92400e', marginTop: '0.2rem' }}>
                          <span>
                            {crossDepartmentReason.trim().length < 10
                              ? `${10 - crossDepartmentReason.trim().length} more character${10 - crossDepartmentReason.trim().length === 1 ? '' : 's'} required`
                              : '✓ Justification length valid'}
                          </span>
                          <span>{crossDepartmentReason.length} / 2000</span>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </>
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
        </div>

        {/* Persistent Action Footer */}
        <div
          className="dispatch-modal-footer modal-action-bar"
          data-testid="dispatch-modal-sticky-footer"
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '0.75rem',
            borderTop: '1px solid var(--color-border)',
            padding: '1rem 1.5rem',
            backgroundColor: 'var(--color-surface)',
            flexShrink: 0,
            position: 'sticky',
            bottom: 0,
            zIndex: 10,
            boxShadow: '0 -4px 6px -1px rgba(0, 0, 0, 0.05)'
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
