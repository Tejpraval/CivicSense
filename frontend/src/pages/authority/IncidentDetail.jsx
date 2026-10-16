import React, { useState, useEffect, useCallback } from 'react';
import { useParams, Link } from 'react-router-dom';
import { incidentService } from '../../services/incidentService';
import { ROUTES } from '../../constants/routes';
import IncidentStatusBadge from '../../components/incidents/IncidentStatusBadge';
import IncidentPriorityBadge from '../../components/incidents/IncidentPriorityBadge';
import CategoryBadge from '../../components/common/CategoryBadge';
import StatusBadge from '../../components/common/StatusBadge';
import IncidentLifecycleControl from '../../components/incidents/IncidentLifecycleControl';
import IncidentPriorityControl from '../../components/incidents/IncidentPriorityControl';
import IncidentAuditTimeline from '../../components/incidents/IncidentAuditTimeline';
import CandidateReviewModal from '../../components/incidents/CandidateReviewModal';
import UnlinkConfirmModal from '../../components/incidents/UnlinkConfirmModal';
import DispatchWorkOrderModal from '../../components/incidents/DispatchWorkOrderModal';
import AuthenticatedImage from '../../components/common/AuthenticatedImage';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import Button from '../../components/common/Button';
import {
  ArrowLeft,
  Copy,
  Check,
  Layers,
  MapPin,
  ExternalLink,
  Unlink,
  SearchCheck,
  Anchor,
  Wrench
} from 'lucide-react';

export default function IncidentDetail() {
  const { id } = useParams();

  const [incident, setIncident] = useState(null);
  const [auditTrail, setAuditTrail] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [copied, setCopied] = useState(false);

  // Modal states
  const [candidateModalOpen, setCandidateModalOpen] = useState(false);
  const [unlinkModalOpen, setUnlinkModalOpen] = useState(false);
  const [dispatchModalOpen, setDispatchModalOpen] = useState(false);
  const [selectedReportToUnlink, setSelectedReportToUnlink] = useState(null);

  const fetchIncident = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [response, assignmentsRes] = await Promise.all([
        incidentService.getIncidentById(id),
        incidentService.getIncidentAssignments(id).catch((err) => {
          console.warn('Failed to load incident assignments', err);
          return [];
        })
      ]);
      const incData = response?.data || response?.incident || response;
      const audits = response?.auditTrail || [];
      setIncident(incData);
      setAuditTrail(audits);
      setAssignments(assignmentsRes || []);
    } catch (err) {
      console.error('Failed to load incident detail', err);
      setError(err.message || `Unable to load incident details for ID: ${id}`);
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    fetchIncident();
  }, [fetchIncident]);

  const handleCopyReference = () => {
    if (!incident?.referenceId) return;
    navigator.clipboard.writeText(incident.referenceId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleStatusChange = async (newStatus, reason) => {
    const updated = await incidentService.updateStatus(incident._id, newStatus, reason);
    await fetchIncident();
    return updated;
  };

  const handlePriorityChange = async (newPriority, reason) => {
    const updated = await incidentService.updatePriority(incident._id, newPriority, reason);
    await fetchIncident();
    return updated;
  };

  const handleOpenUnlink = (report) => {
    setSelectedReportToUnlink(report);
    setUnlinkModalOpen(true);
  };

  const handleUnlinkSuccess = async () => {
    setUnlinkModalOpen(false);
    setSelectedReportToUnlink(null);
    await fetchIncident();
  };

  if (loading) {
    return (
      <div style={{ padding: '4rem 0' }}>
        <LoadingSpinner text="Loading municipal incident details and audit trail..." size={32} />
      </div>
    );
  }

  if (error || !incident) {
    return (
      <div style={{ maxWidth: '640px', margin: '3rem auto' }}>
        <ErrorAlert message={error || 'Incident could not be found.'} onRetry={fetchIncident} />
        <div style={{ textAlign: 'center', marginTop: '1.5rem' }}>
          <Link to={ROUTES.AUTHORITY_INCIDENTS} className="btn btn-secondary">
            <ArrowLeft size={16} />
            <span>Return to Incidents</span>
          </Link>
        </div>
      </div>
    );
  }

  const primaryReportId = typeof incident.primaryReportId === 'object'
    ? incident.primaryReportId?._id || incident.primaryReportId?.id
    : incident.primaryReportId;

  const linkedReports = Array.isArray(incident.reportIds) ? incident.reportIds : [];
  const primaryReportDoc = linkedReports.find((r) => (r._id || r.id) === primaryReportId) ||
    (typeof incident.primaryReportId === 'object' ? incident.primaryReportId : null);

  const coords = incident.location?.coordinates;
  const hasCoords = coords?.latitude != null && coords?.longitude != null && !(coords.latitude === 0 && coords.longitude === 0);
  const mapLink = hasCoords
    ? `https://www.google.com/maps/search/?api=1&query=${coords.latitude},${coords.longitude}`
    : null;

  const isClosed = incident.status === 'resolved' || incident.status === 'rejected';

  const activeAssignment = assignments.find(
    (a) => a.status !== 'cancelled'
  ) || (incident.activeAssignmentId && typeof incident.activeAssignmentId === 'object' ? incident.activeAssignmentId : null);

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '3rem' }}>
      {/* Back Link */}
      <div style={{ marginBottom: '1.25rem' }}>
        <Link
          to={ROUTES.AUTHORITY_INCIDENTS}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '0.4rem',
            color: 'var(--color-text-secondary)',
            textDecoration: 'none',
            fontSize: 'var(--font-size-sm)',
            fontWeight: 600
          }}
        >
          <ArrowLeft size={16} />
          <span>Back to Incident Dashboard</span>
        </Link>
      </div>

      {/* Top Header Card */}
      <div className="card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
        <div className="incident-header-bar">
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', marginBottom: '0.5rem', flexWrap: 'wrap' }}>
              <span
                style={{
                  fontFamily: 'monospace',
                  fontSize: 'var(--font-size-sm)',
                  fontWeight: 800,
                  color: 'var(--color-primary)',
                  backgroundColor: 'var(--color-primary-light)',
                  padding: '0.25rem 0.65rem',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-primary-border)'
                }}
              >
                {incident.referenceId}
              </span>
              <CategoryBadge category={incident.category} />
              <IncidentPriorityBadge priority={incident.priority} />
              <IncidentStatusBadge status={incident.status} />
            </div>

            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, margin: '0.35rem 0 0.5rem 0', wordBreak: 'break-word' }}>
              {incident.title}
            </h1>

            {incident.location?.address && (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', flexWrap: 'wrap' }}>
                <MapPin size={15} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
                <span>{incident.location.address}</span>
              </div>
            )}
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleCopyReference}
            title="Copy reference ID"
            style={{ minHeight: '40px' }}
          >
            {copied ? <Check size={14} style={{ color: 'var(--color-success)' }} /> : <Copy size={14} />}
            <span>{copied ? 'Copied Ref' : 'Copy Reference ID'}</span>
          </button>
        </div>
      </div>

      {/* Two-Column Responsive Grid (65% / 35% on desktop, 1 col on <900px) */}
      <div className="incident-detail-grid">
        {/* Left Column (Primary Content) */}
        <div>
          {/* Linked Reports Section */}
          <div className="card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Layers size={20} style={{ color: 'var(--color-primary)' }} />
                  <span>Linked Citizen Reports ({linkedReports.length})</span>
                </h2>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Individual citizen submissions confirming this municipal incident.
                </div>
              </div>

              {!isClosed && primaryReportDoc && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={SearchCheck}
                  onClick={() => setCandidateModalOpen(true)}
                  style={{ minHeight: '40px' }}
                >
                  Find Related Reports to Link
                </Button>
              )}
            </div>

            {/* Linked Reports Table */}
            {linkedReports.length === 0 ? (
              <div style={{ padding: '1.5rem', textAlign: 'center', color: 'var(--color-text-muted)', fontSize: 'var(--font-size-sm)' }}>
                No reports linked to this incident.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                {linkedReports.map((report) => {
                  const repId = report._id || report.id;
                  const isAnchor = repId === primaryReportId;

                  return (
                    <div
                      key={repId}
                      className="linked-report-item"
                      style={{
                        border: isAnchor ? '2px solid var(--color-primary-border)' : '1px solid var(--color-border)',
                        backgroundColor: isAnchor ? 'var(--color-primary-light)' : 'var(--color-surface)'
                      }}
                    >
                      <div style={{ flex: 1, minWidth: '200px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.35rem' }}>
                          <span style={{ fontFamily: 'monospace', fontWeight: 700, fontSize: 'var(--font-size-xs)' }}>
                            {report.referenceId || repId}
                          </span>
                          {isAnchor && (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.25rem',
                                fontSize: '0.65rem',
                                fontWeight: 800,
                                textTransform: 'uppercase',
                                color: 'var(--color-primary)',
                                backgroundColor: 'var(--color-surface)',
                                padding: '0.15rem 0.45rem',
                                borderRadius: 'var(--radius-sm)',
                                border: '1px solid var(--color-primary-border)'
                              }}
                            >
                              <Anchor size={11} />
                              Primary Anchor
                            </span>
                          )}
                          <CategoryBadge category={report.category} />
                          <StatusBadge status={report.status} />
                        </div>

                        <div style={{ fontWeight: 700, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-primary)' }}>
                          {report.title}
                        </div>

                        {report.location?.address && (
                          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                            {report.location.address}
                          </div>
                        )}
                      </div>

                      {/* Photo Thumbnail if present */}
                      {report.images && report.images.length > 0 && (
                        <div
                          style={{
                            width: '52px',
                            height: '52px',
                            borderRadius: 'var(--radius-sm)',
                            overflow: 'hidden',
                            border: '1px solid var(--color-border)',
                            backgroundColor: 'var(--color-surface-muted)',
                            flexShrink: 0
                          }}
                        >
                          <AuthenticatedImage
                            src={report.images[0].url}
                            reportId={repId}
                            alt="Evidence thumbnail"
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      )}

                      {/* Action buttons */}
                      <div className="linked-report-actions">
                        <Link
                          to={ROUTES.REPORT_DETAIL(repId)}
                          className="btn btn-secondary btn-sm"
                          style={{ textDecoration: 'none', minHeight: '38px', display: 'inline-flex', alignItems: 'center' }}
                          target="_blank"
                          rel="noopener noreferrer"
                          title="Open citizen report in new tab"
                        >
                          <ExternalLink size={13} />
                          <span>View Report</span>
                        </Link>

                        {!isClosed && (
                          <Button
                            size="sm"
                            variant="outline"
                            icon={Unlink}
                            onClick={() => handleOpenUnlink(report)}
                            disabled={linkedReports.length <= 1}
                            title={linkedReports.length <= 1 ? 'An incident must contain at least one report' : 'Unlink this report from incident'}
                            style={{ color: 'var(--color-danger)', minHeight: '38px' }}
                          >
                            Unlink
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Work Orders & Field Operations */}
          <div className="card" style={{ padding: '1.5rem', marginBottom: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div>
                <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, margin: 0, display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Wrench size={18} style={{ color: 'var(--color-primary)' }} />
                  <span>Work Orders & Field Operations</span>
                </h2>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Field dispatch, work order tracking, and supervisor verification evidence.
                </div>
              </div>

              {!isClosed && !activeAssignment && (
                <Button
                  size="sm"
                  variant="primary"
                  icon={Wrench}
                  onClick={() => setDispatchModalOpen(true)}
                >
                  Dispatch Work Order
                </Button>
              )}
            </div>

            {activeAssignment ? (
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)'
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                    <span
                      style={{
                        fontFamily: 'monospace',
                        fontWeight: 700,
                        fontSize: 'var(--font-size-xs)',
                        backgroundColor: 'var(--color-primary-light)',
                        color: 'var(--color-primary)',
                        padding: '0.2rem 0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--color-primary-border)'
                      }}
                    >
                      {activeAssignment.assignmentReferenceId}
                    </span>
                    <span
                      style={{
                        fontSize: 'var(--font-size-xs)',
                        fontWeight: 600,
                        backgroundColor: 'var(--color-surface)',
                        padding: '0.2rem 0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        border: '1px solid var(--color-border)'
                      }}
                    >
                      {activeAssignment.department}
                    </span>
                    <span
                      style={{
                        fontSize: 'var(--font-size-xs)',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        padding: '0.2rem 0.5rem',
                        borderRadius: 'var(--radius-sm)',
                        backgroundColor:
                          activeAssignment.status === 'work_completed'
                            ? '#e0f2fe'
                            : activeAssignment.status === 'rework_required'
                            ? '#fef3c7'
                            : 'var(--color-primary-light)',
                        color:
                          activeAssignment.status === 'work_completed'
                            ? '#0284c7'
                            : activeAssignment.status === 'rework_required'
                            ? '#d97706'
                            : 'var(--color-primary)'
                      }}
                    >
                      {activeAssignment.status ? activeAssignment.status.replace(/_/g, ' ') : 'assigned'}
                    </span>
                  </div>

                  <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                    Priority: <strong style={{ textTransform: 'capitalize' }}>{activeAssignment.priority}</strong>
                  </span>
                </div>

                {/* Worker & Date metadata */}
                <div className="grid-2col" style={{ gap: '0.75rem', fontSize: 'var(--font-size-xs)', marginBottom: '1rem' }}>
                  <div>
                    <span style={{ color: 'var(--color-text-muted)' }}>Assigned Worker: </span>
                    {activeAssignment.assignedWorkerId ? (
                      <strong style={{ color: 'var(--color-text-primary)' }}>
                        {activeAssignment.assignedWorkerId.name || activeAssignment.assignedWorkerId.email || 'Assigned'}
                      </strong>
                    ) : (
                      <strong style={{ color: 'var(--color-warning)' }}>
                        Unassigned (Department Dispatch)
                      </strong>
                    )}
                  </div>

                  <div>
                    <span style={{ color: 'var(--color-text-muted)' }}>Target Due Date: </span>
                    <strong>
                      {activeAssignment.dueDate
                        ? new Date(activeAssignment.dueDate).toLocaleDateString()
                        : 'No due date set'}
                    </strong>
                  </div>
                </div>

                {/* Instructions */}
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', marginBottom: '0.75rem' }}>
                  <span style={{ fontWeight: 700, color: 'var(--color-text-muted)' }}>Instructions: </span>
                  {activeAssignment.instructions}
                </div>

                {/* Resolution Status if available */}
                {activeAssignment.resolution && (
                  <div
                    style={{
                      marginTop: '0.75rem',
                      padding: '0.75rem',
                      backgroundColor: 'var(--color-surface)',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--color-border)'
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                      <span style={{ fontWeight: 700, fontSize: 'var(--font-size-xs)' }}>
                        Field Resolution Evidence Submitted
                      </span>
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          color:
                            activeAssignment.resolution.verificationStatus === 'verified'
                              ? 'var(--color-success)'
                              : activeAssignment.resolution.verificationStatus === 'rejected_by_supervisor'
                              ? 'var(--color-danger)'
                              : 'var(--color-warning)'
                        }}
                      >
                        {activeAssignment.resolution.verificationStatus.replace(/_/g, ' ')}
                      </span>
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)' }}>
                      {activeAssignment.resolution.summary}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <div
                style={{
                  padding: '2rem',
                  textAlign: 'center',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px dashed var(--color-border)'
                }}
              >
                <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '0.25rem' }}>
                  No active work order dispatched
                </div>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', maxWidth: '420px', margin: '0 auto 1.25rem' }}>
                  Dispatch a work order to assign a field worker and jurisdictional department for on-site execution.
                </div>
                {!isClosed && (
                  <Button
                    size="sm"
                    variant="primary"
                    icon={Wrench}
                    onClick={() => setDispatchModalOpen(true)}
                  >
                    Dispatch Work Order
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Audit History Timeline */}
          <div className="card" style={{ padding: '1.5rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div>
                <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800, margin: 0 }}>
                  Audit Trail & Decision Timeline
                </h2>
                <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', marginTop: '0.2rem' }}>
                  Immutable log of all human authority actions and state transitions.
                </div>
              </div>
            </div>

            <IncidentAuditTimeline audits={auditTrail} />
          </div>
        </div>

        {/* Right Column (Controls & Metadata) */}
        <div>
          {/* Lifecycle Status Controls */}
          <div style={{ marginBottom: '1.5rem' }}>
            <IncidentLifecycleControl
              currentStatus={incident.status}
              resolvedAt={incident.resolvedAt}
              rejectedAt={incident.rejectedAt}
              onStatusChange={handleStatusChange}
            />
          </div>

          {/* Priority Assignment Control */}
          <div style={{ marginBottom: '1.5rem' }}>
            <IncidentPriorityControl
              currentPriority={incident.priority}
              onPriorityChange={handlePriorityChange}
              loading={isClosed}
            />
          </div>

          {/* Location & GPS Information Card */}
          <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem' }}>
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.5rem' }}>
              Incident Location
            </div>

            <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: '0.5rem' }}>
              {incident.location?.address || 'No address logged'}
            </div>

            {hasCoords ? (
              <div
                style={{
                  padding: '0.65rem 0.75rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--font-size-xs)',
                  fontFamily: 'monospace',
                  marginBottom: '0.75rem'
                }}
              >
                <div>Lat: {coords.latitude.toFixed(6)}</div>
                <div>Lng: {coords.longitude.toFixed(6)}</div>
              </div>
            ) : (
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', fontStyle: 'italic', marginBottom: '0.75rem' }}>
                Text address only (No GPS coordinates recorded)
              </div>
            )}

            {mapLink && (
              <a
                href={mapLink}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-outline btn-sm"
                style={{ width: '100%', textDecoration: 'none', justifyContent: 'center' }}
              >
                <ExternalLink size={14} />
                <span>Open in External Maps</span>
              </a>
            )}
          </div>

          {/* Summary Metadata Card */}
          <div className="card" style={{ padding: '1.25rem' }}>
            <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase', marginBottom: '0.75rem' }}>
              Administrative Metadata
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem', fontSize: 'var(--font-size-xs)' }}>
              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Assigned Department: </span>
                <strong style={{ color: 'var(--color-text-primary)' }}>
                  {incident.assignedDepartment || 'Unassigned (General Works)'}
                </strong>
              </div>

              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Confirmed By: </span>
                <strong style={{ color: 'var(--color-text-primary)' }}>
                  {incident.createdBy?.name || 'Authority Desk'} ({incident.createdBy?.role || 'authority'})
                </strong>
              </div>

              <div>
                <span style={{ color: 'var(--color-text-muted)' }}>Established: </span>
                <strong>{new Date(incident.confirmedAt || incident.createdAt).toLocaleString()}</strong>
              </div>

              {incident.resolvedAt && (
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>Resolved At: </span>
                  <strong style={{ color: 'var(--color-success)' }}>
                    {new Date(incident.resolvedAt).toLocaleString()}
                  </strong>
                </div>
              )}

              {incident.rejectedAt && (
                <div>
                  <span style={{ color: 'var(--color-text-muted)' }}>Rejected At: </span>
                  <strong style={{ color: 'var(--color-danger)' }}>
                    {new Date(incident.rejectedAt).toLocaleString()}
                  </strong>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Candidate Review Modal for Linking */}
      {candidateModalOpen && primaryReportDoc && (
        <CandidateReviewModal
          isOpen={candidateModalOpen}
          onClose={() => setCandidateModalOpen(false)}
          targetReport={primaryReportDoc}
          activeIncidentId={incident._id}
          onCandidateLinked={fetchIncident}
        />
      )}

      {/* Unlink Confirmation Modal */}
      {unlinkModalOpen && selectedReportToUnlink && (
        <UnlinkConfirmModal
          isOpen={unlinkModalOpen}
          onClose={() => setUnlinkModalOpen(false)}
          report={selectedReportToUnlink}
          incident={incident}
          onUnlinked={handleUnlinkSuccess}
        />
      )}

      {/* Dispatch Work Order Modal */}
      {dispatchModalOpen && (
        <DispatchWorkOrderModal
          isOpen={dispatchModalOpen}
          onClose={() => setDispatchModalOpen(false)}
          incident={incident}
          onDispatched={() => fetchIncident()}
        />
      )}
    </div>
  );
}
