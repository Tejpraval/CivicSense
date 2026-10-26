import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { reportService } from '../services/reportService';
import { REPORT_CATEGORIES } from '../constants/categories';
import { REPORT_STATUSES } from '../constants/reportStatus';
import { ROUTES } from '../constants/routes';
import StatusBadge from '../components/common/StatusBadge';
import CategoryBadge from '../components/common/CategoryBadge';
import LoadingSpinner from '../components/common/LoadingSpinner';
import ErrorAlert from '../components/common/ErrorAlert';
import EmptyState from '../components/common/EmptyState';
import {
  Search,
  Filter,
  PlusCircle,
  FileText,
  MapPin,
  Calendar,
  ArrowRight,
  RotateCcw,
  CheckCircle2,
  Clock,
  Layers
} from 'lucide-react';

export default function MyReports() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [selectedStatus, setSelectedStatus] = useState('');

  const fetchReports = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await reportService.getUserReports();
      setReports(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('Failed to fetch user reports', err);
      setError(err.message || 'Unable to retrieve your reports. Please check backend connection.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchReports();
  }, []);

  // Filter computation
  const filteredReports = reports.filter((report) => {
    // Search query match (title, referenceId, or address)
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      const matchTitle = report.title?.toLowerCase().includes(query);
      const matchRef = report.referenceId?.toLowerCase().includes(query);
      const matchAddr = report.location?.address?.toLowerCase().includes(query);
      if (!matchTitle && !matchRef && !matchAddr) return false;
    }

    // Category match
    if (selectedCategory && report.category?.toLowerCase() !== selectedCategory.toLowerCase()) {
      return false;
    }

    // Status match
    const currentStatus = (report.citizenLifecycle?.status || report.status)?.toLowerCase();
    if (selectedStatus && currentStatus !== selectedStatus.toLowerCase()) {
      return false;
    }

    return true;
  });

  // Summary Metrics
  const totalCount = reports.length;
  const inProgressCount = reports.filter(r => {
    const status = (r.citizenLifecycle?.status || r.status)?.toLowerCase();
    return ['in_progress', 'assigned', 'under_review', 'acknowledged'].includes(status);
  }).length;
  const resolvedCount = reports.filter(r => {
    const status = (r.citizenLifecycle?.status || r.status)?.toLowerCase();
    return status === 'resolved';
  }).length;

  const handleResetFilters = () => {
    setSearchQuery('');
    setSelectedCategory('');
    setSelectedStatus('');
  };

  return (
    <div>
      {/* Header Bar */}
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2rem', flexWrap: 'wrap', gap: '1rem' }}>
        <div>
          <h1 style={{ fontSize: 'var(--font-size-3xl)', fontWeight: 800 }}>My Civic Reports</h1>
          <p style={{ marginTop: '0.35rem', fontSize: 'var(--font-size-base)' }}>
            Track the status, timeline, and resolution progress of your submitted issues.
          </p>
        </div>

        <Link to={ROUTES.CREATE_REPORT} className="btn btn-primary btn-lg" style={{ textDecoration: 'none' }}>
          <PlusCircle size={18} />
          <span>New Civic Report</span>
        </Link>
      </div>

      {/* Summary Metrics Bar */}
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
          gap: '1.25rem',
          marginBottom: '2rem'
        }}
      >
        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-primary-light)',
              color: 'var(--color-primary)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Layers size={24} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800 }}>{totalCount}</div>
            <div className="text-xs text-muted" style={{ fontWeight: 600, textTransform: 'uppercase' }}>
              Total Reports
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-info-bg)',
              color: 'var(--color-info)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Clock size={24} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800 }}>{inProgressCount}</div>
            <div className="text-xs text-muted" style={{ fontWeight: 600, textTransform: 'uppercase' }}>
              Active / In Progress
            </div>
          </div>
        </div>

        <div className="card" style={{ display: 'flex', alignItems: 'center', gap: '1.25rem' }}>
          <div
            style={{
              width: '48px',
              height: '48px',
              borderRadius: 'var(--radius-md)',
              backgroundColor: 'var(--color-success-bg)',
              color: 'var(--color-success)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <CheckCircle2 size={24} />
          </div>
          <div>
            <div style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800 }}>{resolvedCount}</div>
            <div className="text-xs text-muted" style={{ fontWeight: 600, textTransform: 'uppercase' }}>
              Resolved Issues
            </div>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar */}
      <div className="card filter-bar-responsive">
        {/* Search Input */}
        <div style={{ flex: '2', minWidth: '240px', position: 'relative' }}>
          <Search
            size={16}
            style={{
              position: 'absolute',
              left: '0.875rem',
              top: '50%',
              transform: 'translateY(-50%)',
              color: 'var(--color-text-muted)'
            }}
          />
          <input
            type="text"
            className="form-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by title, reference ID, or location..."
            style={{ paddingLeft: '2.5rem' }}
          />
        </div>

        {/* Category Dropdown */}
        <div style={{ flex: '1', minWidth: '180px' }}>
          <select
            className="form-select"
            value={selectedCategory}
            onChange={(e) => setSelectedCategory(e.target.value)}
          >
            <option value="">All Categories</option>
            {REPORT_CATEGORIES.map((c) => (
              <option key={c.id} value={c.id}>
                {c.label}
              </option>
            ))}
          </select>
        </div>

        {/* Status Dropdown */}
        <div style={{ flex: '1', minWidth: '180px' }}>
          <select
            className="form-select"
            value={selectedStatus}
            onChange={(e) => setSelectedStatus(e.target.value)}
          >
            <option value="">All Statuses</option>
            {Object.values(REPORT_STATUSES).map((s) => (
              <option key={s.key} value={s.key}>
                {s.label}
              </option>
            ))}
          </select>
        </div>

        {/* Reset Filter Button */}
        {(searchQuery || selectedCategory || selectedStatus) && (
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={handleResetFilters}
            title="Clear all filters"
          >
            <RotateCcw size={14} />
            <span>Reset</span>
          </button>
        )}
      </div>

      {/* Main Content Area: Loading / Error / Empty / List */}
      {loading ? (
        <LoadingSpinner text="Retrieving your civic reports..." size={32} />
      ) : error ? (
        <ErrorAlert message={error} onRetry={fetchReports} />
      ) : reports.length === 0 ? (
        <EmptyState
          icon={FileText}
          title="No Reports Submitted Yet"
          description="You haven't filed any civic issue reports. Help improve your neighborhood by submitting your first report today."
          actionLabel="Submit Your First Report"
          actionTo={ROUTES.CREATE_REPORT}
        />
      ) : filteredReports.length === 0 ? (
        <EmptyState
          icon={Search}
          title="No Matching Reports"
          description="No reports match your current filter and search criteria. Try adjusting or resetting your search."
          actionLabel="Reset Filters"
          onAction={handleResetFilters}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {filteredReports.map((report) => (
            <div
              key={report._id}
              className="card card-hover report-item-card"
            >
              {/* Title & Reference ID */}
              <div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', marginBottom: '0.35rem', flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontFamily: 'monospace',
                      fontSize: 'var(--font-size-xs)',
                      fontWeight: 700,
                      color: 'var(--color-primary)',
                      backgroundColor: 'var(--color-primary-light)',
                      padding: '0.15rem 0.45rem',
                      borderRadius: 'var(--radius-sm)'
                    }}
                  >
                    {report.referenceId || report._id}
                  </span>
                  <CategoryBadge category={report.category} />
                </div>
                <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                  {report.title}
                </h3>
              </div>

              {/* Location Snippet */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-xs)' }}>
                <MapPin size={16} style={{ color: 'var(--color-text-muted)', flexShrink: 0 }} />
                <span className="text-break">
                  {report.location?.address || 'Location provided'}
                </span>
              </div>

              {/* Status & Date */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                <StatusBadge
                  status={report.citizenLifecycle?.status || report.status}
                  label={report.citizenLifecycle?.label}
                  badgeVariant={report.citizenLifecycle?.badgeVariant}
                />
                <span style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <Calendar size={11} />
                  {report.createdAt ? new Date(report.createdAt).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' }) : 'Recently'}
                </span>
                {report.citizenLifecycle?.incidentReferenceId && (
                  <span style={{ fontSize: '0.65rem', fontFamily: 'monospace', color: 'var(--color-primary)', fontWeight: 600 }}>
                    Linked: {report.citizenLifecycle.incidentReferenceId}
                  </span>
                )}
              </div>

              {/* Action Button */}
              <div className="report-item-action">
                <Link
                  to={ROUTES.REPORT_DETAIL(report._id)}
                  className="btn btn-secondary btn-sm"
                  style={{ textDecoration: 'none' }}
                >
                  <span>View Details</span>
                  <ArrowRight size={14} />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
