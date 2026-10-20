const mongoose = require('mongoose');
const Report = require('../models/Report');
const Incident = require('../models/Incident');
const Assignment = require('../models/Assignment');
const Resolution = require('../models/Resolution');
const aiService = require('./aiService');
const analyticsService = require('./analyticsService');

/**
 * Phase E: Citizen and Officer Assistant Service
 *
 * Provides intelligent, grounded civic assistance for citizens, field workers, supervisors, and authorities.
 * Strictly distinguishes verified database facts from AI suggestions.
 */

/**
 * Collects relevant grounded database facts based on user role and query context.
 */
const gatherContextFacts = async (message, context = {}, user) => {
  const verifiedFacts = [];
  const actionSuggestions = [];

  if (user.role === 'citizen') {
    // 1. Gather citizen's active reports
    const reports = await Report.find({ userId: user._id })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    if (reports.length === 0) {
      verifiedFacts.push('You have no submitted civic reports recorded in the system.');
      actionSuggestions.push({
        type: 'link',
        label: 'Submit New Report',
        url: '/reports/new'
      });
    } else {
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
              `Linked Incident ${inc.referenceId}: Status is ${inc.status.toUpperCase()} (Department: ${inc.assignedDepartment || 'General'}, Priority: ${inc.priority})`
            );

            // Check if there is a verified resolution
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
    }
  } else if (user.role === 'field_worker') {
    // 2. Gather field worker's active tasks
    const tasks = await Assignment.find({
      assignedWorkerId: user._id,
      status: { $in: ['assigned', 'accepted', 'in_progress', 'rework_required'] }
    })
      .sort({ dueDate: 1 })
      .limit(5)
      .lean();

    if (tasks.length === 0) {
      verifiedFacts.push('You currently have no active work orders assigned.');
    } else {
      tasks.forEach((t) => {
        const dueStr = t.dueDate ? new Date(t.dueDate).toLocaleDateString() : 'No deadline';
        verifiedFacts.push(
          `Work Order ${t.assignmentReferenceId}: Status is ${t.status.toUpperCase()} (Department: ${t.department}, Due: ${dueStr})`
        );
      });
      actionSuggestions.push({
        type: 'link',
        label: 'View Field Tasks',
        url: '/field/tasks'
      });
    }
  } else {
    // 3. Supervisor, Authority, Admin context
    const scopedDept = analyticsService.resolveDepartmentScope(user, context.department);
    const overview = await analyticsService.getOperationalOverview({ department: scopedDept }, user);

    verifiedFacts.push(`Department Scope: ${scopedDept || 'All Municipal Departments'}`);
    verifiedFacts.push(`Active Backlog: ${overview.workload.activeAssignments} work orders`);
    verifiedFacts.push(`Overdue Orders: ${overview.workload.overdueActive} past deadline`);
    verifiedFacts.push(`Awaiting Supervisor Verification: ${overview.verificationAndClosure.awaitingVerification} resolutions`);
    verifiedFacts.push(`Overall Rework Rate: ${overview.verificationAndClosure.reworkRate}%`);

    if (overview.workload.overdueActive > 0) {
      actionSuggestions.push({
        type: 'link',
        label: 'Review Overdue Orders',
        url: '/operations/dashboard'
      });
    }
    if (overview.verificationAndClosure.awaitingVerification > 0) {
      actionSuggestions.push({
        type: 'link',
        label: 'Review Pending Verifications',
        url: '/supervisor/verifications'
      });
    }
  }

  return { verifiedFacts, actionSuggestions };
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

  const { verifiedFacts, actionSuggestions } = await gatherContextFacts(message, context, user);

  const serviceUrl = aiService.getAiServiceUrl();
  let aiReply = null;
  let recommendations = [];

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
          recommendations = data.recommendations || [];
        }
      }
    } catch (err) {
      // AI service timeout or network error: fallback gracefully
      console.warn('[AssistantService] AI microservice call failed, falling back to deterministic synthesis:', err.message);
    }
  }

  // Graceful deterministic synthesis if AI service is not running or timed out
  if (!aiReply) {
    if (user.role === 'citizen') {
      if (verifiedFacts.length > 0 && !verifiedFacts[0].includes('no submitted')) {
        aiReply = `Based on our verified municipal records, here is the current status of your civic reports:\n\n${verifiedFacts.map((f) => `• ${f}`).join('\n')}\n\nOur field teams and automated tracking update these stages in real-time. If you have questions about a specific repair or wish to confirm completion, please click the relevant report link.`;
        recommendations.push('You can track live repair progress or confirm completion in the Citizen Portal.');
      } else {
        aiReply = `Welcome to CivicSense Assistant! You have not submitted any civic reports yet. To report an issue like a pothole, water leak, or street light failure, click "Submit New Report".`;
        recommendations.push('Submit a clear photo with GPS coordinates for fastest municipal dispatch.');
      }
    } else if (user.role === 'field_worker') {
      aiReply = `Here is your current field assignment workload:\n\n${verifiedFacts.map((f) => `• ${f}`).join('\n')}\n\nRemember to capture clear before-and-after photographic evidence when completing any repair task.`;
      recommendations.push('Submit photos promptly upon task completion to trigger supervisor verification.');
    } else {
      aiReply = `Operational Intelligence Summary for ${user.department || 'All Departments'}:\n\n${verifiedFacts.map((f) => `• ${f}`).join('\n')}\n\nYou can dispatch crews, review overdue orders, or inspect pending verifications using the dashboard links below.`;
      recommendations.push('Monitor overdue work orders and unverified resolutions to keep city SLA targets green.');
    }
  }

  return {
    success: true,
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
        'How does the repair verification process work?',
        'What should I do if a repaired issue returns or is incomplete?',
        'How do I submit photographic evidence for a report?'
      ];
    case 'field_worker':
      return [
        'What are my active assigned tasks and deadlines?',
        'What evidence is required before marking work completed?',
        'How do I request help or additional materials for a task?'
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
  gatherContextFacts
};
