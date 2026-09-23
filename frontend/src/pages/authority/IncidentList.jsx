import React, { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { incidentService } from '../../services/incidentService';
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
  Filter,
  RotateCcw,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  Layers,
  MapPin,
  Clock,
  CheckCircle2,
  AlertCircle
} from 'lucide-react';

export default function IncidentList() {
  const navigate = useNavigate();
  const [incidents, setIncidents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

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
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))',
          gap: '1rem',
          marginBottom: '1.5rem'
        }}
      >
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

      {/* Filters Bar */}
      <div
        className="card"
        style={{
          padding: '1rem 1.25rem',
          marginBottom: '1.5rem',
          display: 'flex',
          flexWrap: 'wrap',
          gap: '0.75rem',
          alignItems: 'center'
        }}
      >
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
            style={{ width: '100%', paddingLeft: '2.25rem' }}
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
          style={{ flex: '0 1 160px', textTransform: 'capitalize' }}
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
          style={{ flex: '0 1 150px', textTransform: 'capitalize' }}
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
          style={{ flex: '0 1 180px' }}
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
          <Button size="sm" variant="outline" icon={RotateCcw} onClick={handleResetFilters}>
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
              <Link to={ROUTES.REPORTS} className="btn btn-primary" style={{ textDecoration: 'none', marginTop: '1rem' }}>
                Review Citizen Reports
              </Link>
            }
          />
        </div>
      ) : (
        <>
          {/* Incidents Table (Desktop 1024px+) */}
          <div className="card" style={{ padding: 0, overflow: 'hidden' }}>
            <div style={{ overflowX: 'auto' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--font-size-sm)' }}>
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

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <Button
                  size="sm"
                  variant="outline"
                  icon={ChevronLeft}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={page <= 1}
                >
                  Previous
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  icon={ChevronRight}
                  onClick={() => setPage((p) => Math.min(pagination.pages, p + 1))}
                  disabled={page >= pagination.pages}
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
