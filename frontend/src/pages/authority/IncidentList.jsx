import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext';
import { incidentService } from '../../services/incidentService';
import { agentActionService } from '../../services/agentActionService';
import { REPORT_CATEGORIES } from '../../constants/categories';
import { INCIDENT_STATUSES, INCIDENT_PRIORITIES } from '../../constants/incidentStatus';
import { ROUTES } from '../../constants/routes';
import IncidentStatusBadge from '../../components/incidents/IncidentStatusBadge';
import IncidentPriorityBadge from '../../components/incidents/IncidentPriorityBadge';
import CategoryBadge from '../../components/common/CategoryBadge';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import EmptyState from '../../components/common/EmptyState';
import Button from '../../components/common/Button';
import {
  ShieldAlert,
  Search,
  RotateCcw,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  MapPin,
  Sparkles,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Play
} from 'lucide-react';

export default function IncidentList() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const canExecuteTriage = user?.role === 'supervisor' || user?.role === 'admin';

  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Triage & Action Proposals Queue
  const [triageStatus, setTriageStatus] = useState(null);
  const [pendingProposals, setPendingProposals] = useState([]);
  const [manualReviewReports, setManualReviewReports] = useState([]);
  const [triageRunning, setTriageRunning] = useState(false);
  const [proposalActionId, setProposalActionId] = useState(null);
  const [triageFeedback, setTriageFeedback] = useState(null);
  const [triageError, setTriageError] = useState(null);

  // Filters
  const [statusFilter, setStatusFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [referenceIdFilter, setReferenceIdFilter] = useState('');

  // Pagination
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, page: 1, pages: 1 });

  const fetchIncidents = useCallback(async () => {
    setLoading(true);
    setError(null);

    const filters = {};
    if (statusFilter) filters.status = statusFilter;
    if (categoryFilter) filters.category = categoryFilter;
    if (priorityFilter) filters.priority = priorityFilter;
    if (referenceIdFilter.trim()) filters.referenceId = referenceIdFilter.trim();

    try {
      const response = await incidentService.getIncidents(filters, { page, limit: 15 });
      setIncidents(response?.data || []);
      if (response?.pagination) {
        setPagination(response.pagination);
      }
    } catch (err) {
      console.error('Failed to fetch incidents', err);
      setError(err.message || 'Unable to load municipal incidents. Please verify backend service.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, categoryFilter, priorityFilter, referenceIdFilter, page]);

  useEffect(() => {
    fetchIncidents();
  }, [fetchIncidents]);

  const fetchTriageQueue = useCallback(async () => {
    try {
      const [statusRes, proposalsRes, manualRes] = await Promise.allSettled([
        agentActionService.getTriageStatus(),
        agentActionService.listProposals({ status: 'pending_approval', limit: 20 }),
        agentActionService.getManualReviewQueue({ limit: 10 })
      ]);

      if (statusRes.status === 'fulfilled' && statusRes.value?.data) {
        setTriageStatus(statusRes.value.data);
      }
      if (proposalsRes.status === 'fulfilled') {
        const list = proposalsRes.value?.data?.proposals || proposalsRes.value?.data || [];
        setPendingProposals(Array.isArray(list) ? list : []);
      }
      if (manualRes.status === 'fulfilled') {
        const reports = manualRes.value?.data?.reports || manualRes.value?.data || [];
        setManualReviewReports(Array.isArray(reports) ? reports : []);
      }
    } catch (err) {
      console.warn('Unable to load triage queue', err);
    }
  }, []);

  useEffect(() => {
    fetchTriageQueue();
  }, [fetchTriageQueue]);

  const handleRunTriage = async () => {
    setTriageRunning(true);
    setTriageError(null);
    setTriageFeedback(null);
    try {
      const res = await agentActionService.triggerTriageRun({ batchSize: 20 });
      const data = res?.data || {};
      setTriageFeedback(
        `Triage scanned ${data.scanned ?? 0} report(s): ${data.proposedNewIncidents ?? 0} new incident proposal(s), ${data.proposedLinks ?? 0} duplicate link proposal(s), ${data.ambiguous ?? 0} routed to manual review.`
      );
      await Promise.all([fetchTriageQueue(), fetchIncidents()]);
    } catch (err) {
      setTriageError(err.message || 'Failed to run autonomous triage cycle.');
    } finally {
      setTriageRunning(false);
    }
  };

  const handleApproveAndExecute = async (proposal) => {
    setProposalActionId(proposal._id);
    setTriageError(null);
    setTriageFeedback(null);
    try {
      await agentActionService.reviewProposal(proposal._id, {
        decision: 'approved',
        reason: 'Approved via Authority Incident Management desk'
      });
      await agentActionService.executeAction(proposal._id);
      setTriageFeedback(`Executed proposal (${proposal.actionType.replace(/_/g, ' ')}) and updated incidents.`);
      await Promise.all([fetchTriageQueue(), fetchIncidents()]);
    } catch (err) {
      setTriageError(err.message || 'Failed to approve and execute action proposal.');
    } finally {
      setProposalActionId(null);
    }
  };

  const handleRejectProposal = async (proposal) => {
    setProposalActionId(proposal._id);
    setTriageError(null);
    setTriageFeedback(null);
    try {
      await agentActionService.reviewProposal(proposal._id, {
        decision: 'rejected',
        reason: 'Rejected via Authority Incident Management desk'
      });
      setTriageFeedback('Action proposal rejected.');
      await fetchTriageQueue();
    } catch (err) {
      setTriageError(err.message || 'Failed to reject action proposal.');
    } finally {
      setProposalActionId(null);
    }
  };

  const handleResetFilters = () => {
    setStatusFilter('');
    setCategoryFilter('');
    setPriorityFilter('');
    setReferenceIdFilter('');
    setPage(1);
  };

  // Metrics computation from current list
  const totalCount = pagination.total || incidents.length;
  const activeCount = incidents.filter((i) => ['open', 'investigating', 'in_progress'].includes(i.status?.toLowerCase())).length;
  const criticalCount = incidents.filter((i) => i.priority?.toLowerCase() === 'critical').length;

  return (
    <div style={{ maxWidth: '1200px', margin: '0 auto', paddingBottom: '3rem' }}>
      {/* Top Header */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.5rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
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
              <ShieldAlert size={20} />
            </div>
            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, margin: 0 }}>
              Authority Incident Management
            </h1>
          </div>
          <p style={{ marginTop: '0.25rem', color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)' }}>
            Authority-confirmed municipal issues aggregating linked citizen submissions.
          </p>
        </div>

        <Link to={ROUTES.REPORTS} className="btn btn-outline btn-sm" style={{ textDecoration: 'none' }}>
          Browse Citizen Reports
        </Link>
      </div>

      {/* Metrics Row */}
      <div className="incident-metrics-grid">
        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            Total Incidents
          </div>
          <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, marginTop: '0.25rem' }}>
            {totalCount}
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            Active (Open / In Progress)
          </div>
          <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: 'var(--color-primary)', marginTop: '0.25rem' }}>
            {activeCount}
          </div>
        </div>

        <div className="card" style={{ padding: '1rem 1.25rem' }}>
          <div className="text-xs text-muted" style={{ fontWeight: 700, textTransform: 'uppercase' }}>
            Critical Priority
          </div>
          <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: 'var(--color-danger)', marginTop: '0.25rem' }}>
            {criticalCount}
          </div>
        </div>
      </div>

      {/* Autonomous Triage & Pending Action Proposals Desk */}
      <div className="card" style={{ padding: '1.25rem', marginBottom: '1.5rem', borderLeft: '4px solid var(--color-primary)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <Sparkles size={18} style={{ color: 'var(--color-primary)' }} />
              <h2 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 700, margin: 0 }}>
                Pending Triage & Action Proposals
              </h2>
            </div>
            <p className="text-xs text-muted" style={{ margin: '0.25rem 0 0 0' }}>
              Untriaged Reports: <strong>{triageStatus?.untriagedReportsCount ?? 0}</strong> &bull;{' '}
              Pending Proposals: <strong>{pendingProposals.length}</strong> &bull;{' '}
              Manual Review Queue: <strong>{manualReviewReports.length}</strong>
            </p>
          </div>

          {canExecuteTriage && (
            <Button
              variant="primary"
              size="sm"
              onClick={handleRunTriage}
              disabled={triageRunning}
            >
              <Play size={14} style={{ marginRight: '0.35rem' }} />
              {triageRunning ? 'Running Triage...' : 'Run AI Triage'}
            </Button>
          )}
        </div>

        {triageError && (
          <div style={{ marginTop: '0.75rem' }}>
            <ErrorAlert message={triageError} />
          </div>
        )}

        {triageFeedback && (
          <div
            style={{
              marginTop: '0.75rem',
              padding: '0.65rem 0.9rem',
              borderRadius: 'var(--radius-sm)',
              backgroundColor: 'var(--color-primary-light)',
              border: '1px solid var(--color-primary-border)',
              fontSize: 'var(--font-size-sm)'
            }}
          >
            {triageFeedback}
          </div>
        )}

        {pendingProposals.length > 0 && (
          <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {pendingProposals.map((proposal) => {
              const params = proposal.parameters || {};
              const isBusy = proposalActionId === proposal._id;
              return (
                <div
                  key={proposal._id}
                  style={{
                    padding: '0.85rem 1rem',
                    borderRadius: 'var(--radius-sm)',
                    border: '1px solid var(--color-border)',
                    backgroundColor: 'var(--color-surface-muted, #f8fafc)',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexWrap: 'wrap',
                    gap: '0.75rem'
                  }}
                >
                  <div style={{ flex: '1 1 320px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                      <span className="badge badge-primary" style={{ textTransform: 'uppercase', fontSize: '0.7rem' }}>
                        {proposal.actionType.replace(/_/g, ' ')}
                      </span>
                      {params.reportReferenceId && (
                        <span className="text-xs font-mono text-muted">{params.reportReferenceId}</span>
                      )}
                      <strong style={{ fontSize: 'var(--font-size-sm)' }}>
                        {params.reportTitle || params.targetIncidentTitle || 'Action Proposal'}
                      </strong>
                    </div>
                    <p className="text-xs text-muted" style={{ margin: '0.35rem 0 0 0' }}>
                      {proposal.reason}
                    </p>
                  </div>

                  {canExecuteTriage && (
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <Button
                        variant="primary"
                        size="sm"
                        onClick={() => handleApproveAndExecute(proposal)}
                        disabled={isBusy}
                      >
                        <CheckCircle2 size={14} style={{ marginRight: '0.3rem' }} />
                        {isBusy ? 'Processing...' : 'Approve & Execute'}
                      </Button>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleRejectProposal(proposal)}
                        disabled={isBusy}
                      >
                        <XCircle size={14} style={{ marginRight: '0.3rem' }} />
                        Reject
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {manualReviewReports.length > 0 && (
          <div style={{ marginTop: '1rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <div className="text-xs text-muted" style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
              <AlertTriangle size={14} style={{ color: 'var(--color-warning)' }} />
              Manual Review Required ({manualReviewReports.length})
            </div>
            {manualReviewReports.map((rep) => (
              <div
                key={rep._id}
                style={{
                  padding: '0.65rem 0.9rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: '0.5rem'
                }}
              >
                <div>
                  <span className="text-xs font-mono text-muted" style={{ marginRight: '0.5rem' }}>{rep.referenceId}</span>
                  <strong style={{ fontSize: 'var(--font-size-sm)' }}>{rep.title}</strong>
                </div>
                <Link to={ROUTES.REPORT_DETAIL(rep._id)} className="btn btn-outline btn-sm" style={{ textDecoration: 'none' }}>
                  Review & Create Incident <ArrowRight size={13} style={{ marginLeft: '0.25rem' }} />
                </Link>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Filters Bar */}
      <div className="card incident-filters-bar" style={{ padding: '1rem 1.25rem', marginBottom: '1.5rem' }}>
        {/* Search Ref ID */}
        <div style={{ position: 'relative', flex: '1 1 200px', minWidth: '180px' }}>
          <input
            type="text"
            className="input"
            placeholder="Search Reference ID (INC-)..."
            value={referenceIdFilter}
            onChange={(e) => {
              setReferenceIdFilter(e.target.value);
              setPage(1);
            }}
            style={{ width: '100%', paddingLeft: '2.25rem', minHeight: '40px' }}
          />
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '0.75rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--color-text-muted)'
            }}
          />
        </div>

        {/* Status Filter */}
        <select
          className="input"
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          style={{ flex: '0 1 160px', textTransform: 'capitalize', minHeight: '40px' }}
        >
          <option value="">All Statuses</option>
          {Object.values(INCIDENT_STATUSES).map((s) => (
            <option key={s.key} value={s.key}>
              {s.label}
            </option>
          ))}
        </select>

        {/* Priority Filter */}
        <select
          className="input"
          value={priorityFilter}
          onChange={(e) => {
            setPriorityFilter(e.target.value);
            setPage(1);
          }}
          style={{ flex: '0 1 150px', textTransform: 'capitalize', minHeight: '40px' }}
        >
          <option value="">All Priorities</option>
          {Object.values(INCIDENT_PRIORITIES).map((p) => (
            <option key={p.key} value={p.key}>
              {p.label}
            </option>
          ))}
        </select>

        {/* Category Filter */}
        <select
          className="input"
          value={categoryFilter}
          onChange={(e) => {
            setCategoryFilter(e.target.value);
            setPage(1);
          }}
          style={{ flex: '0 1 180px', minHeight: '40px' }}
        >
          <option value="">All Categories</option>
          {REPORT_CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>

        {/* Reset button */}
        {(statusFilter || categoryFilter || priorityFilter || referenceIdFilter) && (
          <Button size="sm" variant="outline" icon={RotateCcw} onClick={handleResetFilters} style={{ minHeight: '40px' }}>
            Reset
          </Button>
        )}
      </div>

      {/* Main Content */}
      {loading ? (
        <div style={{ padding: '4rem 0' }}>
          <LoadingSpinner text="Loading municipal incident dashboard..." size={32} />
        </div>
      ) : error ? (
        <ErrorAlert message={error} onRetry={fetchIncidents} />
      ) : incidents.length === 0 ? (
        <div className="card" style={{ padding: '3rem 1.5rem', textAlign: 'center' }}>
          <EmptyState
            icon={ShieldAlert}
            title="No Incidents Found"
            description="No municipal incidents match your active filters. Clear your filters or establish an incident from an unlinked citizen report."
            action={
              <Link to={ROUTES.REPORTS} className="btn btn-primary" style={{ textDecoration: 'none', marginTop: '1rem', minHeight: '44px', display: 'inline-flex', alignItems: 'center' }}>
                Review Citizen Reports
              </Link>
            }
          />
        </div>
      ) : (
        <>
          {/* Incidents Table (Desktop / Tablet view) */}
          <div className="card incident-table-wrapper" style={{ padding: 0, overflow: 'hidden' }}>
            <table className="incident-table-desktop" style={{ borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--font-size-sm)' }}>
              <thead>
                <tr style={{ backgroundColor: 'var(--color-surface-muted)', borderBottom: '1px solid var(--color-border)' }}>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Reference ID
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Title & Location
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Category
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Priority
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Status
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Reports
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)' }}>
                    Created
                  </th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 700, color: 'var(--color-text-secondary)', textAlign: 'right' }}>
                    Actions
                  </th>
                </tr>
              </thead>
              <tbody>
                {incidents.map((inc) => {
                  const reportCount = inc.reportCount || (Array.isArray(inc.reportIds) ? inc.reportIds.length : 1);
                  return (
                    <tr
                      key={inc._id}
                      style={{
                        borderBottom: '1px solid var(--color-border)',
                        transition: 'background-color 0.15s ease',
                        cursor: 'pointer'
                      }}
                      onClick={() => navigate(ROUTES.AUTHORITY_INCIDENT_DETAIL(inc._id))}
                      onMouseEnter={(e) => (e.currentTarget.style.backgroundColor = 'var(--color-surface-hover)')}
                      onMouseLeave={(e) => (e.currentTarget.style.backgroundColor = 'transparent')}
                    >
                      <td style={{ padding: '1rem', fontFamily: 'monospace', fontWeight: 700, color: 'var(--color-primary)' }}>
                        {inc.referenceId}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <div style={{ fontWeight: 700, color: 'var(--color-text-primary)', marginBottom: '0.2rem' }}>
                          {inc.title}
                        </div>
                        {inc.location?.address && (
                          <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                            <MapPin size={11} />
                            <span>{inc.location.address}</span>
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <CategoryBadge category={inc.category} />
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <IncidentPriorityBadge priority={inc.priority} size="sm" />
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <IncidentStatusBadge status={inc.status} />
                      </td>
                      <td style={{ padding: '1rem' }}>
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            padding: '0.2rem 0.55rem',
                            backgroundColor: 'var(--color-surface-muted)',
                            borderRadius: 'var(--radius-full)',
                            fontSize: 'var(--font-size-xs)',
                            fontWeight: 700,
                            color: 'var(--color-text-secondary)',
                            border: '1px solid var(--color-border)'
                          }}
                        >
                          <Layers size={12} />
                          {reportCount} {reportCount === 1 ? 'Report' : 'Reports'}
                        </span>
                      </td>
                      <td style={{ padding: '1rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                        {new Date(inc.createdAt).toLocaleDateString()}
                      </td>
                      <td style={{ padding: '1rem', textAlign: 'right' }}>
                        <Button
                          size="sm"
                          variant="secondary"
                          icon={ArrowRight}
                          onClick={(e) => {
                            e.stopPropagation();
                            navigate(ROUTES.AUTHORITY_INCIDENT_DETAIL(inc._id));
                          }}
                          style={{ minHeight: '36px' }}
                        >
                          Details
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Incidents Cards (Mobile < 680px View) */}
          <div className="incident-cards-mobile">
            {incidents.map((inc) => {
              const reportCount = inc.reportCount || (Array.isArray(inc.reportIds) ? inc.reportIds.length : 1);
              return (
                <div
                  key={inc._id}
                  className="incident-mobile-card"
                  onClick={() => navigate(ROUTES.AUTHORITY_INCIDENT_DETAIL(inc._id))}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem', flexWrap: 'wrap', gap: '0.4rem' }}>
                    <span style={{ fontFamily: 'monospace', fontWeight: 700, color: 'var(--color-primary)', fontSize: 'var(--font-size-xs)' }}>
                      {inc.referenceId}
                    </span>
                    <div style={{ display: 'flex', gap: '0.35rem', alignItems: 'center' }}>
                      <IncidentPriorityBadge priority={inc.priority} size="sm" />
                      <IncidentStatusBadge status={inc.status} />
                    </div>
                  </div>

                  <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, color: 'var(--color-text-primary)', margin: '0 0 0.35rem 0' }}>
                    {inc.title}
                  </h3>

                  {inc.location?.address && (
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem', marginBottom: '0.65rem' }}>
                      <MapPin size={13} style={{ flexShrink: 0 }} />
                      <span>{inc.location.address}</span>
                    </div>
                  )}

                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '0.75rem', paddingTop: '0.65rem', borderTop: '1px solid var(--color-border)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                      <CategoryBadge category={inc.category} />
                      <span
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '0.25rem',
                          fontSize: 'var(--font-size-xs)',
                          fontWeight: 600,
                          color: 'var(--color-text-secondary)'
                        }}
                      >
                        <Layers size={12} />
                        {reportCount}
                      </span>
                    </div>

                    <Button
                      size="sm"
                      variant="secondary"
                      icon={ArrowRight}
                      onClick={(e) => {
                        e.stopPropagation();
                        navigate(ROUTES.AUTHORITY_INCIDENT_DETAIL(inc._id));
                      }}
                      style={{ minHeight: '40px' }}
                    >
                      View
                    </Button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Pagination Controls */}
          {pagination.pages > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                marginTop: '1.25rem',
                flexWrap: 'wrap',
                gap: '1rem'
              }}
            >
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                Showing page {pagination.page} of {pagination.pages} ({pagination.total} total incidents)
              </div>

              <div style={{ display: 'flex', gap: '0.5rem', width: '100%', maxWidth: '300px', justifyContent: 'flex-end' }}>
                <Button
                  size="sm"
                  variant="outline"
                  icon={ChevronLeft}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                  style={{ minHeight: '44px', flex: 1, justifyContent: 'center' }}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  icon={ChevronRight}
                  onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                  disabled={page >= pagination.pages}
                  style={{ minHeight: '44px', flex: 1, justifyContent: 'center' }}
                >
                  Next
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
