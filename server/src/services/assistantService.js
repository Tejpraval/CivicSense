const mongoose = require('mongoose');
const Report = require('../models/Report');
const Incident = require('../models/Incident');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const User = require('../models/User');
const ActionProposal = require('../models/ActionProposal');
const aiService = require('./aiService');
const analyticsService = require('./analyticsService');

/**
 * Phase E & B: Full-Platform Intelligence, Role-Based Assistant Service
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

  // 2. Citizen: Resolution vs Work-Completed Distinction
  if (
    /is\s+(it|my\s+report|the\s+issue|work|this)\s+(officially\s+)?resolved|worker\s+(finished|completed|marked\s+work\s+completed).*(resolved|closed)|why\s+(is\s+my\s+report\s+still\s+open|is\s+it\s+still\s+in\s+progress|is\s+my\s+report\s+open)|worker\s+marked\s+work\s+completed|is\s+worker-completed\s+work\s+officially\s+resolved/i.test(text)
  ) {
    return 'resolution_distinction';
  }

  // 3. Citizen: Intake Triage & Assignment Delays
  if (
    /why\s+(has|is)\s+(my\s+)?(report|ticket)\s+not\s+(been\s+)?assigned|why\s+is\s+(my\s+)?report\s+under\s+review|not\s+been\s+assigned|why\s+the\s+delay\s+in\s+assigning|why\s+no\s+worker\s+assigned|what\s+happens\s+after\s+submission|why\s+a\s+submitted\s+report\s+has\s+not\s+been\s+assigned/i.test(text)
  ) {
    return 'intake_delay_explanation';
  }

  // 4. Citizen: Repair Confirmation & Feedback
  if (
    /how\s+(do|can)\s+i\s+confirm.*repair|confirm\s+.*repair|confirm.*feedback|feedback.*repair|rate\s+the\s+repair|submit\s+feedback|give\s+feedback/i.test(text)
  ) {
    return 'citizen_repair_confirmation';
  }

  // 5. Citizen: Reopening or Recurring Issues / Disputes
  if (
    /what\s+should\s+i\s+do\s+if.*(return|incomplete|fails|recur|broken\s+again)|issue\s+returns|problem\s+returned|repair\s+(fails|incomplete|not\s+fixed)|reopen(ing|ed)?|recurring\s+issue|dispute(\s+repair|\s+resolution)?|broken\s+again|pothole\s+returned|defect\s+returned|how\s+to\s+report\s+that\s+the\s+problem\s+returned/i.test(text)
  ) {
    return 'reopening_rework';
  }

  // 6. Citizen: Photographic Evidence Submission Standards
  if (
    /how\s+(do|can)\s+i\s+(submit|upload|attach|provide)\s+(photo|photographic|picture|image|evidence)|submit\s+(photo|evidence|image|picture)|upload\s+(photo|image|picture)|attach\s+(photo|image|picture)|evidence\s+submission|photo\s+evidence/i.test(text)
  ) {
    return 'evidence_submission';
  }

  // 7. Citizen: Repair Verification Workflow & Post-Rejection Process
  if (
    /how\s+does\s+(the\s+)?(repair\s+)?verification|how\s+(is|are)\s+repair(s)?\s+verified|confirm(ing)?\s+repair|verification\s+process|how\s+verification\s+works?|repair\s+verification|what\s+happens\s+(if|after)\s+supervisor\s+reject|supervisor\s+reject(s|ed|ion)?|rejected\s+by\s+supervisor/i.test(text) &&
    !/awaiting|pending|which\s+repairs/i.test(text)
  ) {
    return 'repair_verification';
  }

  // 8. Citizen: General Reporting Guidance
  if (
    /how\s+(do|can)\s+i\s+(report|file|submit\s+a\s+report)|general\s+reporting|reporting\s+guidance|report\s+an\s+issue|what\s+can\s+i\s+report/i.test(text)
  ) {
    return 'general_guidance';
  }

  // 9. Field Worker: Verification Code Procedures (Truthful: No SMS code required)
  if (
    /verification\s+code|confirmation\s+code|sms\s+code|passcode|otp\s+code|did\s+the\s+citizen\s+get\s+a\s+code|where\s+is\s+the\s+code|verification-code\s+procedures?/i.test(text)
  ) {
    return 'worker_verification_code';
  }

  // 10. Field Worker: Completed Tasks in Review & Awaiting Verification
  if (
    role === 'field_worker' &&
    (/why.*completed\s+task.*(active|review|showing|appear)|completed\s+task|tasks?.*(waiting|awaiting).*supervisor|which.*tasks?.*(await|waiting|review|verification)|why\s+a\s+completed\s+task\s+remains\s+active/i.test(text))
  ) {
    return 'worker_completed_review';
  }

  // 11. Field Worker: Prioritization & Approaching Deadlines
  if (
    /which\s+(of\s+two\s+)?tasks?\s+should\s+be\s+prioritized|which\s+task\s+to\s+prioritize|prioritize|how\s+(should\s+i|to)\s+prioritize|prioritization|approaching\s+deadline|next\s+deadline|overlapping\s+deadlines|which\s+task\s+should\s+i\s+do\s+first/i.test(text)
  ) {
    return 'worker_prioritization';
  }

  // 12. Field Worker: Task Site Location & Navigation Details
  if (
    /location|where\s+is\s+(my\s+task|the\s+task|the\s+work\s+order|(assignment\s+)?asg-\d{4}-\d+)|how\s+do\s+i\s+get\s+to|directions\s+to\s+(site|task|work\s+order)|site\s+location|task\s+location|where\s+is.*located|located/i.test(text) &&
    (/task|assignment|order|asg-\d{4}-\d+|site|repair|job/i.test(text) || /where\s+is/i.test(text))
  ) {
    return 'worker_task_location';
  }

  // 13. Field Worker: Mandatory Evidence Standards Before Completion
  if (
    /what\s+evidence|evidence\s+(is\s+)?required|evidence\s+.*before|before\s+(marking\s+work\s+completed|finishing)|photo\s+requirements|proof\s+of\s+(repair|completion)|what\s+photos/i.test(text)
  ) {
    return 'worker_evidence';
  }

  // 14. Field Worker: Request Additional Materials or Assistance
  if (
    /request\s+(help|materials|additional\s+materials)|need\s+(more\s+)?materials|request\s+equipment|help\s+or\s+materials|supervisor\s+escalation|need\s+crew\s+help|equipment\s+request/i.test(text)
  ) {
    return 'materials_help';
  }

  // 15. Field Worker: Rework Instructions & Citizen Dispute Remediation
  if (
    role === 'field_worker' &&
    (/rework|why\s+was\s+my\s+work\s+rejected|how\s+(do\s+i\s+|to\s+)?handle\s+(my\s+)?rework|citizen\s+disputes?|supervisor\s+feedback/i.test(text))
  ) {
    return 'rework_instructions';
  }

  // 16. Field Worker: Assigned Tasks & Work Orders
  if (
    /asg-\d{4}-\d+/i.test(text) ||
    /active\s+assigned\s+tasks|my\s+tasks|assigned\s+tasks|task\s+deadlines|what\s+are\s+my\s+tasks/i.test(text) ||
    (role === 'field_worker' && /work\s+orders?|my\s+jobs|assignment/i.test(text))
  ) {
    return 'worker_tasks';
  }

  // 17. Supervisor / Authority / Admin: Completed Repair Evidence Inspection
  if (
    /evidence\s+associated\s+with\s+(a\s+)?completed\s+repair|show\s+(me\s+)?(the\s+)?evidence|inspect\s+evidence|photo\s+evidence\s+for|view\s+evidence/i.test(text)
  ) {
    return 'repair_evidence_inspection';
  }

  // 18. Supervisor / Authority / Admin: Verification Queue
  if (
    /verification\s+queue|awaiting\s+(supervisor\s+)?verification|pending\s+(supervisor\s+)?verification|which\s+repairs\s+are\s+awaiting|which\s+repairs|awaiting\s+review|pending\s+review|ask\s+for\s+the\s+verification\s+queue/i.test(text)
  ) {
    return 'pending_verification';
  }

  // 19. Supervisor / Authority / Admin: Work Requiring Escalation
  if (
    /which.*(work|order).*escalat|requires?\s+(operational\s+)?escalat|overdue\s+work\s+and\s+rework|escalat/i.test(text)
  ) {
    return 'escalation_overview';
  }

  // 20. Admin: Worker Onboarding & Approval Queue Management
  if (
    /worker\s+management|user\s+management|worker\s+registrations?|pending\s+worker\s+approvals?|worker\s+roster|field\s+worker\s+onboarding|test\s+user\/worker\s+administration/i.test(text)
  ) {
    return 'admin_worker_management';
  }

  // 21. Supervisor / Authority / Admin: Specific Incident Status & Lifecycle Inspection
  if (/inc-\d{4}-\d+/i.test(text) || /incident\s+lifecycle|status\s+and\s+lifecycle\s+of\s+incident/i.test(text)) {
    return 'incident_lifecycle';
  }

  // 22. Admin: System-Wide Municipal Summary
  if (
    /system-wide\s+summary|system\s+summary|city-wide\s+summary|municipal\s+overview|city-level\s+summary|ask\s+for\s+a\s+system-wide\s+summary/i.test(text)
  ) {
    return 'admin_system_overview';
  }

  // 22. Supervisor / Authority / Admin: Controlled Action Proposals
  if (
    /action\s+proposals?|approval\s+status|controlled\s+actions?|propose\s+action/i.test(text)
  ) {
    return 'action_proposals';
  }

  // 23. Supervisor / Authority / Admin: Rework Cases & Rates
  if (
    /unaddressed\s+rework|rework\s+cases|rework\s+rate|rework\s+count|needing\s+escalation/i.test(text)
  ) {
    return 'rework_cases';
  }

  // 24. Supervisor / Authority / Admin: Completion Rate & Operational Metrics
  if (
    /department\s+completion\s+rate|completion\s+rate|completion\s+metrics|operational\s+metrics|lifecycle\s+and\s+completion\s+statistics/i.test(text)
  ) {
    return 'completion_metrics';
  }

  // 25. Supervisor / Authority / Admin: Department Workload & Backlog
  if (
    /department\s+backlog|active\s+backlog|overdue\s+work\s+orders?|overdue\s+orders?|active\s+department\s+backlog|operational\s+summary|active\s+work\s+orders?|request\s+a\s+department\s+backlog\s+summary/i.test(text)
  ) {
    return 'department_backlog';
  }

  // 26. Citizen: Specific or Recent Report Status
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

  if (['supervisor', 'authority'].includes(role) && /backlog|workload|summary|status|orders|operations/i.test(text)) {
    return 'department_backlog';
  }

  if (role === 'admin' && /system|city|operations|summary/i.test(text)) {
    return 'admin_system_overview';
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
  // Non-officers attempting to access privileged operational analytics or action blueprints
  const officerIntents = [
    'department_backlog',
    'pending_verification',
    'rework_cases',
    'completion_metrics',
    'action_proposals',
    'repair_evidence_inspection',
    'escalation_overview',
    'admin_system_overview',
    'admin_worker_management'
  ];

  if (officerIntents.includes(resolvedIntent)) {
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
  const workerIntents = [
    'worker_tasks',
    'worker_prioritization',
    'worker_task_location',
    'worker_completed_review',
    'worker_verification_code',
    'worker_evidence',
    'materials_help',
    'rework_instructions'
  ];

  if (workerIntents.includes(resolvedIntent)) {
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

  // Authority department-level boundary check
  if (user.role === 'authority' && user.department) {
    const incMatch = message.match(/INC-\d{4}-\d+/i);
    if (incMatch) {
      const targetIncRef = incMatch[0].toUpperCase();
      const incDoc = await Incident.findOne({ referenceId: targetIncRef }).select('assignedDepartment referenceId').lean();
      if (incDoc && incDoc.assignedDepartment && incDoc.assignedDepartment.trim().toLowerCase() !== user.department.trim().toLowerCase()) {
        directAnswer = `Access Denied: Incident ${targetIncRef} belongs to the '${incDoc.assignedDepartment}' department. You are only authorized to access records within '${user.department}'.`;
        verifiedFacts.push(`Department Boundary: Access restricted to ${user.department} records.`);
        recommendations.push(`Switch your dashboard filter to ${user.department} or consult city administration for cross-department oversight.`);
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }
    }
  }

  // ============================================================================
  // 2. CITIZEN INTENTS
  // ============================================================================
  if (resolvedIntent === 'resolution_distinction') {
    directAnswer =
      'Field work completion and official municipal resolution are distinct lifecycle stages. When a field crew marks a work order completed, the physical site work is finished, but the report remains open until a department supervisor reviews and verifies the photographic evidence. Only after supervisor verification (and your final confirmation) is the report officially resolved.';
    verifiedFacts.push('Stage 1: Work Completed — Field crew finishes physical work and uploads repair evidence.');
    verifiedFacts.push('Stage 2: Supervisor Verified — Supervisor audits before/after photos and inspects technical compliance.');
    verifiedFacts.push('Stage 3: Citizen Closed — Reporting citizen confirms repair satisfaction or dispute window expires.');
    verifiedFacts.push('Status Invariant: Work-completed status does NOT mean official resolution.');
    recommendations.push('You will receive a notification as soon as the supervisor verifies the repair.');
    actionSuggestions.push({
      type: 'link',
      label: 'View My Reports',
      url: '/reports'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'intake_delay_explanation') {
    directAnswer =
      'When a civic report is submitted, it enters the municipal intake and triage queue. Department coordinators and automated spatial triage inspect the report to verify municipal jurisdiction, validate category tagging, and check for duplicate reports on the same infrastructure defect before dispatching field crews.';
    verifiedFacts.push('Triage & Assignment Protocol: Reports undergo spatial clustering and duplicate correlation upon submission.');
    verifiedFacts.push('Dispatch Prerequisite: Work orders are dispatched once an incident cluster is formed and crew availability is confirmed.');
    verifiedFacts.push('Status Hierarchy: Submitted reports show "Under Review" until linked to an active department incident.');
    recommendations.push('Check back on your report timeline for live assignment updates.');
    actionSuggestions.push({
      type: 'link',
      label: 'View My Reports',
      url: '/reports'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'citizen_repair_confirmation') {
    directAnswer =
      'Once a supervisor officially verifies a field repair, you can confirm the resolution directly on your Report Detail page. You can inspect the verified before-and-after photos, provide a satisfaction rating (1 to 5 stars), and submit feedback or dispute the repair if the issue persists.';
    verifiedFacts.push('Citizen Confirmation Authority: Citizen confirmation is available on the Report Detail page after supervisor verification.');
    verifiedFacts.push('1-5 Star Satisfaction Rating: Citizens can submit a 1-5 star satisfaction rating and feedback comments.');
    verifiedFacts.push('Dispute Right: If the defect is not resolved to standard, you can dispute the resolution to trigger a rework cycle.');
    recommendations.push('Open your report page to inspect the before-and-after photo evidence.');
    actionSuggestions.push({
      type: 'link',
      label: 'View My Reports',
      url: '/reports'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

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
      'CivicSense enforces a structured, multi-tier verification process before any grievance is marked officially resolved, ensuring transparency and accountability. If a supervisor rejects a repair, the work order is automatically returned to the field crew with specific rejection notes for a mandatory rework cycle.';
    verifiedFacts.push('Supervisor Photo Verification: Authorized supervisors inspect photographic evidence for technical compliance.');
    verifiedFacts.push('Rework Cycle Protocol: Rejection returns the work order to the field crew for a mandatory rework cycle.');
    verifiedFacts.push('Stage 1 — Field Completion: The assigned field worker uploads verifiable after-repair photographic evidence showing the remediated site.');
    verifiedFacts.push('Stage 2 — Supervisor Verification: An authorized supervisor inspects the evidence, assisted by multimodal AI perception that audits visual plausibility.');
    verifiedFacts.push('Stage 3 — Citizen Confirmation: Once supervisor verification passes, the reporting citizen confirms closure on their portal.');
    verifiedFacts.push('Supervisor Rejection: If evidence is insufficient, supervisor rejects resolution and dispatches crew for rework.');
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
      'If a repaired issue returns, is incomplete, or fails shortly after work is completed, CivicSense provides an official re-investigation, rework, and dispute workflow. Citizens can reopen or dispute the repair directly from their report page within the confirmation window.';
    verifiedFacts.push('Citizen Feedback & Reopening Window: Citizens can click "Dispute Repair" on their report page within the confirmation window to return the ticket for mandatory rework.');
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
      actionSuggestions.push({
        type: 'link',
        label: 'View My Reports',
        url: '/reports'
      });
    }

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  // ============================================================================
  // 3. FIELD WORKER INTENTS
  // ============================================================================
  if (resolvedIntent === 'worker_verification_code' && user.role === 'field_worker') {
    directAnswer =
      'CivicSense does not use SMS passcodes, numeric verification codes, or worker secret pins for field repair completion. Repair sign-off is completed through digital evidence verification: you submit before-and-after photos, the supervisor approves the resolution, and the citizen confirms the repair on their portal.';
    verifiedFacts.push('No SMS Verification Code: CivicSense never issues or requires numeric SMS codes for field work completion.');
    verifiedFacts.push('Evidence-Based Verification: Resolutions require Before/After photo evidence audited by supervisors.');
    verifiedFacts.push('Citizen Confirmation: Citizens confirm repairs directly via their authenticated portal dashboard.');
    recommendations.push('Never ask citizens for an SMS confirmation code or password.');
    actionSuggestions.push({
      type: 'link',
      label: 'View Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_completed_review' && user.role === 'field_worker') {
    const completedTasks = await Assignment.find({
      assignedWorkerId: user._id,
      status: 'work_completed'
    })
      .populate('incidentId', 'title referenceId location.address')
      .sort({ completedAt: -1, updatedAt: -1 })
      .lean();

    directAnswer =
      'When you mark a work order completed, your physical repair work is recorded, but the task remains in "WORK_COMPLETED" status while awaiting supervisor photo audit and verification before official closure. It has not been reopened; it is pending supervisor review.';
    verifiedFacts.push('Lifecycle Policy: "WORK_COMPLETED" assignments remain active in the review pipeline until supervisor verification.');

    if (completedTasks.length === 0) {
      verifiedFacts.push('Zero work orders currently awaiting supervisor verification under your profile.');
      recommendations.push('All your completed assignments have either been supervisor-verified or you have no completed submissions.');
    } else {
      directAnswer += ` You currently have ${completedTasks.length} task(s) awaiting supervisor review:`;
      completedTasks.forEach((t) => {
        const compDate = t.completedAt || t.updatedAt;
        const dateStr = compDate ? new Date(compDate).toLocaleDateString() : 'Recently';
        verifiedFacts.push(
          `Work Order ${t.assignmentReferenceId}: Completed on ${dateStr} — Awaiting supervisor verification (${t.incidentId?.title || 'Site repair'}).`
        );
      });
      recommendations.push('Supervisors review photo evidence within standard operating hours. You do not need to resubmit.');
    }

    actionSuggestions.push({
      type: 'link',
      label: 'Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_prioritization' && user.role === 'field_worker') {
    const activeTasks = await Assignment.find({
      assignedWorkerId: user._id,
      status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
    })
      .populate('incidentId', 'title priority location.address')
      .lean();

    if (activeTasks.length === 0) {
      directAnswer = 'You currently have no active work orders requiring prioritization.';
      verifiedFacts.push('Zero pending or in-progress assignments assigned to your profile.');
      recommendations.push('Check back with your dispatch supervisor for new municipal work orders.');
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    const priorityWeights = { critical: 4, high: 3, medium: 2, low: 1 };
    const sortedTasks = [...activeTasks].sort((a, b) => {
      // 1. Rework precedence
      const aRework = a.status === 'rework_required' ? 1 : 0;
      const bRework = b.status === 'rework_required' ? 1 : 0;
      if (aRework !== bRework) return bRework - aRework;

      // 2. Priority severity
      const pA = priorityWeights[a.priority?.toLowerCase()] || 2;
      const pB = priorityWeights[b.priority?.toLowerCase()] || 2;
      if (pA !== pB) return pB - pA;

      // 3. Earliest due date
      const dateA = a.dueDate ? new Date(a.dueDate).getTime() : Infinity;
      const dateB = b.dueDate ? new Date(b.dueDate).getTime() : Infinity;
      return dateA - dateB;
    });

    const topTask = sortedTasks[0];
    const topDueStr = topTask.dueDate ? new Date(topTask.dueDate).toLocaleDateString() : 'No deadline specified';
    directAnswer = `Based on deterministic priority ranking, your highest priority assignment to prioritize is Work Order ${topTask.assignmentReferenceId} (${topTask.department}) with ${topTask.priority.toUpperCase()} priority, due on ${topDueStr}.`;

    verifiedFacts.push(
      'Priority Ranking Rule: Critical/High severity safety hazards take immediate precedence. Rework orders take precedence over routine new work. Earliest deadline breaks ties.'
    );
    verifiedFacts.push(
      'Overlapping Deadlines Rule: When two tasks share the same target deadline, higher severity (Critical > High > Medium > Low) takes precedence.'
    );

    sortedTasks.forEach((t, idx) => {
      const dueStr = t.dueDate ? new Date(t.dueDate).toLocaleDateString() : 'No deadline';
      verifiedFacts.push(
        `Priority Rank ${idx + 1}: Work Order ${t.assignmentReferenceId} (${t.priority.toUpperCase()}) - Status ${t.status.toUpperCase()}, Due: ${dueStr} (${t.incidentId?.title || 'Site defect'})`
      );
    });

    recommendations.push(`Begin work on ${topTask.assignmentReferenceId} first, taking mandatory before photos upon arrival.`);
    actionSuggestions.push({
      type: 'link',
      label: `Open ${topTask.assignmentReferenceId}`,
      url: `/field/tasks/${topTask._id}`
    });

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_task_location' && user.role === 'field_worker') {
    const asgMatch = message.match(/ASG-\d{4}-\d+/i);
    const targetAsg = asgMatch ? asgMatch[0].toUpperCase() : null;

    let targetTask = null;
    if (targetAsg) {
      targetTask = await Assignment.findOne({ assignmentReferenceId: targetAsg, assignedWorkerId: user._id })
        .populate('incidentId')
        .lean();

      if (!targetTask) {
        const existsElsewhere = await Assignment.exists({ assignmentReferenceId: targetAsg });
        if (existsElsewhere) {
          directAnswer = `Access Denied: Work order ${targetAsg} is assigned to another field crew. You can only inspect tasks assigned to your worker profile.`;
          verifiedFacts.push(`Task Isolation: Work order ${targetAsg} is not assigned to your account.`);
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        } else {
          directAnswer = `Work order ${targetAsg} was not found in municipal records.`;
          verifiedFacts.push(`Assignment Reference: ${targetAsg} not found in database.`);
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      }
    } else {
      targetTask = await Assignment.findOne({
        assignedWorkerId: user._id,
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
      })
        .populate('incidentId')
        .sort({ updatedAt: -1 })
        .lean();
    }

    if (!targetTask) {
      directAnswer = 'You currently have no active work orders with location records.';
      verifiedFacts.push('Zero active assignments found under your worker profile.');
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    const inc = targetTask.incidentId;
    const address = inc?.location?.address;
    const lat = inc?.location?.coordinates?.latitude;
    const lng = inc?.location?.coordinates?.longitude;

    if (address) {
      directAnswer = `Location for Work Order ${targetTask.assignmentReferenceId}: ${address}.`;
      verifiedFacts.push(`Site Address: ${address}`);
      verifiedFacts.push(
        `GPS Coordinates: ${lat != null && lng != null ? `${lat}, ${lng}` : 'Not recorded or unavailable'}`
      );
      verifiedFacts.push(`Assigned Department: ${targetTask.department}`);
      verifiedFacts.push(`Incident Reference: ${inc?.referenceId || 'N/A'}`);

      if (lat != null && lng != null) {
        actionSuggestions.push({
          type: 'link',
          label: 'Open Navigation in Maps',
          url: `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
        });
      }
    } else {
      directAnswer = `Site location details are currently not recorded in municipal records for Work Order ${targetTask.assignmentReferenceId}. Consult your dispatch supervisor.`;
      verifiedFacts.push('Location Status: Site address not recorded in database.');
    }

    actionSuggestions.push({
      type: 'link',
      label: 'View Work Order',
      url: `/field/tasks/${targetTask._id}`
    });

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_evidence' && user.role === 'field_worker') {
    directAnswer =
      'Before marking any assigned work order completed, field workers must capture and submit before and after photo evidence demonstrating complete remediation.';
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
      // Include active tasks and recent work_completed tasks so workers can see their full assignment context,
      // while clearly indicating when a task is WORK_COMPLETED (Awaiting supervisor verification).
      tasks = await Assignment.find({
        assignedWorkerId: user._id,
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required', 'work_completed'] }
      })
        .sort({ updatedAt: -1 })
        .limit(5)
        .lean();
    }

    if (tasks.length === 0) {
      directAnswer = 'You currently have no active work orders assigned requiring field remediation.';
      verifiedFacts.push('Zero pending or in-progress assignments assigned to your profile.');
      recommendations.push('Check back with your dispatch supervisor for new municipal work orders.');
    } else {
      directAnswer = `Here are your currently assigned active field work orders:`;
      tasks.forEach((t) => {
        const dueStr = t.dueDate ? new Date(t.dueDate).toLocaleDateString() : 'No deadline specified';
        const statusLabel = t.status === 'work_completed'
          ? 'WORK_COMPLETED (Awaiting supervisor verification)'
          : t.status.toUpperCase();
        verifiedFacts.push(
          `Work Order ${t.assignmentReferenceId}: Status is ${statusLabel} (Dept: ${t.department}, Priority: ${t.priority.toUpperCase()}, Deadline: ${dueStr})`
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

    // A. Completed Repair Evidence Inspection
    if (resolvedIntent === 'repair_evidence_inspection') {
      const asgMatch = message.match(/ASG-\d{4}-\d+/i);
      const incMatch = message.match(/INC-\d{4}-\d+/i);
      const targetRef = asgMatch ? asgMatch[0].toUpperCase() : incMatch ? incMatch[0].toUpperCase() : null;

      let resolutionDoc = null;
      if (targetRef) {
        if (targetRef.startsWith('ASG')) {
          const asgDoc = await Assignment.findOne({ assignmentReferenceId: targetRef }).lean();
          if (asgDoc) {
            resolutionDoc = await Resolution.findOne({ assignmentId: asgDoc._id })
              .populate('assignmentId')
              .populate('incidentId')
              .lean();
          }
        } else {
          const incDoc = await Incident.findOne({ referenceId: targetRef }).lean();
          if (incDoc) {
            resolutionDoc = await Resolution.findOne({ incidentId: incDoc._id })
              .populate('assignmentId')
              .populate('incidentId')
              .lean();
          }
        }
      } else {
        const query = { verificationStatus: { $in: ['pending_supervisor', 'verified'] } };
        resolutionDoc = await Resolution.findOne(query)
          .sort({ updatedAt: -1 })
          .populate('assignmentId')
          .populate('incidentId')
          .lean();
      }

      if (!resolutionDoc) {
        directAnswer = 'No completed resolution evidence was found matching the specified reference in municipal records.';
        verifiedFacts.push('Evidence Audit: Zero resolution records matching query.');
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }

      const beforeCount = resolutionDoc.currentSubmission?.beforeImages?.length || 0;
      const afterCount = resolutionDoc.currentSubmission?.afterImages?.length || 0;
      const aiPerception = resolutionDoc.currentSubmission?.aiVerificationAssistance;
      const asgRef = resolutionDoc.assignmentId?.assignmentReferenceId || 'Work Order';

      directAnswer = `Resolution Evidence for ${asgRef}: Contains ${beforeCount} Before photo(s) and ${afterCount} After photo(s) submitted for repair cycle ${resolutionDoc.currentSubmission?.cycle || 1}.`;
      verifiedFacts.push(`Target Work Order: ${asgRef} (${resolutionDoc.assignmentId?.department || 'General'})`);
      verifiedFacts.push(`Before Photos: ${beforeCount}, After Photos: ${afterCount}`);
      verifiedFacts.push(`Before Images: ${beforeCount} uploaded photo(s)`);
      verifiedFacts.push(`After Images: ${afterCount} uploaded photo(s)`);
      verifiedFacts.push(`Verification Status: ${resolutionDoc.verificationStatus.toUpperCase()}`);
      verifiedFacts.push(
        `AI Advisory Perception: ${aiPerception?.summary || (aiPerception?.isPlausibleFix ? 'Plausible repair detected' : 'Advisory evaluation pending')}`
      );
      if (aiPerception?.contradictionDetected) {
        verifiedFacts.push(`Visual Contradiction Flag: ${aiPerception.contradictionReason}`);
      }

      actionSuggestions.push({
        type: 'link',
        label: 'Inspect in Verification Queue',
        url: `/supervisor/verifications/${resolutionDoc._id}`
      });

      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // B. Verification Queue
    if (resolvedIntent === 'pending_verification') {
      const awaitingCount = overview.verificationAndClosure?.awaitingVerification || 0;
      directAnswer = `There are currently ${awaitingCount} repair resolution(s) awaiting supervisor verification in ${scopedDept || 'All Municipal Departments'}.`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Awaiting Supervisor Verification: ${awaitingCount} resolution(s)`);
      verifiedFacts.push(`Overall Municipal Rework Rate: ${overview.verificationAndClosure?.reworkRate ?? 0}%`);

      // Populate top pending queue items
      const pendingResolutions = await Resolution.find({ verificationStatus: 'pending_supervisor' })
        .sort({ createdAt: -1 })
        .limit(4)
        .populate('incidentId', 'referenceId title priority')
        .populate('assignmentId', 'assignmentReferenceId department')
        .populate('submittedBy', 'name workerId')
        .lean();

      if (pendingResolutions.length > 0) {
        pendingResolutions.forEach((r) => {
          const asgRef = r.assignmentId?.assignmentReferenceId || 'Work Order';
          const dept = r.assignmentId?.department || 'General';
          const workerName = r.submittedBy?.name || 'Field Worker';
          const subDate = new Date(r.createdAt).toLocaleDateString();
          verifiedFacts.push(`Queue Item ${asgRef} (${dept}): Submitted by ${workerName} on ${subDate} for incident ${r.incidentId?.referenceId || 'N/A'}`);
        });
      }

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

    // Specific Incident Status & Lifecycle Inspection
    if (resolvedIntent === 'incident_lifecycle') {
      const incMatch = message.match(/INC-\d{4}-\d+/i);
      const targetInc = incMatch ? incMatch[0].toUpperCase() : null;
      let query = targetInc ? { referenceId: targetInc } : {};

      // Scoped by department for supervisor and authority
      if (['supervisor', 'authority'].includes(user.role)) {
        const scopedDept = analyticsService.resolveDepartmentScope(user, context.department);
        if (scopedDept) query.assignedDepartment = scopedDept;
      }

      const incDoc = await Incident.findOne(query).lean();
      if (!incDoc) {
        directAnswer = targetInc
          ? `Incident ${targetInc} was not found or is outside your authorized department jurisdiction.`
          : 'Please specify a valid incident reference ID (e.g., INC-YYYY-NNNN).';
        verifiedFacts.push(`Incident Lookup: ${targetInc || 'None'} not accessible within department scope.`);
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }

      directAnswer = `Lifecycle Inspection for Incident ${incDoc.referenceId}: Status is ${incDoc.status.toUpperCase()}, Priority is ${incDoc.priority.toUpperCase()}, Assigned Department is ${incDoc.assignedDepartment || 'General'}.`;
      verifiedFacts.push(`Incident Reference: ${incDoc.referenceId}`);
      verifiedFacts.push(`Operations Status: ${incDoc.status.toUpperCase()}`);
      verifiedFacts.push(`Assigned Department: ${incDoc.assignedDepartment || 'General'}`);
      verifiedFacts.push(`Department: ${incDoc.assignedDepartment || 'General'}`);
      verifiedFacts.push(`Priority: ${incDoc.priority.toUpperCase()}`);
      if (incDoc.location?.address) {
        verifiedFacts.push(`Location: ${incDoc.location.address}`);
      }

      const linkedAssignments = await Assignment.find({ incidentId: incDoc._id })
        .select('assignmentReferenceId status priority dueDate assignedWorkerId')
        .populate('assignedWorkerId', 'name workerId')
        .lean();
      if (linkedAssignments.length > 0) {
        linkedAssignments.forEach((asg) => {
          const workerName = asg.assignedWorkerId?.name || 'Unassigned';
          verifiedFacts.push(`Work Order ${asg.assignmentReferenceId}: ${asg.status.toUpperCase()} (Worker: ${workerName})`);
        });
      }

      recommendations.push('Track related work orders and audit resolution evidence before sign-off.');
      actionSuggestions.push({
        type: 'link',
        label: 'View Incident Details',
        url: `/incidents/${incDoc._id}`
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // C. Escalation Overview
    if (resolvedIntent === 'escalation_overview') {
      const overdueCount = overview.workload?.overdueActive || 0;
      const reworkCount = overview.verificationAndClosure?.reworkCount || 0;

      directAnswer = `Escalation Review for ${scopedDept || 'All Departments'}: There are ${overdueCount} overdue work order(s) and ${reworkCount} active rework case(s) requiring operational attention.`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Department: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Overdue Work Orders: ${overdueCount} past target SLA deadline`);
      verifiedFacts.push(`Unaddressed Rework Cases: ${reworkCount} case(s)`);

      const overdueAssignments = await Assignment.find({
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
        dueDate: { $lt: new Date() }
      })
        .limit(3)
        .populate('assignedWorkerId', 'name')
        .lean();

      if (overdueAssignments.length > 0) {
        overdueAssignments.forEach((a) => {
          const worker = a.assignedWorkerId?.name || 'Unassigned';
          verifiedFacts.push(`Overdue Assignment ${a.assignmentReferenceId} (${a.department}): Assigned to ${worker}, Due: ${new Date(a.dueDate).toLocaleDateString()}`);
        });
      }

      recommendations.push('Prepare secondary dispatch or escalate priority for critical overdue work.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operations Dashboard',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // D. Admin Worker Management
    if (resolvedIntent === 'admin_worker_management' && user.role === 'admin') {
      const approvedCount = await User.countDocuments({ role: 'field_worker', approvalStatus: 'approved' });
      const pendingCount = await User.countDocuments({ role: 'field_worker', approvalStatus: 'pending' });
      const suspendedCount = await User.countDocuments({ role: 'field_worker', approvalStatus: 'suspended' });

      directAnswer = `Field Worker Administration Summary: ${approvedCount} approved active field worker(s), ${pendingCount} pending application(s), and ${suspendedCount} suspended account(s).`;
      verifiedFacts.push(`Active Approved Workers: ${approvedCount}`);
      verifiedFacts.push(`Pending Worker Applications: ${pendingCount}`);
      verifiedFacts.push(`Suspended Workers: ${suspendedCount}`);

      if (pendingCount > 0) {
        recommendations.push(`Review ${pendingCount} pending field worker application(s) in the Worker Approval Queue.`);
        actionSuggestions.push({
          type: 'link',
          label: 'Worker Approval Queue',
          url: '/admin/workers'
        });
      }

      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // E. Admin System Overview
    if (resolvedIntent === 'admin_system_overview' && user.role === 'admin') {
      const totalIncidents = await Incident.countDocuments();
      const openIncidents = await Incident.countDocuments({ status: { $ne: 'closed' } });
      const totalWorkers = await User.countDocuments({ role: 'field_worker', approvalStatus: 'approved' });
      const pendingProposals = await ActionProposal.countDocuments({ status: 'pending_approval' });
      const reworkRate = overview.verificationAndClosure?.reworkRate ?? 0;

      directAnswer = `Citywide Municipal Operations Summary across all departments:`;
      verifiedFacts.push(`Scope: All Municipal Departments`);
      verifiedFacts.push(`Department Scope: All Municipal Departments`);
      verifiedFacts.push(`Total Registered Incidents: ${totalIncidents} (${openIncidents} active/open)`);
      verifiedFacts.push(`Authorized Field Crew: ${totalWorkers} active workers`);
      verifiedFacts.push(`Pending Action Proposals: ${pendingProposals} awaiting review`);
      verifiedFacts.push(`Municipal Rework Rate: ${reworkRate}%`);
      verifiedFacts.push(`Citywide Backlog: ${overview.workload?.activeAssignments || 0} active work orders`);
      verifiedFacts.push(`Separation of Duties: Administrative override enabled with full audit logging`);

      recommendations.push('Inspect city-level hotspot clusters or review pending controlled action proposals.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operations Dashboard',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // F. Rework Cases
    if (resolvedIntent === 'rework_cases') {
      const reworkCount = overview.verificationAndClosure?.reworkCount || 0;
      const reworkRate = overview.verificationAndClosure?.reworkRate || 0;
      directAnswer = `Rework Analysis: There are ${reworkCount} documented rework case(s) with an overall rework rate of ${reworkRate}% for ${scopedDept || 'All Departments'}.`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Department: ${scopedDept || 'All Municipal Departments'}`);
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

    // G. Completion Metrics
    if (resolvedIntent === 'completion_metrics') {
      const completedCount = overview.workload?.completedAssignments || 0;
      const avgHours = overview.efficiency?.avgCompletionHours;
      const avgRating = overview.efficiency?.avgCitizenRating;
      directAnswer = `Operational Performance Metrics for ${scopedDept || 'All Departments'} (Period: ${overview.period?.range || range}):`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Department: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Completion Rate: ${overview.verificationAndClosure?.completionRate ?? 0}%`);
      verifiedFacts.push(`Verified Closures: ${overview.verificationAndClosure?.citizenClosedCount ?? 0}`);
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

    // H. Action Proposals
    if (resolvedIntent === 'action_proposals') {
      const pendingCount = await ActionProposal.countDocuments({ status: 'pending_approval' });
      directAnswer =
        'Controlled Action Proposals allow supervisors and authorities to prepare high-impact municipal actions (worker dispatch, priority escalation, rework) subject to the two-person approval rule.';
      verifiedFacts.push('Two-Person Rule: Proposals cannot be approved by the proposer (except administrative overrides).');
      verifiedFacts.push('Separation of Duties: Supervisors cannot approve their own proposed action blueprints.');
      verifiedFacts.push(`Pending Proposals: ${pendingCount} proposal(s) currently awaiting peer review.`);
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
    verifiedFacts.push(`Department: ${scopedDept || 'All Municipal Departments'}`);
    verifiedFacts.push(`Active Backlog: ${activeBacklog} work order(s)`);
    verifiedFacts.push(`Overdue Work Orders: ${overdueCount} order(s) currently past deadline`);
    verifiedFacts.push(`Awaiting Supervisor Verification: ${overview.verificationAndClosure?.awaitingVerification ?? 0} resolution(s)`);
    verifiedFacts.push(`Municipal Rework Rate: ${overview.verificationAndClosure?.reworkRate ?? 0}%`);
    verifiedFacts.push(`Last Updated: ${overview.lastUpdated ? new Date(overview.lastUpdated).toLocaleTimeString() : 'Current'}`);
    verifiedFacts.push(`Data Quality: ${overview.dataQuality?.hasSufficientData ? 'Sufficient sample size' : 'Limited sample size (' + (overview.dataQuality?.sampleSize || 0) + ')'}`);

    actionSuggestions.push({
      type: 'link',
      label: 'Operations Dashboard',
      url: '/operations/dashboard'
    });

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
        'Is my report officially resolved once field work is completed?',
        'What should I do if a repaired defect returns?'
      ];
    case 'field_worker':
      return [
        'What are my active assigned tasks and deadlines?',
        'Which of my assigned tasks should be prioritized?',
        'Why does my completed task still appear active in review?',
        'What evidence is required before marking work completed?'
      ];
    case 'supervisor':
      return [
        'Summarize active department backlog and overdue work orders.',
        'Which repairs are currently awaiting supervisor verification?',
        'Show evidence associated with recent completed repairs.',
        'Are there any unaddressed rework cases needing escalation?'
      ];
    case 'authority':
      return [
        'What is our department backlog and overdue workload?',
        'Which department work orders require operational escalation?',
        'What is the department completion rate this month?',
        'Show department performance and rework trends.'
      ];
    case 'admin':
      return [
        'Provide a system-wide municipal summary across all departments.',
        'What is the status of field worker registrations and approvals?',
        'Which controlled action proposals are pending administrative review?',
        'What is the citywide rework rate and operational efficiency?'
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
