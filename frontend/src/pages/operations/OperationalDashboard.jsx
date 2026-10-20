import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useAuth } from '../../context/AuthContext';
import { analyticsService } from '../../services/analyticsService';
import Button from '../../components/common/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import EmptyState from '../../components/common/EmptyState';
import {
  BarChart3,
  TrendingUp,
  Clock,
  AlertTriangle,
  CheckCircle2,
  ShieldCheck,
  Users,
  RefreshCw,
  Calendar,
  Filter,
  Search,
  RotateCcw,
  Star,
  Layers,
  Lock,
  ArrowUpDown,
  Briefcase,
  Activity,
  MapPin,
  Compass,
  Info
} from 'lucide-react';

const MUNICIPAL_DEPARTMENTS = [
  'Roads & Infrastructure',
  'Water Supply & Drainage',
  'Solid Waste Management',
  'Public Health & Sanitation',
  'Electrical & Street Lighting',
  'Parks & Recreation',
  'General Civic Works'
];

export default function OperationalDashboard() {
  const { user } = useAuth();

  // Range and filter states
  const [rangePreset, setRangePreset] = useState('30d');
  const [customStartDate, setCustomStartDate] = useState('');
  const [customEndDate, setCustomEndDate] = useState('');
  const [selectedDepartment, setSelectedDepartment] = useState('all');
  const [trendInterval, setTrendInterval] = useState('day');

  // Worker table filters & pagination
  const [workerSearch, setWorkerSearch] = useState('');
  const [workerSortBy, setWorkerSortBy] = useState('totalAssigned');
  const [workerSortOrder, setWorkerSortOrder] = useState('desc');
  const [workerPage, setWorkerPage] = useState(1);
  const [selectedWorkerDetail, setSelectedWorkerDetail] = useState(null);

  // Data states
  const [overview, setOverview] = useState(null);
  const [departments, setDepartments] = useState([]);
  const [workersData, setWorkersData] = useState({ workers: [], pagination: { total: 0, pages: 1 } });
  const [trends, setTrends] = useState({ timeline: [] });
  const [cityIntelligence, setCityIntelligence] = useState(null);

  // UI state
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState(null);

  // Authority department lock check
  const isAuthorityScoped = user?.role === 'authority' && Boolean(user?.department);
  const effectiveDepartment = isAuthorityScoped ? user.department : selectedDepartment;

  // Active query parameters
  const queryParams = useMemo(() => {
    const params = {
      range: rangePreset,
      department: effectiveDepartment === 'all' ? undefined : effectiveDepartment
    };

    if (rangePreset === 'custom') {
      if (customStartDate) params.startDate = customStartDate;
      if (customEndDate) params.endDate = customEndDate;
    }

    return params;
  }, [rangePreset, customStartDate, customEndDate, effectiveDepartment]);

  // Fetch all dashboard data
  const fetchDashboardData = useCallback(async (isSilent = false) => {
    if (!isSilent) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      const [overviewRes, deptsRes, workersRes, trendsRes, cityIntelRes] = await Promise.all([
        analyticsService.getOperationalOverview(queryParams),
        analyticsService.getDepartmentPerformance(queryParams),
        analyticsService.getWorkerPerformance({
          ...queryParams,
          page: workerPage,
          limit: 15,
          sortBy: workerSortBy,
          sortOrder: workerSortOrder,
          search: workerSearch ? workerSearch.trim() : undefined
        }),
        analyticsService.getTimeSeriesTrends({
          ...queryParams,
          interval: trendInterval
        }),
        analyticsService.getCityLevelIntelligence(queryParams)
      ]);

      setOverview(overviewRes?.data || null);
      setDepartments(deptsRes?.data?.departments || []);
      setWorkersData(workersRes?.data || { workers: [], pagination: { total: 0, pages: 1 } });
      setTrends(trendsRes?.data || { timeline: [] });
      setCityIntelligence(cityIntelRes?.data || null);
    } catch (err) {
      console.error('Failed to load operational intelligence data', err);
      setError(err.message || 'Failed to load operational metrics. Please check network connection or retry.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [queryParams, workerPage, workerSortBy, workerSortOrder, workerSearch, trendInterval]);

  useEffect(() => {
    fetchDashboardData();
  }, [fetchDashboardData]);

  // Handle Sort Change
  const handleSort = (field) => {
    if (workerSortBy === field) {
      setWorkerSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setWorkerSortBy(field);
      setWorkerSortOrder('desc');
    }
    setWorkerPage(1);
  };

  // Reset Filters
  const handleResetFilters = () => {
    setRangePreset('30d');
    setCustomStartDate('');
    setCustomEndDate('');
    if (!isAuthorityScoped) {
      setSelectedDepartment('all');
    }
    setWorkerSearch('');
    setWorkerPage(1);
  };

  // Derived max for comparative bar charts
  const maxDeptActive = useMemo(() => {
    if (!departments.length) return 1;
    return Math.max(...departments.map((d) => d.totalAssignments || 0), 1);
  }, [departments]);

  // Derived max for trends chart
  const maxTrendValue = useMemo(() => {
    if (!trends?.timeline?.length) return 10;
    const maxVal = Math.max(
      ...trends.timeline.map((t) =>
        Math.max(t.dispatched || 0, t.completed || 0, t.verified || 0, t.closed || 0)
      )
    );
    return Math.max(maxVal, 5);
  }, [trends]);

  return (
    <div className="container" style={{ paddingBottom: '3.5rem' }}>
      {/* Page Header */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'flex-start',
          flexWrap: 'wrap',
          gap: '1rem',
          marginTop: '1.5rem',
          marginBottom: '1.75rem',
          paddingBottom: '1.25rem',
          borderBottom: '1px solid var(--color-border)'
        }}
      >
        <div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', marginBottom: '0.4rem' }}>
            <div
              style={{
                width: '36px',
                height: '36px',
                borderRadius: 'var(--radius-md)',
                backgroundColor: 'rgba(30, 64, 175, 0.12)',
                color: 'var(--color-primary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center'
              }}
            >
              <BarChart3 size={22} />
            </div>
            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, margin: 0, letterSpacing: '-0.02em' }}>
              Operational Intelligence & Worker Performance
            </h1>
          </div>
          <p style={{ margin: 0, fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', maxWidth: '780px' }}>
            Authoritative municipal visibility across active work-orders, supervisor verification queues, rework rates, department backlogs, and verified field crew outcomes.
          </p>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
          <Button
            variant="outline"
            icon={RefreshCw}
            onClick={() => fetchDashboardData(true)}
            disabled={loading || refreshing}
            style={{ minHeight: '40px' }}
          >
            {refreshing ? 'Updating...' : 'Refresh'}
          </Button>
        </div>
      </div>

      {/* Global Filter Toolbar */}
      <div
        className="card"
        style={{
          padding: '1.25rem',
          marginBottom: '2rem',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)',
          borderRadius: 'var(--radius-lg)'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '1rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem', marginRight: '0.5rem' }}>
              <Calendar size={14} />
              <span>Timeframe:</span>
            </span>

            {['7d', '30d', '90d', 'year', 'all', 'custom'].map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => {
                  setRangePreset(p);
                  setWorkerPage(1);
                }}
                style={{
                  padding: '0.35rem 0.75rem',
                  borderRadius: 'var(--radius-full)',
                  fontSize: 'var(--font-size-xs)',
                  fontWeight: 600,
                  cursor: 'pointer',
                  border: rangePreset === p ? '1px solid var(--color-primary)' : '1px solid var(--color-border)',
                  backgroundColor: rangePreset === p ? 'var(--color-primary-light)' : '#ffffff',
                  color: rangePreset === p ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                  transition: 'all 0.15s ease'
                }}
              >
                {p === '7d' && 'Last 7 Days'}
                {p === '30d' && 'Last 30 Days'}
                {p === '90d' && 'Last 90 Days'}
                {p === 'year' && 'Past Year'}
                {p === 'all' && 'All Time'}
                {p === 'custom' && 'Custom Range'}
              </button>
            ))}
          </div>

          {/* Department Selection */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', flexWrap: 'wrap' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                <Filter size={14} />
                <span>Department:</span>
              </span>

              {isAuthorityScoped ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.35rem 0.75rem',
                    backgroundColor: 'rgba(15, 118, 110, 0.1)',
                    border: '1px solid rgba(15, 118, 110, 0.25)',
                    borderRadius: 'var(--radius-md)',
                    fontSize: 'var(--font-size-xs)',
                    fontWeight: 700,
                    color: 'var(--color-secondary)'
                  }}
                  title="Your authority role is bound to your assigned department scope."
                >
                  <Lock size={12} />
                  <span>{user.department}</span>
                </div>
              ) : (
                <select
                  value={selectedDepartment}
                  onChange={(e) => {
                    setSelectedDepartment(e.target.value);
                    setWorkerPage(1);
                  }}
                  style={{
                    padding: '0.4rem 0.75rem',
                    borderRadius: 'var(--radius-md)',
                    border: '1px solid var(--color-border)',
                    fontSize: 'var(--font-size-xs)',
                    color: 'var(--color-text-primary)',
                    backgroundColor: '#ffffff',
                    fontWeight: 500,
                    cursor: 'pointer'
                  }}
                >
                  <option value="all">All Departments</option>
                  {MUNICIPAL_DEPARTMENTS.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              )}
            </div>

            {(rangePreset !== '30d' || (selectedDepartment !== 'all' && !isAuthorityScoped) || workerSearch) && (
              <button
                type="button"
                onClick={handleResetFilters}
                style={{
                  background: 'none',
                  border: 'none',
                  fontSize: 'var(--font-size-xs)',
                  color: 'var(--color-text-muted)',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  padding: '0.2rem'
                }}
              >
                Reset
              </button>
            )}
          </div>
        </div>

        {/* Custom Date Pickers Sub-row */}
        {rangePreset === 'custom' && (
          <div
            style={{
              marginTop: '1rem',
              paddingTop: '0.85rem',
              borderTop: '1px dashed var(--color-border)',
              display: 'flex',
              alignItems: 'center',
              gap: '1rem',
              flexWrap: 'wrap'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>Start Date:</label>
              <input
                type="date"
                value={customStartDate}
                onChange={(e) => setCustomStartDate(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--font-size-xs)'
                }}
              />
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <label style={{ fontSize: 'var(--font-size-xs)', fontWeight: 600 }}>End Date:</label>
              <input
                type="date"
                value={customEndDate}
                onChange={(e) => setCustomEndDate(e.target.value)}
                style={{
                  padding: '0.35rem 0.65rem',
                  borderRadius: 'var(--radius-sm)',
                  border: '1px solid var(--color-border)',
                  fontSize: 'var(--font-size-xs)'
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Error Banner */}
      {error && (
        <div style={{ marginBottom: '1.75rem' }}>
          <ErrorAlert message={error} onDismiss={() => setError(null)} />
        </div>
      )}

      {/* Main Content Loading State */}
      {loading ? (
        <div style={{ padding: '4rem 0', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '1rem' }}>
          <LoadingSpinner size="lg" />
          <span style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-muted)', fontWeight: 500 }}>
            Aggregating authoritative municipal operations data...
          </span>
        </div>
      ) : (
        <>
          {/* SECTION A: SUMMARY OPERATIONAL CARDS */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
              gap: '1.25rem',
              marginBottom: '2rem'
            }}
          >
            {/* Card 1: Active Workload Backlog */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid var(--color-primary)',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Active Workload
                </span>
                <Briefcase size={18} style={{ color: 'var(--color-primary)' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-text-primary)', lineHeight: 1.1 }}>
                {overview?.workload?.activeAssignments ?? 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                {overview?.workload?.inProgress ?? 0} in progress · {overview?.workload?.awaitingAcceptance ?? 0} awaiting worker
              </div>
            </div>

            {/* Card 2: Overdue Work-Orders */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: `4px solid ${
                  (overview?.workload?.overdueActive ?? 0) > 0 ? 'var(--color-danger)' : 'var(--color-success)'
                }`,
                backgroundColor: (overview?.workload?.overdueActive ?? 0) > 0 ? '#fff5f5' : '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Overdue Active
                </span>
                <AlertTriangle
                  size={18}
                  style={{
                    color: (overview?.workload?.overdueActive ?? 0) > 0 ? 'var(--color-danger)' : 'var(--color-success)'
                  }}
                />
              </div>
              <div
                style={{
                  fontSize: '2rem',
                  fontWeight: 800,
                  color: (overview?.workload?.overdueActive ?? 0) > 0 ? 'var(--color-danger)' : 'var(--color-success)',
                  lineHeight: 1.1
                }}
              >
                {overview?.workload?.overdueActive ?? 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                {overview?.workload?.overdueRate ?? 0}% of active workload past deadline
              </div>
            </div>

            {/* Card 3: Supervisor Verification Queue */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid #8b5cf6',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Awaiting Verification
                </span>
                <ShieldCheck size={18} style={{ color: '#8b5cf6' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-text-primary)', lineHeight: 1.1 }}>
                {overview?.verificationAndClosure?.awaitingVerification ?? 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                {overview?.verificationAndClosure?.verifiedResolutions ?? 0} verified · {overview?.verificationAndClosure?.rejectedBySupervisor ?? 0} rejected
              </div>
            </div>

            {/* Card 4: Citizen Confirmed & Closed */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid var(--color-success)',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Closed by Citizen
                </span>
                <CheckCircle2 size={18} style={{ color: 'var(--color-success)' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-success)', lineHeight: 1.1 }}>
                {overview?.verificationAndClosure?.closedResolutions ?? 0}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                {overview?.verificationAndClosure?.citizenConfirmed ?? 0} confirmed · {overview?.verificationAndClosure?.citizenDisputed ?? 0} disputed
              </div>
            </div>

            {/* Card 5: Overall Rework Rate */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid var(--color-warning)',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Rework Rate
                </span>
                <RotateCcw size={18} style={{ color: 'var(--color-warning)' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-text-primary)', lineHeight: 1.1 }}>
                {overview?.verificationAndClosure?.reworkRate ?? 0}%
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                {overview?.verificationAndClosure?.reworkCount ?? 0} repairs required re-work
              </div>
            </div>

            {/* Card 6: Average Completion Speed */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid var(--color-secondary)',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Avg Completion Time
                </span>
                <Clock size={18} style={{ color: 'var(--color-secondary)' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-text-primary)', lineHeight: 1.1 }}>
                {overview?.efficiency?.avgCompletionHours != null
                  ? `${overview.efficiency.avgCompletionHours}h`
                  : 'N/A'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                Median: {overview?.efficiency?.medianCompletionHours != null ? `${overview.efficiency.medianCompletionHours}h` : 'N/A'}
              </div>
            </div>

            {/* Card 7: Citizen Satisfaction */}
            <div
              className="card"
              style={{
                padding: '1.25rem',
                borderLeft: '4px solid #eab308',
                backgroundColor: '#ffffff'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', fontWeight: 700, textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
                  Citizen Satisfaction
                </span>
                <Star size={18} style={{ color: '#eab308', fill: '#eab308' }} />
              </div>
              <div style={{ fontSize: '2rem', fontWeight: 800, color: 'var(--color-text-primary)', lineHeight: 1.1 }}>
                {overview?.efficiency?.avgCitizenRating != null
                  ? `${overview.efficiency.avgCitizenRating} / 5`
                  : 'N/A'}
              </div>
              <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)', marginTop: '0.5rem' }}>
                Based on {overview?.efficiency?.citizenRatingsCount ?? 0} verified citizen ratings
              </div>
            </div>
          </div>

          {/* SECTION B & C: DEPARTMENT WORKLOAD & LIFECYCLE TRENDS */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(460px, 1fr))',
              gap: '1.5rem',
              marginBottom: '2rem'
            }}
          >
            {/* Department Backlog & Workload Chart */}
            <div
              className="card"
              style={{
                padding: '1.5rem',
                backgroundColor: '#ffffff',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Layers size={18} style={{ color: 'var(--color-primary)' }} />
                    <span>Department Backlog & Workload</span>
                  </h3>
                  <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                    Comparative breakdown of active tasks, completed work, and overdue orders.
                  </p>
                </div>
              </div>

              {departments.length === 0 ? (
                <EmptyState title="No department records" message="No assignments found for the current filter parameters." />
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                  {departments.slice(0, 7).map((d) => {
                    const activePct = Math.round(((d.activeAssignments || 0) / maxDeptActive) * 100);
                    const completedPct = Math.round(((d.completedAssignments || 0) / maxDeptActive) * 100);
                    const overduePct = Math.round(((d.overdueAssignments || 0) / maxDeptActive) * 100);

                    return (
                      <div key={d.department} style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-muted)', borderRadius: 'var(--radius-md)' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.4rem' }}>
                          <span style={{ fontSize: 'var(--font-size-sm)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            {d.department}
                          </span>
                          <div style={{ display: 'flex', gap: '0.75rem', fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                            <span style={{ color: 'var(--color-primary)', fontWeight: 600 }}>{d.activeAssignments} Active</span>
                            <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>{d.completedAssignments} Done</span>
                            {d.overdueAssignments > 0 && (
                              <span style={{ color: 'var(--color-danger)', fontWeight: 700 }}>{d.overdueAssignments} Overdue</span>
                            )}
                          </div>
                        </div>

                        {/* Visual Progress Bar */}
                        <div style={{ width: '100%', height: '8px', backgroundColor: '#e2e8f0', borderRadius: '4px', overflow: 'hidden', display: 'flex' }}>
                          <div
                            style={{
                              width: `${Math.max(activePct, 0)}%`,
                              backgroundColor: 'var(--color-primary)',
                              borderRadius: '4px 0 0 4px'
                            }}
                            title={`Active: ${d.activeAssignments}`}
                          />
                          <div
                            style={{
                              width: `${Math.max(completedPct, 0)}%`,
                              backgroundColor: 'var(--color-success)'
                            }}
                            title={`Completed: ${d.completedAssignments}`}
                          />
                          {d.overdueAssignments > 0 && (
                            <div
                              style={{
                                width: `${Math.max(overduePct, 0)}%`,
                                backgroundColor: 'var(--color-danger)'
                              }}
                              title={`Overdue: ${d.overdueAssignments}`}
                            />
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Lifecycle & Trends Visualization */}
            <div
              className="card"
              style={{
                padding: '1.5rem',
                backgroundColor: '#ffffff',
                border: '1px solid var(--color-border)',
                borderRadius: 'var(--radius-lg)'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem', marginBottom: '1.25rem' }}>
                <div>
                  <h3 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <TrendingUp size={18} style={{ color: 'var(--color-secondary)' }} />
                    <span>Lifecycle Trends Over Time</span>
                  </h3>
                  <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                    Dispatches, field completions, supervisor verifications, and closures.
                  </p>
                </div>

                <div style={{ display: 'flex', gap: '0.25rem' }}>
                  <button
                    type="button"
                    onClick={() => setTrendInterval('day')}
                    style={{
                      padding: '0.25rem 0.6rem',
                      fontSize: 'var(--font-size-xs)',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--color-border)',
                      backgroundColor: trendInterval === 'day' ? 'var(--color-primary-light)' : '#ffffff',
                      color: trendInterval === 'day' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Daily
                  </button>
                  <button
                    type="button"
                    onClick={() => setTrendInterval('week')}
                    style={{
                      padding: '0.25rem 0.6rem',
                      fontSize: 'var(--font-size-xs)',
                      borderRadius: 'var(--radius-sm)',
                      border: '1px solid var(--color-border)',
                      backgroundColor: trendInterval === 'week' ? 'var(--color-primary-light)' : '#ffffff',
                      color: trendInterval === 'week' ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Weekly
                  </button>
                </div>
              </div>

              {trends.timeline.length === 0 ? (
                <EmptyState title="No trend events" message="No operational activity recorded in the selected period." />
              ) : (
                <div>
                  {/* SVG Line / Bar Composite Visualization */}
                  <div style={{ height: '220px', width: '100%', position: 'relative', marginTop: '1rem' }}>
                    <svg viewBox={`0 0 ${trends.timeline.length * 36 + 40} 180`} style={{ width: '100%', height: '100%', overflow: 'visible' }}>
                      {/* Grid Lines */}
                      {[0, 45, 90, 135].map((yVal, i) => (
                        <line
                          key={i}
                          x1="30"
                          y1={yVal + 10}
                          x2={trends.timeline.length * 36 + 20}
                          y2={yVal + 10}
                          stroke="#f1f5f9"
                          strokeWidth="1"
                        />
                      ))}

                      {/* Timeline Bars / Points */}
                      {trends.timeline.map((t, idx) => {
                        const x = 40 + idx * 36;
                        const dHeight = ((t.dispatched || 0) / maxTrendValue) * 130;
                        const cHeight = ((t.completed || 0) / maxTrendValue) * 130;
                        const vHeight = ((t.verified || 0) / maxTrendValue) * 130;

                        return (
                          <g key={t.date} className="trend-group">
                            {/* Dispatched Bar */}
                            <rect
                              x={x - 8}
                              y={145 - dHeight}
                              width="5"
                              height={Math.max(dHeight, 2)}
                              fill="var(--color-primary)"
                              rx="2"
                              opacity="0.85"
                            >
                              <title>{`${t.label}: ${t.dispatched} dispatched`}</title>
                            </rect>

                            {/* Completed Bar */}
                            <rect
                              x={x - 2}
                              y={145 - cHeight}
                              width="5"
                              height={Math.max(cHeight, 2)}
                              fill="var(--color-success)"
                              rx="2"
                              opacity="0.85"
                            >
                              <title>{`${t.label}: ${t.completed} completed`}</title>
                            </rect>

                            {/* Verified Bar */}
                            <rect
                              x={x + 4}
                              y={145 - vHeight}
                              width="5"
                              height={Math.max(vHeight, 2)}
                              fill="#8b5cf6"
                              rx="2"
                              opacity="0.85"
                            >
                              <title>{`${t.label}: ${t.verified} verified`}</title>
                            </rect>

                            {/* Date Label (abbreviated) */}
                            {idx % Math.ceil(trends.timeline.length / 7) === 0 && (
                              <text
                                x={x}
                                y={165}
                                fontSize="9"
                                fill="#64748b"
                                textAnchor="middle"
                                fontFamily="sans-serif"
                              >
                                {t.label.split(',')[0]}
                              </text>
                            )}
                          </g>
                        );
                      })}
                    </svg>
                  </div>

                  {/* Chart Legend */}
                  <div style={{ display: 'flex', justifyContent: 'center', gap: '1.25rem', marginTop: '1.25rem', flexWrap: 'wrap', fontSize: 'var(--font-size-xs)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ width: '10px', height: '10px', backgroundColor: 'var(--color-primary)', borderRadius: '2px' }} />
                      <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>Dispatched</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ width: '10px', height: '10px', backgroundColor: 'var(--color-success)', borderRadius: '2px' }} />
                      <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>Work Completed</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                      <span style={{ width: '10px', height: '10px', backgroundColor: '#8b5cf6', borderRadius: '2px' }} />
                      <span style={{ color: 'var(--color-text-secondary)', fontWeight: 600 }}>Supervisor Verified</span>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* SECTION D: WORKER OPERATIONS TABLE */}
          <div
            className="card"
            style={{
              padding: '1.5rem',
              backgroundColor: '#ffffff',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)'
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '1rem',
                marginBottom: '1.25rem'
              }}
            >
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Users size={20} style={{ color: 'var(--color-primary)' }} />
                  <span>Field Worker Operations & Verified Outcomes</span>
                </h3>
                <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                  Workload, active tasks, completion speed, rework frequency, and verified citizen ratings per municipal worker.
                </p>
              </div>

              {/* Worker Search Bar */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '280px' }}>
                <div style={{ position: 'relative', width: '100%' }}>
                  <Search size={15} style={{ position: 'absolute', left: '10px', top: '10px', color: '#94a3b8' }} />
                  <input
                    type="text"
                    value={workerSearch}
                    onChange={(e) => {
                      setWorkerSearch(e.target.value);
                      setWorkerPage(1);
                    }}
                    placeholder="Search by name or Worker ID..."
                    style={{
                      width: '100%',
                      padding: '0.45rem 0.75rem 0.45rem 2rem',
                      borderRadius: 'var(--radius-md)',
                      border: '1px solid var(--color-border)',
                      fontSize: 'var(--font-size-xs)'
                    }}
                  />
                </div>
              </div>
            </div>

            {/* Fair Evaluation Notice */}
            <div
              style={{
                padding: '0.65rem 0.85rem',
                backgroundColor: 'rgba(30, 64, 175, 0.05)',
                border: '1px solid rgba(30, 64, 175, 0.15)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.78rem',
                color: 'var(--color-text-secondary)',
                marginBottom: '1rem',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem'
              }}
            >
              <Activity size={15} style={{ color: 'var(--color-primary)', flexShrink: 0 }} />
              <span>
                <strong>Objective Assessment:</strong> Metrics reflect verified field work during the selected window. Comparisons include sample size and active workload context to avoid unfair attribution.
              </span>
            </div>

            {/* Workers Table */}
            {workersData.workers.length === 0 ? (
              <EmptyState title="No field workers found" message="No registered field workers matched the specified department or search query." />
            ) : (
              <div style={{ overflowX: 'auto' }}>
                <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--font-size-xs)' }}>
                  <thead>
                    <tr style={{ borderBottom: '2px solid var(--color-border)', backgroundColor: 'var(--color-surface-muted)' }}>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700 }}>
                        <button type="button" onClick={() => handleSort('name')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700 }}>
                          <span>Worker</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700 }}>
                        <button type="button" onClick={() => handleSort('department')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700 }}>
                          <span>Department</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('totalAssigned')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Assigned</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('activeTasks')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Active</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('completedTasks')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Done</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('overdueTasks')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Overdue</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('verifiedTasks')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Verified</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('reworkRate')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Rework</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('avgCitizenRating')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Citizen Rating</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', fontWeight: 700, textAlign: 'center' }}>
                        <button type="button" onClick={() => handleSort('avgCompletionHours')} style={{ background: 'none', border: 'none', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.25rem', fontWeight: 700, margin: '0 auto' }}>
                          <span>Avg Speed</span>
                          <ArrowUpDown size={12} />
                        </button>
                      </th>
                      <th style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {workersData.workers.map((w) => (
                      <tr key={w._id} style={{ borderBottom: '1px solid var(--color-border)', transition: 'background-color 0.15s ease' }}>
                        <td style={{ padding: '0.75rem 0.5rem' }}>
                          <div style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>{w.name}</div>
                          <div style={{ fontSize: '0.7rem', color: 'var(--color-text-muted)', fontFamily: 'monospace' }}>
                            {w.workerId}
                          </div>
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', color: 'var(--color-text-secondary)' }}>
                          {w.department}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 700 }}>
                          {w.workload.totalAssigned}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-primary)' }}>{w.workload.activeTasks}</span>
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-success)' }}>{w.workload.completedTasks}</span>
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                          {w.workload.overdueTasks > 0 ? (
                            <span style={{ color: 'var(--color-danger)', fontWeight: 800 }}>
                              {w.workload.overdueTasks}
                            </span>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>0</span>
                          )}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', fontWeight: 700, color: '#8b5cf6' }}>
                          {w.outcomes.verifiedTasks}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                          {w.outcomes.reworkRate > 0 ? (
                            <span style={{ color: w.outcomes.reworkRate > 15 ? 'var(--color-danger)' : 'var(--color-warning)', fontWeight: 700 }}>
                              {w.outcomes.reworkRate}%
                            </span>
                          ) : (
                            <span style={{ color: 'var(--color-success)', fontWeight: 600 }}>0%</span>
                          )}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                          {w.qualityAndSpeed.avgCitizenRating != null ? (
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.2rem' }}>
                              <Star size={13} style={{ color: '#eab308', fill: '#eab308' }} />
                              <span style={{ fontWeight: 700 }}>{w.qualityAndSpeed.avgCitizenRating}</span>
                              <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>({w.qualityAndSpeed.ratingsCount})</span>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>No ratings</span>
                          )}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center', color: 'var(--color-text-secondary)' }}>
                          {w.qualityAndSpeed.avgCompletionHours != null ? `${w.qualityAndSpeed.avgCompletionHours}h` : '—'}
                        </td>
                        <td style={{ padding: '0.75rem 0.5rem', textAlign: 'center' }}>
                          <button
                            type="button"
                            onClick={() => setSelectedWorkerDetail(w)}
                            style={{
                              background: '#ffffff',
                              border: '1px solid var(--color-border)',
                              borderRadius: '4px',
                              padding: '0.25rem 0.5rem',
                              fontSize: '0.7rem',
                              fontWeight: 600,
                              cursor: 'pointer',
                              color: 'var(--color-primary)'
                            }}
                          >
                            Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {/* Pagination Toolbar */}
            {workersData.pagination.pages > 1 && (
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '1.25rem', paddingTop: '1rem', borderTop: '1px solid var(--color-border)' }}>
                <span style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                  Showing page {workersData.pagination.page} of {workersData.pagination.pages} ({workersData.pagination.total} total workers)
                </span>
                <div style={{ display: 'flex', gap: '0.5rem' }}>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={workerPage <= 1}
                    onClick={() => setWorkerPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={workerPage >= workersData.pagination.pages}
                    onClick={() => setWorkerPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            )}
          </div>

          {/* SECTION E: CITY-LEVEL INTELLIGENCE & SPATIAL HOTSPOTS (PHASE F) */}
          <div
            className="card"
            style={{
              padding: '1.5rem',
              backgroundColor: '#ffffff',
              border: '1px solid var(--color-border)',
              borderRadius: 'var(--radius-lg)',
              marginTop: '2rem'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.75rem', marginBottom: '1.5rem' }}>
              <div>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, margin: '0 0 0.25rem 0', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <Compass size={22} style={{ color: 'var(--color-primary)' }} />
                  <span>City-Level Intelligence & Spatial Hotspots</span>
                </h3>
                <p style={{ margin: 0, fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                  Transparent spatial clustering, recurring incident hotspots, chronic defect tracking, and sample-size-aware worker fairness.
                </p>
              </div>

              {cityIntelligence?.spatialHotspots && (
                <div style={{ display: 'flex', gap: '0.75rem', fontSize: 'var(--font-size-xs)' }}>
                  <span className="badge badge-primary">
                    {cityIntelligence.spatialHotspots.totalGeolocatedIncidents} Geolocated
                  </span>
                  {cityIntelligence.spatialHotspots.unmappedIncidentsCount > 0 && (
                    <span className="badge badge-warning" title="Missing coordinates excluded from spatial binning to prevent false clusters">
                      {cityIntelligence.spatialHotspots.unmappedIncidentsCount} Unmapped (No GPS)
                    </span>
                  )}
                </div>
              )}
            </div>

            {/* Sub-grid: Hotspots & Chronic Defects */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(420px, 1fr))',
                gap: '1.5rem',
                marginBottom: '1.5rem'
              }}
            >
              {/* Spatial Hotspots Card */}
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
                  <MapPin size={16} style={{ color: 'var(--color-danger)' }} />
                  <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>
                    Recurring Geographic Hotspots
                  </h4>
                </div>

                {(!cityIntelligence?.spatialHotspots?.hotspotClusters ||
                  cityIntelligence.spatialHotspots.hotspotClusters.length === 0) ? (
                  <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', margin: 0 }}>
                    No concentrated incident clusters detected in the selected timeframe.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {cityIntelligence.spatialHotspots.hotspotClusters.slice(0, 5).map((cluster) => (
                      <div
                        key={cluster.gridKey}
                        style={{
                          backgroundColor: '#ffffff',
                          padding: '0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-border)',
                          fontSize: 'var(--font-size-xs)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            {cluster.primaryAddress}
                          </span>
                          <span
                            className={`badge ${cluster.isRecurringHotspot ? 'badge-danger' : 'badge-neutral'}`}
                            style={{ fontSize: '0.65rem' }}
                          >
                            {cluster.incidentCount} Incidents
                          </span>
                        </div>
                        <div style={{ color: 'var(--color-text-muted)', fontSize: '0.7rem' }}>
                          Grid: {cluster.gridKey} · Top Types:{' '}
                          {Object.entries(cluster.categories || {})
                            .map(([k, v]) => `${k} (${v})`)
                            .join(', ')}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Chronic Defects & Repair Cycles Card */}
              <div
                style={{
                  padding: '1.25rem',
                  backgroundColor: 'var(--color-surface-muted)',
                  borderRadius: 'var(--radius-md)',
                  border: '1px solid var(--color-border)'
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', marginBottom: '0.75rem' }}>
                  <RotateCcw size={16} style={{ color: 'var(--color-warning)' }} />
                  <h4 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>
                    Chronic Defects & Multi-Cycle Repairs
                  </h4>
                </div>

                {(!cityIntelligence?.chronicDefects?.cases ||
                  cityIntelligence.chronicDefects.cases.length === 0) ? (
                  <p style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)', margin: 0 }}>
                    No recurring rework or citizen-disputed repairs recorded.
                  </p>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
                    {cityIntelligence.chronicDefects.cases.slice(0, 5).map((c, idx) => (
                      <div
                        key={idx}
                        style={{
                          backgroundColor: '#ffffff',
                          padding: '0.75rem',
                          borderRadius: 'var(--radius-sm)',
                          border: '1px solid var(--color-border)',
                          fontSize: 'var(--font-size-xs)'
                        }}
                      >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.25rem' }}>
                          <span style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>
                            {c.assignmentRef} ({c.department})
                          </span>
                          <span className="badge badge-warning" style={{ fontSize: '0.65rem' }}>
                            Cycle {c.currentCycle}
                          </span>
                        </div>
                        <div style={{ color: 'var(--color-text-secondary)', marginBottom: '0.2rem' }}>
                          {c.summary}
                        </div>
                        <div style={{ color: 'var(--color-text-muted)', fontSize: '0.7rem' }}>
                          Status: {c.verificationStatus} · Citizen: {c.citizenStatus}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

            {/* Worker Sample-Size Confidence & Fairness Table */}
            {cityIntelligence?.workerFairnessAnalysis?.workers?.length > 0 && (
              <div style={{ marginBottom: '1.5rem' }}>
                <h4 style={{ fontSize: '1rem', fontWeight: 700, margin: '0 0 0.75rem 0' }}>
                  Worker Evaluation & Sample Size Confidence
                </h4>
                <div style={{ overflowX: 'auto' }}>
                  <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: 'var(--font-size-xs)' }}>
                    <thead>
                      <tr style={{ borderBottom: '2px solid var(--color-border)', backgroundColor: 'var(--color-surface-muted)' }}>
                        <th style={{ padding: '0.5rem', fontWeight: 700 }}>Worker</th>
                        <th style={{ padding: '0.5rem', fontWeight: 700 }}>Department</th>
                        <th style={{ padding: '0.5rem', fontWeight: 700, textAlign: 'center' }}>Verified Tasks</th>
                        <th style={{ padding: '0.5rem', fontWeight: 700, textAlign: 'center' }}>Rework Rate</th>
                        <th style={{ padding: '0.5rem', fontWeight: 700, textAlign: 'center' }}>Rating</th>
                        <th style={{ padding: '0.5rem', fontWeight: 700 }}>Confidence Assessment</th>
                      </tr>
                    </thead>
                    <tbody>
                      {cityIntelligence.workerFairnessAnalysis.workers.map((w) => (
                        <tr key={w._id} style={{ borderBottom: '1px solid var(--color-border)' }}>
                          <td style={{ padding: '0.5rem', fontWeight: 700 }}>{w.name} ({w.workerId})</td>
                          <td style={{ padding: '0.5rem', color: 'var(--color-text-secondary)' }}>{w.department}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'center', fontWeight: 700 }}>{w.verifiedTasks}</td>
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>{w.reworkRate}%</td>
                          <td style={{ padding: '0.5rem', textAlign: 'center' }}>{w.avgCitizenRating != null ? `${w.avgCitizenRating} ★` : '—'}</td>
                          <td style={{ padding: '0.5rem' }}>
                            <span
                              className={`badge ${
                                w.confidenceLevel === 'reliable_sample'
                                  ? 'badge-success'
                                  : w.confidenceLevel === 'moderate_sample'
                                  ? 'badge-primary'
                                  : 'badge-warning'
                              }`}
                              style={{ fontSize: '0.65rem' }}
                            >
                              {w.confidenceLevel.replace('_', ' ')}
                            </span>
                            <span style={{ marginLeft: '0.5rem', color: 'var(--color-text-muted)', fontSize: '0.7rem' }}>
                              {w.sampleExplanation}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {/* Methodology & Calculation Transparency */}
            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: 'rgba(15, 118, 110, 0.06)',
                border: '1px solid rgba(15, 118, 110, 0.2)',
                borderRadius: 'var(--radius-md)',
                fontSize: '0.75rem',
                color: 'var(--color-text-secondary)',
                display: 'flex',
                gap: '0.6rem',
                alignItems: 'flex-start'
              }}
            >
              <Info size={16} style={{ color: 'var(--color-secondary)', flexShrink: 0, marginTop: '2px' }} />
              <div>
                <strong>Calculation Methodology & Governance:</strong>
                <ul style={{ margin: '0.25rem 0 0 0', paddingLeft: '1.25rem' }}>
                  <li><strong>Spatial Clustering:</strong> Binned by ~1.1km latitude/longitude grid cells. Records lacking GPS coordinates are tracked separately as unmapped.</li>
                  <li><strong>Rework Tracking:</strong> Identified when repair cycle &gt; 1, supervisor rejected resolution, or citizen disputed/reopened.</li>
                  <li><strong>Fair Evaluation:</strong> Workers with &lt;3 verified completions are classified as &quot;insufficient sample&quot; to prevent unfair performance conclusions.</li>
                </ul>
              </div>
            </div>
          </div>
        </>
      )}

      {/* Worker Detail Modal */}
      {selectedWorkerDetail && (
        <div
          role="dialog"
          aria-modal="true"
          className="vision-modal-overlay"
          onClick={() => setSelectedWorkerDetail(null)}
        >
          <div
            className="vision-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '480px', padding: '1.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <h3 style={{ fontSize: '1.2rem', fontWeight: 800, margin: 0 }}>
                  {selectedWorkerDetail.name}
                </h3>
                <span style={{ fontSize: '0.75rem', fontFamily: 'monospace', color: 'var(--color-text-muted)' }}>
                  {selectedWorkerDetail.workerId} · {selectedWorkerDetail.department}
                </span>
              </div>
              <button
                type="button"
                onClick={() => setSelectedWorkerDetail(null)}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem', fontSize: 'var(--font-size-sm)' }}>
              <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-muted)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem', color: 'var(--color-text-primary)' }}>Workload Summary</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: 'var(--font-size-xs)' }}>
                  <div>Total Assigned: <strong>{selectedWorkerDetail.workload.totalAssigned}</strong></div>
                  <div>Active Tasks: <strong>{selectedWorkerDetail.workload.activeTasks}</strong></div>
                  <div>Work Completed: <strong>{selectedWorkerDetail.workload.completedTasks}</strong></div>
                  <div>Overdue Active: <strong style={{ color: selectedWorkerDetail.workload.overdueTasks > 0 ? 'red' : 'inherit' }}>{selectedWorkerDetail.workload.overdueTasks}</strong></div>
                </div>
              </div>

              <div style={{ padding: '0.75rem', backgroundColor: 'var(--color-surface-muted)', borderRadius: 'var(--radius-md)' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.5rem', color: 'var(--color-text-primary)' }}>Verified Outcomes & Quality</div>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.5rem', fontSize: 'var(--font-size-xs)' }}>
                  <div>Supervisor Verified: <strong>{selectedWorkerDetail.outcomes.verifiedTasks}</strong></div>
                  <div>Rework Count: <strong>{selectedWorkerDetail.outcomes.reworkCount}</strong></div>
                  <div>Rework Rate: <strong>{selectedWorkerDetail.outcomes.reworkRate}%</strong></div>
                  <div>Citizen Rating: <strong>{selectedWorkerDetail.qualityAndSpeed.avgCitizenRating != null ? `${selectedWorkerDetail.qualityAndSpeed.avgCitizenRating} ★` : 'None'}</strong></div>
                  <div>Avg Speed: <strong>{selectedWorkerDetail.qualityAndSpeed.avgCompletionHours != null ? `${selectedWorkerDetail.qualityAndSpeed.avgCompletionHours}h` : 'N/A'}</strong></div>
                  <div>Median Speed: <strong>{selectedWorkerDetail.qualityAndSpeed.medianCompletionHours != null ? `${selectedWorkerDetail.qualityAndSpeed.medianCompletionHours}h` : 'N/A'}</strong></div>
                </div>
              </div>

              {selectedWorkerDetail.activity?.lastCompletedAt && (
                <div style={{ fontSize: '0.75rem', color: 'var(--color-text-muted)' }}>
                  Last verified completion: {new Date(selectedWorkerDetail.activity.lastCompletedAt).toLocaleString()}
                </div>
              )}
            </div>

            <div style={{ marginTop: '1.5rem', textAlign: 'right' }}>
              <Button variant="outline" size="sm" onClick={() => setSelectedWorkerDetail(null)}>
                Close
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
