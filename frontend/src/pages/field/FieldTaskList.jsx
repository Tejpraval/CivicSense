import React, { useState, useEffect, useCallback } from 'react';
import { assignmentService } from '../../services/assignmentService';
import FieldTaskCard from '../../components/field/FieldTaskCard';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import EmptyState from '../../components/common/EmptyState';
import {
  ClipboardList,
  RefreshCw,
  Filter,
  ChevronLeft,
  ChevronRight
} from 'lucide-react';

const STATUS_TABS = [
  { key: 'all', label: 'All Tasks' },
  { key: 'active', label: 'Active', filterValues: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
  { key: 'assigned', label: 'New Assigned' },
  { key: 'in_progress', label: 'In Progress' },
  { key: 'rework_required', label: 'Needs Rework' },
  { key: 'work_completed', label: 'Completed' }
];

export default function FieldTaskList() {
  const [tasks, setTasks] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [activeTab, setActiveTab] = useState('all');
  const [priorityFilter, setPriorityFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Backend supports query: status, priority, page, limit
      // If a specific status tab is selected (other than 'all' or 'active'), pass status directly
      const params = {
        page: currentPage,
        limit: 20
      };

      if (priorityFilter) {
        params.priority = priorityFilter;
      }

      if (activeTab !== 'all' && activeTab !== 'active') {
        params.status = activeTab;
      }

      const result = await assignmentService.getMyTasks(params);
      let loadedTasks = result.assignments || [];

      // If 'active' tab is selected, filter in-memory for active statuses
      if (activeTab === 'active') {
        const activeStatuses = ['assigned', 'accepted', 'in_progress', 'rework_required'];
        loadedTasks = loadedTasks.filter((t) => activeStatuses.includes(t.status));
      }

      setTasks(loadedTasks);
      setTotalCount(result.pagination?.total || loadedTasks.length);
      setTotalPages(result.pagination?.pages || 1);
    } catch (err) {
      setError(err.message || 'Failed to load field tasks');
    } finally {
      setLoading(false);
    }
  }, [activeTab, priorityFilter, currentPage]);

  useEffect(() => {
    fetchTasks();
  }, [fetchTasks]);

  const handleTabChange = (tabKey) => {
    setActiveTab(tabKey);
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
              <ClipboardList size={22} />
            </div>
            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              Field Operations Tasks
            </h1>
          </div>
          <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', margin: 0 }}>
            Municipal work orders dispatched to you. Track progress, upload evidence, and submit resolutions.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchTasks}
          disabled={loading}
          className="btn btn-secondary btn-sm"
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', minHeight: '38px' }}
        >
          <RefreshCw size={15} className={loading ? 'animate-spin' : ''} />
          <span>Refresh</span>
        </button>
      </div>

      {/* Filter Toolbar: Tabs & Priority Select */}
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
        {/* Status Filter Tabs */}
        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => handleTabChange(tab.key)}
              className={`btn btn-sm ${activeTab === tab.key ? 'btn-primary' : 'btn-outline'}`}
              style={{
                borderRadius: 'var(--radius-full)',
                padding: '0.35rem 0.85rem',
                fontSize: 'var(--font-size-xs)',
                fontWeight: activeTab === tab.key ? 700 : 500
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Priority Filter */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <Filter size={15} style={{ color: 'var(--color-text-muted)' }} />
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
          <LoadingSpinner message="Loading assigned tasks..." />
        </div>
      ) : tasks.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No Tasks Found"
          message={
            activeTab === 'all'
              ? 'You do not have any work orders assigned at this time. Check back later.'
              : `No tasks found matching "${STATUS_TABS.find((t) => t.key === activeTab)?.label}" filter.`
          }
          actionLabel={activeTab !== 'all' ? 'View All Tasks' : null}
          onAction={() => handleTabChange('all')}
        />
      ) : (
        <>
          {/* Task Grid */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(340px, 1fr))',
              gap: '1.25rem',
              marginBottom: '2rem'
            }}
          >
            {tasks.map((task) => (
              <FieldTaskCard key={task._id} assignment={task} />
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
                Page {currentPage} of {totalPages} ({totalCount} total)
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
