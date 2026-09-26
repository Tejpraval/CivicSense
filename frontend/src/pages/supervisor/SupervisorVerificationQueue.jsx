import React, { useState, useEffect, useCallback } from 'react';
import { resolutionService } from '../../services/resolutionService';
import SupervisorVerificationCard from '../../components/supervisor/SupervisorVerificationCard';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import EmptyState from '../../components/common/EmptyState';
import {
  ClipboardCheck,
  RefreshCw,
  Filter,
  ChevronLeft,
  ChevronRight,
  ShieldCheck
} from 'lucide-react';

export default function SupervisorVerificationQueue() {
  const [resolutions, setResolutions] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchQueue = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = {
        page: currentPage,
        limit: 20
      };
      if (departmentFilter) params.department = departmentFilter;
      if (priorityFilter) params.priority = priorityFilter;

      const result = await resolutionService.getPendingResolutions(params);
      setResolutions(result.resolutions || []);
      setTotalCount(result.pagination?.total || (result.resolutions || []).length);
      setTotalPages(result.pagination?.pages || 1);
    } catch (err) {
      setError(err.message || 'Failed to load pending verifications.');
    } finally {
      setLoading(false);
    }
  }, [departmentFilter, priorityFilter, currentPage]);

  useEffect(() => {
    fetchQueue();
  }, [fetchQueue]);

  const handleDepartmentChange = (e) => {
    setDepartmentFilter(e.target.value);
    setCurrentPage(1);
  };

  const handlePriorityChange = (e) => {
    setPriorityFilter(e.target.value);
    setCurrentPage(1);
  };

  return (
    <div className="container" style={{ padding: '2rem 1rem', maxWidth: 'var(--container-max-width)' }}>
      {/* Header Banner */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.75rem'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.35rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'var(--color-primary-light)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <ClipboardCheck size={22} />
            </div>
            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              Supervisor Verification Queue
            </h1>
            <span
              className="badge badge-primary"
              style={{
                fontSize: 'var(--font-size-xs)',
                fontWeight: 700,
                padding: '0.2rem 0.6rem'
              }}
            >
              {totalCount} Pending
            </span>
          </div>
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', margin: 0 }}>
            Operational queue for reviewing completed field resolutions, evaluating Vision AI advisory findings, and verifying civic repairs.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchQueue}
          disabled={loading}
          className="btn btn-secondary btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minHeight: '38px' }}
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Filter Toolbar */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          flexWrap: 'wrap',
          gap: '1rem',
          marginBottom: '1.5rem',
          paddingBottom: '1rem',
          borderBottom: '1px solid var(--color-border)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <Filter size={15} style={{ color: 'var(--color-text-muted)' }} />
            <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600, color: 'var(--color-text-secondary)' }}>
              Filter By:
            </span>
          </div>

          {/* Department Filter */}
          <select
            value={departmentFilter}
            onChange={handleDepartmentChange}
            style={{
              padding: '0.4rem 0.75rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-primary)'
            }}
          >
            <option value="">All Departments</option>
            <option value="Roads & Infrastructure">Roads & Infrastructure</option>
            <option value="Sanitation & Waste">Sanitation & Waste</option>
            <option value="Water & Sewerage">Water & Sewerage</option>
            <option value="Parks & Recreation">Parks & Recreation</option>
            <option value="Traffic & Transportation">Traffic & Transportation</option>
            <option value="Street Lighting & Electrical">Street Lighting & Electrical</option>
          </select>

          {/* Priority Filter */}
          <select
            value={priorityFilter}
            onChange={handlePriorityChange}
            style={{
              padding: '0.4rem 0.75rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              backgroundColor: 'var(--color-surface)',
              fontSize: 'var(--font-size-xs)',
              color: 'var(--color-text-primary)'
            }}
          >
            <option value="">All Priorities</option>
            <option value="critical">Critical</option>
            <option value="high">High</option>
            <option value="medium">Medium</option>
            <option value="low">Low</option>
          </select>
        </div>

        <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
          Showing {resolutions.length} of {totalCount} work orders
        </div>
      </div>

      {/* Error Alert */}
      {error && (
        <div style={{ marginBottom: '1.5rem' }}>
          <ErrorAlert message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {/* Loading State */}
      {loading ? (
        <div style={{ padding: '4rem 0' }}>
          <LoadingSpinner message="Loading verification queue..." />
        </div>
      ) : resolutions.length === 0 ? (
        <EmptyState
          icon={ShieldCheck}
          title="Verification Queue Clear"
          message="There are currently no field resolutions waiting for supervisor verification. Great job keeping the queue up to date!"
          actionLabel={departmentFilter || priorityFilter ? 'Clear Filters' : null}
          onAction={() => {
            setDepartmentFilter('');
            setPriorityFilter('');
          }}
        />
      ) : (
        <>
          {/* Resolution Cards Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
              gap: '1.25rem',
              marginBottom: '2rem'
            }}
          >
            {resolutions.map((res) => (
              <SupervisorVerificationCard key={res._id} resolution={res} />
            ))}
          </div>

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                gap: '1rem',
                paddingTop: '1rem',
                borderTop: '1px solid var(--color-border)'
              }}
            >
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                disabled={currentPage <= 1 || loading}
              >
                <ChevronLeft size={16} />
                <span>Previous</span>
              </button>

              <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-secondary)', fontWeight: 600 }}>
                Page {currentPage} of {totalPages}
              </span>

              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                disabled={currentPage >= totalPages || loading}
              >
                <span>Next</span>
                <ChevronRight size={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
