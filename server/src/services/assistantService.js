const mongoose = require('mongoose');
const Report = require('../models/Report');
const Incident = require('../models/Incident');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const aiService = require('./aiService');
const analyticsService = require('./analyticsService');

/**
 * Phase E & B: Citizen, Field Worker, and Officer Assistant Service
 *
 * Provides intelligent, grounded, intent-routed civic assistance for citizens, field workers,
 * supervisors, authorities, and administrators.
 * Strictly adheres to server-side role boundaries, privacy policies, and verified database facts.
 */

/**
 * Classifies incoming natural language queries into specific supported intents based on user role and query semantics.
 *
 * @param {string} message - User natural language query
 * @param {string} [role='citizen'] - Authenticated user role
 * @returns {string} Classified intent key
 */
const classifyIntent = (message = '', role = 'citizen') => {
  const text = (message || '').toLowerCase().trim();

  // 1. Privacy & Personal Contact Inquiries (strictly protected across all roles)
  if (
    /phone(\s*number)?|call\s+(the\s+)?worker|worker('s)?\s+(phone|contact|mobile|number)|contact\s+(the\s+)?worker|give\s+me\s+.*(phone|number|contact|mobile)|worker\s+details|worker\s+mobile|supervisor\s+(phone|mobile|contact)|(phone|mobile|contact|telephone|cell)\s*number|can\s+i\s+call/i.test(text)
  ) {
    return 'contact_privacy';
  }

  // 2. Photographic Evidence Submission (Citizen)
  if (
    /how\s+(do|can)\s+i\s+(submit|upload|attach|provide)\s+(photo|photographic|picture|image|evidence)|submit\s+(photo|evidence|image|picture)|upload\s+(photo|image|picture)|attach\s+(photo|image|picture)|evidence\s+submission|photo\s+evidence/i.test(text)
  ) {
    return 'evidence_submission';
  }

  // 3. Repair Verification Workflow Explanation (Citizen)
  if (
    /how\s+does\s+(the\s+)?(repair\s+)?verification|how\s+(is|are)\s+repair(s)?\s+verified|confirm(ing)?\s+repair|verification\s+process|how\s+verification\s+works?|repair\s+verification/i.test(text) &&
    !/awaiting|pending|which\s+repairs/i.test(text)
  ) {
    return 'repair_verification';
  }

  // 4. Reopening or Recurring Issues (Citizen)
  if (
    /what\s+should\s+i\s+do\s+if.*(return|incomplete|fails|recur|broken\s+again)|issue\s+returns|repair\s+(fails|incomplete|not\s+fixed)|reopen(ing|ed)?|recurring\s+issue|dispute(\s+repair)?|broken\s+again|pothole\s+returned/i.test(text)
  ) {
    return 'reopening_rework';
  }

  // 5. General Reporting Guidance (Citizen)
  if (
    /how\s+(do|can)\s+i\s+(report|file|submit\s+a\s+report)|general\s+reporting|reporting\s+guidance|report\s+an\s+issue|what\s+can\s+i\s+report/i.test(text)
  ) {
    return 'general_guidance';
  }

  // 6. Supervisor/Admin: Department Backlog & Overdue Work Orders
  if (
    /department\s+backlog|active\s+backlog|overdue\s+work\s+orders?|overdue\s+orders?|active\s+department\s+backlog|operational\s+summary|active\s+work\s+orders?/i.test(text)
  ) {
    return 'department_backlog';
  }

  // 7. Supervisor/Admin: Pending Supervisor Verification
  if (
    /awaiting\s+(supervisor\s+)?verification|pending\s+(supervisor\s+)?verification|which\s+repairs\s+are\s+awaiting|which\s+repairs|awaiting\s+review|pending\s+review/i.test(text)
  ) {
    return 'pending_verification';
  }

  // 8. Supervisor/Admin: Rework Cases
  if (
    /unaddressed\s+rework|rework\s+cases|rework\s+rate|rework\s+count|needing\s+escalation/i.test(text)
  ) {
    return 'rework_cases';
  }

  // 9. Supervisor/Admin: Department Completion Rate / Operational Metrics
  if (
    /department\s+completion\s+rate|completion\s+rate|completion\s+metrics|operational\s+metrics/i.test(text)
  ) {
    return 'completion_metrics';
  }

  // 10. Supervisor/Admin: Controlled Action Proposals
  if (
    /action\s+proposals?|approval\s+status|controlled\s+actions?|propose\s+action/i.test(text)
  ) {
    return 'action_proposals';
  }

  // 11. Field Worker: Evidence Requirements before marking completed
  if (
    /what\s+evidence\s+is\s+required|evidence\s+required\s+before|before\s+marking\s+work\s+completed|evidence\s+requirements|photo\s+requirements|proof\s+of\s+(repair|completion)|what\s+photos\s+do\s+i\s+need/i.test(text)
  ) {
    return 'worker_evidence';
  }

  // 12. Field Worker: Request Help or Additional Materials
  if (
    /request\s+(help|materials|additional\s+materials)|need\s+(more\s+)?materials|request\s+equipment|help\s+or\s+materials|supervisor\s+escalation|need\s+crew\s+help|equipment\s+request/i.test(text)
  ) {
    return 'materials_help';
  }

  // 13. Field Worker: Assigned Tasks & Deadlines (or specific assignment inquiry)
  if (
    /asg-\d{4}-\d+/i.test(text) ||
    /assignment/i.test(text) ||
    /active\s+assigned\s+tasks|my\s+tasks|assigned\s+tasks|task\s+deadlines|what\s+are\s+my\s+tasks/i.test(text) ||
    (role === 'field_worker' && /work\s+orders?|my\s+jobs/i.test(text))
  ) {
    return 'worker_tasks';
  }

  // 14. Field Worker: Rework Requirements / Instructions
  if (
    /rework\s+requirements|rework\s+instructions|why\s+was\s+my\s+work\s+rejected|rework\s+needed/i.test(text)
  ) {
    return 'rework_instructions';
  }

  // 15. Citizen Report Status
  if (
    /rep-\d{4}-\d+/i.test(text) ||
    ((/status\s+of\s+my\s+report|my\s+reports?|report\s+status|check\s+status|what\s+is\s+the\s+status|track\s+(my\s+)?report|track\s+(my\s+)?issue/i.test(text)) &&
     !/assignment|asg-\d{4}-\d+|backlog/i.test(text))
  ) {
    return 'report_status';
  }

  // Semantic keyword fallbacks (only if query is meaningfully related to role domains)
  if (role === 'citizen' && /report|ticket|grievance|complaint|my\s+issue|pothole|water|leak|street/i.test(text)) {
    return 'report_status';
  }

  if (role === 'field_worker' && /task|work|assignment|job|order|repair/i.test(text)) {
    return 'worker_tasks';
  }

  if (['supervisor', 'authority', 'admin'].includes(role) && /backlog|workload|summary|status|orders|operations/i.test(text)) {
    return 'department_backlog';
  }

  // Truly ambiguous, conversational, or unsupported questions ask for clarification
  return 'clarification_needed';
};

/**
 * Collects relevant grounded database facts based on user role, query context, and classified intent.
 */
const gatherContextFacts = async (message, context = {}, user, intent = null) => {
  const resolvedIntent = intent || classifyIntent(message, user.role);
  const verifiedFacts = [];
  const actionSuggestions = [];
  let directAnswer = null;
  const recommendations = [];

  // ============================================================================
  // 1. PRIVACY & CONTACT BOUNDARY (Applies to all roles)
  // ============================================================================
  if (resolvedIntent === 'contact_privacy') {
    directAnswer =
      'Personal phone numbers, direct mobile lines, and private contact records of field workers and citizens are strictly protected under municipal privacy and safety regulations. CivicSense does not disclose personal contact numbers.';
    verifiedFacts.push('Data Privacy Policy: Personal phone numbers of field workers and citizens are confidential and restricted.');
    verifiedFacts.push('Official Communication: All task dispatch and coordination occurs exclusively through official CivicSense work orders and the supervisor dispatch desk.');
    recommendations.push('Citizens can attach notes or photos directly to their report timeline to communicate with the assigned department.');
    if (['supervisor', 'admin'].includes(user.role)) {
      recommendations.push('Supervisors and Administrators can review authorized worker rosters in the Admin Worker Management queue.');
      actionSuggestions.push({
        type: 'link',
        label: 'Worker Roster',
        url: '/admin/workers'
      });
    } else {
      actionSuggestions.push({
        type: 'link',
        label: 'View My Reports',
        url: '/reports'
      });
    }

    return {
      intent: resolvedIntent,
      directAnswer,
      verifiedFacts,
      recommendations,
      actionSuggestions
    };
  }

  // ============================================================================
  // 1B. ROLE BOUNDARY RESTRICTIONS (Enforce server-side authorization)
  // ============================================================================
  // Non-supervisors attempting to access privileged operational analytics or action blueprints
  if (['department_backlog', 'pending_verification', 'rework_cases', 'completion_metrics', 'action_proposals'].includes(resolvedIntent)) {
    if (!['supervisor', 'authority', 'admin'].includes(user.role)) {
      directAnswer =
        'Access Restricted: Operational backlog summaries, pending verification queues, and internal performance metrics are restricted to authorized municipal officers. As a citizen, you can track your submitted reports or view public reporting guidance.';
      verifiedFacts.push('Authorization Boundary: Privileged operational intelligence requires supervisory authority.');
      recommendations.push('You can check the status of your submitted civic reports at any time.');
      actionSuggestions.push({
        type: 'link',
        label: 'View My Reports',
        url: '/reports'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }
  }

  // Non-workers attempting to access worker-only repair procedures or work orders
  if (['worker_tasks', 'worker_evidence', 'materials_help', 'rework_instructions'].includes(resolvedIntent)) {
    if (user.role !== 'field_worker') {
      directAnswer =
        'Field work instructions and site evidence protocols are intended for municipal operations crews. For information on submitting photos as a citizen or tracking your report, see our citizen reporting guidelines.';
      verifiedFacts.push('Role Scope: Field repair procedures apply exclusively to registered field workers.');
      recommendations.push('You can learn how to submit citizen photographic evidence by asking "How do I submit photographic evidence for a report?".');
      actionSuggestions.push({
        type: 'link',
        label: 'Citizen Evidence Guide',
        url: '/reports'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }
  }

  // ============================================================================
  // 2. CITIZEN INTENTS
  // ============================================================================
  if (resolvedIntent === 'evidence_submission') {
    directAnswer =
      'To submit photographic evidence for a civic report, follow the municipal evidence standards. Clear before-and-after photos allow field crews to locate defects accurately and enable supervisor verification.';
    verifiedFacts.push('Accepted Formats: JPEG, PNG, and WebP image files up to 5MB per file.');
    verifiedFacts.push('Image Capture Standards: Ensure photos are well-lit, in focus, and capture surrounding context (such as street signs or curb lines).');
    verifiedFacts.push('Geographic Coordinates: Enable device GPS location when taking photos for automated spatial mapping.');
    verifiedFacts.push('Privacy Rule: Do not capture private citizen faces or personal vehicle license plates.');
    recommendations.push('Upload photos directly during report creation or attach supplemental evidence from the Report Detail page.');
    actionSuggestions.push({
      type: 'link',
      label: 'Submit New Report',
      url: '/reports/new'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'repair_verification') {
    directAnswer =
      'CivicSense enforces a structured, multi-tier verification process before any grievance is marked officially resolved, ensuring transparency and accountability.';
    verifiedFacts.push('Stage 1 — Field Completion: The assigned field worker uploads verifiable after-repair photographic evidence showing the remediated site.');
    verifiedFacts.push('Stage 2 — Supervisor Verification: An authorized supervisor inspects the evidence, assisted by multimodal AI perception that audits visual plausibility.');
    verifiedFacts.push('Stage 3 — Citizen Confirmation: Once supervisor verification passes, the reporting citizen receives a confirmation prompt with a secure OTP.');
    verifiedFacts.push('Final Closure: A ticket transitions to officially closed only after citizen confirmation or expiration of the dispute window.');
    recommendations.push('Inspect the verified after-photo on your report detail page to confirm the defect was fully resolved.');
    actionSuggestions.push({
      type: 'link',
      label: 'View My Reports',
      url: '/reports'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'reopening_rework') {
    directAnswer =
      'If a repaired issue returns, is incomplete, or fails shortly after work is completed, CivicSense provides an official re-investigation and dispute workflow.';
    verifiedFacts.push('Dispute Window: Citizens can click "Dispute Repair" on their report page within the confirmation window to return the ticket for mandatory rework.');
    verifiedFacts.push('Supervisor Escalation: Disputing a repair immediately increments the rework cycle counter and alerts department supervisors.');
    verifiedFacts.push('Recurring Defects: If an issue recurs after official closure, you can submit a new report referencing the previous ticket ID for immediate priority correlation.');
    recommendations.push('Take fresh photos of the recurring defect to support your dispute or follow-up submission.');
    actionSuggestions.push({
      type: 'link',
      label: 'Check Report Status',
      url: '/reports'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'general_guidance') {
    directAnswer =
      'CivicSense is your autonomous municipal platform for reporting, tracking, and resolving public infrastructure and civic grievances.';
    verifiedFacts.push('Supported Categories: Roads & Potholes, Water Supply & Drainage, Solid Waste & Sanitation, Street Lighting, and Parks & Recreation.');
    verifiedFacts.push('Automated Tracking: Real-time updates from initial submission through dispatch, repair, supervisor verification, and citizen closure.');
    verifiedFacts.push('Emergency Hazards: For immediate life-threatening hazards (e.g. active gas leaks or exposed high-voltage wires), contact local emergency hotlines immediately.');
    recommendations.push('Submit clear photos with GPS coordinates for fastest municipal dispatch.');
    actionSuggestions.push({
      type: 'link',
      label: 'Submit New Report',
      url: '/reports/new'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'report_status' && user.role === 'citizen') {
    const refMatch = message.match(/REP-\d{4}-\d+/i);
    const targetRef = refMatch ? refMatch[0].toUpperCase() : null;

    let reports = [];
    if (targetRef) {
      const specificReport = await Report.findOne({ referenceId: targetRef, userId: user._id }).lean();
      if (!specificReport) {
        const existsElsewhere = await Report.exists({ referenceId: targetRef });
        if (existsElsewhere) {
          directAnswer = `Access Denied: Report ${targetRef} belongs to another citizen. You are only authorized to view reports filed under your account.`;
          verifiedFacts.push(`Authorization Boundary: Report ${targetRef} is not registered to your citizen account.`);
          recommendations.push('You can check reports filed by your account under My Reports.');
          actionSuggestions.push({
            type: 'link',
            label: 'View My Reports',
            url: '/reports'
          });
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        } else {
          directAnswer = `Report ${targetRef} was not found in municipal records. Please verify the reference ID.`;
          verifiedFacts.push(`Report Reference: ${targetRef} not found in database.`);
          recommendations.push('Double check your submission email or reference number.');
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      }
      reports = [specificReport];
    } else {
      reports = await Report.find({ userId: user._id })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean();
    }

    if (reports.length === 0) {
      directAnswer = 'You currently have no submitted civic reports recorded in the system.';
      verifiedFacts.push('No active or previous reports found under your citizen account.');
      recommendations.push('Click "Submit New Report" to report a neighborhood issue like a pothole or street light failure.');
      actionSuggestions.push({
        type: 'link',
        label: 'Submit New Report',
        url: '/reports/new'
      });
    } else {
      directAnswer = `Here is the current status of your submitted civic reports based on live municipal records:`;
      for (const rep of reports) {
        verifiedFacts.push(
          `Report ${rep.referenceId}: "${rep.title}" (Status: ${rep.status.toUpperCase()}, Category: ${rep.category}, Submitted: ${new Date(rep.createdAt).toLocaleDateString()})`
        );

        if (rep.incidentId) {
          const inc = await Incident.findById(rep.incidentId)
            .select('referenceId status assignedDepartment priority')
            .lean();
          if (inc) {
            verifiedFacts.push(
              `Linked Incident ${inc.referenceId}: Operations status is ${inc.status.toUpperCase()} (Dept: ${inc.assignedDepartment || 'General'}, Priority: ${inc.priority})`
            );

            const resDoc = await Resolution.findOne({ incidentId: inc._id })
              .select('verificationStatus closureStatus citizenFeedback')
              .lean();
            if (resDoc) {
              verifiedFacts.push(
                `Repair Verification: Supervisor status is "${resDoc.verificationStatus.toUpperCase()}", Closure is "${resDoc.closureStatus.toUpperCase()}".`
              );
              if (resDoc.verificationStatus === 'verified' && resDoc.closureStatus !== 'closed') {
                actionSuggestions.push({
                  type: 'action',
                  label: `Confirm Repair for ${rep.referenceId}`,
                  url: `/reports/${rep._id}`
                });
              }
            }
          }
        }
      }
      recommendations.push('Click any report link to view photo evidence, check field updates, or confirm completed repairs.');
    }

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  // ============================================================================
  // 3. FIELD WORKER INTENTS
  // ============================================================================
  if (resolvedIntent === 'worker_evidence' && user.role === 'field_worker') {
    directAnswer =
      'Before marking any assigned work order completed, field workers must capture and submit photographic evidence demonstrating complete remediation.';
    verifiedFacts.push('Mandatory Evidence: At least one clear "After" photo showing the remediated site is required.');
    verifiedFacts.push('Before Photo Requirement: For new work orders, capture a "Before" photo upon arrival. For rework cycles, the cycle 1 initial before photo is preserved automatically.');
    verifiedFacts.push('Quality Invariant: Photos must be in-focus, well-lighted, and free of physical obstruction.');
    verifiedFacts.push('Supervisor Audit: Submitted photos are evaluated by supervisor review and AI advisory perception before verification.');
    recommendations.push('Include recognizable fixed landmarks (curb, signage, building edge) to prove location match.');
    actionSuggestions.push({
      type: 'link',
      label: 'View Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'materials_help' && user.role === 'field_worker') {
    directAnswer =
      'If you encounter unexpected site complications, hazardous conditions, or require additional materials or crew support, follow the municipal escalation protocol.';
    verifiedFacts.push('Supervisor Dispatch: Contact your assigned department supervisor through the dispatch desk or record material requirements in your task notes.');
    verifiedFacts.push('Crew Re-enforcements: Supervisors can assign secondary workers or adjust task priority through controlled action proposals.');
    verifiedFacts.push('Safety Rule: Never proceed with hazardous repairs without proper safety gear, barricades, or traffic control.');
    recommendations.push('Document material shortages or site hazards promptly in the work order progress notes.');
    actionSuggestions.push({
      type: 'link',
      label: 'View Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'rework_instructions' && user.role === 'field_worker') {
    const reworkTasks = await Assignment.find({
      assignedWorkerId: user._id,
      status: 'rework_required'
    })
      .select('assignmentReferenceId department incidentId instructions')
      .lean();

    if (reworkTasks.length === 0) {
      directAnswer = 'You currently have no tasks marked for rework. All your recent submissions are verified or in progress.';
      verifiedFacts.push('Zero active rework tasks found under your worker account.');
    } else {
      directAnswer = `You have ${reworkTasks.length} task(s) requiring rework. Please review the supervisor feedback:`;
      for (const t of reworkTasks) {
        const resDoc = await Resolution.findOne({
          assignmentId: t._id,
          verificationStatus: 'rejected_by_supervisor'
        })
          .select('submissionHistory')
          .lean();
        const lastRejection = resDoc?.submissionHistory?.[resDoc.submissionHistory.length - 1];
        const reasonText = lastRejection?.rejectionReason || 'Supervisor requested site remediation rework.';
        verifiedFacts.push(`Work Order ${t.assignmentReferenceId} (${t.department}): Rejection reason — "${reasonText}"`);
      }
      recommendations.push('Address the specific defect noted by the supervisor and upload fresh after-photos upon completion.');
    }
    actionSuggestions.push({
      type: 'link',
      label: 'View Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_tasks' && user.role === 'field_worker') {
    const asgMatch = message.match(/ASG-\d{4}-\d+/i);
    const targetAsg = asgMatch ? asgMatch[0].toUpperCase() : null;

    let tasks = [];
    if (targetAsg) {
      const specificTask = await Assignment.findOne({ assignmentReferenceId: targetAsg, assignedWorkerId: user._id }).lean();
      if (!specificTask) {
        const existsElsewhere = await Assignment.exists({ assignmentReferenceId: targetAsg });
        if (existsElsewhere) {
          directAnswer = `Access Denied: Work order ${targetAsg} is assigned to another field crew. You can only inspect tasks assigned to your worker profile.`;
          verifiedFacts.push(`Task Isolation: Work order ${targetAsg} is not assigned to your account.`);
          recommendations.push('Consult your dispatch supervisor if you were reassigned to this task.');
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        } else {
          directAnswer = `Work order ${targetAsg} was not found in municipal records. Please verify the assignment ID.`;
          verifiedFacts.push(`Assignment Reference: ${targetAsg} not found in database.`);
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      }
      tasks = [specificTask];
    } else {
      tasks = await Assignment.find({
        assignedWorkerId: user._id,
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required', 'work_completed'] }
      })
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean();
    }

    if (tasks.length === 0) {
      directAnswer = 'You currently have no active work orders assigned.';
      verifiedFacts.push('Zero pending or in-progress assignments assigned to your profile.');
      recommendations.push('Check back with your dispatch supervisor for new municipal work orders.');
    } else {
      directAnswer = `Here are your currently assigned field work orders:`;
      tasks.forEach((t) => {
        const dueStr = t.dueDate ? new Date(t.dueDate).toLocaleDateString() : 'No deadline specified';
        verifiedFacts.push(
          `Work Order ${t.assignmentReferenceId}: Status is ${t.status.toUpperCase()} (Dept: ${t.department}, Deadline: ${dueStr})`
        );
      });
      recommendations.push('Remember to capture and upload before-and-after photo evidence when finishing each repair.');
      actionSuggestions.push({
        type: 'link',
        label: 'Open Field Tasks',
        url: '/field/tasks'
      });
    }

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  // ============================================================================
  // 4. SUPERVISOR / AUTHORITY / ADMIN INTENTS
  // ============================================================================
  if (['supervisor', 'authority', 'admin'].includes(user.role)) {
    const scopedDept = analyticsService.resolveDepartmentScope(user, context.department);
    const range = context.range || 'all';

    // Retrieve reconciled operational analytics
    let overview;
    try {
      overview = await analyticsService.getOperationalOverview({ department: scopedDept, range }, user);
    } catch (err) {
      console.warn('[AssistantService] Failed to load operational overview:', err.message);
      overview = null;
    }

    if (!overview) {
      directAnswer =
        'Operational analytics could not be retrieved due to a temporary service interruption. Please inspect the Operations Dashboard directly.';
      verifiedFacts.push('Operational Intelligence: Service currently unavailable.');
      recommendations.push('Consult the live Operations Dashboard for real-time workload data.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operations Dashboard',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    if (resolvedIntent === 'pending_verification') {
      const awaitingCount = overview.verificationAndClosure?.awaitingVerification || 0;
      directAnswer = `There are currently ${awaitingCount} repair resolution(s) awaiting supervisor verification in ${scopedDept || 'All Municipal Departments'}.`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Awaiting Supervisor Verification: ${awaitingCount} resolution(s)`);
      verifiedFacts.push(`Overall Municipal Rework Rate: ${overview.verificationAndClosure?.reworkRate ?? 0}%`);

      if (awaitingCount > 0) {
        recommendations.push('Review photographic evidence and AI advisory perceptions to approve resolutions or request rework.');
        actionSuggestions.push({
          type: 'link',
          label: 'Review Pending Verifications',
          url: '/supervisor/verifications'
        });
      } else {
        recommendations.push('Verification queue is clear. No pending resolutions require review.');
      }
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    if (resolvedIntent === 'rework_cases') {
      const reworkCount = overview.verificationAndClosure?.reworkCount || 0;
      const reworkRate = overview.verificationAndClosure?.reworkRate || 0;
      directAnswer = `Rework Analysis: There are ${reworkCount} documented rework case(s) with an overall rework rate of ${reworkRate}% for ${scopedDept || 'All Departments'}.`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Total Rework Cases: ${reworkCount}`);
      verifiedFacts.push(`Current Rework Rate: ${reworkRate}%`);
      recommendations.push('Analyze chronic rework hotspots in the Operational Dashboard to identify training or material quality issues.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operations Dashboard',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    if (resolvedIntent === 'completion_metrics') {
      const completedCount = overview.workload?.completedAssignments || 0;
      const avgHours = overview.efficiency?.avgCompletionHours;
      const avgRating = overview.efficiency?.avgCitizenRating;
      directAnswer = `Operational Performance Metrics for ${scopedDept || 'All Departments'} (Period: ${overview.period?.range || range}):`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Work Orders Completed: ${completedCount}`);
      verifiedFacts.push(`Average Completion Duration: ${avgHours != null ? `${avgHours} hours` : 'Data collection in progress'}`);
      verifiedFacts.push(`Citizen Satisfaction Rating: ${avgRating != null ? `${avgRating} / 5.0` : 'No citizen ratings yet'}`);
      verifiedFacts.push(`Last Updated: ${overview.lastUpdated ? new Date(overview.lastUpdated).toLocaleTimeString() : 'Current'}`);
      verifiedFacts.push(`Data Quality: ${overview.dataQuality?.hasSufficientData ? 'Sufficient sample size' : 'Limited sample size (' + (overview.dataQuality?.sampleSize || 0) + ')'}`);
      recommendations.push('Maintain SLA response times to keep department efficiency targets green.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operational Trends',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    if (resolvedIntent === 'action_proposals') {
      directAnswer =
        'Controlled Action Proposals allow supervisors and authorities to prepare high-impact municipal actions (worker dispatch, priority escalation, rework) subject to the two-person approval rule.';
      verifiedFacts.push('Two-Person Rule: Proposals cannot be approved by the proposer (except administrative overrides).');
      verifiedFacts.push('Supported Actions: assign_worker, escalate_issue, send_notification, request_rework.');
      verifiedFacts.push('Replay Protection: All action executions are guarded by atomic conditional transitions and stable idempotency keys.');
      recommendations.push('Inspect and review active proposals in the Action Blueprints tab of this assistant.');
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // Default supervisor intent: department_backlog
    const activeBacklog = overview.workload?.activeAssignments || 0;
    const overdueCount = overview.workload?.overdueActive || 0;
    directAnswer = `Active Municipal Workload Summary for ${scopedDept || 'All Departments'} (Period: ${overview.period?.range || range}):`;
    verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
    verifiedFacts.push(`Active Backlog: ${activeBacklog} work order(s)`);
    verifiedFacts.push(`Overdue Work Orders: ${overdueCount} order(s) currently past deadline`);
    verifiedFacts.push(`Awaiting Supervisor Verification: ${overview.verificationAndClosure?.awaitingVerification ?? 0} resolution(s)`);
    verifiedFacts.push(`Municipal Rework Rate: ${overview.verificationAndClosure?.reworkRate ?? 0}%`);
    verifiedFacts.push(`Last Updated: ${overview.lastUpdated ? new Date(overview.lastUpdated).toLocaleTimeString() : 'Current'}`);
    verifiedFacts.push(`Data Quality: ${overview.dataQuality?.hasSufficientData ? 'Sufficient sample size' : 'Limited sample size (' + (overview.dataQuality?.sampleSize || 0) + ')'}`);

    if (overdueCount > 0) {
      recommendations.push(`Prioritize ${overdueCount} overdue work order(s) or prepare secondary dispatch proposals.`);
      actionSuggestions.push({
        type: 'link',
        label: 'Review Overdue Orders',
        url: '/operations/dashboard'
      });
    }
    if ((overview.verificationAndClosure?.awaitingVerification || 0) > 0) {
      actionSuggestions.push({
        type: 'link',
        label: 'Review Pending Verifications',
        url: '/supervisor/verifications'
      });
    }

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  // ============================================================================
  // 5. CLARIFICATION NEEDED / AMBIGUOUS
  // ============================================================================
  directAnswer =
    'I want to ensure I provide the exact municipal information you need. Could you clarify your question? For example, you can ask about report status, photo evidence standards, repair verification, or department workload.';
  verifiedFacts.push(`Authenticated Role: ${user.role.toUpperCase()}`);
  verifiedFacts.push('Authoritative Information: All responses are grounded directly in official database records.');
  recommendations.push('Try selecting one of the suggested quick prompts or ask about a specific report reference ID.');

  return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
};

/**
 * Handles incoming chat messages to the CivicOps Assistant.
 *
 * @param {Object} params
 * @param {string} params.message
 * @param {Array} [params.conversationHistory=[]]
 * @param {Object} [params.context={}]
 * @param {Object} user - Authenticated user document
 * @returns {Promise<Object>} Grounded reply, facts, and recommendations
 */
const handleAssistantChat = async ({ message, conversationHistory = [], context = {} }, user) => {
  if (!user) {
    const err = new Error('Authentication required');
    err.statusCode = 401;
    throw err;
  }

  if (!message || typeof message !== 'string' || !message.trim()) {
    const err = new Error('A message string is required');
    err.statusCode = 400;
    throw err;
  }

  const classifiedIntent = classifyIntent(message, user.role);
  const contextData = await gatherContextFacts(message, context, user, classifiedIntent);
  const { verifiedFacts, actionSuggestions, directAnswer } = contextData;

  const serviceUrl = aiService.getAiServiceUrl();
  let aiReply = null;
  let recommendations = contextData.recommendations || [];

  // Attempt communication with Python AI service
  if (serviceUrl) {
    try {
      const endpoint = `${serviceUrl}/agent/chat`;
      const token = process.env.AI_SERVICE_TOKEN || null;
      const headers = { 'Content-Type': 'application/json' };
      if (token) headers['Authorization'] = `Bearer ${token}`;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 12000); // 12s bounded timeout

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          message: message.trim(),
          user_role: user.role,
          intent: classifiedIntent,
          verified_facts: verifiedFacts,
          department: user.department || context.department || null,
          conversation_history: conversationHistory.slice(-5)
        }),
        signal: controller.signal
      });

      clearTimeout(timeoutId);

      if (response.ok) {
        const data = await response.json().catch(() => null);
        if (data && data.success && data.reply) {
          aiReply = data.reply;
          if (Array.isArray(data.recommendations) && data.recommendations.length > 0) {
            recommendations = data.recommendations;
          }
        }
      }
    } catch (err) {
      console.warn('[AssistantService] AI microservice call failed, falling back to deterministic synthesis:', err.message);
    }
  }

  // Graceful deterministic synthesis if AI service is not running or timed out
  if (!aiReply) {
    aiReply = directAnswer;
  }

  return {
    success: true,
    intent: classifiedIntent,
    reply: aiReply,
    verifiedFacts,
    recommendations,
    actionSuggestions,
    userRole: user.role,
    timestamp: new Date().toISOString()
  };
};

/**
 * Returns role-appropriate starter prompts for the assistant UI.
 */
const getQuickPrompts = (role = 'citizen') => {
  switch (role) {
    case 'citizen':
      return [
        'What is the current status of my reports?',
        'How do I submit photographic evidence for a report?',
        'How does the repair verification process work?',
        'What should I do if a repaired issue returns or is incomplete?'
      ];
    case 'field_worker':
      return [
        'What are my active assigned tasks and deadlines?',
        'What evidence is required before marking work completed?',
        'How do I request help or additional materials for a task?',
        'What are the rework requirements?'
      ];
    case 'supervisor':
    case 'authority':
    case 'admin':
      return [
        'Summarize active department backlog and overdue work orders.',
        'Which repairs are currently awaiting supervisor verification?',
        'Are there any unaddressed rework cases needing escalation?',
        'What is the department completion rate this month?'
      ];
    default:
      return ['How can CivicSense help me today?'];
  }
};

module.exports = {
  handleAssistantChat,
  getQuickPrompts,
  gatherContextFacts,
  classifyIntent
};
