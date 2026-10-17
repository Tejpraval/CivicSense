import React, { useState, useEffect, useCallback } from 'react';
import { workerAdminService } from '../../services/workerAdminService';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorAlert from '../../components/common/ErrorAlert';
import EmptyState from '../../components/common/EmptyState';
import Button from '../../components/common/Button';
import {
  Users,
  UserCheck,
  UserX,
  Clock,
  CheckCircle2,
  AlertCircle,
  Search,
  RefreshCw,
  Phone,
  Mail,
  Building2,
  BadgeCheck,
  ChevronLeft,
  ChevronRight,
  X,
  AlertTriangle,
  Power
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

export default function WorkerApprovalQueue() {
  const [applications, setApplications] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [statusFilter, setStatusFilter] = useState('pending'); // 'pending' | 'approved' | 'rejected' | 'all'
  const [departmentFilter, setDepartmentFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [error, setError] = useState(null);
  const [actionSuccess, setActionSuccess] = useState(null);

  // Modals state
  const [selectedApplicant, setSelectedApplicant] = useState(null);
  const [showApprovalModal, setShowApprovalModal] = useState(false);
  const [showRejectModal, setShowRejectModal] = useState(false);
  const [showUnverifiedWarningModal, setShowUnverifiedWarningModal] = useState(false);
  const [rejectionReason, setRejectionReason] = useState('');
  const [modalError, setModalError] = useState(null);

  const fetchApplications = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await workerAdminService.getWorkerApplications({
        status: statusFilter,
        department: departmentFilter || undefined,
        page: currentPage,
        limit: 20
      });

      setApplications(res.data || []);
      setTotalCount(res.pagination?.total || (res.data || []).length);
      setTotalPages(res.pagination?.pages || 1);
    } catch (err) {
      setError(err.message || 'Failed to load worker applications queue.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, departmentFilter, currentPage]);

  useEffect(() => {
    fetchApplications();
  }, [fetchApplications]);

  const handleTabChange = (status) => {
    setStatusFilter(status);
    setCurrentPage(1);
    setActionSuccess(null);
  };

  const handleDepartmentChange = (e) => {
    setDepartmentFilter(e.target.value);
    setCurrentPage(1);
    setActionSuccess(null);
  };

  // Open Approval Modal or Warning
  const handleInitiateApprove = (applicant) => {
    setSelectedApplicant(applicant);
    setModalError(null);
    if (!applicant.isMobileVerified) {
      setShowUnverifiedWarningModal(true);
    } else {
      setShowApprovalModal(true);
    }
  };

  // Execute Approval
  const handleConfirmApproval = async () => {
    if (!selectedApplicant) return;
    setActionLoading(true);
    setModalError(null);

    try {
      const res = await workerAdminService.approveWorker(selectedApplicant._id);
      setShowApprovalModal(false);
      setSelectedApplicant(null);
      setActionSuccess(res.message || 'Worker application approved successfully.');
      await fetchApplications();
    } catch (err) {
      setModalError(err.message || 'Failed to approve application.');
    } finally {
      setActionLoading(false);
    }
  };

  // Open Reject Modal
  const handleInitiateReject = (applicant) => {
    setSelectedApplicant(applicant);
    setRejectionReason('');
    setModalError(null);
    setShowRejectModal(true);
  };

  // Execute Rejection
  const handleConfirmRejection = async () => {
    if (!selectedApplicant) return;
    if (!rejectionReason.trim() || rejectionReason.trim().length < 10) {
      setModalError('Rejection reason must be at least 10 characters long.');
      return;
    }
    if (rejectionReason.trim().length > 2000) {
      setModalError('Rejection reason cannot exceed 2000 characters.');
      return;
    }

    setActionLoading(true);
    setModalError(null);

    try {
      const res = await workerAdminService.rejectWorker(selectedApplicant._id, rejectionReason.trim());
      setShowRejectModal(false);
      setSelectedApplicant(null);
      setActionSuccess(res.message || 'Worker application rejected successfully.');
      await fetchApplications();
    } catch (err) {
      setModalError(err.message || 'Failed to reject application.');
    } finally {
      setActionLoading(false);
    }
  };

  // Toggle Active Status
  const handleToggleActiveStatus = async (applicant) => {
    const nextState = !applicant.isActive;
    const confirmMessage = nextState
      ? `Reactivate worker ${applicant.name}? They will be able to log in and receive work order assignments.`
      : `Suspend worker ${applicant.name}? They will be immediately blocked from logging in or receiving new assignments.`;

    if (!window.confirm(confirmMessage)) return;

    try {
      const res = await workerAdminService.updateWorkerStatus(applicant._id, nextState);
      setActionSuccess(res.message || `Worker ${nextState ? 'reactivated' : 'suspended'} successfully.`);
      await fetchApplications();
    } catch (err) {
      setError(err.message || 'Failed to update worker account status.');
    }
  };

  // Filter applications by search query
  const filteredApplications = applications.filter((app) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase().trim();
    return (
      (app.name && app.name.toLowerCase().includes(q)) ||
      (app.email && app.email.toLowerCase().includes(q)) ||
      (app.mobileNumber && app.mobileNumber.toLowerCase().includes(q)) ||
      (app.workerId && app.workerId.toLowerCase().includes(q)) ||
      (app.staffIdentifier && app.staffIdentifier.toLowerCase().includes(q))
    );
  });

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
              <Users size={20} />
            </div>
            <h1 style={{ fontSize: 'var(--font-size-2xl)', fontWeight: 800, color: 'var(--color-text-primary)' }}>
              Field Worker Applications & Approvals
            </h1>
          </div>
          <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)' }}>
            Review applicant credentials, verify mobile phone verification status, and approve or reject field operative roles.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={() => fetchApplications()}
          disabled={loading}
          style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}
        >
          <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* Success Notification Alert */}
      {actionSuccess && (
        <div
          style={{
            padding: '0.85rem 1rem',
            backgroundColor: 'var(--color-success-bg)',
            border: '1px solid var(--color-success-border)',
            borderRadius: 'var(--radius-md)',
            color: 'var(--color-success)',
            marginBottom: '1.5rem',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 'var(--font-size-sm)'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckCircle2 size={18} />
            <span>{actionSuccess}</span>
          </div>
          <button
            type="button"
            onClick={() => setActionSuccess(null)}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'inherit' }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <ErrorAlert message={error} />

      {/* Control Bar: Status Tabs, Search, Department Filter */}
      <div
        className="card"
        style={{
          padding: '1rem',
          marginBottom: '1.5rem',
          backgroundColor: 'var(--color-surface)',
          border: '1px solid var(--color-border)'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '1rem'
          }}
        >
          {/* Status Tabs */}
          <div
            style={{
              display: 'flex',
              gap: '0.35rem',
              backgroundColor: 'var(--color-surface-muted)',
              padding: '0.25rem',
              borderRadius: 'var(--radius-md)',
              border: '1px solid var(--color-border)',
              overflowX: 'auto',
              maxWidth: '100%'
            }}
          >
            {[
              { id: 'pending', label: 'Pending Review', icon: Clock },
              { id: 'approved', label: 'Approved Workers', icon: UserCheck },
              { id: 'rejected', label: 'Rejected', icon: UserX },
              { id: 'all', label: 'All Applications', icon: Users }
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = statusFilter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => handleTabChange(tab.id)}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                    padding: '0.45rem 0.85rem',
                    borderRadius: 'var(--radius-sm)',
                    fontSize: 'var(--font-size-xs)',
                    fontWeight: isActive ? 700 : 500,
                    border: 'none',
                    cursor: 'pointer',
                    backgroundColor: isActive ? 'var(--color-surface)' : 'transparent',
                    color: isActive ? 'var(--color-primary)' : 'var(--color-text-secondary)',
                    boxShadow: isActive ? 'var(--shadow-sm)' : 'none',
                    whiteSpace: 'nowrap',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <Icon size={14} />
                  <span>{tab.label}</span>
                </button>
              );
            })}
          </div>

          {/* Search & Department Filters */}
          <div style={{ display: 'flex', gap: '0.75rem', flexWrap: 'wrap', flex: 1, justifyContent: 'flex-end' }}>
            <div style={{ position: 'relative', minWidth: '220px' }}>
              <input
                type="text"
                placeholder="Search name, phone, email..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="form-input"
                style={{
                  height: '38px',
                  paddingLeft: '2.25rem',
                  fontSize: 'var(--font-size-xs)'
                }}
              />
              <Search
                size={14}
                style={{
                  position: 'absolute',
                  left: '0.75rem',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: 'var(--color-text-muted)'
                }}
              />
            </div>

            <select
              value={departmentFilter}
              onChange={handleDepartmentChange}
              className="form-select"
              style={{
                height: '38px',
                fontSize: 'var(--font-size-xs)',
                minWidth: '180px'
              }}
            >
              <option value="">All Departments</option>
              {MUNICIPAL_DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Applications List */}
      {loading ? (
        <div style={{ padding: '4rem 1rem', textAlign: 'center' }}>
          <LoadingSpinner message="Loading worker applications queue..." />
        </div>
      ) : filteredApplications.length === 0 ? (
        <EmptyState
          title={searchQuery ? 'No matching applications found' : `No ${statusFilter} worker applications`}
          description={
            searchQuery
              ? 'Try modifying your search keywords or clear the search input.'
              : `There are currently no worker applications under the '${statusFilter}' status filter.`
          }
          icon={Users}
        />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {filteredApplications.map((app) => (
            <div
              key={app._id}
              className="card"
              style={{
                padding: '1.25rem',
                backgroundColor: 'var(--color-surface)',
                border: '1px solid var(--color-border)',
                transition: 'box-shadow 0.15s ease'
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '1rem'
                }}
              >
                {/* Left Info Column */}
                <div style={{ display: 'flex', gap: '1rem', alignItems: 'flex-start', flex: 1, minWidth: '280px' }}>
                  <div
                    style={{
                      width: '44px',
                      height: '44px',
                      borderRadius: 'var(--radius-md)',
                      backgroundColor: app.isMobileVerified ? 'var(--color-success-bg)' : 'var(--color-warning-bg)',
                      color: app.isMobileVerified ? 'var(--color-success)' : 'var(--color-warning)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      flexShrink: 0
                    }}
                  >
                    {app.isMobileVerified ? <CheckCircle2 size={22} /> : <AlertCircle size={22} />}
                  </div>

                  <div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flexWrap: 'wrap' }}>
                      <h3 style={{ fontSize: 'var(--font-size-base)', fontWeight: 700, color: 'var(--color-text-primary)' }}>
                        {app.name}
                      </h3>

                      {/* Approval Status Badge */}
                      {app.approvalStatus === 'approved' && (
                        <span className="badge badge-success text-xs">
                          Approved Field Worker
                        </span>
                      )}
                      {app.approvalStatus === 'pending' && (
                        <span className="badge badge-warning text-xs">
                          Pending Review
                        </span>
                      )}
                      {app.approvalStatus === 'rejected' && (
                        <span className="badge badge-danger text-xs">
                          Application Rejected
                        </span>
                      )}

                      {/* Official Worker ID Badge if approved */}
                      {app.workerId && (
                        <span
                          className="badge badge-primary text-xs"
                          style={{ fontFamily: 'monospace', fontWeight: 700 }}
                        >
                          {app.workerId}
                        </span>
                      )}

                      {/* Account Active / Suspended Badge */}
                      {app.approvalStatus === 'approved' && (
                        <span
                          style={{
                            fontSize: '0.7rem',
                            fontWeight: 600,
                            padding: '0.1rem 0.45rem',
                            borderRadius: 'var(--radius-sm)',
                            backgroundColor: app.isActive ? 'var(--color-success-bg)' : 'var(--color-danger-bg)',
                            color: app.isActive ? 'var(--color-success)' : 'var(--color-danger)'
                          }}
                        >
                          {app.isActive ? 'Active' : 'Suspended'}
                        </span>
                      )}
                    </div>

                    {/* Metadata line: Email, Phone, Department */}
                    <div
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        gap: '1.25rem',
                        marginTop: '0.45rem',
                        fontSize: 'var(--font-size-xs)',
                        color: 'var(--color-text-secondary)'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Mail size={13} style={{ color: 'var(--color-text-muted)' }} />
                        <span>{app.email}</span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Phone size={13} style={{ color: 'var(--color-text-muted)' }} />
                        <span>{app.mobileNumber || 'Not provided'}</span>
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                        <Building2 size={13} style={{ color: 'var(--color-text-muted)' }} />
                        <span>{app.department || 'General Works'}</span>
                      </div>

                      {app.staffIdentifier && (
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                          <BadgeCheck size={13} style={{ color: 'var(--color-text-muted)' }} />
                          <span>Staff ID: {app.staffIdentifier}</span>
                        </div>
                      )}
                    </div>

                    {/* Mobile Verification Badge Explanation */}
                    <div style={{ marginTop: '0.6rem' }}>
                      {app.isMobileVerified ? (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            color: 'var(--color-success)',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        >
                          <CheckCircle2 size={13} />
                          Mobile Number Verified via OTP
                        </span>
                      ) : (
                        <span
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '0.3rem',
                            color: 'var(--color-warning)',
                            fontSize: '0.75rem',
                            fontWeight: 600
                          }}
                        >
                          <AlertCircle size={13} />
                          Mobile Unverified (Applicant has not completed 6-digit OTP verification)
                        </span>
                      )}
                    </div>

                    {/* Rejection Reason Notice if rejected */}
                    {app.approvalStatus === 'rejected' && app.rejectionReason && (
                      <div
                        style={{
                          marginTop: '0.75rem',
                          padding: '0.6rem 0.85rem',
                          backgroundColor: 'var(--color-danger-bg)',
                          border: '1px solid var(--color-danger-border)',
                          borderRadius: 'var(--radius-sm)',
                          fontSize: 'var(--font-size-xs)',
                          color: '#991b1b',
                          lineHeight: 1.4
                        }}
                      >
                        <strong>Rejection Reason:</strong> {app.rejectionReason}
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Action Column */}
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.6rem',
                    flexWrap: 'wrap',
                    alignSelf: 'center'
                  }}
                >
                  {/* Actions for Pending Applications */}
                  {app.approvalStatus === 'pending' && (
                    <>
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => handleInitiateApprove(app)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                      >
                        <UserCheck size={14} />
                        <span>Approve Application</span>
                      </button>

                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleInitiateReject(app)}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                      >
                        <UserX size={14} />
                        <span>Reject</span>
                      </button>
                    </>
                  )}

                  {/* Actions for Approved Applications */}
                  {app.approvalStatus === 'approved' && (
                    <button
                      type="button"
                      className={`btn ${app.isActive ? 'btn-outline' : 'btn-secondary'} btn-sm`}
                      onClick={() => handleToggleActiveStatus(app)}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        color: app.isActive ? 'var(--color-danger)' : 'var(--color-success)'
                      }}
                    >
                      <Power size={13} />
                      <span>{app.isActive ? 'Suspend Worker' : 'Reactivate Worker'}</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}

          {/* Pagination Controls */}
          {totalPages > 1 && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                paddingTop: '1rem',
                borderTop: '1px solid var(--color-border)'
              }}
            >
              <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                Showing page {currentPage} of {totalPages} ({totalCount} total applications)
              </div>
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage <= 1 || loading}
                >
                  <ChevronLeft size={14} />
                  <span>Previous</span>
                </button>
                <button
                  type="button"
                  className="btn btn-outline btn-sm"
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage >= totalPages || loading}
                >
                  <span>Next</span>
                  <ChevronRight size={14} />
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 1. Modal: Mobile Unverified Warning */}
      {showUnverifiedWarningModal && selectedApplicant && (
        <div className="vision-modal-overlay" onClick={() => setShowUnverifiedWarningModal(false)}>
          <div
            className="vision-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '500px', padding: '1.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-warning)' }}>
                <AlertTriangle size={22} />
                <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800 }}>Mobile Verification Required</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowUnverifiedWarningModal(false)}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', lineHeight: 1.6, marginBottom: '1.25rem' }}>
              <strong>{selectedApplicant.name}</strong> has not completed mobile phone verification for number{' '}
              <strong style={{ color: 'var(--color-text-primary)' }}>{selectedApplicant.mobileNumber}</strong>.
            </p>

            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--color-warning-bg)',
                border: '1px solid var(--color-warning-border)',
                borderRadius: 'var(--radius-md)',
                fontSize: 'var(--font-size-xs)',
                lineHeight: 1.5,
                color: '#92400e',
                marginBottom: '1.5rem'
              }}
            >
              <strong>Security Policy Invariant:</strong> Municipal security and audit regulations mandate that field operatives must verify their mobile phone number via 6-digit cryptographic OTP before administrative approval. The backend strictly blocks approving unverified applicants with HTTP 422.
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setShowUnverifiedWarningModal(false)}
              >
                Close
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 2. Modal: Approve Worker Application */}
      {showApprovalModal && selectedApplicant && (
        <div className="vision-modal-overlay" onClick={() => !actionLoading && setShowApprovalModal(false)}>
          <div
            className="vision-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '520px', padding: '1.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-primary)' }}>
                <UserCheck size={22} />
                <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800 }}>Approve Worker Application</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowApprovalModal(false)}
                disabled={actionLoading}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <ErrorAlert message={modalError} />

            <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', lineHeight: 1.6, marginBottom: '1rem' }}>
              Are you sure you want to approve the field worker application for{' '}
              <strong style={{ color: 'var(--color-text-primary)' }}>{selectedApplicant.name}</strong>?
            </p>

            <div
              style={{
                padding: '0.85rem 1rem',
                backgroundColor: 'var(--color-surface-muted)',
                borderRadius: 'var(--radius-md)',
                border: '1px solid var(--color-border)',
                fontSize: 'var(--font-size-xs)',
                marginBottom: '1.5rem',
                lineHeight: 1.6
              }}
            >
              <div><strong>Department:</strong> {selectedApplicant.department}</div>
              <div><strong>Email:</strong> {selectedApplicant.email}</div>
              <div><strong>Verified Mobile:</strong> {selectedApplicant.mobileNumber}</div>
              {selectedApplicant.staffIdentifier && (
                <div><strong>Staff ID:</strong> {selectedApplicant.staffIdentifier}</div>
              )}
              <div style={{ marginTop: '0.5rem', color: 'var(--color-primary)', fontWeight: 600 }}>
                • A sequential municipal Worker ID (e.g. WRK-2026-XXXX) will be generated.
              </div>
              <div style={{ color: 'var(--color-primary)', fontWeight: 600 }}>
                • Account will be activated and granted the 'field_worker' role.
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setShowApprovalModal(false)}
                disabled={actionLoading}
              >
                Cancel
              </Button>
              <Button
                variant="primary"
                size="md"
                loading={actionLoading}
                onClick={handleConfirmApproval}
                icon={UserCheck}
              >
                Confirm Approval & Assign ID
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* 3. Modal: Reject Worker Application */}
      {showRejectModal && selectedApplicant && (
        <div className="vision-modal-overlay" onClick={() => !actionLoading && setShowRejectModal(false)}>
          <div
            className="vision-modal-content"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '520px', padding: '1.75rem' }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', color: 'var(--color-danger)' }}>
                <UserX size={22} />
                <h3 style={{ fontSize: 'var(--font-size-lg)', fontWeight: 800 }}>Reject Worker Application</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowRejectModal(false)}
                disabled={actionLoading}
                className="vision-modal-close-btn"
                aria-label="Close"
              >
                <X size={18} />
              </button>
            </div>

            <ErrorAlert message={modalError} />

            <p style={{ fontSize: 'var(--font-size-sm)', color: 'var(--color-text-secondary)', marginBottom: '1rem' }}>
              Provide a clear administrative reason for rejecting the application of{' '}
              <strong style={{ color: 'var(--color-text-primary)' }}>{selectedApplicant.name}</strong>.
            </p>

            <div className="form-group" style={{ marginBottom: '1.5rem' }}>
              <label htmlFor="rejection-reason" className="form-label">
                Rejection Reason <span style={{ color: 'var(--color-danger)' }}>*</span>
              </label>
              <textarea
                id="rejection-reason"
                rows={4}
                value={rejectionReason}
                onChange={(e) => setRejectionReason(e.target.value)}
                placeholder="e.g. Applicant credentials could not be verified with municipal personnel records. (Minimum 10 characters required)"
                className="form-textarea"
                disabled={actionLoading}
                required
              />
              <span className="form-hint" style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>Minimum 10 characters</span>
                <span>{rejectionReason.trim().length} / 2000</span>
              </span>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <Button
                variant="secondary"
                size="md"
                onClick={() => setShowRejectModal(false)}
                disabled={actionLoading}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                size="md"
                loading={actionLoading}
                disabled={rejectionReason.trim().length < 10 || actionLoading}
                onClick={handleConfirmRejection}
                icon={UserX}
              >
                Confirm Rejection
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
