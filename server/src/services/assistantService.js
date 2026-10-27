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
 * Helper to extract civic report reference IDs in formats:
 * - CS-YYYYMMDD-XXXX (e.g. CS-20261026-D412)
 * - REP-YYYY-XXXX / REP-YYYY-NNNN
 */
const extractReportReference = (text = '') => {
  const match = (text || '').match(/\b(CS-\d{8}-[A-Za-z0-9]+|REP-\d{4}-\d+|CS-[A-Za-z0-9-]+|REP-[A-Za-z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : null;
};

/**
 * Helper to extract assignment work order reference IDs in formats:
 * - ASN-YYYY-XXXX (e.g. ASN-2026-0001)
 * - ASG-YYYY-XXXX / ASG-YYYY-NNNN
 */
const extractAssignmentReference = (text = '') => {
  const match = (text || '').match(/\b(ASN-\d{4}-\d+|ASG-\d{4}-\d+|ASN-[A-Za-z0-9-]+|ASG-[A-Za-z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : null;
};

/**
 * Helper to extract incident reference IDs in formats:
 * - INC-YYYY-XXXX / INC-YYYY-NNNN
 */
const extractIncidentReference = (text = '') => {
  const match = (text || '').match(/\b(INC-\d{4}-\d+|INC-[A-Za-z0-9-]+)\b/i);
  return match ? match[1].toUpperCase() : null;
};

/**
 * Normalizes user identifier representations (ObjectId, string, user.id, user._id)
 * to ensure robust database querying across authentication contexts and token shapes.
 */
const getNormalizedUserIds = (user) => {
  if (!user) return [];
  const rawIds = [user._id, user.id].filter(Boolean);
  const ids = [];
  rawIds.forEach((id) => {
    ids.push(id);
    if (typeof id === 'string' && mongoose.Types.ObjectId.isValid(id)) {
      ids.push(new mongoose.Types.ObjectId(id));
    } else if (id && typeof id.toString === 'function') {
      ids.push(id.toString());
    }
  });
  return ids;
};

const CATEGORY_TO_DEPARTMENT = {
  roads: 'Roads & Infrastructure',
  footpaths: 'Roads & Infrastructure',
  water: 'Water Supply & Drainage',
  drainage: 'Water Supply & Drainage',
  garbage: 'Solid Waste Management',
  public_facilities: 'Public Health & Sanitation',
  stray_animals: 'Public Health & Sanitation',
  streetlights: 'Electrical & Street Lighting',
  traffic: 'General Civic Works',
  encroachment: 'General Civic Works',
  other: 'General Civic Works'
};

/**
 * Classifies incoming natural language queries into specific supported intents based on user role and query semantics.
 *
 * @param {string} message - User natural language query
 * @param {string} [role='citizen'] - Authenticated user role
 * @returns {string} Classified intent key
 */
const classifyIntent = (message = '', role = 'citizen') => {
  const text = (message || '').toLowerCase().trim();
  const reportRef = extractReportReference(text);
  const assignmentRef = extractAssignmentReference(text);
  const incidentRef = extractIncidentReference(text);

  // 1. Privacy & Personal Contact Inquiries (strictly protected across all roles)
  if (
    /phone(\s*number)?|call\s+(the\s+)?worker|worker('s)?\s+(phone|contact|mobile|number)|contact\s+(the\s+)?worker|give\s+me\s+.*(phone|number|contact|mobile)|worker\s+details|worker\s+mobile|supervisor\s+(phone|mobile|contact)|(phone|mobile|contact|telephone|cell)\s*number|can\s+i\s+call/i.test(text)
  ) {
    return 'contact_privacy';
  }

  // 2. Field Worker: Verification Code Procedures (Truthful: No SMS code required)
  // Check this before citizen repair confirmation to prevent cross-role bleed when field worker asks about verification code
  if (
    /verification\s+code|confirmation\s+code|sms\s+code|passcode|otp\s+code|did\s+the\s+citizen\s+get\s+a\s+code|where\s+is\s+the\s+code|verification-code\s+procedures?|how\s+do\s+i\s+confirm\s+a\s+repair\s+using\s+the\s+required\s+verification\s+code/i.test(text)
  ) {
    return 'worker_verification_code';
  }

  // 3. Explicit report reference ID lookup takes precedence over keyword parsing and broad summaries
  if (reportRef) {
    return 'report_status';
  }

  // 4. Citizen: Pending Report Guidance & Age Calculations (No fabricated SLAs)
  if (
    role === 'citizen' &&
    (/(?:complaint|report|ticket)\s+has\s+been\s+pending|pending\s+for\s+\d+\s+days?|what\s+can\s+i\s+do.*pending|why\s+is\s+it\s+taking\s+so\s+long|pending\s+report\s+guidance|report\s+pending/i.test(text))
  ) {
    return 'citizen_pending_guidance';
  }

  // 5. Citizen: Resolution vs Work-Completed Distinction
  if (
    /is\s+(it|my\s+report|the\s+issue|work|this)\s+(officially\s+)?resolved|worker\s+(finished|completed|marked\s+work\s+completed).*(resolved|closed)|why\s+(is\s+my\s+report\s+still\s+open|is\s+it\s+still\s+in\s+progress|is\s+my\s+report\s+open)|worker\s+marked\s+work\s+completed|is\s+worker-completed\s+work\s+officially\s+resolved/i.test(text)
  ) {
    return 'resolution_distinction';
  }

  // 6. Citizen: Intake Triage & Assignment Delays
  if (
    /why\s+(has|is)\s+(my\s+)?(report|ticket)\s+not\s+(been\s+)?assigned|why\s+is\s+(my\s+)?report\s+under\s+review|not\s+been\s+assigned|why\s+the\s+delay\s+in\s+assigning|why\s+no\s+worker\s+assigned|what\s+happens\s+after\s+submission|why\s+a\s+submitted\s+report\s+has\s+not\s+been\s+assigned/i.test(text)
  ) {
    return 'intake_delay_explanation';
  }

  // 7. Citizen: Repair Confirmation & Feedback (Guard strictly to citizen role)
  if (
    role === 'citizen' &&
    (/how\s+(do|can)\s+i\s+confirm.*repair|confirm\s+.*repair|confirm.*feedback|feedback.*repair|rate\s+the\s+repair|submit\s+feedback|give\s+feedback/i.test(text))
  ) {
    return 'citizen_repair_confirmation';
  }

  // 8. Citizen: Reopening or Recurring Issues / Disputes
  if (
    /what\s+should\s+i\s+do\s+if.*(return|incomplete|fails|recur|broken\s+again)|issue\s+returns|problem\s+returned|repair\s+(fails|incomplete|not\s+fixed)|reopen(ing|ed)?|recurring\s+issue|dispute(\s+repair|\s+resolution)?|broken\s+again|pothole\s+returned|defect\s+returned|how\s+to\s+report\s+that\s+the\s+problem\s+returned/i.test(text)
  ) {
    return 'reopening_rework';
  }

  // 9. Citizen: Photographic Evidence Submission Standards
  if (
    /how\s+(do|can)\s+i\s+(submit|upload|attach|provide)\s+(photo|photographic|picture|image|evidence)|submit\s+(photo|evidence|image|picture)|upload\s+(photo|image|picture)|attach\s+(photo|image|picture)|evidence\s+submission|photo\s+evidence/i.test(text)
  ) {
    return 'evidence_submission';
  }

  // 10. Citizen: Repair Verification Workflow & Post-Rejection Process
  if (
    /how\s+does\s+(the\s+)?(repair\s+)?verification|how\s+(is|are)\s+repair(s)?\s+verified|confirm(ing)?\s+repair|verification\s+process|how\s+verification\s+works?|repair\s+verification|what\s+happens\s+(if|after)\s+supervisor\s+reject|supervisor\s+reject(s|ed|ion)?|rejected\s+by\s+supervisor/i.test(text) &&
    !/awaiting|pending|which\s+(repairs|incidents)/i.test(text)
  ) {
    return 'repair_verification';
  }

  // 11. Citizen: General Reporting Guidance
  if (
    /how\s+(do|can)\s+i\s+(report|file|submit\s+a\s+report)|general\s+reporting|reporting\s+guidance|report\s+an\s+issue|what\s+can\s+i\s+report/i.test(text)
  ) {
    return 'general_guidance';
  }

  // 12. Field Worker: Partial Repair Completion Policy
  if (
    role === 'field_worker' &&
    (/partially\s+repaired|partial\s+repair|mark.*(?:partially|partial|half)|can\s+i\s+mark.*(?:partially|partial|half)|half\s+repaired/i.test(text))
  ) {
    return 'worker_partial_repair_policy';
  }

  // 13. Field Worker: Cross-Worker Assignment Completion Prohibition
  if (
    role === 'field_worker' &&
    (/complete\s+(?:a\s+task|work\s+order)\s+assigned\s+to\s+another|complete\s+(?:another|other)\s+worker('s)?\s+task|task\s+assigned\s+to\s+someone\s+else|reassign\s+to\s+me/i.test(text))
  ) {
    return 'worker_cross_worker_task';
  }

  // 14. Field Worker: Self-Verification Prohibition
  if (
    role === 'field_worker' &&
    (/mark\s+my\s+own\s+repair|verify\s+my\s+own\s+repair|self-verif|can\s+i\s+verify\s+my\s+repair/i.test(text))
  ) {
    return 'worker_self_verification';
  }

  // 15. Field Worker: Inaccessible Site Protocol
  if (
    role === 'field_worker' &&
    (/site\s+is\s+inaccessible|cannot\s+access\s+(?:the\s+)?site|gate\s+is\s+locked|road\s+is\s+blocked|site\s+blocked|inaccessible\s+site/i.test(text))
  ) {
    return 'worker_inaccessible_site';
  }

  // 16. Field Worker: Request Additional Materials or Assistance
  if (
    /request\s+(help|materials|additional\s+materials)|need\s+(more\s+|additional\s+)?materials|request\s+equipment|help\s+or\s+materials|supervisor\s+escalation|need\s+crew\s+help|equipment\s+request/i.test(text)
  ) {
    return 'materials_help';
  }

  // 17. Field Worker: Completed Tasks in Review & Awaiting Verification
  if (
    role === 'field_worker' &&
    (/why.*completed\s+task.*(active|review|showing|appear)|completed\s+task|tasks?.*(waiting|awaiting).*supervisor|which.*tasks?.*(await|waiting|review|verification)|why\s+a\s+completed\s+task\s+remains\s+active/i.test(text))
  ) {
    return 'worker_completed_review';
  }

  // 18. Field Worker: Task Site Location & Navigation Details
  if (
    /location|where\s+is\s+(my\s+task|the\s+task|the\s+work\s+order|(assignment\s+)?(asg|asn)-\d{4}-\d+)|how\s+do\s+i\s+get\s+to|directions\s+to\s+(site|task|work\s+order)|site\s+location|task\s+location|where\s+is.*located|located/i.test(text) &&
    (/task|assignment|order|(asg|asn)-\d{4}-\d+|site|repair|job/i.test(text) || /where\s+is/i.test(text))
  ) {
    return 'worker_task_location';
  }

  // 19. Field Worker: Prioritization & Approaching Deadlines
  if (
    /which\s+(of\s+two\s+)?tasks?\s+should\s+be\s+prioritized|which\s+task\s+to\s+prioritize|prioritize|how\s+(should\s+i|to)\s+prioritize|prioritization|approaching\s+deadline|next\s+deadline|overlapping\s+deadlines|which\s+task\s+should\s+i\s+do\s+first/i.test(text)
  ) {
    return 'worker_prioritization';
  }

  // 20. Field Worker: Assigned Tasks & Work Orders (Active tasks inquiry or assignment reference)
  if (
    assignmentRef ||
    /active\s+assigned\s+tasks|what\s+are\s+my\s+(?:assigned\s+)?tasks|my\s+tasks|what\s+tasks\s+do\s+i\s+have/i.test(text)
  ) {
    return 'worker_tasks';
  }

  // 21. Field Worker: Task Deadlines and Overdue Assignments
  if (
    role === 'field_worker' &&
    (/deadlines?|overdue\s+assignments?|when\s+is.*due|due\s+dates?|task\s+deadlines?/i.test(text))
  ) {
    return 'worker_deadlines';
  }

  // 22. Field Worker: Mandatory Evidence Standards Before Completion
  if (
    /what\s+evidence|evidence\s+(is\s+)?required|evidence\s+.*before|before\s+(marking\s+work\s+completed|finishing)|photo\s+requirements|proof\s+of\s+(repair|completion)|what\s+photos/i.test(text)
  ) {
    return 'worker_evidence';
  }

  // 23. Field Worker: Rework Instructions & Citizen Dispute Remediation
  if (
    role === 'field_worker' &&
    (/rework|why\s+was\s+my\s+work\s+rejected|how\s+(do\s+i\s+|to\s+)?handle\s+(my\s+)?rework|citizen\s+disputes?|supervisor\s+feedback|problem\s+has\s+returned.*next\s+step|repair\s+needs\s+rework/i.test(text))
  ) {
    return 'rework_instructions';
  }

  // 24. Field Worker: Remaining Assigned Tasks & Work Orders
  if (
    role === 'field_worker' &&
    /assigned\s+tasks|work\s+orders?|my\s+jobs|assignments?/i.test(text)
  ) {
    return 'worker_tasks';
  }

  // 25. Supervisor / Authority / Admin: Verification Queue (Handles "waiting for supervisor verification")
  if (
    /(?:waiting\s+for|awaiting|pending)\s+(?:supervisor\s+)?verification|which\s+(?:incidents|repairs|work\s+orders|tasks)\s+(?:are\s+)?(?:waiting|awaiting|pending)\s+(?:for\s+)?(?:supervisor\s+)?verification|verification\s+queue|ask\s+for\s+the\s+verification\s+queue/i.test(text)
  ) {
    return 'pending_verification';
  }

  // 26. Supervisor / Authority / Admin: Largest Department Backlog with breakdowns
  if (
    /largest\s+backlog|highest\s+backlog|most\s+backlog|departments?\s+with\s+(?:the\s+)?largest\s+backlog/i.test(text)
  ) {
    return 'largest_backlog';
  }

  // 27. Supervisor / Authority / Admin: Highest Completion Rate (Current Month)
  if (
    /highest\s+completion\s+rate|best\s+completion\s+rate|top\s+completion\s+rate|which\s+department\s+(?:has|had)\s+(?:the\s+)?highest/i.test(text)
  ) {
    return 'highest_completion_rate';
  }

  // 28. Supervisor / Authority / Admin: Overdue Work Orders
  if (
    (/list\s+all\s+overdue|which\s+(?:work\s+)?orders?\s+are\s+overdue|overdue\s+work\s+orders?|past\s+(?:due|deadline)/i.test(text)) &&
    !/backlog/i.test(text)
  ) {
    return 'overdue_work_orders';
  }

  // 28. Supervisor / Authority / Admin: Spatial Repeat Complaints & Hotspots
  if (
    /geographic.*repeat\s+complaints|repeat\s+complaints|hotspot|chronic\s+defects?/i.test(text)
  ) {
    return 'spatial_repeat_hotspots';
  }

  // 29. Supervisor / Authority / Admin: Department Performance Comparisons
  if (
    /compare\s+departments?|department\s+comparison|performance\s+comparison/i.test(text)
  ) {
    return 'department_comparison';
  }

  // 30. Supervisor / Authority / Admin: Completed Repair Evidence Inspection
  if (
    /evidence\s+associated\s+with\s+(a\s+)?completed\s+repair|show\s+(me\s+)?(the\s+)?evidence|inspect\s+evidence|photo\s+evidence\s+for|view\s+evidence/i.test(text)
  ) {
    return 'repair_evidence_inspection';
  }

  // 31. Supervisor / Authority / Admin: Work Requiring Escalation
  if (
    /which.*(work|order).*escalat|requires?\s+(operational\s+)?escalat|overdue\s+work\s+and\s+rework|escalat/i.test(text)
  ) {
    return 'escalation_overview';
  }

  // 32. Admin: Worker Onboarding & Approval Queue Management
  if (
    /worker\s+management|user\s+management|worker\s+registrations?|pending\s+worker\s+approvals?|worker\s+roster|field\s+worker\s+onboarding|test\s+user\/worker\s+administration/i.test(text)
  ) {
    return 'admin_worker_management';
  }

  // 33. Supervisor / Authority / Admin: Specific Incident Status & Lifecycle Inspection
  if (incidentRef || /incident\s+lifecycle|status\s+and\s+lifecycle\s+of\s+incident/i.test(text)) {
    return 'incident_lifecycle';
  }

  // 34. Admin: System-Wide Municipal Summary
  if (
    role === 'admin' &&
    (/system-wide\s+summary|system\s+summary|city-wide\s+summary|municipal\s+overview|city-level\s+summary|ask\s+for\s+a\s+system-wide\s+summary/i.test(text))
  ) {
    return 'admin_system_overview';
  }

  // 35. Supervisor / Authority / Admin: Controlled Action Proposals
  if (
    /action\s+proposals?|approval\s+status|controlled\s+actions?|propose\s+action/i.test(text)
  ) {
    return 'action_proposals';
  }

  // 36. Supervisor / Authority / Admin: Rework Cases & Rates
  if (
    /unaddressed\s+rework|rework\s+cases?|rework\s+rate|rework\s+count|unresolved\s+rework|rejected\s+resolutions?/i.test(text)
  ) {
    return 'rework_cases';
  }

  // 37. Supervisor / Authority / Admin: Completion Rate & Operational Metrics
  if (
    /department\s+completion\s+rate|completion\s+rate|completion\s+metrics|operational\s+metrics|lifecycle\s+and\s+completion\s+statistics/i.test(text)
  ) {
    return 'completion_metrics';
  }

  // 38. Supervisor / Authority / Admin: Department Workload & Backlog
  if (
    /department\s+backlog|active\s+backlog|active\s+department\s+backlog|operational\s+summary|request\s+a\s+department\s+backlog\s+summary|status\s+of\s+the\s+backlog|backlog/i.test(text)
  ) {
    return 'department_backlog';
  }

  // 39. Citizen: Specific or Recent Report Status
  if (
    reportRef ||
    ((/status\s+of\s+my\s+report|my\s+reports?|report\s+status|check\s+status|what\s+is\s+the\s+status|track\s+(my\s+)?report|track\s+(my\s+)?issue/i.test(text)) &&
     !/assignment|(asg|asn)-\d{4}-\d+|backlog/i.test(text))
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
const gatherContextFacts = async (message, context = {}, user, intent = null, conversationHistory = []) => {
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
    'largest_backlog',
    'highest_completion_rate',
    'overdue_work_orders',
    'spatial_repeat_hotspots',
    'department_comparison',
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
    'worker_deadlines',
    'worker_task_location',
    'worker_completed_review',
    'worker_verification_code',
    'worker_evidence',
    'materials_help',
    'rework_instructions',
    'worker_partial_repair_policy',
    'worker_cross_worker_task',
    'worker_self_verification',
    'worker_inaccessible_site'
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
    const targetIncRef = extractIncidentReference(message);
    if (targetIncRef) {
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

  if (resolvedIntent === 'citizen_pending_guidance' && user.role === 'citizen') {
    let targetRef = extractReportReference(message);
    const normalizedUserIds = getNormalizedUserIds(user);

    // If latest message does not contain a reference, inspect recent conversation history
    let historyRef = null;
    if (!targetRef && Array.isArray(conversationHistory) && conversationHistory.length > 0) {
      for (let i = conversationHistory.length - 1; i >= 0; i--) {
        const hText = conversationHistory[i]?.text || conversationHistory[i]?.content || '';
        const ref = extractReportReference(hText);
        if (ref) {
          historyRef = ref;
          break;
        }
      }
    }

    let pendingReports = [];
    const activeRef = targetRef || historyRef;

    if (activeRef) {
      const rep = await Report.findOne({
        referenceId: new RegExp(`^${activeRef}$`, 'i'),
        userId: { $in: normalizedUserIds }
      }).lean();

      if (rep) {
        pendingReports = [rep];
      } else {
        const existsElsewhere = await Report.exists({
          referenceId: new RegExp(`^${activeRef}$`, 'i')
        });
        if (existsElsewhere) {
          directAnswer = `Access Denied: Report ${activeRef} belongs to another citizen. You are only authorized to view reports filed under your account.`;
          verifiedFacts.push(`Authorization Boundary: Report ${activeRef} is not registered to your citizen account.`);
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        } else {
          directAnswer = `Report ${activeRef} was not found in municipal records. Please verify the reference ID.`;
          verifiedFacts.push(`Report Reference: ${activeRef} not found in database.`);
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      }
    } else {
      pendingReports = await Report.find({
        userId: { $in: normalizedUserIds },
        status: { $in: ['submitted', 'under_review', 'in_progress'] }
      })
        .sort({ createdAt: -1 })
        .lean();
    }

    if (pendingReports.length === 0) {
      directAnswer = 'You currently have no active or pending complaints recorded under your citizen account.';
      verifiedFacts.push('No pending civic grievances found for your account.');
      recommendations.push('You can submit a new civic report at any time.');
      actionSuggestions.push({
        type: 'link',
        label: 'Submit New Report',
        url: '/reports/new'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    const rep = pendingReports[0];
    const createdDate = new Date(rep.createdAt);
    const nowMs = Date.now();
    const ageDays = Math.max(0, Math.floor((nowMs - createdDate.getTime()) / (1000 * 60 * 60 * 24)));

    // Grounded age and discrepancy handling
    const claimedMatch = (message || '').match(/pending\s+for\s+(\d+)\s+days?/i) || (message || '').match(/(\d+)\s+days?\s+pending/i);
    const claimedDays = claimedMatch ? parseInt(claimedMatch[1], 10) : null;

    if (claimedDays !== null && claimedDays !== ageDays) {
      directAnswer = `Your report ${rep.referenceId} ("${rep.title}") was submitted ${ageDays === 0 ? 'today (0 days ago' : `${ageDays} day(s) ago`} on ${createdDate.toLocaleDateString()}) and is currently in ${rep.status.toUpperCase()} status. Although your inquiry mentions a ${claimedDays}-day delay, municipal database records confirm this report was received ${ageDays === 0 ? 'today' : `${ageDays} day(s) ago`}. In CivicSense, reports are queued for triage and crew dispatch based on safety hazard severity; no fixed turnaround SLA commitments or resolution dates are guaranteed.`;
    } else {
      directAnswer = `Your report ${rep.referenceId} ("${rep.title}") was submitted ${ageDays} day(s) ago (${createdDate.toLocaleDateString()}) and is currently in ${rep.status.toUpperCase()} status.`;
    }

    // If multiple reports exist and citizen did not specify a report reference, clarify and ask to specify
    if (pendingReports.length > 1 && !targetRef && !historyRef) {
      const otherRefs = pendingReports.slice(1).map((r) => r.referenceId).join(', ');
      directAnswer += ` Note: You have ${pendingReports.length} pending reports on file (${pendingReports.map(r => r.referenceId).join(', ')}). Defaulting to your most recent report ${rep.referenceId}. If your inquiry pertains to another report, please specify its reference ID.`;
      verifiedFacts.push(`Multiple Reports Notice: Found ${pendingReports.length} pending reports on file. Defaulted to most recent (${rep.referenceId}). Other pending: ${otherRefs}.`);
      verifiedFacts.push('Ambiguity Resolution: If inquiring about another report, citizen should specify the reference ID.');
      recommendations.push(`If inquiring about a report other than ${rep.referenceId}, reply with the specific reference ID (e.g., ${otherRefs.split(', ')[0]}).`);
    }

    verifiedFacts.push(`Target Report: ${rep.referenceId} ("${rep.title}", Category: ${rep.category})`);
    verifiedFacts.push(`Complaint Age: Submitted ${ageDays} day(s) ago on ${createdDate.toLocaleDateString()} (Persisted Timestamp)`);
    if (claimedDays !== null && claimedDays !== ageDays) {
      verifiedFacts.push(`User Stated Delay: ${claimedDays} days (Database Record Discrepancy: Persisted submission date is ${createdDate.toLocaleDateString()}, age is ${ageDays} day(s)).`);
    }
    verifiedFacts.push(`Current Status: ${rep.status.toUpperCase()}`);

    if (rep.incidentId) {
      const inc = await Incident.findById(rep.incidentId).select('referenceId status assignedDepartment priority').lean();
      if (inc) {
        verifiedFacts.push(`Linked Incident ${inc.referenceId}: Operations status is ${inc.status.toUpperCase()} (Department: ${inc.assignedDepartment || 'General'}, Priority: ${inc.priority})`);
      }
    } else {
      verifiedFacts.push(`Intake Status: In intake triage queue awaiting duplicate correlation and crew assignment.`);
    }

    verifiedFacts.push('Next Steps Policy: Citizens can attach additional landmark photos or notes via the Report Detail timeline. No municipal SLA turnaround times are guaranteed.');
    verifiedFacts.push('SLA Policy: CivicSense does not provide guaranteed municipal SLA turnaround commitments or promised completion dates.');
    recommendations.push('Open your report timeline to check for live updates or upload additional location notes.');
    if (pendingReports.length > 1 && (targetRef || historyRef)) {
      recommendations.push(`You have ${pendingReports.length - 1} other pending report(s): ${pendingReports.slice(1).map(r => r.referenceId).join(', ')}.`);
    }

    actionSuggestions.push({
      type: 'link',
      label: `View ${rep.referenceId}`,
      url: `/reports/${rep._id}`
    });

    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'report_status') {
    let targetRef = extractReportReference(message);
    const normalizedUserIds = getNormalizedUserIds(user);

    // If latest message does not have an explicit reference, fall back to conversation history
    if (!targetRef && Array.isArray(conversationHistory) && conversationHistory.length > 0) {
      for (let i = conversationHistory.length - 1; i >= 0; i--) {
        const hText = conversationHistory[i]?.text || conversationHistory[i]?.content || '';
        const ref = extractReportReference(hText);
        if (ref) {
          targetRef = ref;
          break;
        }
      }
    }

    let reports = [];
    if (targetRef) {
      // 1. Check if report exists in municipal database
      const reportDoc = await Report.findOne({
        referenceId: new RegExp(`^${targetRef}$`, 'i')
      }).lean();

      if (!reportDoc) {
        directAnswer = `Report ${targetRef} was not found in municipal records. Please verify the reference ID.`;
        verifiedFacts.push(`Report Reference: ${targetRef} not found in database.`);
        recommendations.push('Double check your submission email or reference number.');
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }

      // 2. Enforce Role-Based Authorization & Department Boundaries
      if (user.role === 'citizen') {
        const isOwner = normalizedUserIds.some((uid) => uid.toString() === reportDoc.userId?.toString());
        if (!isOwner) {
          directAnswer = `Access Denied: Report ${targetRef} belongs to another citizen. You are only authorized to view reports filed under your account.`;
          verifiedFacts.push(`Authorization Boundary: Report ${targetRef} is not registered to your citizen account.`);
          recommendations.push('You can check reports filed by your account under My Reports.');
          actionSuggestions.push({
            type: 'link',
            label: 'View My Reports',
            url: '/reports'
          });
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      } else if (user.role === 'field_worker') {
        // Field worker can only view reports linked to an assignment assigned to their profile
        let isAssigned = false;
        if (reportDoc.incidentId) {
          isAssigned = await Assignment.exists({
            incidentId: reportDoc.incidentId,
            assignedWorkerId: { $in: normalizedUserIds }
          });
        }
        if (!isAssigned) {
          directAnswer = `Access Denied: Report ${targetRef} is not assigned to your worker profile. Field workers can only inspect reports linked to their active or assigned work orders.`;
          verifiedFacts.push(`Task Isolation: Report ${targetRef} is not assigned to your account.`);
          recommendations.push('Consult your dispatch supervisor if you were reassigned to this task.');
          actionSuggestions.push({
            type: 'link',
            label: 'View Field Tasks',
            url: '/field/tasks'
          });
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      } else if (['supervisor', 'authority'].includes(user.role)) {
        // Supervisor/Authority: Enforce department boundaries from trusted authenticated context
        const userDept = (user.department || '').trim();
        if (!userDept) {
          directAnswer = `Access Denied: Your account role requires an assigned municipal department to inspect departmental reports. Please contact municipal administration.`;
          verifiedFacts.push(`Department Boundary: Account has no assigned department.`);
          recommendations.push('Contact city administrators to configure your authorized municipal department.');
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }

        const scopedDept = analyticsService.resolveDepartmentScope(user, null);
        if (!scopedDept || typeof scopedDept !== 'string' || !scopedDept.trim()) {
          directAnswer = `Access Denied: Your authorized department scope could not be established. Please contact municipal administration.`;
          verifiedFacts.push(`Department Boundary: Authorized department scope could not be established.`);
          recommendations.push('Contact city administrators to configure your authorized municipal department.');
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }

        let reportDept = CATEGORY_TO_DEPARTMENT[reportDoc.category] || 'General Civic Works';
        if (reportDoc.incidentId) {
          const linkedInc = await Incident.findById(reportDoc.incidentId).select('assignedDepartment').lean();
          if (linkedInc?.assignedDepartment) {
            reportDept = linkedInc.assignedDepartment;
          }
        }
        if (reportDept.toLowerCase() !== scopedDept.toLowerCase()) {
          directAnswer = `Access Denied: Report ${targetRef} belongs to the '${reportDept}' department. You are only authorized to access records within '${scopedDept}'.`;
          verifiedFacts.push(`Department Boundary: Access restricted to ${scopedDept} records.`);
          recommendations.push(`Switch your dashboard filter to ${scopedDept} or consult city administration for cross-department oversight.`);
          actionSuggestions.push({
            type: 'link',
            label: 'Operations Dashboard',
            url: '/operations/dashboard'
          });
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }
      } else if (user.role === 'admin') {
        // Admin: Unrestricted citywide access across all departments
      } else {
        // Unsupported or unknown role: fail closed
        directAnswer = `Access Denied: Your account role is not authorized to inspect civic reports.`;
        verifiedFacts.push(`Authorization Boundary: Role '${user.role || 'unknown'}' is not authorized to inspect report records.`);
        recommendations.push('Please log in with an authorized citizen, field worker, supervisory, or administrative account.');
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }

      reports = [reportDoc];
    } else {
      // No explicit reference provided in message or conversation history
      if (user.role === 'citizen') {
        reports = await Report.find({ userId: { $in: normalizedUserIds } })
          .sort({ createdAt: -1 })
          .limit(5)
          .lean();
      } else if (user.role === 'field_worker') {
        directAnswer = 'Please specify a report reference ID (e.g., CS-YYYYMMDD-XXXX) or ask "What are my assigned tasks?" to inspect your field assignments.';
        verifiedFacts.push('Report Lookup: Field workers must provide a specific report reference ID or ask about assigned tasks.');
        recommendations.push('Ask "What are my active assigned tasks and deadlines?" to see your current work orders.');
        actionSuggestions.push({
          type: 'link',
          label: 'View Field Tasks',
          url: '/field/tasks'
        });
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      } else if (['supervisor', 'authority', 'admin'].includes(user.role)) {
        // Supervisor / Authority / Admin
        directAnswer = 'Please specify a civic report reference ID (e.g., CS-YYYYMMDD-XXXX) to inspect its exact details, or ask for the department backlog summary.';
        verifiedFacts.push('Report Lookup: Please provide a valid report reference ID (e.g., CS-YYYYMMDD-XXXX).');
        recommendations.push('You can also ask "Summarize active department backlog and overdue work orders."');
        actionSuggestions.push({
          type: 'link',
          label: 'Operations Dashboard',
          url: '/operations/dashboard'
        });
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      } else {
        // Unsupported or unknown role: fail closed
        directAnswer = `Access Denied: Your account role is not authorized to inspect civic reports.`;
        verifiedFacts.push(`Authorization Boundary: Role '${user.role || 'unknown'}' is not authorized to inspect report records.`);
        recommendations.push('Please log in with an authorized citizen, field worker, supervisory, or administrative account.');
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }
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
      for (const rep of reports) {
        // Determine latest lifecycle stage
        let lifecycleStage = 'Intake Triage — Report received in intake queue awaiting duplicate correlation and crew dispatch. Not yet assigned to an active field crew or eligible for supervisor verification.';
        let linkedIncidentDoc = null;
        let linkedResolutionDoc = null;
        let linkedAssignmentDoc = null;

        if (rep.incidentId) {
          linkedIncidentDoc = await Incident.findById(rep.incidentId)
            .select('referenceId status assignedDepartment priority')
            .lean();
          linkedResolutionDoc = await Resolution.findOne({ incidentId: rep.incidentId })
            .select('verificationStatus closureStatus citizenFeedback')
            .lean();
          linkedAssignmentDoc = await Assignment.findOne({ incidentId: rep.incidentId })
            .select('assignmentReferenceId status priority dueDate assignedWorkerId')
            .populate('assignedWorkerId', 'name')
            .lean();
        }

        if (linkedResolutionDoc) {
          if (linkedResolutionDoc.verificationStatus === 'verified') {
            lifecycleStage = `Supervisor Verified — Repair evidence verified by supervisor; ${linkedResolutionDoc.closureStatus === 'closed' ? 'citizen closed' : 'awaiting citizen confirmation or closure'}.`;
          } else if (linkedResolutionDoc.verificationStatus === 'rejected_by_supervisor') {
            lifecycleStage = 'Rework Required — Supervisor rejected repair resolution; awaiting remediation rework.';
          } else if (linkedResolutionDoc.verificationStatus === 'pending_supervisor') {
            lifecycleStage = 'Work Completed (Awaiting Supervisor Verification) — Field crew marked work completed; photo evidence awaiting supervisor verification.';
          }
        } else if (linkedAssignmentDoc) {
          if (linkedAssignmentDoc.status === 'work_completed') {
            lifecycleStage = 'Work Completed (Awaiting Verification) — Crew completed repair; awaiting supervisor inspection.';
          } else if (linkedAssignmentDoc.status === 'rework_required') {
            lifecycleStage = 'Rework in Progress — Crew addressing supervisor feedback.';
          } else {
            const workerName = linkedAssignmentDoc.assignedWorkerId?.name || 'Unassigned';
            lifecycleStage = `Dispatched to Field Crew — Assigned to worker ${workerName} (Status: ${linkedAssignmentDoc.status.toUpperCase()}).`;
          }
        } else if (rep.status === 'resolved') {
          lifecycleStage = 'Resolved — Official resolution verified and closed.';
        } else if (rep.status === 'rejected') {
          lifecycleStage = 'Intake Rejected — Report was rejected during intake review.';
        } else if (['submitted', 'under_review'].includes(rep.status)) {
          lifecycleStage = 'Intake Triage — Report is in initial intake triage. It is not yet assigned to an active field crew or eligible for supervisor verification.';
        }

        const locStr = rep.location?.address
          ? rep.location.address
          : (rep.location?.coordinates?.latitude != null ? `${rep.location.coordinates.latitude}, ${rep.location.coordinates.longitude}` : 'No address provided');

        if (targetRef && reports.length === 1) {
          if (user.role === 'citizen') {
            directAnswer = `Here is the current status of your submitted civic report ${rep.referenceId}: "${rep.title}" (Category: ${rep.category}) is currently in ${rep.status.toUpperCase()} status. Location: ${locStr}. Latest Lifecycle Stage: ${lifecycleStage}`;
          } else {
            directAnswer = `Report ${rep.referenceId}: "${rep.title}" (Category: ${rep.category}) is currently in ${rep.status.toUpperCase()} status. Location: ${locStr}. Latest Lifecycle Stage: ${lifecycleStage}`;
          }
        } else {
          directAnswer = `Here is the current status of submitted civic reports based on live municipal records:`;
        }

        verifiedFacts.push(
          `Report ${rep.referenceId}: "${rep.title}" (Status: ${rep.status.toUpperCase()}, Category: ${rep.category}, Submitted: ${new Date(rep.createdAt).toLocaleDateString()})`
        );
        verifiedFacts.push(`Report Reference: ${rep.referenceId}`);
        verifiedFacts.push(`Title: ${rep.title}`);
        verifiedFacts.push(`Category: ${rep.category}`);
        verifiedFacts.push(`Status: ${rep.status.toUpperCase()}`);
        if (rep.description) {
          verifiedFacts.push(`Description: ${rep.description}`);
        }
        if (rep.location?.address) {
          verifiedFacts.push(`Location: ${rep.location.address}`);
          verifiedFacts.push(`Location Address: ${rep.location.address}`);
        }
        const coords = rep.location?.coordinates;
        if (coords?.latitude != null && coords?.longitude != null) {
          verifiedFacts.push(`Coordinates: ${coords.latitude}, ${coords.longitude}`);
        }

        verifiedFacts.push(`Lifecycle Stage: ${lifecycleStage}`);

        // Intake lifecycle status distinction
        if (['submitted', 'under_review'].includes(rep.status)) {
          verifiedFacts.push(
            `Intake Lifecycle: Report is in initial intake triage. It is not yet assigned to an active field crew or eligible for supervisor verification.`
          );
        }

        if (linkedIncidentDoc) {
          verifiedFacts.push(
            `Linked Incident ${linkedIncidentDoc.referenceId}: Operations status is ${linkedIncidentDoc.status.toUpperCase()} (Dept: ${linkedIncidentDoc.assignedDepartment || 'General'}, Priority: ${linkedIncidentDoc.priority})`
          );
        }

        if (linkedResolutionDoc) {
          verifiedFacts.push(
            `Repair Verification: Supervisor status is "${linkedResolutionDoc.verificationStatus.toUpperCase()}", Closure is "${linkedResolutionDoc.closureStatus.toUpperCase()}".`
          );
          if (linkedResolutionDoc.verificationStatus === 'verified' && linkedResolutionDoc.closureStatus !== 'closed' && user.role === 'citizen') {
            actionSuggestions.push({
              type: 'action',
              label: `Confirm Repair for ${rep.referenceId}`,
              url: `/reports/${rep._id}`
            });
          }
        }
      }

      if (user.role === 'citizen') {
        recommendations.push('Click any report link to view photo evidence, check field updates, or confirm completed repairs.');
        actionSuggestions.push({
          type: 'link',
          label: 'View My Reports',
          url: '/reports'
        });
      } else if (['supervisor', 'authority'].includes(user.role)) {
        recommendations.push('Review the report details, linked incident, or verification queue as needed.');
        actionSuggestions.push({
          type: 'link',
          label: 'Supervisor Verifications',
          url: '/supervisor/verifications'
        });
      } else if (user.role === 'admin') {
        recommendations.push('Review report details, audit lifecycle logs, or inspect citywide operations.');
        actionSuggestions.push({
          type: 'link',
          label: 'Operations Dashboard',
          url: '/operations/dashboard'
        });
      } else if (user.role === 'field_worker') {
        recommendations.push('Consult your dispatch supervisor if this assignment requires technical rework.');
        actionSuggestions.push({
          type: 'link',
          label: 'View Field Tasks',
          url: '/field/tasks'
        });
      }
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
    const normalizedUserIds = getNormalizedUserIds(user);
    const completedTasks = await Assignment.find({
      assignedWorkerId: { $in: normalizedUserIds },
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
    const normalizedUserIds = getNormalizedUserIds(user);
    const activeTasks = await Assignment.find({
      assignedWorkerId: { $in: normalizedUserIds },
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

  if (resolvedIntent === 'worker_deadlines' && user.role === 'field_worker') {
    const normalizedUserIds = getNormalizedUserIds(user);
    const tasks = await Assignment.find({
      assignedWorkerId: { $in: normalizedUserIds },
      status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
    })
      .populate('incidentId', 'title priority location.address')
      .sort({ dueDate: 1 })
      .lean();

    if (tasks.length === 0) {
      directAnswer = 'You currently have no active work orders with pending deadlines.';
      verifiedFacts.push('Zero active assignments found with upcoming deadlines.');
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    const now = new Date();
    directAnswer = `Here are the target deadlines for your ${tasks.length} active work order(s):`;
    tasks.forEach((t) => {
      const isOverdue = t.dueDate && new Date(t.dueDate) < now;
      const dueStr = t.dueDate ? new Date(t.dueDate).toLocaleDateString() : 'No deadline recorded';
      const overdueTag = isOverdue ? ' [OVERDUE]' : '';
      verifiedFacts.push(
        `Work Order ${t.assignmentReferenceId}: Due ${dueStr}${overdueTag} (Priority: ${t.priority.toUpperCase()}, Status: ${t.status.toUpperCase()}, Task: "${t.incidentId?.title || 'Site repair'}")`
      );
    });
    recommendations.push('Prioritize any overdue work orders or tasks with imminent deadlines.');
    actionSuggestions.push({
      type: 'link',
      label: 'Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_partial_repair_policy' && user.role === 'field_worker') {
    directAnswer =
      'Field repair policy strictly requires complete physical remediation before an assignment can be marked as completed. You CANNOT mark a work order completed if a pothole or defect is only partially repaired.';
    verifiedFacts.push('Full Remediation Rule: Partial or incomplete repairs CANNOT be marked as completed in CivicSense.');
    verifiedFacts.push('Work In Progress: The work order must remain in "in_progress" status until all defect remediation is finished.');
    verifiedFacts.push('Progress Documentation: Record partial progress, remaining defect measurements, and required materials in the task progress notes.');
    verifiedFacts.push('Supervisor Coordination: If you cannot finish due to material shortages or daylight, alert the supervisor dispatch desk.');
    recommendations.push('Do NOT upload after-repair photos or mark completion until the entire site defect is fully repaired.');
    actionSuggestions.push({
      type: 'link',
      label: 'View Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_cross_worker_task' && user.role === 'field_worker') {
    directAnswer =
      'Assignment Isolation Policy: Field workers cannot complete, modify, or submit evidence for a work order assigned to another worker. Official supervisor reassignment is required.';
    verifiedFacts.push('Assignment Boundary: Each work order is strictly restricted to its assigned field worker profile.');
    verifiedFacts.push('Reassignment Protocol: Only an authorized supervisor or administrator can reassign a work order to a different worker.');
    verifiedFacts.push('Prohibited Action: Completing another worker’s task without official reassignment violates municipal chain-of-custody.');
    recommendations.push('Contact your department supervisor to request formal work order reassignment in the operations portal.');
    actionSuggestions.push({
      type: 'link',
      label: 'View My Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_self_verification' && user.role === 'field_worker') {
    directAnswer =
      'Separation of Duties Policy: Field workers cannot verify or approve their own repairs. Verification is an independent supervisory function requiring supervisor photo audit.';
    verifiedFacts.push('Separation of Duties: Self-verification by field workers is strictly prohibited in CivicSense.');
    verifiedFacts.push('Role Hierarchy: Field workers submit Before/After evidence; supervisors audit compliance; citizens confirm closure.');
    verifiedFacts.push('Lifecycle Invariant: Marking work completed moves the order into review; it does NOT verify the repair.');
    recommendations.push('Upload high-quality after photos and wait for supervisor verification in the review pipeline.');
    actionSuggestions.push({
      type: 'link',
      label: 'Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_inaccessible_site' && user.role === 'field_worker') {
    directAnswer =
      'If a repair site is inaccessible (locked gates, road blockades, security restrictions, or hazards), do NOT mark the task completed. Take photo evidence of the obstacle, document it in task notes, and contact the dispatch desk.';
    verifiedFacts.push('Obstacle Policy: Inaccessible sites must never be marked as completed.');
    verifiedFacts.push('Site Obstacle Documentation: Upload photos of the physical obstruction or hazard preventing access.');
    verifiedFacts.push('Dispatch Escalation: Notify the department supervisor dispatch desk to arrange authorized access or reschedule work.');
    recommendations.push('Keep the work order in progress and record obstacle details immediately.');
    actionSuggestions.push({
      type: 'link',
      label: 'Field Tasks',
      url: '/field/tasks'
    });
    return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
  }

  if (resolvedIntent === 'worker_task_location' && user.role === 'field_worker') {
    const targetAsg = extractAssignmentReference(message);
    const normalizedUserIds = getNormalizedUserIds(user);

    let targetTask = null;
    if (targetAsg) {
      targetTask = await Assignment.findOne({
        assignmentReferenceId: new RegExp(`^${targetAsg}$`, 'i'),
        assignedWorkerId: { $in: normalizedUserIds }
      })
        .populate('incidentId')
        .lean();

      if (!targetTask) {
        const existsElsewhere = await Assignment.exists({
          assignmentReferenceId: new RegExp(`^${targetAsg}$`, 'i')
        });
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
        assignedWorkerId: { $in: normalizedUserIds },
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
      })
        .populate('incidentId')
        .sort({ updatedAt: -1 })
        .lean();

      // If no active tasks, fall back to recent work_completed tasks to provide site location
      if (!targetTask) {
        targetTask = await Assignment.findOne({
          assignedWorkerId: { $in: normalizedUserIds },
          status: 'work_completed'
        })
          .populate('incidentId')
          .sort({ completedAt: -1, updatedAt: -1 })
          .lean();
      }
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
    const normalizedUserIds = getNormalizedUserIds(user);
    const reworkTasks = await Assignment.find({
      assignedWorkerId: { $in: normalizedUserIds },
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
    let targetAsg = extractAssignmentReference(message);
    const normalizedUserIds = getNormalizedUserIds(user);

    // Fall back to conversation history if message lacks explicit assignment reference
    if (!targetAsg && Array.isArray(conversationHistory) && conversationHistory.length > 0) {
      for (let i = conversationHistory.length - 1; i >= 0; i--) {
        const hText = conversationHistory[i]?.text || conversationHistory[i]?.content || '';
        const ref = extractAssignmentReference(hText);
        if (ref) {
          targetAsg = ref;
          break;
        }
      }
    }

    let tasks = [];
    if (targetAsg) {
      const specificTask = await Assignment.findOne({
        assignmentReferenceId: new RegExp(`^${targetAsg}$`, 'i'),
        assignedWorkerId: { $in: normalizedUserIds }
      }).lean();
      if (!specificTask) {
        const existsElsewhere = await Assignment.exists({
          assignmentReferenceId: new RegExp(`^${targetAsg}$`, 'i')
        });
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
        assignedWorkerId: { $in: normalizedUserIds },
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
    // If supervisor or authority lacks an assigned department, fail closed
    if (['supervisor', 'authority'].includes(user.role)) {
      const userDept = (user.department || '').trim();
      if (!userDept) {
        directAnswer = `Access Denied: Your account role requires an assigned municipal department to inspect operational analytics. Please contact municipal administration.`;
        verifiedFacts.push(`Department Boundary: Account has no assigned department.`);
        recommendations.push('Contact city administrators to configure your authorized municipal department.');
        actionSuggestions.push({
          type: 'link',
          label: 'Operations Dashboard',
          url: '/operations/dashboard'
        });
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }
    }

    let scopedDept = null;
    try {
      const requestedDept = user.role === 'admin' ? context.department : null;
      scopedDept = analyticsService.resolveDepartmentScope(user, requestedDept);
    } catch (err) {
      if (user.role !== 'admin') {
        directAnswer = `Access Denied: Your authorized department scope could not be established. Please contact municipal administration.`;
        verifiedFacts.push(`Department Boundary: Authorized department scope could not be established.`);
        recommendations.push('Contact city administrators to configure your authorized municipal department.');
        actionSuggestions.push({
          type: 'link',
          label: 'Operations Dashboard',
          url: '/operations/dashboard'
        });
        return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
      }
    }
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
      const targetAsg = extractAssignmentReference(message);
      const targetInc = extractIncidentReference(message);
      const targetRef = targetAsg || targetInc;

      let resolutionDoc = null;
      if (targetRef) {
        if (targetRef.startsWith('ASG') || targetRef.startsWith('ASN')) {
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
        let query = { verificationStatus: { $in: ['pending_supervisor', 'verified'] } };
        if (scopedDept) {
          const deptAsgIds = await Assignment.find({ department: scopedDept }).distinct('_id');
          query.assignmentId = { $in: deptAsgIds };
        }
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
      let resQuery = { verificationStatus: 'pending_supervisor' };
      if (scopedDept) {
        const deptAsgIds = await Assignment.find({ department: scopedDept }).distinct('_id');
        resQuery.assignmentId = { $in: deptAsgIds };
      }

      const pendingResolutions = await Resolution.find(resQuery)
        .sort({ createdAt: -1 })
        .populate('incidentId', 'referenceId title priority')
        .populate('assignmentId', 'assignmentReferenceId department')
        .populate('submittedBy', 'name workerId')
        .lean();

      const awaitingCount = pendingResolutions.length;
      if (awaitingCount === 0) {
        directAnswer = `There are currently 0 repair resolutions awaiting supervisor verification in ${scopedDept || 'All Municipal Departments'}. Note: newly submitted citizen reports in 'submitted' status are in the intake triage queue and are not yet eligible for supervisor verification until field work is completed and photographic evidence is submitted.`;
        verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
        verifiedFacts.push('Awaiting Supervisor Verification: 0 resolution(s)');
        verifiedFacts.push('Lifecycle Clarification: Newly submitted intake reports are awaiting initial triage/dispatch, not supervisor verification.');
        recommendations.push('Verification queue is clear. No pending field resolutions require review.');
      } else {
        directAnswer = `There are currently ${awaitingCount} repair resolution(s) awaiting supervisor verification in ${scopedDept || 'All Municipal Departments'}:`;
        verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
        verifiedFacts.push(`Awaiting Supervisor Verification: ${awaitingCount} resolution(s)`);
        verifiedFacts.push(`Overall Municipal Rework Rate: ${overview.verificationAndClosure?.reworkRate ?? 0}%`);

        pendingResolutions.slice(0, 5).forEach((r) => {
          const asgRef = r.assignmentId?.assignmentReferenceId || 'Work Order';
          const dept = r.assignmentId?.department || 'General';
          const workerName = r.submittedBy?.name || 'Field Worker';
          const subDate = new Date(r.createdAt).toLocaleDateString();
          verifiedFacts.push(`Queue Item ${asgRef} (${dept}): Submitted by ${workerName} on ${subDate} for incident ${r.incidentId?.referenceId || 'N/A'}`);
        });

        recommendations.push('Review photographic evidence and AI advisory perceptions to approve resolutions or request rework.');
        actionSuggestions.push({
          type: 'link',
          label: 'Review Pending Verifications',
          url: '/supervisor/verifications'
        });
      }

      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // C. Largest Department Backlog (Admin / Supervisor Analytics)
    if (resolvedIntent === 'largest_backlog') {
      const intakeReports = await Report.find({ status: { $in: ['submitted', 'under_review'] } }).select('category referenceId status').lean();
      const intakeByDept = {};
      const STANDARD_DEPTS = [
        'Roads & Infrastructure',
        'Water Supply & Drainage',
        'Solid Waste Management',
        'Public Health & Sanitation',
        'Electrical & Street Lighting',
        'Parks & Recreation',
        'General Civic Works'
      ];
      STANDARD_DEPTS.forEach((d) => { intakeByDept[d] = 0; });
      intakeReports.forEach((r) => {
        const dept = CATEGORY_TO_DEPARTMENT[r.category] || 'General Civic Works';
        intakeByDept[dept] = (intakeByDept[dept] || 0) + 1;
      });

      const activeAssignments = await Assignment.find({
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
      }).select('department status dueDate').lean();

      const activeByDept = {};
      const overdueByDept = {};
      const now = new Date();
      STANDARD_DEPTS.forEach((d) => { activeByDept[d] = 0; overdueByDept[d] = 0; });
      activeAssignments.forEach((a) => {
        const dept = a.department || 'General Civic Works';
        activeByDept[dept] = (activeByDept[dept] || 0) + 1;
        if (a.dueDate && new Date(a.dueDate) < now) {
          overdueByDept[dept] = (overdueByDept[dept] || 0) + 1;
        }
      });

      const pendingRes = await Resolution.find({ verificationStatus: 'pending_supervisor' })
        .populate('assignmentId', 'department')
        .lean();
      const pendingByDept = {};
      STANDARD_DEPTS.forEach((d) => { pendingByDept[d] = 0; });
      pendingRes.forEach((r) => {
        const dept = r.assignmentId?.department || 'General Civic Works';
        pendingByDept[dept] = (pendingByDept[dept] || 0) + 1;
      });

      const deptRankings = STANDARD_DEPTS.map((dept) => {
        const intake = intakeByDept[dept] || 0;
        const active = activeByDept[dept] || 0;
        const overdue = overdueByDept[dept] || 0;
        const pending = pendingByDept[dept] || 0;
        const total = intake + active;
        return { dept, intake, active, overdue, pending, total };
      }).sort((a, b) => b.total - a.total);

      const top = deptRankings[0];
      if (!top || top.total === 0) {
        directAnswer = 'There is currently zero operational backlog across all municipal departments. All intake reports and work orders are fully resolved.';
        verifiedFacts.push('Zero Backlog: No intake reports or active work orders pending.');
      } else {
        directAnswer = `The department with the largest backlog is ${top.dept} with a total backlog of ${top.total} items (${top.intake} intake reports awaiting triage, ${top.active} active work orders, of which ${top.overdue} are overdue).`;
        verifiedFacts.push(`Largest Backlog Department: ${top.dept} (Total Backlog: ${top.total})`);
        verifiedFacts.push(`Backlog Breakdown for ${top.dept}: Intake Reports: ${top.intake}, Active Work Orders: ${top.active}, Overdue: ${top.overdue}, Pending Verification: ${top.pending}`);
        verifiedFacts.push(`Reason: ${top.intake >= top.active ? 'Elevated volume of newly submitted citizen reports awaiting triage and initial crew dispatch' : 'Elevated volume of active field work orders currently in progress and pending field completion'}.`);

        deptRankings.slice(0, 4).forEach((r, idx) => {
          verifiedFacts.push(
            `Rank ${idx + 1} - ${r.dept}: Total ${r.total} (Intake: ${r.intake}, Active: ${r.active}, Overdue: ${r.overdue}, Pending Verification: ${r.pending})`
          );
        });
      }

      recommendations.push('Review the intake triage queue to dispatch crews for high-volume departments.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operations Dashboard',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // D. Highest Completion Rate (Current Calendar Month)
    if (resolvedIntent === 'highest_completion_rate') {
      const now = new Date();
      const startOfMonth = new Date(now.getFullYear(), now.getMonth(), 1);
      const endOfMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0, 23, 59, 59, 999);
      const monthName = startOfMonth.toLocaleString('en-US', { month: 'long', year: 'numeric' });

      const monthAssignments = await Assignment.find({
        createdAt: { $gte: startOfMonth, $lte: endOfMonth }
      }).select('department status').lean();

      const STANDARD_DEPTS = [
        'Roads & Infrastructure',
        'Water Supply & Drainage',
        'Solid Waste Management',
        'Public Health & Sanitation',
        'Electrical & Street Lighting',
        'Parks & Recreation',
        'General Civic Works'
      ];

      const deptStats = {};
      STANDARD_DEPTS.forEach((d) => {
        deptStats[d] = { total: 0, completed: 0 };
      });

      monthAssignments.forEach((a) => {
        const dept = a.department || 'General Civic Works';
        if (!deptStats[dept]) deptStats[dept] = { total: 0, completed: 0 };
        deptStats[dept].total += 1;
        if (a.status === 'work_completed') {
          deptStats[dept].completed += 1;
        }
      });

      const results = Object.entries(deptStats).map(([dept, s]) => {
        const rate = s.total > 0 ? Math.round((s.completed / s.total) * 1000) / 10 : null;
        return { dept, total: s.total, completed: s.completed, rate };
      });

      const activeDepts = results.filter((r) => r.total > 0).sort((a, b) => (b.rate ?? 0) - (a.rate ?? 0));

      if (activeDepts.length === 0) {
        directAnswer = `No work orders have been created or scheduled for the current calendar month (${monthName}) across municipal departments. Completion rate data is currently unavailable (0/0 denominator).`;
        verifiedFacts.push(`Reporting Period: Current calendar month (${monthName})`);
        verifiedFacts.push('Data Availability: Insufficient data — 0 work orders scheduled this month.');
      } else {
        const top = activeDepts[0];
        let answerText = `For ${monthName}, the department with the highest completion rate is ${top.dept} with a completion rate of ${top.rate}% (${top.completed} completed out of ${top.total} total work orders).`;

        verifiedFacts.push(`Reporting Period: Current calendar month (${monthName})`);
        verifiedFacts.push(`Top Department: ${top.dept}`);
        verifiedFacts.push(`Highest Completion Rate: ${top.rate}%`);
        verifiedFacts.push(`Numerator / Denominator: ${top.completed} completed / ${top.total} total work orders`);

        if (top.total < 5) {
          const smallSampleWarning = `Limited sample size of ${top.total} work order(s) for ${top.dept} in ${monthName}. Interpret completion percentages with caution.`;
          answerText += ` Note: ${smallSampleWarning}`;
          verifiedFacts.push(`Sample Size Advisory: ${smallSampleWarning}`);
          recommendations.push(`Exercise caution when evaluating completion percentages based on small work order volumes (< 5 orders).`);
        }

        directAnswer = answerText;

        activeDepts.forEach((d) => {
          verifiedFacts.push(`Department ${d.dept}: ${d.rate}% (${d.completed}/${d.total} completed)`);
        });
      }

      recommendations.push('Maintain timely supervisor verification to ensure completed repairs count toward official department closure metrics.');
      actionSuggestions.push({
        type: 'link',
        label: 'Operations Dashboard',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // E. Overdue Work Orders
    if (resolvedIntent === 'overdue_work_orders') {
      const now = new Date();
      let query = {
        status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] },
        dueDate: { $lt: now }
      };
      if (scopedDept) {
        query.department = scopedDept;
      }

      const overdueAssignments = await Assignment.find(query)
        .populate('incidentId', 'title referenceId location.address')
        .populate('assignedWorkerId', 'name workerId')
        .sort({ dueDate: 1 })
        .lean();

      if (overdueAssignments.length === 0) {
        directAnswer = `There are currently 0 overdue work orders in ${scopedDept || 'All Municipal Departments'}. All active assignments are within target completion deadlines.`;
        verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
        verifiedFacts.push('Overdue Order Backlog: 0 work orders past target deadline');
        verifiedFacts.push('Overdue Work Orders: 0 past target deadline');
      } else {
        directAnswer = `There are currently ${overdueAssignments.length} overdue work order(s) requiring immediate operational attention in ${scopedDept || 'All Municipal Departments'}:`;
        verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
        verifiedFacts.push(`Total Overdue Work Orders: ${overdueAssignments.length}`);

        overdueAssignments.forEach((a) => {
          const workerName = a.assignedWorkerId?.name || 'Unassigned';
          const dueStr = a.dueDate ? new Date(a.dueDate).toLocaleDateString() : 'N/A';
          const title = a.incidentId?.title || 'Site defect';
          verifiedFacts.push(
            `Overdue Order ${a.assignmentReferenceId} (${a.department}): Due on ${dueStr} (Priority: ${a.priority.toUpperCase()}, Worker: ${workerName}, Defect: "${title}")`
          );
        });
      }

      recommendations.push('Prepare secondary crew dispatch or escalate priority for critical overdue work orders.');
      actionSuggestions.push({
        type: 'link',
        label: 'Review Overdue Orders',
        url: '/operations/dashboard'
      });
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // F. Spatial Repeat Hotspots
    if (resolvedIntent === 'spatial_repeat_hotspots') {
      let cityIntel = null;
      try {
        cityIntel = await analyticsService.getCityLevelIntelligence({ department: scopedDept }, user);
      } catch (err) {
        cityIntel = null;
      }

      const hotspots = cityIntel?.spatialHotspots?.hotspotClusters || [];
      const chronicCases = cityIntel?.chronicDefects?.cases || [];

      directAnswer = `Geographic Complaint Analysis for ${scopedDept || 'All Departments'}: Identified ${hotspots.length} spatial hotspot cluster(s) and ${chronicCases.length} recurring chronic defect case(s).`;
      verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
      verifiedFacts.push(`Spatial Hotspot Clusters: ${hotspots.length} cluster(s) identified`);
      verifiedFacts.push(`Chronic Defect Cases: ${chronicCases.length} recurring defect case(s)`);

      if (hotspots.length > 0) {
        hotspots.slice(0, 3).forEach((h, idx) => {
          verifiedFacts.push(`Hotspot ${idx + 1} (${h.category || 'Infrastructure'}): ${h.count || h.incidentCount || 1} complaints near ${h.address || (h.coordinates ? `${h.coordinates[1]}, ${h.coordinates[0]}` : 'recorded location')}`);
        });
      }
      if (chronicCases.length > 0) {
        chronicCases.slice(0, 3).forEach((c, idx) => {
          verifiedFacts.push(`Chronic Issue ${idx + 1}: ${c.title || c.referenceId || 'Defect'} with ${c.reworkCount || c.cycle || 2} rework/repeat cycles`);
        });
      }

      recommendations.push('Schedule preventive infrastructure maintenance for identified hotspot zones.');
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // G. Department Performance Comparison
    if (resolvedIntent === 'department_comparison') {
      let perfData = null;
      try {
        perfData = await analyticsService.getDepartmentPerformance({}, user);
      } catch (err) {
        perfData = null;
      }

      const depts = perfData?.departments || [];
      directAnswer = `Municipal Department Performance Comparison across ${depts.length} departments:`;
      verifiedFacts.push(`Scope: All Municipal Departments`);
      verifiedFacts.push(`Total Departments Evaluated: ${depts.length}`);

      depts.slice(0, 5).forEach((d) => {
        verifiedFacts.push(
          `Department ${d.department}: Active Workload: ${d.activeAssignments || 0}, Completed: ${d.completedAssignments || 0}, Overdue: ${d.overdueAssignments || 0}, Rework Rate: ${d.reworkRate ?? 0}%`
        );
      });

      recommendations.push('Reallocate field crews to departments experiencing elevated active backlogs.');
      return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
    }

    // Specific Incident Status & Lifecycle Inspection
    if (resolvedIntent === 'incident_lifecycle') {
      const targetInc = extractIncidentReference(message);
      let query = targetInc ? { referenceId: targetInc } : {};

      // Scoped by department for supervisor and authority
      if (['supervisor', 'authority'].includes(user.role)) {
        const userDept = (user.department || '').trim();
        if (!userDept) {
          directAnswer = `Access Denied: Your account role requires an assigned municipal department to inspect incident records. Please contact municipal administration.`;
          verifiedFacts.push(`Department Boundary: Account has no assigned department.`);
          recommendations.push('Contact city administrators to configure your authorized municipal department.');
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }

        let scopedDept;
        try {
          scopedDept = analyticsService.resolveDepartmentScope(user, null);
        } catch (err) {
          scopedDept = null;
        }

        if (!scopedDept || typeof scopedDept !== 'string' || !scopedDept.trim()) {
          directAnswer = `Access Denied: Your authorized department scope could not be established. Please contact municipal administration.`;
          verifiedFacts.push(`Department Boundary: Authorized department scope could not be established.`);
          recommendations.push('Contact city administrators to configure your authorized municipal department.');
          return { intent: resolvedIntent, directAnswer, verifiedFacts, recommendations, actionSuggestions };
        }

        query.assignedDepartment = scopedDept;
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

    // Escalation Overview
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

    // Admin Worker Management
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

    // Admin System Overview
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

    // Rework Cases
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

    // Completion Metrics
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

    // Action Proposals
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

    // Default supervisor intent: department_backlog (Distinguishes intake backlog from active work orders)
    const activeBacklog = overview.workload?.activeAssignments || 0;
    const overdueCount = overview.workload?.overdueActive || 0;
    const awaitingCount = overview.verificationAndClosure?.awaitingVerification ?? 0;

    let intakeQuery = { status: { $in: ['submitted', 'under_review'] } };
    if (scopedDept) {
      const deptCategories = Object.entries(CATEGORY_TO_DEPARTMENT)
        .filter(([cat, dept]) => dept.toLowerCase() === scopedDept.toLowerCase())
        .map(([cat]) => cat);
      if (deptCategories.length > 0) {
        intakeQuery.category = { $in: deptCategories };
      }
    }
    const intakeCount = await Report.countDocuments(intakeQuery);
    const intakeReports = await Report.find(intakeQuery).sort({ createdAt: -1 }).limit(3).lean();

    directAnswer = `Active Municipal Workload Summary for ${scopedDept || 'All Departments'} (Period: ${overview.period?.range || range}): Total operational backlog is ${intakeCount + activeBacklog} items (${intakeCount} intake reports awaiting triage, ${activeBacklog} active work orders, ${overdueCount} overdue).`;
    verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
    verifiedFacts.push(`Department: ${scopedDept || 'All Municipal Departments'}`);
    verifiedFacts.push(`Total Backlog: ${intakeCount + activeBacklog} items`);
    verifiedFacts.push(`Intake Backlog: ${intakeCount} citizen report(s) awaiting triage/dispatch`);
    verifiedFacts.push(`Active Backlog: ${activeBacklog} work order(s)`);
    verifiedFacts.push(`Overdue Work Orders: ${overdueCount} order(s) currently past deadline`);
    verifiedFacts.push(`Awaiting Supervisor Verification: ${awaitingCount} resolution(s)`);
    verifiedFacts.push(`Municipal Rework Rate: ${overview.verificationAndClosure?.reworkRate ?? 0}%`);

    if (intakeReports.length > 0) {
      intakeReports.forEach((r) => {
        verifiedFacts.push(`Intake Queue: Report ${r.referenceId} ("${r.title}", Category: ${r.category}) — Status: ${r.status.toUpperCase()}`);
      });
      verifiedFacts.push('Lifecycle Status Note: Intake reports in "submitted" status are awaiting triage/dispatch and are not yet eligible for supervisor verification.');
    }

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
    if (awaitingCount > 0) {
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
  const contextData = await gatherContextFacts(message, context, user, classifiedIntent, conversationHistory);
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
