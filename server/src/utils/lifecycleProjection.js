/**
 * Utility for deriving non-destructive citizen report lifecycle projections.
 *
 * Rules:
 * 1. Preserves Report.status and citizen-submitted source fields completely unchanged.
 * 2. Step 1 (Submitted): Unlinked reports without incident grouping.
 * 3. Step 2 (Under Review): Linked to an incident with no active assignment or dispatch,
 *    or incident resolved without verified repair evidence.
 * 4. Step 3 (Assigned / In Progress): Dispatched work order, active field work, rework required,
 *    repair completed pending supervisor verification, or repair verified pending incident resolution.
 * 5. Step 4 (Resolved): Strict invariant — reaches Resolved ONLY when the incident is resolved
 *    AND the repair resolution has supervisor verificationStatus === 'verified'. Never uses an OR
 *    condition. Never shows Resolved if verification evidence or resolution is missing.
 *    - 'Resolved': Supervisor verified repairs and incident marked resolved; citizen closure open.
 *    - 'Resolved & Closed': Verified repairs with official closure (via citizen feedback or policy).
 * 6. Step 0 (Rejected): Incident or report marked rejected.
 */

const deriveCitizenLifecycle = (report, incident, activeAssignment, latestResolution) => {
  const reportStatus = report?.status || 'submitted';
  const incidentStatus = incident?.status || null;

  // If report itself is marked rejected
  if (report?.status === 'rejected') {
    return {
      step: 0,
      status: 'rejected',
      label: 'Rejected / Closed',
      description: 'Report was reviewed and closed as not actionable',
      badgeVariant: 'danger',
      reportStatus: 'rejected',
      incidentStatus,
      lifecycleExplanation: 'Citizen intake report was reviewed and marked rejected.',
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
      reportStatus,
      incidentStatus: null,
      lifecycleExplanation: 'Report intake received; awaiting municipal triage and incident grouping.',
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
      reportStatus,
      incidentStatus: 'rejected',
      lifecycleExplanation: `Report intake was ${reportStatus}; linked municipal incident was rejected as not actionable.`,
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus,
      closureStatus
    };
  }

  // Step 4: Resolved ONLY when incident is resolved AND repair resolution is verified by supervisor.
  // Invariant: Do NOT use an OR condition. Never show Resolved if verification evidence is missing.
  const isResolvedAndVerified = incident.status === 'resolved' && verificationStatus === 'verified';
  if (isResolvedAndVerified) {
    const isClosed = closureStatus === 'closed';
    return {
      step: 4,
      status: 'resolved',
      label: isClosed ? 'Resolved & Closed' : 'Resolved',
      description: isClosed
        ? 'Resolution verified by supervisor and officially closed'
        : 'Repairs completed and verified by municipal supervisor; citizen confirmation/closure open',
      badgeVariant: 'success',
      reportStatus,
      incidentStatus: 'resolved',
      lifecycleExplanation: reportStatus === 'submitted'
        ? 'Intake report record is submitted; operational incident has been fully resolved and verified by supervisor.'
        : 'Repairs verified and incident resolved.',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus: 'verified',
      closureStatus: closureStatus || 'open'
    };
  }

  // Inconsistent State: Resolution verified by supervisor, but incident is not yet marked resolved
  // Invariant: Does NOT reach Step 4. Remains at Step 3 until incident resolution is synchronized.
  if (verificationStatus === 'verified' && incident.status !== 'resolved') {
    // If citizen disputed or reopened the resolution, project as Under Re-investigation
    if (
      incident.status === 'investigating' &&
      (latestResolution?.citizenFeedback?.status === 'disputed' ||
        latestResolution?.citizenFeedback?.status === 'reopened' ||
        (incident.reopenCount && incident.reopenCount > 0))
    ) {
      return {
        step: 2,
        status: 'under_review',
        label: 'Under Re-investigation',
        description: 'Citizen reported issue unresolved or recurring; ticket returned to municipal investigation',
        badgeVariant: 'warning',
        reportStatus,
        incidentStatus: incident.status,
        lifecycleExplanation: 'Citizen reopened repair or reported recurring defect; returned to municipal investigation.',
        incidentReferenceId: incidentRef,
        assignmentReferenceId: assignmentRef,
        assignedDepartment: department,
        verificationStatus,
        closureStatus
      };
    }

    return {
      step: 3,
      status: 'in_progress',
      label: 'Repairs Verified (Pending Incident Resolution)',
      description: 'Field repairs have been verified by supervisor; municipal incident resolution pending',
      badgeVariant: 'primary',
      reportStatus,
      incidentStatus: incident.status,
      lifecycleExplanation: 'Field repairs verified by supervisor; formal incident closure is pending.',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus: 'verified',
      closureStatus: closureStatus || 'open'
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
        reportStatus,
        incidentStatus: incident.status,
        lifecycleExplanation: 'Supervisor requested rework on field repairs; work order returned to crew.',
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
        reportStatus,
        incidentStatus: incident.status,
        lifecycleExplanation: 'Field team reported completion; repair photographic evidence is awaiting supervisor verification.',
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
        reportStatus,
        incidentStatus: incident.status,
        lifecycleExplanation: 'Field crew has accepted work order and is executing on-site repairs.',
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
      reportStatus,
      incidentStatus: incident.status,
      lifecycleExplanation: 'Work order created and dispatched to municipal field operations crew.',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: assignmentRef,
      assignedDepartment: department,
      verificationStatus,
      closureStatus
    };
  }

  // Inconsistent State: Incident marked resolved prematurely without active assignment or verified resolution
  if (incident.status === 'resolved') {
    return {
      step: 2,
      status: 'under_review',
      label: 'Under Review',
      description: 'Awaiting verified repair evidence before resolution can be confirmed',
      badgeVariant: 'info',
      reportStatus,
      incidentStatus: 'resolved',
      lifecycleExplanation: 'Incident status marked resolved prematurely; held in Under Review until supervisor verifies repair evidence.',
      incidentReferenceId: incidentRef,
      assignmentReferenceId: null,
      assignedDepartment: department,
      verificationStatus: null,
      closureStatus: null
    };
  }

  // Step 2: Under Review (linked to incident, but no work order dispatched yet)
  return {
    step: 2,
    status: 'under_review',
    label: 'Under Review',
    description: 'Report assessed and grouped into municipal incident',
    badgeVariant: 'info',
    reportStatus,
    incidentStatus: incident.status,
    lifecycleExplanation: `Report grouped into municipal incident (${incidentRef || 'assigned'}); dispatch pending.`,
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
