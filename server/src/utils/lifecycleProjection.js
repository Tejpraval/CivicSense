/**
 * Utility for deriving non-destructive citizen report lifecycle projections.
 *
 * Rules:
 * 1. Preserves Report.status and citizen-submitted source fields completely unchanged.
 * 2. Step 1 (Submitted): Unlinked reports without incident grouping.
 * 3. Step 2 (Under Review): Linked to an incident with no active assignment or dispatch.
 * 4. Step 3 (Assigned / In Progress): Dispatched work order, active field work, rework required,
 *    or repair completed pending supervisor verification.
 * 5. Step 4 (Resolved): Requires verified repair evidence (Resolution.verificationStatus === 'verified'
 *    or Incident.status === 'resolved'). Distinguishes supervisor verification from citizen closure.
 * 6. Step 0 (Rejected): Incident or report marked rejected.
 */

const deriveCitizenLifecycle = (report, incident, activeAssignment, latestResolution) => {
  // If report itself is marked rejected
  if (report?.status === 'rejected') {
    return {
      step: 0,
      status: 'rejected',
      label: 'Rejected / Closed',
      description: 'Report was reviewed and closed as not actionable',
      badgeVariant: 'danger',
      incidentReferenceId: incident?.referenceId || null,
      assignmentReferenceId: activeAssignment?.assignmentReferenceId || null,
      assignedDepartment: incident?.assignedDepartment || activeAssignment?.department || null,
      verificationStatus: latestResolution?.verificationStatus || null,
      closureStatus: latestResolution?.closureStatus || null
    };
  }

  // Base Case: Unlinked report or incident not present
  if (!incident || !report?.incidentId) {
    return {
      step: 1,
      status: 'submitted',
      label: 'Submitted',
      description: 'Report received and recorded in CivicSense engine',
      badgeVariant: 'warning',
      incidentReferenceId: null,
      assignmentReferenceId: null,
      assignedDepartment: null,
      verificationStatus: null,
      closureStatus: null
    };
  }

  // Incident Reference & Attributes
  const incidentRef = incident.referenceId || null;
  const department = incident.assignedDepartment || activeAssignment?.department || null;
  const assignmentRef = activeAssignment?.assignmentReferenceId || null;
  const verificationStatus = latestResolution?.verificationStatus || null;
  const closureStatus = latestResolution?.closureStatus || null;

  // Incident explicitly rejected
  if (incident.status === 'rejected') {
    return {
      step: 0,
      status: 'rejected',
      label: 'Rejected / Closed',
      description: 'Incident was investigated and closed as not actionable',
      badgeVariant: 'danger',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus,
      closureStatus
    };
  }

  // Step 4: Resolved (requires verified repair evidence)
  const isVerified = verificationStatus === 'verified' || incident.status === 'resolved';
  if (isVerified) {
    const isClosed = closureStatus === 'closed';
    return {
      step: 4,
      status: 'resolved',
      label: isClosed ? 'Resolved & Closed' : 'Resolved',
      description: isClosed
        ? 'Resolution verified by supervisor and officially closed'
        : 'Repairs completed and verified by municipal supervisor',
      badgeVariant: 'success',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus: 'verified',
      closureStatus: closureStatus || (incident.status === 'resolved' ? 'open' : null)
    };
  }

  // Step 3: Active work order exists and is not cancelled
  if (activeAssignment && activeAssignment.status !== 'cancelled') {
    // Rework requested by supervisor
    if (activeAssignment.status === 'rework_required' || verificationStatus === 'rejected_by_supervisor') {
      return {
        step: 3,
        status: 'in_progress',
        label: 'Rework Required',
        description: 'Supervisor requested rework; field team is reassessing repair',
        badgeVariant: 'warning',
        incidentReferenceId: incidentRef,
        assignmentReferenceId: assignmentRef,
        assignedDepartment: department,
        verificationStatus: 'rejected_by_supervisor',
        closureStatus
      };
    }

    // Work completed by field worker, awaiting supervisor verification
    if (activeAssignment.status === 'work_completed' || verificationStatus === 'pending_supervisor') {
      return {
        step: 3,
        status: 'in_progress',
        label: 'Work Completed (Pending Verification)',
        description: 'Field work completed; repair evidence is pending supervisor verification',
        badgeVariant: 'primary',
        incidentReferenceId: incidentRef,
        assignmentReferenceId: assignmentRef,
        assignedDepartment: department,
        verificationStatus: 'pending_supervisor',
        closureStatus
      };
    }

    // Work in progress or accepted by worker
    if (activeAssignment.status === 'in_progress' || activeAssignment.status === 'accepted') {
      return {
        step: 3,
        status: 'in_progress',
        label: 'In Progress',
        description: 'Field operations team is actively working on-site',
        badgeVariant: 'primary',
        incidentReferenceId: incidentRef,
        assignmentReferenceId: assignmentRef,
        assignedDepartment: department,
        verificationStatus,
        closureStatus
      };
    }

    // Dispatched work order (status: 'assigned')
    return {
      step: 3,
      status: 'assigned',
      label: 'Assigned',
      description: 'Work order dispatched to field operations team',
      badgeVariant: 'primary',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus,
      closureStatus
    };
  }

  // Step 2: Under Review (linked to incident, but no work order dispatched yet)
  return {
    step: 2,
    status: 'under_review',
    label: 'Under Review',
    description: 'Report assessed and grouped into municipal incident',
    badgeVariant: 'info',
    incidentReferenceId: incidentRef,
    assignmentReferenceId: null,
    assignedDepartment: department,
    verificationStatus: null,
    closureStatus: null
  };
};

module.exports = {
  deriveCitizenLifecycle
};
